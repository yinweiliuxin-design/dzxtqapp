// V29.28: finding the notes of a tune one by one. The staff waits at one note until it is played in tune, says what was heard instead, and only then goes on.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=file=>fs.readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');
const box={};box.globalThis=box;box.window=box;vm.createContext(box);for(const file of ['pitch.js','score-model.js','fingering.js','score-staff.js','note-review.js','practice-log.js','bar-drill.js','daily-plan.js','replay.js','note-timing.js','workspace-state.js','note-finder.js','stand-mode.js','seed.js','i18n.js'])vm.runInContext(read(file)+(file==='pitch.js'?';globalThis.SVPitch=SVPitch;':''),box);
const {SVPitch:pitch,SVScoreModel:model,SVFingering:fingering,SVNoteReview:review,SVPracticeLog:log,SVNoteFinder:finder,SVStandMode:stand}=box,songs=box.SV_SEED.songs;
const LANGS=['zh','en','ja','de'],plain=value=>JSON.parse(JSON.stringify(value)),hz=name=>model.frequency(name);
const list=names=>names.split(' ').map((name,i)=>({i,number:i+1,bar:Math.floor(i/4)+1,pitch:name,freq:hz(name),start:i}));
const describe=note=>({name:note.pitch,place:fingering.finder([note.pitch])(note.pitch),heard:note.hz?pitch.freqToNote(note.hz)?.name:null}),view=(lang='zh',more={})=>({lang,describe,sound:true,play:'跟奏练习',...more});

/* A player as pitch.js hears one: 25 readings a second of the last 85 ms, each with the loudness of its eight pieces. `bend` is in cents, over the seconds since the bow
   began; `level` a loudness or how it changes; after each stroke the bow rests for `gap` seconds. */
const WINDOW=.085,PIECES=8,GATE=.008;
function player(notes,options={}){
  const state=finder.create({notes:typeof notes==='string'?list(notes):notes,...options}),sounds=[];let at=1,end=1;
  const now=t=>sounds.findLast(s=>t>=s.from&&t<s.to),loud=t=>{const s=now(t);return s?s.level(t-s.from):.0003;},tone=t=>{const s=now(t);return s?.hz?s.hz*2**(s.bend(t-s.from)/1200):0;};
  const listen=until=>{let changes=0;while(at+.04<=until+1e-9){
    at+=.04;const levels=Array.from({length:PIECES},(_,k)=>loud(at-(PIECES-1-k)*WINDOW/PIECES)),frequency=tone(at-WINDOW/2),valid=frequency>0&&levels.filter(l=>l>GATE).length>=PIECES/2,noisy=!valid&&levels.some(l=>l>GATE);
    if(finder.hear(state,{audioTime:at,frequency,valid,confidence:valid?.97:0,level:Math.hypot(...levels)/Math.sqrt(PIECES),levels,gate:GATE,analysisWindowMs:WINDOW*1000,reason:noisy?'multiple-or-noisy':valid?null:'below-gate'}))changes++;
  }return changes;};
  const me={state,rest(seconds){end+=seconds;return listen(end);},
    bow(name,seconds=.5,{cents=0,bend=()=>cents,level=.1,gap=.12}={}){sounds.push({from:end,to:end+seconds,hz:name?hz(name):0,bend,level:typeof level==='function'?level:()=>level});end+=seconds;listen(end);return me.rest(gap);},
    get at(){return state.at;},tries:()=>state.tries.map(t=>t.map(v=>v.state).join('+')).join(' '),says:(lang='zh')=>finder.verdict(state,view(lang))};
  return me;
}
const TUNE='A4 A4 E5 E5 F#5 F#5 E5 D5 D5 C#5 C#5 B4 B4 A4';

/* ---- What there is to find ---- */
test('the sounding notes are numbered, from the bar it goes on from, and only those a violin has',()=>{
  const score=model.createScore('A4:1 R:1 B4:2 C5:1 D5:1 E5:2',{numerator:4,denominator:4}),plan=model.plan(model.selectBars(score,1,0),60),all=finder.notes(plan);
  assert.deepEqual(plain(all.notes.map(n=>[n.i,n.number,n.bar,n.pitch])),[[0,1,1,'A4'],[2,2,1,'B4'],[3,3,2,'C5'],[4,4,2,'D5'],[5,5,2,'E5']]);assert.equal(all.total,5);
  const rest=finder.notes(plan,4);assert.deepEqual(plain(rest.notes.map(n=>n.number)),[3,4,5]);assert.equal(rest.total,5);assert.equal(finder.notes(plan,99).notes.length,5,'after the last note it begins again');
  const low=model.plan(model.selectBars(model.createScore('G3:1 A3:1 C4:1 D4:1',{numerator:4,denominator:4}),1,0),60);assert.deepEqual(plain(finder.notes(low,0,-5).notes.map(n=>n.pitch)),['C4','D4'],'moved down a fourth, two notes are below the G string');assert.equal(finder.notes(low,0,-24).notes.length,0);
  for(const song of songs){const [numerator,denominator]=song.practice.meter.split('/').map(Number),tune=model.createScore(song,{numerator,denominator,pickup:song.practice.pickup}),found=finder.notes(model.plan(model.selectBars(tune,1,0),60));assert.ok(found.notes.length>6&&found.notes.every((n,k)=>n.number===k+1&&n.bar>=1&&n.freq>190),song.id);}
});

/* ---- What is in tune ---- */
test('it starts with the first note, whenever that comes, and goes on only when a note is in tune for a quarter of a second',()=>{
  const p=player('D5 E5 F#5');p.rest(20);assert.equal(p.at,0);assert.equal(p.says().text,'等你拉');p.bow('D5',.2);assert.equal(p.at,0,'too short');p.bow('D5',.4);assert.equal(p.at,1);assert.equal(p.says().text,'对了');
  p.bow('E5',.4,{cents:34});assert.equal(p.at,2,'35 cents are still in tune');p.bow('F#5',.6,{cents:-41});assert.equal(p.at,2);assert.deepEqual([p.says().kind,p.says().text],['low','低了一点']);p.bow('F#5',.4);assert.equal(p.state.over,'done');assert.equal(p.tries(),'  low');
});
test('vibrato is in tune, a finger that slides past the note is not',()=>{
  const shake=player('D5 E5');shake.bow('D5',.8,{bend:t=>45*Math.sin(2*Math.PI*5.5*t)});assert.equal(shake.at,1);assert.equal(shake.tries(),' ');
  for(const speed of [200,300]){const slide=player('D5 E5');slide.bow('D5',1.4,{bend:t=>-.7*speed+speed*t});assert.equal(slide.at,0,speed+' cents a second');}
  const found=player('D5 E5');found.bow('D5',1.6,{bend:t=>Math.min(0,-60+80*Math.max(0,t-.6))});assert.equal(found.at,1,'one that arrives and stays is right');assert.equal(found.tries(),'low ');
});
test('a wrong note is named, with the way to go, and one stroke of the bow is one try',()=>{
  const p=player('F#5 E5');p.bow('G5',1.5);assert.equal(p.tries(),'high ');assert.deepEqual([p.says().kind,p.says().text],['other','听到的是 G5'],'a semitone has a name of its own');
  p.bow('G#5',.6);assert.deepEqual([p.says().kind,p.says().text,p.says().more],['other','听到的是 G♯5','高了，再找找']);p.bow('D5',.6);assert.equal(p.says().text,'听到的是 D5');assert.equal(p.says().more,'低了，再找找');assert.equal(p.tries(),'high+other+other ');
  p.bow('F#5',1.4,{bend:t=>t<.7?-60:60});assert.equal(p.tries(),'high+other+other+low+high ','past the right place counts again');p.bow('F#5',.5);assert.equal(p.at,1);
});
test('the same note twice needs a new stroke, and a player who goes on is not held up',()=>{
  const p=player(TUNE);p.bow('A4',2);assert.equal(p.at,1,'one long note is not two');assert.equal(p.says().more,'下一个音一样，停一下再拉');p.bow('A4',.4);assert.equal(p.at,2);assert.equal(p.says().more,'下一个');
  const turn=player('A4 A4 B4'),dip=t=>Math.abs(t-.6)<.03?.012:.1;turn.bow('A4',1.2,{level:dip});assert.equal(turn.at,2,'the bow turns and nearly stops');
  const smooth=player('A4 A4 B4');smooth.bow('A4',1.2,{gap:0,level:t=>Math.abs(t-.6)<.03?.05:.1});assert.equal(smooth.at,1);smooth.bow('B4',.5);assert.equal(smooth.state.over,'done','a turn that was hardly to be heard');assert.equal(smooth.tries(),'  ');
});
test('a string that rings on and the note before, played once more, are no mistakes',()=>{
  const ring=player('E5 F#5');ring.bow('E5',2.2,{level:t=>t<.4?.1:.1*10**(-1.7*(t-.4)),gap:.1});assert.equal(ring.at,1);assert.equal(ring.tries(),' ');ring.bow('F#5',.5);assert.equal(ring.state.over,'done');
  const twice=player('E5 F#5');twice.bow('E5',.5,{gap:.3});twice.bow('E5',.6);assert.equal(twice.at,1);assert.equal(twice.tries(),' ');assert.deepEqual([twice.says().kind,twice.says().text,twice.says().more],['','E5 已经对了','拉下一个']);twice.bow('F#5',.5);assert.equal(twice.state.over,'done');
});
test('a sound without a pitch is said once, and goes away with a clear note',()=>{
  const p=player('D5 E5');p.bow('',2,{level:.05,gap:0});assert.equal(p.says().text,'等你拉');p.bow('',.8,{level:.05});assert.deepEqual([p.says().kind,p.says().text],['unclear','听不清是哪个音']);assert.equal(p.tries(),' ');p.bow('D5',.5);assert.equal(p.at,1);
});
test('it ends by itself: a minute and a half without a note, or twenty minutes in all',()=>{
  const quiet=player('D5 E5');quiet.bow('D5',.5);quiet.rest(88);assert.equal(quiet.state.over,null);quiet.rest(3);assert.equal(quiet.state.over,'quiet');assert.equal(quiet.rest(5),0,'nothing is heard after the end');
  const long=player('D5 E5');for(let i=0;i<24;i++){long.bow('C5',.5,{gap:49.5});if(i<23)assert.equal(long.state.over,null,'try '+(i+1));}long.rest(10);assert.equal(long.state.over,'time');assert.equal(long.state.tries[0].length,24);
});
test('a note can be left out, and while the app plays nothing is judged',()=>{
  const p=player('D5 E5 F#5');p.bow('C5',.5);finder.skip(p.state);assert.equal(p.at,1);assert.equal(p.says().text,'先跳过');finder.deafen(p.state,true);p.bow('A4',.8);p.bow('E5',.8);assert.equal(p.at,1);assert.equal(p.tries(),'other  ');finder.deafen(p.state,false);p.bow('E5',.2,{gap:.4});assert.equal(p.at,1,'the last of its sound');p.bow('E5',.5);assert.equal(p.at,2);
  finder.skip(p.state);assert.equal(p.state.over,'done');finder.skip(p.state);assert.equal(p.at,3);assert.deepEqual(plain(p.state.done),['skipped','found','skipped']);
});

/* ---- With sound ---- */
const RATE=48000;
function string(parts){ // [name or '', seconds, cents]
  const data=new Float32Array(Math.round((parts.reduce((s,p)=>s+p[1],0)+.3)*RATE)),power=[1,.7,.5,.45,.3,.25,.2,.15];let from=0,phase=0,seed=7;
  for(const [name,seconds,cents=0] of parts){const n=Math.round(seconds*RATE),step=name?2*Math.PI*hz(name)*2**(cents/1200)/RATE:0;for(let i=0;name&&i<n;i++){phase+=step*(1+.006*Math.sin(2*Math.PI*5.5*i/RATE));let v=0;for(let k=0;k<8;k++)v+=power[k]*Math.sin((k+1)*phase+k);data[from+i]=.08*v*Math.min(1,i/(.04*RATE),(n-i)/(.03*RATE));}from+=n;}
  for(let i=0;i<data.length;i++){seed=seed*16807%2147483647;data[i]+=.0005*(seed/1073741823.5-1);}return data;
}
function listenTo(notes,data){
  const state=finder.create({notes:list(notes)}),seen=[];
  for(let at=4096;at<=data.length&&!state.over;at+=1920){const part=data.subarray(at-4096,at);if(finder.hear(state,{...pitch.estimatePitch(part,RATE),levels:pitch.levels(part),audioTime:at/RATE,analysisWindowMs:4096/RATE*1000}))seen.push(finder.verdict(state,view()).text);}
  return {state,seen};
}
test('a whole tune as it sounds, with vibrato and a short breath between the notes, is found at the first try',()=>{
  const {state,seen}=listenTo(TUNE,string(TUNE.split(' ').flatMap(name=>[[name,.45],['',.09]])));assert.equal(state.over,'done');assert.equal(state.tries.flat().length,0);assert.equal(seen.length,14);assert.ok(seen.every(text=>text==='对了'));
  const low=listenTo('G3 B3 D4 G3',string(['G3','B3','D4','G3'].flatMap(name=>[[name,.5],['',.1]])));assert.equal(low.state.over,'done','the lowest string');
});
test('mistakes as they sound: flat, sharp, another note, then right',()=>{
  const {state,seen}=listenTo('F#5 D5 C#5',string([['F#5',.6,-60],['',.2],['F#5',.5],['',.1],['E5',.6],['',.2],['D5',.5],['',.1],['C#5',.6,55],['',.2],['C#5',.5]]));
  assert.equal(state.over,'done');assert.deepEqual(plain(state.tries.map(t=>t.map(v=>v.state))),[['low'],['other'],['high']]);assert.deepEqual(seen,['低了一点','对了','听到的是 E5','对了','高了一点','对了']);
});
test('pitch.js tells how loud the pieces of a reading are, oldest first',()=>{
  const data=Float32Array.from({length:4096},(_,i)=>i<2048?.1*Math.sin(i*.06):i<3072?0:.02*Math.sin(i*.06)),levels=plain(pitch.levels(data));assert.equal(levels.length,8);assert.ok(levels.slice(0,4).every(v=>Math.abs(v-.0707)<.004)&&levels[4]===0&&levels[5]===0&&levels.slice(6).every(v=>Math.abs(v-.01414)<.001),levels.join());assert.ok(plain(pitch.levels(new Float32Array(4096))).every(v=>v===0));
  assert.match(read('pitch.js'),/levels:levels\(/);
});

/* ---- What it leaves ---- */
const played=()=>{const p=player(TUNE);p.bow('A4');p.bow('A4');p.bow('D5');p.bow('E5');p.bow('E5');p.bow('F#5',.5,{cents:-60});p.bow('F#5',.5,{cents:-55});p.bow('G#5');p.bow('F#5');p.bow('F#5');p.bow('E5');return p;};
test('notes that took three tries are trouble, a second try is not, and the practice log gets one mark for each bar',()=>{
  const p=played();finder.skip(p.state);finder.stop(p.state);assert.equal(p.state.over,'stopped');const states=plain(finder.states(p.state));
  assert.deepEqual([states[0],states[2],states[4],states[7],states[8]],['ok','ok','low','unclear',undefined]);assert.deepEqual(plain(finder.trouble(p.state).map(n=>[n.number,n.tries,n.state,n.skipped])),[[5,4,'low',false],[8,0,'unclear',true]]);
  const marks=plain(finder.marks(p.state));assert.deepEqual(Object.keys(marks),['1','2'],'bar 3 was not reached');assert.equal(marks[1],plain(log.write([])));assert.match(JSON.stringify(marks[2]),/F#5/);assert.ok(finder.heard(p.state));assert.equal(finder.heard(finder.create({notes:list('A4')})),false);
  assert.equal(finder.card(p.state,4,'zh'),'4 次');assert.equal(finder.card(p.state,0,'zh'),'1 次');assert.equal(finder.card(p.state,7,'zh'),'跳过');assert.equal(finder.card(p.state,9,'zh'),'');
});
test('the practice log reads these marks as it does those of a play-along',()=>{
  const store=new Map(),storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
  const diary=log.create({storage,now:()=>'2026-12-27T10:00:00.000Z'}),p=played(),entry={song:'S001',meter:'4/4',semitone:0,tune:'t'};finder.stop(p.state);
  assert.equal(diary.record(entry,finder.marks(p.state)),true);const bars=plain(diary.bars(entry));assert.deepEqual(Object.keys(bars),['1','2']);assert.deepEqual(bars[1],['']);assert.match(bars[2][0],/F#5/);assert.deepEqual(plain(log.create({storage}).state()),plain(diary.state()),'still there after the app was closed');
});

/* ---- Words and parts ---- */
test('every word exists in four languages, and what is said right away is in two parts',()=>{
  const keys=o=>Object.keys(o).sort().join();
  for(const lang of LANGS){
    const c=finder.copy(lang);assert.equal(keys(c),keys(finder.copy('zh')),lang);
    for(const [key,value] of Object.entries(c)){const text=typeof value==='function'?value(12,3,4):value;assert.ok(text.length>1,key);assert.doesNotMatch(text,/undefined|NaN/);if(lang==='en'||lang==='de')assert.doesNotMatch(text,/[\u3000-\u9fff]/,key);}
    for(const text of [c.ok,c.same,c.skip,c.before('A4'),c.low,c.high,c.open(true),c.open(false),c.other('G5',true),c.other('G5',false),c.blur]){const parts=text.split('|');assert.equal(parts.length,2,text);assert.ok(parts[0].length<=(['zh','ja'].includes(lang)?12:22),parts[0]);assert.ok(parts[1].length<=(['zh','ja'].includes(lang)?20:54),parts[1]);assert.doesNotMatch(parts[0]+'\n'+parts[1],/[。.]$/m);}
    assert.notEqual(c.open(true),c.open(false));assert.notEqual(c.other('G5',true),c.other('G5',false));
  }
  assert.equal(finder.copy('xx'),finder.copy('en'));assert.equal(new Set(LANGS.map(l=>finder.copy(l).title)).size,4);assert.equal(finder.copy('zh').title,'慢慢认');
});
test('above the staff: what was heard, what to do and which note is next, read out as whole sentences',()=>{
  const p=player('F#5 A4');p.bow('F#5',.6,{cents:-60});const parts=plain(finder.parts(p.state,view()));
  assert.equal(parts.says,'<strong class="is-low">▼ 低了一点</strong> <span>手指往琴马方向挪一点</span>');assert.equal(parts.note,'第 1 个音：F♯5，<span>E 弦 1 指</span>');assert.equal(parts.count,'找到 0 个音，还剩 2 个');assert.equal(parts.name,'F♯5');assert.equal(parts.number,'1/2');assert.equal(parts.short,'E 弦 1 指');
  assert.match(parts.tools,/^<button type="button" class="button secondary small" data-action="find-hear" aria-label="听一听这个音">听一听<\/button><button type="button" class="button secondary small" data-action="find-skip" aria-label="跳过这个音">跳过<\/button>$/);
  assert.equal(finder.says(p.state,view()),'低了一点。手指往琴马方向挪一点。第 1 个音：F♯5，E 弦 1 指。');assert.equal(finder.says(p.state,view('en')),'A little flat. Move the finger slightly towards the bridge. Note 1: F♯5, finger 1 on the E string.');
  p.bow('F#5',.6,{cents:60});assert.match(finder.parts(p.state,view()).tools,/button primary small" data-action="find-hear"/,'after two tries the button to listen stands out');assert.doesNotMatch(finder.parts(p.state,view('zh',{sound:false})).tools,/find-hear/,'without sound there is nothing to listen to');
  p.bow('F#5');p.bow('A4',.6,{cents:-60});assert.equal(p.says().more,'空弦先调音，按弦的话手指往琴马方向挪一点','A4 is an open string or a fourth finger');
  for(const lang of LANGS)for(const make of [q=>q,q=>{q.bow('F#5');return q;},q=>{q.bow('F#5',.6,{cents:-60});return q;},q=>{q.bow('G#5');return q;},q=>{q.bow('',3,{level:.05});return q;},q=>{finder.skip(q.state);return q;}]){
    const q=make(player('F#5 F#5 A4')),all=Object.values(finder.parts(q.state,view(lang))).join('\n')+finder.says(q.state,view(lang))+finder.panel(q.state,view(lang));assert.doesNotMatch(all,/undefined|NaN|\[object|F#|\||@/,lang);assert.doesNotMatch(finder.says(q.state,view(lang)),/[.。]{2}/);
  }
});
test('at the end: how it went, which notes took several tries, and what to do next',()=>{
  const p=played();p.bow('D5');p.bow('D5');finder.skip(p.state);p.bow('C#5');p.bow('B4');p.bow('B4');p.bow('A4');assert.equal(p.state.over,'done');
  const end=finder.outcome(p.state,view()),html=finder.report(p.state,view('zh',{selected:4}));assert.deepEqual(plain(end),{done:true,title:'找到 13 个音，跳过 1 个',text:'试得最多的是第 5 个音 F♯5，4 次，记进难点本。跳过的音在谱面上标着问号。'});
  assert.match(html,/<button type="button" class="find-row" data-action="find-note" data-id="4" aria-pressed="true"><span>第 5 个音：F♯5，E 弦 1 指<\/span><span class="note-review-state is-low">▼ 偏低 · 4 次<\/span>/);assert.match(html,/data-id="9" aria-pressed="false"><span>第 10 个音：C♯5，A 弦 2 指<\/span><span class="note-review-state is-unclear">\? 跳过</);
  assert.deepEqual([...html.matchAll(/data-action="([\w-]+)"/g)].map(m=>m[1]),['find-note','find-note','find-again','mic-practice','review-clear']);assert.match(html,/class="button primary small" data-action="find-again">再来一遍</);
  const clean=player('A4 B4');clean.bow('A4');clean.bow('B4');assert.deepEqual(plain(finder.outcome(clean.state,view())),{done:true,title:'2 个音都找到了',text:'每个音都是一次就拉准。接下来点“跟奏练习”，合上拍子。'});assert.match(finder.report(clean.state,view()),/class="button primary small" data-action="mic-practice">跟奏练习</,'the beat comes next');
  const second=player('A4 B4');second.bow('G4');second.bow('A4');second.bow('B4');assert.match(finder.outcome(second.state,view()).text,/^没有哪个音要试三次以上。/);
  const later=player(list(TUNE).slice(8));for(const name of TUNE.split(' ').slice(8))later.bow(name);assert.equal(finder.outcome(later.state,view()).title,'从第 3 小节起，6 个音都找到了');
});
test('stopped, silent, too long or out of sight: each has its words, and the way to go on',()=>{
  const half=()=>{const p=player(TUNE);for(const name of ['A4','A4','E5','E5','F#5'])p.bow(name);return p;},end=(p,why,lang='zh')=>{finder.stop(p.state,why);return plain(finder.outcome(p.state,view(lang)));};
  assert.deepEqual(end(half(),'stopped'),{done:false,title:'找到 5 个音，停在第 2 小节',text:'再点“慢慢认”，从第 2 小节接着找。'});assert.deepEqual(end(half(),'hidden'),{done:false,title:'离开应用时已自动停下',text:'麦克风已经关闭。再点“慢慢认”，从第 2 小节接着找。'});
  assert.equal(end(half(),'quiet').title,'一分半钟没有听到琴声，先停下了');assert.equal(end(half(),'time').title,'找了 20 分钟，先歇一歇');assert.deepEqual(end(player(TUNE),'stopped'),{done:false,title:'没有听到琴声',text:'离麦克风近一点，再点“慢慢认”。'});assert.match(end(player(TUNE),'quiet').text,/^麦克风已经关闭。离麦克风近一点/);
  const p=half();finder.stop(p.state);const html=finder.report(p.state,view());assert.deepEqual([...html.matchAll(/data-action="([\w-]+)"/g)].map(m=>m[1]),['find-notes','find-again','review-clear']);assert.match(html,/>接着找<.*>从头找<.*>清除标记</);assert.doesNotMatch(finder.report(end&&player(TUNE).state,view()),/find-again/,'from the first note there is only one way to start');
  const wrong=player(TUNE);wrong.bow('B4');finder.stop(wrong.state);assert.deepEqual(plain(finder.outcome(wrong.state,view())),{done:false,title:'还没有找到音',text:'先点“示范聆听”听一遍，再来找。'});
  for(const lang of LANGS)for(const why of ['stopped','hidden','quiet','time'])for(const make of [half,()=>player(TUNE),played]){const all=finder.report((end(make(),why,lang),(q=>{finder.stop(q.state,why);return q.state;})(make())),view(lang));assert.doesNotMatch(all,/undefined|NaN|\[object|F#|\||@/,lang+why);if(lang==='en'||lang==='de')assert.doesNotMatch(all.replaceAll('跟奏练习',''),/[\u3000-\u9fff]/);}
});
test('at most five notes are listed, and the rest is marked on the staff',()=>{
  const p=player(TUNE);while(!p.state.over)finder.skip(p.state);const html=finder.report(p.state,view());assert.equal(html.match(/find-row"/g).length,5);assert.match(html,/还有 9 个，看谱面上的标记。/);assert.doesNotMatch(html,/review-clear/,'nothing was heard');assert.equal(finder.outcome(p.state,view()).title,'找到 0 个音，跳过 14 个');
});
test('names from a tune cannot become HTML',()=>{
  const p=player('A4 B4'),evil={...view(),describe:()=>({name:'<img src=x>',place:{string:'<b>',finger:1},heard:'<i>'})};p.bow('G5');const all=Object.values(finder.parts(p.state,evil)).join('')+finder.panel(p.state,evil)+finder.report((finder.stop(p.state),p.state),evil);assert.doesNotMatch(all,/<img|<b>|<i>/);
});
test('on the stand the note takes the place of the bars, and the verdict that of the beat',()=>{
  const p=player('F#5 A4');p.bow('F#5',.6,{cents:-60});const about={lang:'zh',on:true,says:null,passage:'第 1–2 小节',whole:'',from:0,chip:'',speed:'x',only:0,done:false,wait:5,turn:'',hint:false},parts=find=>stand.parts({...about,find:{...finder.parts(p.state,view()),...find}}),on=parts({sound:true});
  assert.equal(on.where,'<strong>F♯5</strong> <small>1/2</small>');assert.equal(on.speed,'E 弦 1 指');assert.equal(on.chip,'<span class="stand-find"><strong class="is-low">▼ 低了一点</strong> <span>手指往琴马方向挪一点</span></span>');assert.equal(on.tools,'');assert.equal(on.says,'');
  assert.deepEqual([...on.actions.matchAll(/data-action="([\w-]+)"/g)].map(m=>m[1]),['find-hear','find-skip','stop']);assert.match(on.actions,/class="button primary" data-action="stop"/);assert.doesNotMatch(parts({sound:false}).actions,/find-hear/);
});

/* ---- Practice page ---- */
const source=read('client.js'),from=source.indexOf('  const practicePositionKey='),until=source.indexOf('  function recordingPhrase()',from),acts=source.slice(source.indexOf("    'review-clear'(){"),source.indexOf("    async 'log-open'(el)"));
const code=source.slice(from,until)+'\nconst actions={'+acts+'};\nglobalThis.practice={startPractice,finishPractice,openStand,closeStand,actions,found:currentFound,key:practicePositionKey,sounding:()=>Boolean(sounding)};';
function page({melody='A4:1 A4:1 E5:1 E5:1 F#5:1 F#5:1 E5:2 D5:1 D5:1 C#5:1 C#5:1 B4:1 B4:1 A4:2',from=1,to=0,volume=.75}={}){
  let now=1000,id=0,tuner=null,at=0,stopped=0;const controls=new Map(),timeouts=new Map(),counts=[],demos=[],sessions=[],notices=[],marks=[],places=[];
  const score=model.createScore(melody,{numerator:4,denominator:4});score.barCount=Math.ceil(score.totalTicks/score.ticksPerBar);
  const cards=score.events.map((n,i)=>{const on=new Set();return {dataset:{note:String(i),id:String(i),pick:String(i)},on,classList:{toggle:(name,value)=>value?on.add(name):on.delete(name)},setAttribute(){}};}),plainPart=()=>({hidden:true,style:{},textContent:'',innerHTML:'',children:[],focus(){},scrollIntoView(){},contains:()=>false,querySelector:()=>null});
  const context={E:String,SVScoreModel:model,SVNoteReview:review,SVPracticeLog:log,SVBarDrill:box.SVBarDrill,SVDailyPlan:box.SVDailyPlan,SVReplay:box.SVReplay,SVNoteTiming:box.SVNoteTiming,SVStandMode:stand,SVNoteFinder:finder,workspace:box.SVWorkspaces.create({storage:null}),run:null,runId:0,loopRequest:0,loopsPlaying:false,tuner:false,metro:false,chord:null,audioPending:0,page:'practice',
    prefs:{song:'X',bpm:60,meter:'4/4',from,to,semitone:0,repeat:false,countIn:true,speedUp:true,hearFirst:'every',standWait:5,standTurn:'landscape',preset:'Acoustic',demoVoice:'violin-sample',a4:440,lang:'zh',barFocus:null,effects:{volume}},
    performance:{now:()=>now},document:{hidden:false,fullscreenElement:null,activeElement:null,querySelectorAll:sel=>sel==='[data-note]'?cards:[],body:{},documentElement:{toggleAttribute(){}}},history:{state:null,length:1,pushState(){},back(){}},innerWidth:390,innerHeight:844,screen:{},navigator:{},
    $:key=>{if(!controls.has(key))controls.set(key,plainPart());return controls.get(key);},seconds:String,song:()=>({id:'X',melody}),isPracticePage:()=>context.page==='practice',
    rangeModel:()=>{const range=model.selectBars(score,context.prefs.from,context.prefs.to);return {score,range,plan:model.plan(range,context.prefs.bpm)};},
    action:async value=>{sessions.push(value);return true;},notify:message=>notices.push(message),persist(){},render(){},icons(){},userError:e=>e.message,capture:null,capturePending:false,saving:false,T:x=>x,queueMicrotask,maybeBeginnerGuide(){},
    engine:{stop(){stopped++;},recordTake:()=>({mark(){},finish:()=>({})}),setPreset(){},setEffects(){},play:async(plan,on)=>{demos.push({plan:plain(plan),on});return {started:true};},stopTuner(){tuner=null;},startTuner:async fn=>{tuner=fn;return {};},countIn:async()=>{counts.push(1);return {started:true};}},
    SVPitch:pitch,practiceLog:{record:(entry,bars)=>marks.push(plain(bars)),bars:()=>({})},practicePickup:()=>0,title:s=>s.id,shownPitch:x=>x,finger:()=>fingering.finder(score.events.map(n=>n.pitch)),scoreSVG:()=>'<svg>',noteCards:()=>'',scrollY:0,
    setInterval:()=>++id,clearInterval(){},setTimeout:(fn,ms)=>{timeouts.set(++id,{fn,ms});return id;},clearTimeout:key=>timeouts.delete(key)};
  context.window={scrollTo(){}};context.recordingSessionBusy=()=>false;vm.createContext(context);vm.runInContext(code,context);const settle=()=>new Promise(r=>setImmediate(r)),save=context.workspace.savePosition;context.workspace.savePosition=(key,seconds,total)=>{places.push(Math.round(seconds*100)/100);return save(key,seconds,total);};
  // One stroke of the bow and a rest after it, as the app's own microphone hands them over.
  const reading=(frequency,level)=>{at+=.04;now+=40;tuner?.(frequency,{audioTime:at,frequency,valid:frequency>0,confidence:frequency?.97:0,level,levels:Array(8).fill(level),gate:GATE,analysisWindowMs:85});};
  return {context,counts,demos,sessions,notices,marks,places,timeouts,cards,settle,api:context.practice,listening:()=>Boolean(tuner),stops:()=>stopped,live:()=>controls.get('#practice-live').textContent,line:()=>controls.get('#find-line'),panel:()=>controls.get('#note-review')?.innerHTML||'',part:name=>controls.get(`.score-panel [data-find="${name}"]`)?.innerHTML,
    async bow(name,seconds=.5,cents=0){for(let t=0;t<seconds;t+=.04)reading(hz(name)*2**(cents/1200),.1);for(let t=0;t<.2;t+=.04)reading(0,.0003);await settle();},async rest(seconds){for(let t=0;t<seconds;t+=.04)reading(0,.0003);await settle();}};
}
const TONES=TUNE.split(' ');
test('there is no count and no clock: the microphone opens and the first note is waited for',async()=>{
  const h=page();await h.api.startPractice('find');assert.equal(h.listening(),true);assert.equal(h.counts.length,0);assert.equal(h.timeouts.size,0);assert.equal(h.line().hidden,false);assert.equal(h.live(),'等你拉。第 1 个音：A4，A 弦空弦。');assert.match(h.part('says'),/等你拉/);assert.match(h.panel(),/找到 0 个音，还剩 14 个/);
  await h.bow('A4');assert.equal(h.live(),'对了。下一个音一样，停一下再拉。第 2 个音：A4，A 弦空弦。');assert.ok(h.cards[0].on.has('is-ok'));assert.ok(!h.cards[1].on.has('is-ok'));await h.bow('A4');await h.bow('E5',.6,-60);assert.match(h.part('says'),/is-low/);assert.equal(h.part('count'),'找到 2 个音，还剩 12 个');await h.api.finishPractice();
});
test('to the end: the time is saved without a score, trouble goes into the practice log, and the marks stay',async()=>{
  const h=page();await h.api.startPractice('find');for(const [k,name] of TONES.entries()){if(k===4){await h.bow(name,.5,-60);await h.bow(name,.5,60);}await h.bow(name);}
  assert.equal(h.context.run,null);assert.equal(h.listening(),false,'the microphone is off');assert.equal(h.line().hidden,true);assert.equal(h.sessions.length,1);const [saved]=h.sessions;assert.equal(saved.score,null);assert.equal(saved.scoringVersion,'note-finding-v1');assert.equal(saved.inputRoute,'microphone');assert.ok(saved.duration>7&&saved.duration<14,String(saved.duration));assert.equal(saved.metrics.pitchCoverage,null);
  assert.equal(h.marks.length,1);assert.deepEqual(Object.keys(h.marks[0]),['1','2','3','4']);assert.match(JSON.stringify(h.marks[0][2]),/F#5/);assert.match(h.panel(),/14 个音都找到了/);assert.match(h.panel(),/第 5 个音：F♯5，E 弦 1 指/);assert.equal(h.api.found().selected,4);assert.deepEqual(h.places,[16]);assert.equal(h.notices.length,0);
  // A play-along that follows begins anew.
  await h.api.startPractice('microphone');assert.equal(h.api.found(),null);await h.api.finishPractice();
});
test('stopped on the way, the next time goes on from that bar, or from the start if the player wants',async()=>{
  const h=page();await h.api.startPractice('find');for(const name of TONES.slice(0,9))await h.bow(name);await h.api.finishPractice();assert.deepEqual(h.places,[10],'note 10, on the third beat of bar 3');assert.match(h.panel(),/找到 9 个音，停在第 3 小节/);assert.match(h.panel(),/data-action="find-notes">接着找/);
  await h.api.actions['find-notes']();assert.equal(h.live(),'等你拉。第 8 个音：D5，A 弦 3 指。');for(const name of TONES.slice(7))await h.bow(name);assert.match(h.panel(),/从第 3 小节起，7 个音都找到了/);
  await h.api.actions['find-notes']();assert.match(h.live(),/第 1 个音/,'after the end it begins again');await h.bow('A4');await h.api.finishPractice();
  await h.api.actions['find-again']();assert.match(h.live(),/第 1 个音/);await h.api.finishPractice();assert.equal(h.sessions.length,3,'stopped at once, there is nothing to save');assert.equal(h.api.found(),null);
});
test('the note can be listened to, and what the app plays is not taken for the player',async()=>{
  const h=page();await h.api.startPractice('find');const before=h.stops();await h.api.actions['find-hear']();assert.equal(h.demos.length,1);assert.deepEqual(h.demos[0].plan.map(n=>[n.i,Math.round(n.freq),n.start]),[[0,440,0]]);assert.ok(h.api.sounding());await h.bow('A4');assert.match(h.live(),/^等你拉/,'deaf meanwhile');
  h.demos[0].on.onEnd({});assert.equal(h.api.sounding(),false);assert.equal(h.stops(),before+1,'and its echo is cut off');await h.rest(.4);await h.bow('A4');assert.match(h.live(),/^对了/);
  await h.api.actions['find-hear']();h.api.actions['find-skip']();assert.equal(h.api.sounding(),false,'skipped while it sounds');assert.match(h.live(),/^先跳过。下一个。第 3 个音/);await h.rest(.4);await h.bow('E5');assert.match(h.live(),/第 4 个音/);await h.api.finishPractice();
});
test('afterwards a note can be tapped: it is marked and sounds, unless the sound is off',async()=>{
  const h=page();await h.api.startPractice('find');for(const name of TONES)await h.bow(name);const demos=h.demos.length;await h.api.actions['find-note']({dataset:{id:'8'}});assert.equal(h.api.found().selected,8);assert.equal(h.demos.length,demos+1);assert.equal(Math.round(h.demos.at(-1).plan[0].freq),587);h.api.actions['review-clear']();assert.equal(h.api.found(),null);assert.equal(h.panel(),'');
  const silent=page({volume:0});await silent.api.startPractice('find');assert.doesNotMatch(silent.part('tools'),/find-hear/);for(const name of TONES)await silent.bow(name);await silent.api.actions['find-note']({dataset:{id:'8'}});assert.equal(silent.demos.length,0);assert.equal(silent.api.found().selected,8);
});
test('only the chosen bars are looked through, and another passage or key does not show old marks',async()=>{
  const h=page({from:2,to:2});await h.api.startPractice('find');assert.equal(h.live(),'等你拉。第 1 个音：F♯5，E 弦 1 指。');for(const name of ['F#5','F#5','E5'])await h.bow(name);assert.match(h.panel(),/3 个音都找到了/);assert.ok(h.api.found());h.context.prefs.semitone=2;assert.equal(h.api.found(),null);h.context.prefs.semitone=0;assert.ok(h.api.found());h.context.prefs.to=3;assert.equal(h.api.found(),null);h.context.prefs.to=2;h.context.prefs.bpm=45;assert.ok(h.api.found(),'the speed does not matter: there was no beat');
});
test('on the stand it starts at once, without the seconds to pick up the violin',async()=>{
  const h=page();await h.api.openStand();await h.api.startPractice('find');assert.equal(h.timeouts.size,0);assert.equal(h.counts.length,0);assert.equal(h.live(),'等你拉。第 1 个音：A4，A 弦空弦。');await h.bow('A4');assert.match(h.live(),/^对了/);await h.api.finishPractice();
});
test('leaving the app ends it, and the microphone does not stay open unseen',()=>{
  assert.match(source,/visibilitychange',\(\)=>\{if\(!document\.hidden\|\|!run\?\.find\)return;SVNoteFinder\.stop\(run\.find,'hidden'\);finishPractice\(\)/);
});

/* ---- Page, styles, files ---- */
test('the button is beside the others, the line above the staff takes the place of the bars, and a phone has room for them',()=>{
  assert.match(source,/button\(SVNoteFinder\.copy\(prefs\.lang\)\.title,'find-notes','footprints','secondary'\)\}\$\{button\('跟奏练习','mic-practice'/);assert.match(source,/<div class="find-line" id="find-line" data-i18n-ignore hidden>\$\{SVNoteFinder\.LINE\}<\/div><div class="row between score-range">/);assert.match(source,/audibleActions=new Set\(\[[^\]]*'find-notes','find-again','find-hear','find-note'/);assert.match(source,/row\.scoringVersion==='note-finding-v1'\?'慢慢认'/);
  const css=read('style.css'),small=read('interface-v25.css'),rule=(sheet,sel)=>sheet.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*\\{([^}]*)\\}'))?.[1]||'';
  assert.match(rule(css,'.find-line[hidden],.find-line:not([hidden])+.score-range'),/display:none/);assert.match(rule(css,'.find-tools .button,.find-row'),/min-height:44px/);assert.match(rule(css,'.find-says'),/min-height:48px/,'the staff does not jump');assert.match(small,/\.transport-main:lang\(zh\) \{ display:grid; grid-template-columns:repeat\(3,minmax\(0,1fr\)\); \}/);
  assert.doesNotMatch(css,/\.stand-(?:exit|actions \.secondary[^{]*) span \{\s*display:none/,'an icon alone still has its name');
  assert.ok(read('i18n.js').includes(LANGS.map(lang=>finder.copy(lang).title).join('|')),'the same name in the records');
});
test('the module is loaded by the page and kept for use without a network',()=>{
  const html=read('index.html'),worker=read('sw.js');assert.match(html,/<script[^>]*src="[^"]*note-finder\.js\?v=/);assert.match(worker,/note-finder\.js/);assert.ok(html.indexOf('note-finder.js')<html.indexOf('client.js?'),'before the page that uses it');
});
