// V29.27: practising with the phone on a music stand. The staff fills the screen, with the beat, one large button and a few seconds to pick up the violin.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=file=>fs.readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');
const box={};box.globalThis=box;box.window=box;vm.createContext(box);for(const file of ['score-model.js','fingering.js','score-staff.js','note-review.js','practice-log.js','bar-drill.js','daily-plan.js','replay.js','note-timing.js','workspace-state.js','note-finder.js','stand-mode.js','seed.js','i18n.js'])vm.runInContext(read(file),box);
const {SVScoreModel:model,SVScoreStaff:staff,SVFingering:fingering,SVNoteReview:review,SVBarDrill:drill,SVNoteTiming:timing,SVStandMode:stand}=box,songs=box.SV_SEED.songs;
const LANGS=['zh','en','ja','de'],plain=value=>JSON.parse(JSON.stringify(value)),near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} ≠ ${b}`);
const tuneScore=song=>{const [numerator,denominator]=song.practice.meter.split('/').map(Number);return model.createScore(song,{numerator,denominator,pickup:song.practice.pickup});};
const fingers=(score,mode,lang='zh')=>fingering.view(fingering.finder(score.events.map(n=>n.pitch)),mode,lang);

/* ---- The staff ---- */
test('two bars stand in a row on a phone held upright, three on one that lies on its side, four where there is room',()=>{
  for(const [w,h,n] of [[390,844,2],[320,568,2],[430,932,2],[844,390,3],[568,320,3],[932,430,3],[744,1133,3],[820,1180,3],[1180,820,4],[1440,900,4]])assert.equal(stand.inRow(w,h),n,w+'×'+h);
  assert.deepEqual([[390,844],[844,390],[599,900],[600,900],[1440,900]].map(size=>stand.phone(...size)),[true,true,true,false,false]);
});
test('in all 68 tunes no bar is lost, no row holds more than fits, and the practice page is drawn as before',()=>{
  for(const song of songs){
    const score=tuneScore(song),marks={0:'low',1:'ok'},same=staff.svg(score,{fingers:fingers(score,'all'),marks});assert.equal(staff.svg(score,{fingers:fingers(score,'all'),marks,inRow:0}),same,song.id);
    const bars=staff.layout(score).flat().map(b=>b.number??b.bar);
    for(const inRow of [2,3,4]){
      const rows=staff.layout(score,{inRow});assert.deepEqual(plain(rows.flat().map(b=>b.number??b.bar)),plain(bars),song.id);assert.ok(rows.every(row=>row.length>0&&row.length<=inRow),song.id);
      const svg=staff.svg(score,{fingers:fingers(score,'all'),marks,inRow}),count=text=>text.match(/data-note="\d+"/g).length;assert.equal(count(svg),count(same),song.id);
    }
  }
});
test('in all 68 tunes everything is inside the picture, a finger is above its note, and nothing touches',()=>{
  const wide=text=>[...text].reduce((n,c)=>n+(c>'\u2e80'?18:/[A-Z]/.test(c)?12:/[a-z]/.test(c)?8.7:6),0);
  for(const song of songs)for(const inRow of [2,3]){
    const score=tuneScore(song),rows=staff.layout(score,{inRow});
    for(const lang of LANGS){
      const svg=staff.svg(score,{fingers:fingers(score,'all',lang),marks:{0:'low'},inRow}),[left,,width]=svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number),parts=svg.split('<g transform="translate(0 ').slice(1);assert.equal(parts.length,rows.length);
      rows.forEach((row,r)=>{
        const at=`${song.id}, ${inRow} in a row, row ${r+1}, ${lang}`,notes=row.flatMap(b=>b.symbols).filter(s=>!s.rest&&!s.tieIn),marked=[...parts[r].matchAll(/class="staff-finger[^"]*"[^>]* x="([\d.]+)" y="(-?[\d.]+)"/g)].map(m=>({x:+m[1],y:+m[2]}));
        if(marked.length){assert.equal(marked.length,notes.length,at);marked.forEach((d,i)=>assert.ok(d.y<=notes[i].y-11&&(!i||d.x-marked[i-1].x>=17),at));}
        for(const m of parts[r].matchAll(/<ellipse cx="([\d.]+)"/g))assert.ok(+m[1]>left+20&&+m[1]<left+width-8,at+': a note at the edge');
        const names=[...parts[r].matchAll(/<text(?: class="again")? x="([\d.]+)" y="[\d.]+">([A-Z][^<]*)</g)].map(m=>({x:+m[1],w:wide(m[2])}));names.forEach((t,i)=>assert.ok(!i||t.x>=names[i-1].x+names[i-1].w,at+': names touch'));assert.ok(!names.length||names.at(-1).x+names.at(-1).w<=left+width+1,at+': a name is cut off');
      });
    }
  }
});
test('on a phone notes and fingers are nearly twice as big as on the practice page, held upright still nearly half as big again',()=>{
  // On a phone the staff of the practice page is wider than the screen, as wide as its CSS says; on the stand it is as wide as the screen between the margins.
  const score=tuneScore(songs.find(s=>s.id==='S003')),size=(inRow,width)=>width/Number(staff.svg(score,{inRow}).match(/viewBox="([^"]+)"/)[1].split(' ')[2]),page=Number(read('style.css').match(/\.score-svg \{min-width:(\d+)px;\}/)[1])/920;
  assert.ok(size(3,844-28)>=2*page,`${size(3,816)} : ${page}`);assert.ok(size(3,844-94)>=1.85*page,'with a notch, both sides are kept free: '+size(3,750)/page);assert.ok(size(2,390-28)>=1.45*page,`${size(2,362)} : ${page}`);
});

test('on a low screen the row being played and the notes of the next one are both to be seen, in all 68 tunes',()=>{
  const css=read('style.css'),line=Number(css.match(/--stand-line:(\d+)px/)[1]),low=Number(css.match(/max-height:349px\) \{\s*html\[data-stand\] \.score-panel \{\s*--stand-line:(\d+)px/)[1]),most=css.match(/\n  max-width:calc\(\(100dvh - 2\*var\(--stand-line\) - 12px - env\(safe-area-inset-top\) - env\(safe-area-inset-bottom\)\)\*var\(--two-rows,9\)\);\n/);assert.ok(most);
  // Width between the margins, height, what the phone keeps free at the bottom; and how much smaller than the width allows a staff may become for it.
  const screens=[[750,390,21,.15],[750,342,21,.26],[712,327,21,.27],[772,360,0,.2],[639,375,0,0],[540,320,0,0]];let whole=0;
  for(const song of songs){
    const score=tuneScore(song),draw=options=>staff.svg(score,{fingers:fingers(score,'all'),bars:{label:()=>''},inRow:3,...options}),svg=draw(),rows=svg.split('<g transform="translate(0 ').slice(1).map(part=>({at:parseFloat(part),from:Math.min(...[...part.matchAll(/class="bar-pick"[^>]*? y="(-?[\d.]+)"/g)].map(m=>+m[1])),to:Math.max(48,...[...part.matchAll(/<ellipse cx="[\d.]+" cy="(-?[\d.]+)"/g)].map(m=>+m[1]+6))}));
    const two=Number(svg.match(/--two-rows:([\d.]+)/)?.[1]);if(rows.length<2){assert.ok(!two,song.id);continue;}
    const width=Number(svg.match(/viewBox="([^"]+)"/)[1].split(' ')[2]),need=Math.max(...rows.slice(1).map((row,i)=>row.at+row.to-rows[i].at-rows[i].from));assert.ok(width/two>=need-.1,`${song.id}: ${width/two} < ${need}`);
    for(const [wide,high,free,least] of screens){
      const room=high-2*(high<350?low:line)-free,scale=Math.min(wide,(room-12)*two)/width;assert.ok(6+need*scale<=room-1,`${song.id} at ${high}`);assert.ok(scale>=wide/width*(1-least)-.001,`${song.id} at ${high}: ${scale} of ${wide/width}`);if(scale===wide/width)whole++;
    }
    // The size stays the same when the results are marked and when a passage is chosen, and the practice page knows nothing of it.
    assert.equal(draw({marks:{0:'low'},beats:{0:'late'}}).match(/--two-rows:[\d.]+/)[0],svg.match(/--two-rows:[\d.]+/)[0],song.id);assert.doesNotMatch(draw({inRow:0}),/--two-rows/);
  }
  assert.ok(whole>=180,'mostly the staff is as wide as the screen: '+whole);
});

/* ---- Words and parts ---- */
const view={lang:'zh',on:false,says:null,passage:'第 1–16 小节',whole:'',from:0,chip:'',speed:'<strong>60</strong> BPM',only:0,done:false,wait:5,turn:'',hint:false};
const actions=parts=>[...parts.actions.matchAll(/data-action="([\w-]+)"/g)].map(m=>m[1]).join(' '),main=parts=>parts.actions.match(/class="button primary"[^>]*data-action="([\w-]+)"/)?.[1];
test('every word exists in four languages',()=>{
  const keys=o=>Object.keys(o).sort().join();for(const lang of LANGS){
    const c=stand.copy(lang);assert.equal(keys(c),keys(stand.copy('zh')),lang);
    for(const text of Object.values(c).map(v=>typeof v==='function'?v(12):v)){assert.ok(text.length>1);assert.doesNotMatch(text,/undefined|NaN/);if(lang==='en'||lang==='de')assert.doesNotMatch(text,/[\u3000-\u9fff]/);}
    for(const f of ['wait','says','from','only'])assert.match(c[f](12),/12/,lang+' '+f);
  }
  assert.equal(stand.copy('xx'),stand.copy('en'));assert.equal(new Set(LANGS.map(l=>stand.copy(l).title)).size,4);
});
test('what can be pressed follows what is going on',()=>{
  const ready=stand.parts(view);assert.equal(actions(ready),'play find-notes mic-practice');assert.equal(main(ready),'mic-practice');assert.match(ready.where,/第 1–16 小节/);assert.match(ready.tools,/<option value="5" selected>架琴 5 秒</);assert.equal(ready.tools.match(/<option /g).length,3);assert.equal(ready.says,'');
  const on=stand.parts({...view,on:true,from:3,whole:'整首',says:{title:'x',text:'y'},only:2});assert.equal(actions(on),'stop');assert.equal(main(on),'stop');assert.equal(on.tools,'','nothing to press by mistake');assert.equal(on.says,'');assert.match(on.where,/第 1–16 小节/);
  const again=stand.parts({...view,from:3,says:{title:'听清的 7 个音都拉准了',text:'D5 · 偏低'},only:2});assert.match(again.where,/从第 3 小节起/);assert.match(again.tools,/data-action="stand-restart">从头</);assert.equal(actions(again),'review-bar find-notes mic-practice');assert.match(again.actions,/data-bar="2"/);assert.match(again.says,/^<strong>听清的 7 个音都拉准了<\/strong> D5 · 偏低$/);
  const chosen=stand.parts({...view,whole:'整首'});assert.match(chosen.tools,/data-action="choose-all">整首</);
  const done=stand.parts({...view,done:true});assert.equal(actions(done),'mic-practice review-back');assert.equal(main(done),'review-back');
  assert.doesNotMatch(stand.parts({...view,wait:0}).tools,/select/,'the app plays first: there is time anyway');assert.equal(stand.parts({...view,chip:'<b>♪</b>'}).tools,'');
});
test('the phone can be turned where the browser allows it; else a word on how to do it',()=>{
  const tools=o=>stand.parts({...view,...o}).tools;assert.match(tools({turn:'landscape'}),/data-action="stand-turn" aria-label="竖着放"/);assert.match(tools({turn:'portrait'}),/aria-label="横着放"/);assert.doesNotMatch(tools({}),/stand-turn/);
  assert.match(tools({hint:true}),/把手机横过来/);assert.doesNotMatch(tools({hint:true,says:{text:'x'}}),/把手机横过来/,'the result needs the room');
});
test('names from a tune or a tester cannot become HTML',()=>{
  const parts=stand.parts({...view,passage:'<img src=x>',whole:'<b>',says:{title:'<i>',text:'"&'}});assert.doesNotMatch(Object.values(parts).join(''),/<img|<b>|<i>/);assert.match(parts.says,/&lt;i&gt;/);
});
test('one sentence says what to do about a note',()=>{
  const place={string:'A',finger:2},say=(note,about,beat,lang='zh')=>stand.sentence({i:1,bar:2,share:.2,pitch:about.name,cents:-40,...note},{lang,about,beat}),late={off:i=>i===1,says:()=>'晚了大约四分之一拍。'};
  assert.equal(say({state:'low'},{name:'C#5',heard:'C5',place}),'C♯5 偏低，手指往琴马方向挪一点。');assert.equal(say({state:'low'},{name:'C#5',heard:'C5',place},late),'C♯5 偏低，手指往琴马方向挪一点。晚了大约四分之一拍。');
  assert.equal(say({state:'ok',cents:2},{name:'D5',place}),'D5 · 拉准了');assert.equal(say({state:'ok',cents:2},{name:'D5',place},late),'D5 · 晚了大约四分之一拍。');assert.match(say({state:'unclear'},{name:'D5',place}),/^D5 · /);
  for(const lang of LANGS)for(const state of ['ok','low','high','other','unclear'])for(const beat of [null,late])assert.doesNotMatch(say({state},{name:'F#5',heard:'G5',place},beat,lang),/undefined|NaN|\[object|F#/);
});

/* ---- Practice page ---- */
const source=read('client.js'),from=source.indexOf('  const practicePositionKey='),until=source.indexOf('  function recordingPhrase()',from);
const code=source.slice(from,until)+'\nglobalThis.practice={startPractice,finishPractice,practisePassage,openStand,closeStand,endStand,fitStand,drawStand,turnStand,view:standView,standing:()=>standing,settling:()=>Boolean(settling),drill:()=>drill,key:practicePositionKey};';
function page({melody='A4:1 B4:1 C5:1 D5:1 E5:2 F#5:2',bar=0,goal=80,hearFirst='off',countIn=true,standWait=5,width=844,height=390,full=true,lock=true,apple=false}={}){
  let now=1000,id=0,tuner=null,refuse=null;const controls=new Map(),intervals=new Map(),timeouts=new Map(),counts=[],demos=[],sessions=[],notices=[],locks=[],calls=[],parts={};
  const score=model.createScore(melody,{numerator:4,denominator:4});score.barCount=Math.ceil(score.totalTicks/score.ticksPerBar);
  const part=name=>parts[name]??=(()=>{let html='';return {drawn:0,get innerHTML(){return html;},set innerHTML(v){html=v;this.drawn++;},contains:()=>false,querySelector:()=>null};})();
  const beats=()=>{const circles=[];return {hidden:true,scrollIntoView(){},get children(){return circles;},left:'',set innerHTML(html){this.left=html.match(/<strong>(\d+)<\/strong>/)?.[1]||'';circles.length=0;for(const m of html.matchAll(/<i>(\d+)<\/i>/g)){const on=new Set();circles.push({textContent:m[1],on,classList:{toggle:(name,value)=>value?on.add(name):on.delete(name)}});}}};};
  controls.set('#count-in',beats());controls.set('#stand-beats',beats());controls.set('#stand-bar',{querySelector:sel=>{const name=sel.match(/data-part="(\w+)"/)?.[1];return name?part(name):null;}});
  const history={state:null,length:1,pushState(state){this.state=state;this.length++;calls.push('push');},back(){this.state=null;calls.push('back');}};
  const document={hidden:false,fullscreenElement:null,activeElement:null,querySelectorAll:()=>[],body:{},documentElement:{toggleAttribute(){}},async exitFullscreen(){calls.push('window');document.fullscreenElement=null;}};
  if(full)document.documentElement.requestFullscreen=async()=>{calls.push('full');document.fullscreenElement=document.documentElement;};
  const context={E:String,SVScoreModel:model,SVNoteReview:review,SVPracticeLog:box.SVPracticeLog,SVBarDrill:drill,SVDailyPlan:box.SVDailyPlan,SVReplay:box.SVReplay,SVNoteTiming:timing,SVStandMode:stand,workspace:box.SVWorkspaces.create({storage:null}),run:null,runId:0,loopRequest:0,loopsPlaying:false,tuner:false,metro:false,chord:null,audioPending:0,page:'practice',
    prefs:{song:'X',bpm:bar?60:75,meter:'4/4',from:bar||1,to:bar||0,semitone:0,repeat:false,countIn,speedUp:true,hearFirst,standWait,standTurn:'landscape',preset:'Acoustic',demoVoice:'violin-sample',a4:440,lang:'zh',barFocus:bar?{song:'X',meter:'4/4',bar,last:bar,back:{from:1,to:0,bpm:goal}}:null,effects:{volume:.75}},
    performance:{now:()=>now},document,history,innerWidth:width,innerHeight:height,screen:{orientation:{lock:async way=>{if(!lock)throw Error('no');calls.push('lock '+way);},unlock(){calls.push('unlock');}}},
    navigator:{...(apple?{standalone:false}:{}),wakeLock:{request:async()=>{locks.push('on');return {release:async()=>{locks.push('off');}};}}},
    $:key=>{if(key==='#note-review .bar-drill')return null;if(!controls.has(key))controls.set(key,{style:{},textContent:'',innerHTML:'',children:[],focus(){calls.push('focus '+key);},scrollIntoView(){}});return controls.get(key);},seconds:String,song:()=>({id:'X',melody}),isPracticePage:()=>context.page==='practice',
    rangeModel:()=>{const range=model.selectBars(score,context.prefs.from,context.prefs.to);return {score,range,plan:model.plan(range,context.prefs.bpm)};},
    action:async value=>{sessions.push(value);return true;},notify:message=>notices.push(message),persist(){},render(){calls.push('render');context.practice.drawStand();},icons(){},userError:e=>e.message,capture:null,capturePending:false,saving:false,T:x=>x,queueMicrotask,maybeBeginnerGuide(){},
    engine:{stop(){},recordTake:()=>({mark(){},finish:()=>({})}),setPreset(){},setEffects(){},play:async(plan,on)=>{demos.push({plan:plain(plan),on});return {started:true};},stopTuner(){tuner=null;},startTuner:async fn=>{if(refuse)throw refuse;tuner=fn;return {};},countIn:async(clicks,length,on)=>{counts.push({clicks,length,on});return {started:true};}},
    SVPitch:{freqToNote:()=>null},practiceLog:{record(){},bars:()=>({})},practicePickup:()=>0,title:s=>s.id,shownPitch:x=>x,finger:()=>()=>null,scoreSVG:()=>'<svg>',noteCards:()=>'',scrollY:300,
    setInterval:fn=>{intervals.set(++id,fn);return id;},clearInterval:key=>intervals.delete(key),setTimeout:(fn,ms)=>{timeouts.set(++id,{fn,ms});return id;},clearTimeout:key=>timeouts.delete(key)};
  context.window={get scrollY(){return context.scrollY;},scrollTo(to){calls.push('scroll '+to.top);}};
  context.recordingSessionBusy=()=>false;vm.createContext(context);vm.runInContext(code,context);const settle=()=>new Promise(r=>setImmediate(r));
  return {context,counts,demos,sessions,notices,locks,calls,parts,timeouts,document,history,settle,api:context.practice,listening:()=>Boolean(tuner),live:()=>controls.get('#practice-live').textContent,beats:()=>controls.get('#stand-beats'),redraw(){controls.set('#stand-beats',beats());},page:()=>controls.get('#count-in'),refuse(e){refuse=e;},
    async second(){const [key,{fn,ms}]=[...timeouts][0];assert.equal(ms,1000);timeouts.delete(key);fn();await settle();},
    async play(seconds){counts.at(-1).on.onEnd({late:0});const plan=context.run.coverage.plan;for(let t=0;t<seconds;t+=.02){now+=20;const n=plan.find(n=>t>=n.start&&t<n.end);if(n)tuner?.(n.freq,{valid:true,confidence:.99});}for(const fn of [...intervals.values()])fn();await settle();}};
}
test('there are some seconds to pick up the violin, only then the bar is counted, and the beats are in the stand',async()=>{
  const h=page();await h.api.openStand();await h.settle();const start=h.api.startPractice('microphone');await h.settle();
  assert.equal(h.listening(),true,'the microphone is asked for first, while the hands are free');assert.equal(h.live(),'先架好琴，5 秒后开始。');assert.equal(h.beats().hidden,false);assert.equal(h.counts.length,0);assert.equal(actions({actions:h.parts.actions.innerHTML}),'stop');
  const seen=[];for(let i=0;i<5;i++){if(i===2)h.redraw();seen.push(h.beats().left);await h.second();}assert.deepEqual(seen,['5','4','','2','1'],'they go on when the page is drawn anew');await start;
  assert.equal(h.counts.length,1);assert.equal(h.counts[0].clicks.length,4);assert.equal(h.live(),'先数 4 拍，再从第 1 小节开始。');assert.equal(h.beats().children.length,4);assert.equal(h.page().hidden,true,'not behind the stand');
  await h.play(1);assert.ok(h.beats().children[1].on.has('on'));await h.api.finishPractice();assert.equal(h.beats().hidden,true);assert.equal(h.sessions.length,1);
});
test('it can be stopped while the seconds run: nothing is counted, played or saved, and the microphone is off',async()=>{
  const h=page();await h.api.openStand();const start=h.api.startPractice('microphone');await h.settle();await h.second();await h.second();assert.equal(h.beats().left,'3');await h.api.finishPractice();await start;
  assert.equal(h.timeouts.size,0);assert.equal(h.counts.length,0);assert.equal(h.listening(),false);assert.deepEqual(h.sessions,[]);assert.equal(h.api.settling(),false);assert.equal(h.context.run,null);assert.equal(h.beats().hidden,true);assert.equal(h.live(),'准备好了，从第 1 小节开始。');assert.equal(main({actions:h.parts.actions.innerHTML}),'mic-practice');
  h.refuse(Error('没有权限'));await h.api.startPractice('microphone').catch(()=>{});assert.equal(h.timeouts.size,0,'without a microphone there is nothing to wait for');assert.equal(h.api.settling(),false);
});
test('the practice page itself starts as before, without the seconds',async()=>{
  const h=page();await h.api.startPractice('microphone');assert.equal(h.counts.length,1);assert.equal(h.timeouts.size,0);assert.equal(h.page().children.length,4);assert.equal(h.beats().hidden,true);
});
test('chosen bars: the seconds come once, and not where the app plays first',async()=>{
  const own=page({bar:2,hearFirst:'off',standWait:3});await own.api.openStand();const start=own.api.startPractice('microphone');await own.settle();assert.equal(own.beats().left,'3');for(let i=0;i<3;i++)await own.second();await start;await own.settle();assert.equal(own.counts.length,1);assert.ok(own.api.drill());
  await own.play(4.4);assert.equal(own.timeouts.size,1,'a breath before the next round');const [[,{fn}]]=[...own.timeouts];own.timeouts.clear();fn();await own.settle();assert.equal(own.counts.length,2);assert.equal(own.api.settling(),false);await own.api.finishPractice();
  const first=page({bar:2,hearFirst:'every'});await first.api.openStand();assert.doesNotMatch(first.parts.tools.innerHTML,/select/);await first.api.startPractice('microphone');await first.settle();assert.equal(first.demos.length,1);assert.equal(first.api.settling(),false);assert.match(first.parts.chip.innerHTML,/drill-skip/);assert.equal(actions({actions:first.parts.actions.innerHTML}),'stop');await first.api.finishPractice();
});
test('the demonstration on the stand shows the beat too, and what comes next goes on from its bar',async()=>{
  const h=page();await h.api.openStand();await h.api.startPractice('synth');h.demos[0].on.onPosition(4,3.3);assert.ok(h.beats().children[0].on.has('on'),'beat 1 of bar 2');assert.equal(h.beats().hidden,false);
  await h.api.finishPractice();assert.match(h.parts.where.innerHTML,/从第 2 小节起/);assert.match(h.parts.tools.innerHTML,/stand-restart/);
  const off=page();await off.api.startPractice('synth');off.demos[0].on.onPosition(4,3.3);assert.equal(off.page().children.length,0,'on the practice page the demonstration has no beats');
});
test('a part of the bar is drawn again only when it is different',async()=>{
  const h=page();await h.api.openStand();const before=Object.fromEntries(Object.entries(h.parts).map(([k,p])=>[k,p.drawn]));h.api.drawStand();h.api.drawStand();for(const [k,p] of Object.entries(h.parts))assert.equal(p.drawn,before[k],k);
});
test('nothing was heard: the stand says what to do, until the next try',async()=>{
  const h=page({countIn:false});await h.api.openStand();h.context.prefs.standWait=3;const start=h.api.startPractice('microphone');await h.settle();for(let i=0;i<3;i++)await h.second();await start;h.counts[0].on.onEnd({late:0});h.context.performance.now=()=>4000;await h.api.finishPractice();
  assert.match(h.parts.says.innerHTML,/这次没听清/);const again=h.api.startPractice('microphone');await h.settle();assert.equal(h.parts.says.innerHTML,'');await h.api.finishPractice();await again;assert.equal(h.parts.says.innerHTML,'');
});
test('the screen stays on from opening to leaving the stand',async()=>{
  const h=page();await h.api.openStand();await h.settle();assert.deepEqual(h.locks,['on']);const start=h.api.startPractice('microphone');await h.settle();for(let i=0;i<5;i++)await h.second();await start;await h.play(1);await h.api.finishPractice();await h.settle();assert.deepEqual(h.locks,['on'],'also between two tries');
  await h.api.closeStand();await h.settle();assert.deepEqual(h.locks,['on','off']);
});
test('opening fills the screen and lays the phone on its side; leaving puts everything back',async()=>{
  const h=page({width:390,height:844});await h.api.openStand();await h.settle();assert.deepEqual(h.calls.filter(c=>/^(full|lock|push)/.test(c)),['full','push','lock landscape']);assert.equal(h.api.view().turn,'landscape');assert.equal(h.api.view().hint,false);assert.deepEqual(plain(h.history.state),{stand:true});
  h.calls.length=0;await h.api.closeStand();await h.settle();assert.equal(h.api.standing(),false);assert.ok(h.calls.includes('window')&&h.calls.includes('unlock')&&h.calls.includes('back'));assert.ok(h.calls.indexOf('render')<h.calls.indexOf('scroll 300'),'back at the place it was opened from');assert.equal(h.calls.at(-1),'focus .transport [data-action="stand"]');
  h.calls.length=0;await h.api.openStand();h.history.state=null;await h.api.closeStand();assert.ok(!h.calls.includes('back'),'the browser went back already');await h.api.openStand();await h.api.openStand();assert.equal(h.calls.filter(c=>c==='push').length,2,'opened once');
});
test('where the browser gives no full screen the stand works in the window and tells how to turn the phone',async()=>{
  for(const options of [{full:false},{lock:false},{apple:true}]){const h=page({width:390,height:844,...options});await h.api.openStand();await h.settle();assert.equal(h.api.standing(),true);assert.equal(h.api.view().turn,'');assert.equal(h.api.view().hint,true);assert.deepEqual(h.notices,[]);}
  const ipad=page({width:820,height:1180,apple:true});await ipad.api.openStand();await ipad.settle();assert.ok(!ipad.calls.includes('full'),'an iPad leaves the full screen when the staff is dragged down');assert.equal(ipad.api.view().hint,false);
  const tablet=page({width:820,height:1180});await tablet.api.openStand();await tablet.settle();assert.ok(tablet.calls.includes('lock any'));assert.equal(tablet.api.view().turn,'');
});
test('leaving during a play-along ends it and keeps what was played',async()=>{
  const h=page({countIn:false,standWait:3});await h.api.openStand();const start=h.api.startPractice('microphone');await h.settle();for(let i=0;i<3;i++)await h.second();await start;await h.play(2);await h.api.closeStand();await h.settle();assert.equal(h.context.run,null);assert.equal(h.listening(),false);assert.equal(h.sessions.length,1);
  const other=page();await other.api.openStand();other.context.page='library';await other.api.openStand();assert.equal(other.calls.filter(c=>c==='push').length,1);const never=page();never.context.page='library';await never.api.openStand();assert.equal(never.api.standing(),false,'only on the practice page');
});

/* ---- Wiring ---- */
test('back, Escape, leaving the full screen and another page all end the stand',()=>{
  assert.match(source,/addEventListener\('popstate',\(\)=>\{if\(standing&&!history\.state\?\.stand&&!layered\(\)\)closeStand\(\)/);assert.match(source,/addEventListener\('fullscreenchange',\(\)=>\{if\(!standing\|\|document\.fullscreenElement\|\|document\.hidden\|\|/);
  assert.match(source,/event\.key!=='Escape'\|\|!standing\|\|event\.defaultPrevented\|\|layered\(\)/);assert.match(source,/function render\(\)\{if\(!recoveryChecked\)return;if\(standing&&!standFits\(\)\)endStand\(\);/);
  for(const action of ['stand','stand-exit','stand-restart'])assert.match(source,new RegExp(`'?${action}'?(:|\\()`));assert.match(source,/data-action="stand"[^>]*>[^<]*(<[^>]+>)*/);
});
test('a dialog over the stand can be used, and keeps back and Escape to itself',()=>{
  // In the mainland edition the page explains the microphone first. Its layer comes to the body while the stand is open and gives everything the state back it found.
  assert.match(source,/const layered=\(\)=>\$\('dialog\[open\],body>\[role="dialog"\]'\);/);assert.match(source,/!el\.matches\('#notice,dialog,\[role="dialog"\],script,style'\)/);
  assert.match(fs.readFileSync(new URL('../editions/cn/edition.js',import.meta.url),'utf8'),/layer\.setAttribute\('role','dialog'\)[\s\S]*document\.body\.append\(layer\)/);
});
test('the two settings are checked, kept and part of a backup',()=>{
  assert.match(source,/planMinutes:10,standWait:5,standTurn:'landscape',/);assert.match(source,/if\(!SVStandMode\.WAITS\.includes\(prefs\.standWait\)\)prefs\.standWait=5;if\(!SVStandMode\.TURNS\.includes\(prefs\.standTurn\)\)prefs\.standTurn='landscape';/);
  const backup=read('workspace-backup.js');assert.match(backup,/\['standWait',3,10,true\]/);assert.match(backup,/standTurn:\['landscape','portrait'\]/);assert.deepEqual(plain([stand.WAITS,stand.TURNS]),[[3,5,10],['landscape','portrait']]);
});
test('the stand covers the page but not its messages, and every button is big enough for a thumb',()=>{
  const css=read('style.css'),block=css.slice(css.indexOf('html[data-stand] .score-panel {'),css.indexOf('/* The finger above a note'));assert.ok(block.length>500);const layer=Number(block.match(/z-index:(\d+)/)[1]),notice=Number(css.match(/#notice \{[^}]*z-index:(\d+)/)?.[1]??css.match(/\.notice \{[^}]*z-index:(\d+)/)[1]);
  assert.match(block,/position:fixed/);assert.ok(layer<notice,`${layer} < ${notice}`);assert.match(block,/env\(safe-area-inset-left\)/);assert.match(block,/\.stand-bar \.button \{[^}]*min-height:44px/);assert.match(css,/\[data-behind-stand\] \{\s*visibility:hidden/);
});
test('the file is loaded before the page, cached for offline use, and touches nothing else',()=>{
  for(const file of ['index.html','client.html']){const html=read(file),place=html.indexOf('stand-mode.js?');assert.ok(place>html.indexOf('note-review.js?')&&place<html.indexOf('client.js?'),file);}
  assert.match(read('sw.js'),/"stand-mode\.js"/);assert.doesNotMatch(read('stand-mode.js'),/localStorage|indexedDB|fetch\(|document\.|navigator/);
  assert.equal(JSON.parse(fs.readFileSync(new URL('../../miniprogram-source/pages/web/web.json',import.meta.url),'utf8')).pageOrientation,'auto','the page inside WeChat turns with the phone');
});
