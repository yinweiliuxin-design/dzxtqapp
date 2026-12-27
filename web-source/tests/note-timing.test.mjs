// V29.24: when each note of a play-along began, whether that was on the beat, and the words, marks and clicks around it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=file=>fs.readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');
const box={};box.globalThis=box;vm.createContext(box);for(const file of ['score-model.js','note-review.js','practice-log.js','bar-drill.js','daily-plan.js','replay.js','note-timing.js','score-staff.js','workspace-state.js'])vm.runInContext(read(file),box);
const {SVScoreModel:model,SVNoteTiming:timing,SVNoteReview:review,SVReplay:replay,SVBarDrill:drill,SVScoreStaff:staff}=box,LANGS=['zh','en','ja','de'];
const plain=value=>JSON.parse(JSON.stringify(value)),near=(a,b,by=1e-6)=>assert.ok(Math.abs(a-b)<=by,`${a} is not ${b} ± ${by}`);
const tune=(melody,{bpm=60,meter=[4,4],pickup=0,from=1,to=0}={})=>{const score=model.createScore({id:'X',melody},{numerator:meter[0],denominator:meter[1],pickup}),range=model.selectBars(score,from,to);return {range,plan:model.plan(range,bpm),grid:timing.grid(range,bpm)};};
/* A bowed string, simply: eight partials, vibrato, a soft start, and a short breath where the bow turns. `off(n)` is how many seconds a note comes after its place in
   the score, null leaves it out. `slur` ties equal notes together without a new bow, `stop` is the part of each note after which the player rests. */
const RATE=12000;
function bow(plan,off=()=>0,{late=.18,slur=false,noise=.0015,stop=0}={}){
  const lead=1,length=plan.at(-1).end+2,data=new Float32Array(Math.round((lead+length)*RATE)),starts=plan.map(n=>n.freq>0&&off(n)!==null?n.start+late+off(n):null);let seed=7;
  plan.forEach((n,k)=>{
    if(starts[k]===null||n.tieIn)return;let last=k;while(plan[last+1]?.tieIn||slur&&plan[last+1]?.freq===n.freq)last++;if(slur&&plan[k-1]?.freq===n.freq)return;
    const next=plan[last+1],end=next&&starts[last+1]!==null&&next.freq>0?starts[last+1]:plan[last].end+late,a=Math.round((lead+starts[k])*RATE),b=Math.round((lead+end-stop*(end-starts[k]))*RATE);let phase=0;
    for(let i=a;i<Math.min(b,data.length);i++){const t=(i-a)/RATE,rest=(b-i)/RATE,level=.12*Math.min(1,Math.max(0,t-.008)/.05)*Math.min(1,rest/.03);phase+=2*Math.PI*n.freq*2**(18*Math.sin(2*Math.PI*5.5*t)/1200)/RATE;let v=0;for(let p=1;p<=8;p++)v+=Math.sin(p*phase)/p;data[i]+=level*v;}
  });
  for(let i=0;i<data.length;i++){seed=seed*16807%2147483647;data[i]+=noise*(seed/1073741823.5-1);}
  return {rate:RATE,read:(from,to)=>{const a=Math.max(0,Math.round((lead+from)*RATE)),b=Math.min(data.length,Math.round((lead+to)*RATE));return b>a?data.slice(a,b):null;}};
}
const steady=(make,seconds)=>{const data=Float32Array.from({length:Math.round((seconds+1)*RATE)},(_,i)=>make(i/RATE));return {rate:RATE,read:(from,to)=>{const a=Math.max(0,Math.round((1+from)*RATE)),b=Math.min(data.length,Math.round((1+to)*RATE));return b>a?data.slice(a,b):null;}};};
const hear=({plan,grid},take,lag=.15)=>timing.listen({take,plan,lag,until:plan.at(-1).end,notes:[]},grid);
const states=found=>found.notes.map(n=>n?.state||'-').join(' ');
const TUNE='A4:1 A4:1 E5:1 E5:1 F#5:1 F#5:1 E5:2 D5:1 D5:1 C#5:1 C#5:1 B4:1 B4:1 A4:2';

test('the beginning of every note is found, whether the pitch or only the bow changes',()=>{
  for(const bpm of [60,96]){const t=tune(TUNE,{bpm}),times=timing.onsets({take:bow(t.plan),plan:t.plan,lag:.15});times.forEach((at,k)=>near(at,t.plan[k].start+.18,.045));}
  const t=tune('G3:1 D4:0.5 E4:0.5 R:1 A5:1 B5:1.5 C6:0.5 G4:2'),times=timing.onsets({take:bow(t.plan),plan:t.plan,lag:.15});assert.equal(times[3],null,'a rest does not begin');times.forEach((at,k)=>k===3||near(at,t.plan[k].start+.18,.045));
});
test('a phone that hears everything late is not taken for a late player',()=>{
  for(const late of [0,.12,.3]){const t=tune(TUNE),found=hear(t,bow(t.plan,()=>0,{late}),late);assert.equal(found.count.on,14,states(found));near(found.offset,late+.02,.03);assert.equal(found.drift,0);assert.equal(timing.summary(found,'zh'),'14 个音都在拍子上');}
});
test('one note early and one late are told apart, and nobody else is blamed',()=>{
  const t=tune(TUNE),found=hear(t,bow(t.plan,n=>({4:-.25,9:.25})[n.i]||0));
  assert.equal(states(found),'on on on on early on on on on late on on on on');near(found.notes[4].off,-.25,.05);near(found.notes[9].off,.25,.05);
  assert.deepEqual(plain(timing.wrong(found).map(n=>[n.i,n.bar])),[[4,2],[9,3]]);assert.equal(timing.summary(found,'zh'),'14 个音里，2 个没在拍子上');
  assert.equal(timing.says(found,4,'zh'),'早了大约四分之一拍。前一个音要拉满一整拍再换。');assert.equal(timing.says(found,9,'zh'),'晚了大约四分之一拍。前一个音还在响的时候就准备好手指和弓，拍子一到就换。');assert.equal(timing.says(found,0,'zh'),'这个音在拍子上。');assert.equal(timing.says(found,99,'zh'),'');
  assert.equal(timing.round(found,{lang:'zh',name:review.signs}),(Math.abs(found.notes[9].off)>Math.abs(found.notes[4].off)?'拍子：C♯5 晚了。':'拍子：F♯5 早了。')+'一共 2 个音没在拍子上。');
});
test('what cannot be heard is not judged: silence, one held tone, noise, a bow that never turns',()=>{
  const t=tune(TUNE);assert.equal(hear(t,steady(()=>0,18)),null);assert.equal(hear(t,steady(s=>.3*Math.sin(2*Math.PI*440*s),18)),null,'the 440 Hz of a test microphone');
  let seed=3;assert.equal(hear(t,steady(()=>{seed=seed*16807%2147483647;return .1*(seed/1073741823.5-1);},18)),null);assert.equal(timing.listen({take:{read:()=>null,rate:RATE},plan:t.plan,until:9},t.grid),null);
  const slurred=hear(t,bow(t.plan,()=>0,{slur:true}));assert.equal(states(slurred),'on - on - on - on on - on - on - on','the second of two equal notes under one bow');assert.match(timing.view(slurred,{lang:'zh',name:x=>x,bar:n=>`第 ${n} 小节`}).block,/8 个音都在拍子上[^]*有 6 个音听不出是从哪里开始的，没有判断/);
  assert.equal(hear(tune('A4:4 E5:4'),bow(tune('A4:4 E5:4').plan)),null,'two notes do not make a beat');
  const unclear=hear(t,bow(t.plan));assert.ok(unclear);assert.equal(timing.onsets({take:bow(t.plan),plan:t.plan,lag:.15,notes:t.plan.map(()=>({state:'unclear',reason:'quiet'}))}).filter(x=>x!==null).length,0,'nor what the pitch could not be told of');
});
test('after a stop or a note that did not sound, the next one begins where it is heard, not in the silence',()=>{
  // Noise reduction in a phone makes the silence perfect: nothing in it may be taken for a turn of the bow.
  for(const noise of [0,.0015])for(const stop of [.15,.35]){const t=tune(TUNE),times=timing.onsets({take:bow(t.plan,()=>0,{noise,stop}),plan:t.plan,lag:.15});times.forEach((at,k)=>near(at??NaN,t.plan[k].start+.18,.05));}
  for(const noise of [0,.0015])for(const gone of [2,4,8]){const t=tune(TUNE),found=hear(t,bow(t.plan,n=>n.i===gone?null:0,{noise}));assert.equal(found.notes[gone+1].state,'on',noise+' '+gone+' '+states(found));near(found.notes[gone+1].off,0,.05);assert.equal(found.count.early+found.count.late,0,states(found));}
});
test('a piece of the sound that a busy device loses is not taken for a turn of the bow',()=>{
  const t=tune(TUNE),clean=bow(t.plan),lose=(at,length)=>({rate:RATE,read:(from,to)=>{const data=clean.read(from,to);for(const second of at)data.fill(0,Math.round((second-from)*RATE),Math.round((second+length-from)*RATE));return data;}});
  for(const length of [.005,.01,.028])for(const after of [.12,.215,.26]){
    // In the second of two equal notes, in the first of them and where the pitch changes.
    const at=[1,3,8,10].map(k=>t.plan[k].start+.18+after).concat([4,12].map(k=>t.plan[k].start+.18-after)),found=hear(t,lose(at,length));assert.equal(states(found),Array(14).fill('on').join(' '),length+' '+after);
    assert.equal(timing.holes(lose(at,length).read(-1,16),RATE).length,at.length);
  }
  assert.equal(timing.holes(clean.read(-1,16),RATE).length,0);assert.equal(timing.holes(bow(t.plan,()=>0,{noise:0,stop:.03}).read(-1,16),RATE).length,0,'a bow that is lifted fades: that is a stop');
});
test('getting faster or slower all the way is said as such',()=>{
  const t=tune(TUNE+' '+TUNE),fast=hear(t,bow(t.plan,n=>-.03*n.start)),slow=hear(t,bow(t.plan,n=>.03*n.start));
  assert.ok(fast.drift<-.6&&slow.drift>.6,fast.drift+' '+slow.drift);assert.equal(fast.notes[0].state,'on');assert.equal(fast.notes.at(-1).state,'early');assert.equal(slow.notes.at(-1).state,'late');
  assert.match(timing.drifted(fast,'zh'),/^越拉越快，到最后比开头的拍子早了大约/);assert.match(timing.drifted(slow,'en'),/^You got slower and slower: at the end about .* behind the beat you began with\.$/);assert.match(timing.round(fast,{lang:'zh',name:x=>x}),/^拍子：越拉越快/);
});
test('the beat is what most notes share; a tie between two goes to the first ones; without one nothing is said',()=>{
  const {plan,grid}=tune('A4:1 B4:1 C5:1 D5:1 E5:1 F5:1'),judge=off=>timing.judge(plan,off.map((o,k)=>o===null?null:plan[k].start+o),grid.beat);
  let r=judge([.2,.2,.5,.21,.19,.2]);near(r.offset,.2,.011);assert.equal(r.notes[2].state,'late');assert.equal(r.count.on,5);
  r=judge([.1,.1,.1,.6,.6,.6]);near(r.offset,.1);assert.deepEqual(plain(r.count),{on:3,early:0,late:3},'after the count the first notes are nearest to the beat');
  assert.equal(judge([0,null,null,.1,null,null]),null);assert.equal(judge([0,.5,1,1.5,-.5,-1]),null);r=judge([0,null,.02,.01,null,.4]);assert.equal(r.notes[1],null);assert.equal(r.notes[5].state,'late');
  assert.equal(timing.tolerance(.2),.1);near(timing.tolerance(.8),.12);assert.equal(timing.tolerance(3),.16);
});
test('the beats lie on the clock of the notes: upbeat, compound time, a passage taken up again',()=>{
  assert.deepEqual(plain(tune('A4:4',{bpm:120}).grid),{beats:4,beat:.5,bar:2,zero:0}.zero===0?plain({beats:4,beat:.5,bar:2,zero:-0}):null);
  const six=tune('A4:1.5 B4:1.5 C5:3',{meter:[6,8]}).grid;assert.equal(six.beats,6);near(six.beat,.5);near(six.bar,3);
  const up=tune('G4:1 C5:4',{pickup:1});near(up.grid.zero,-3);assert.equal(up.plan[0].start,0);assert.deepEqual(plain(timing.clicks(up.grid,0,5)),[[0,false],[1,true],[2,false],[3,false],[4,false]].map(([at,first])=>({at,first})));
  const second=tune('A4:4 B4:4 C5:4',{from:2}).grid;near(second.zero,-4);const again=timing.grid(tune('A4:4 B4:4').range,60,4);near(again.zero,-4);assert.equal(timing.clicks(again,0,4)[0].first,true);
  const clicks=timing.clicks(second,-.1,8.2,.2);near(clicks[0].at,.2);assert.equal(clicks.length,8);assert.equal(clicks.filter(c=>c.first).length,2,'the first beat of each bar sounds higher');assert.equal(timing.clicks(second,0,0).length,0);
});
test('how far off is said in parts of a beat, and what helps depends on what came before',()=>{
  assert.deepEqual([.12,.25,-.5,.7,1,1.5,2,3.2].map(x=>timing.amount(x,1,'zh')),['八分之一拍','四分之一拍','半拍','四分之三拍','一拍','一拍半','两拍',' 3 拍']);assert.equal(timing.amount(.25,.5,'en'),'half a beat');
  const {plan,grid}=tune('A4:1.5 B4:0.5 R:2 C5:1 D5:3'),say=(k,off,lang='zh')=>timing.says({plan,grid,notes:plan.map((n,i)=>({i:n.i,bar:n.bar,state:i===k?off<0?'early':'late':'on',off:i===k?off:0,at:n.start}))},plan[k].i,lang);
  assert.match(say(0,-.3),/等拍子到了再起弓/);assert.match(say(0,.3),/先把弓放到弦上/);assert.match(say(1,-.3),/前一个音要拉满一拍半再换/);assert.match(say(3,-.3),/休止要数满再起弓/);assert.match(say(3,.3),/先把弓放到弦上/);assert.match(say(4,.3),/准备好手指和弓/);
  for(const lang of LANGS)for(const k of [0,1,3,4])for(const off of [-.3,.3]){const text=say(k,off,lang);assert.doesNotMatch(text,/undefined|NaN/);if(lang==='en'||lang==='de')assert.doesNotMatch(text,/[\u3000-\u9fff]/);}
});
const known=()=>{const t=tune('A4:1 B4:1 C#5:1 D5:1 E5:0.25 F5:0.25 G5:0.5 A5:1 B5:2');return {...t,offset:.2,drift:0,count:{on:6,early:1,late:1},notes:t.plan.map((n,k)=>k===3?null:{i:n.i,bar:n.bar,state:k===1?'early':k===8?'late':'on',off:k===1?-.25:k===8?.3:0,at:n.start+.2+(k===1?-.25:k===8?.3:0)})};};
test('the picture of a bar: the score above, the player below, both on the same beats',()=>{
  const found=known(),html=timing.line(found,{bar:1,lang:'zh',name:review.signs,title:'第 1 小节',selected:1}),left=[...html.matchAll(/<b class="([^"]*)" style="left:([\d.]+)%;width:([\d.]+)%"/g)].map(m=>[m[1],+m[2],+m[3]]);
  assert.equal(left.length,8);const [score,mine]=[left.slice(0,4),left.slice(4)],beat=score[1][1]-score[0][1];near(score[2][1]-score[1][1],beat,.02);assert.equal(score[1][0],'is-selected');
  near(mine[1][1],score[1][1]-beat/4,.02);assert.deepEqual(mine.map(m=>m[0]),['is-on','is-early is-selected','is-on','is-untold']);near(mine[0][2],beat*.75,.02);near(mine[2][1],score[2][1],.02);near(mine[1][2],beat*1.25,.02);
  assert.match(html,/<i class="is-early" style="left:[\d.]+%">← 早了<\/i>/);assert.match(html,/aria-label="第 1 小节：A4 在拍子上，B4 早了大约四分之一拍，C♯5 在拍子上"/,'what is not known is not read out');assert.match(html,/>C♯5<\/b>/);
  assert.equal([...html.matchAll(/<i style="left:/g)].length,4);const second=timing.line(found,{bar:2,lang:'de',name:review.signs,title:'Takt 2'});assert.match(second,/<b class="" style="[^"]*"><\/b>/,'no room for the name of a sixteenth');assert.doesNotMatch(second,/undefined|NaN/);
  assert.match(timing.line(found,{bar:1,lang:'en',name:()=>'<b>',title:'"'}),/aria-label="&quot;: &lt;b&gt; On the beat/);
});
test('a tie is one sound, also across a bar line',()=>{
  const t=tune('A4:1 B4:3 B4:2 C5:2');t.plan[2].tieIn=true;const found={...t,offset:0,drift:0,count:{on:3,early:0,late:0},notes:t.plan.map((n,k)=>k===2?null:{i:n.i,bar:n.bar,state:'on',off:0,at:n.start})};
  assert.match(timing.line(found,{bar:2,lang:'zh',name:x=>x,title:'t'}),/is-held/);assert.doesNotMatch(timing.view(found,{lang:'zh',name:x=>x,bar:String}).block,/听不出/,'and is not missing');
});
test('the words exist in four languages with the same parts',()=>{
  const keys=value=>typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,keys(v)])):typeof value;
  for(const lang of LANGS){
    assert.deepEqual(plain(keys(timing.copy(lang))),plain(keys(timing.copy('zh'))));assert.equal(timing.copy(lang).amounts.length,7);
    const found=known(),view=timing.view(found,{lang,name:review.signs,bar:n=>review.passage(n,n,lang,{title:true}),selected:8}),html=view.block+view.chip(1)+view.says(1)+timing.round(found,{lang,name:x=>x})+timing.view(null,{lang}).block+timing.drifted({...found,drift:-.5},lang);
    assert.doesNotMatch(html,/undefined|NaN|\[object|function/);if(lang==='en'||lang==='de')assert.doesNotMatch(html,/[\u3000-\u9fff]/);assert.ok(view.off(1)&&view.off(8)&&!view.off(0)&&!view.off(3)&&view.ok(0)&&!view.ok(3));assert.equal(view.chip(3),'');
    assert.ok(view.picture.includes(review.passage(2,2,lang,{title:true})),'the bar of the chosen note');assert.ok(timing.view(found,{lang,name:x=>x,bar:n=>'#'+n}).picture.includes('#1<'),'else the first one with a note off the beat');
  }
  assert.match(timing.summary({notes:[{state:'on'},{state:'on'},{state:'late'}]},'en'),/^1 of 3 notes was off the beat$/);assert.doesNotMatch(read('note-timing.js'),/localStorage|indexedDB|fetch\(|document\./);
});
test('the result names pitch and beat of a note, goes through both and says what to change',()=>{
  const found=known(),notes=found.plan.map((n,k)=>({i:n.i,bar:n.bar,pitch:n.pitch,state:k===2?'low':'ok',share:k===2?.1:.9,cents:k===2?-50:3,hz:n.freq})),describe=n=>({name:n.pitch,midi:model.midi(n.pitch),heard:n.pitch}),view=selected=>({review:{notes,selected},focus:null,bpm:80,from:1,to:0,lang:'zh',describe,beat:timing.view(found,{lang:'zh',name:x=>x,bar:n=>`第 ${n} 小节`,selected})});
  assert.deepEqual(plain(review.trouble(notes,view(null).beat).map(n=>n.i)),[1,2,8]);assert.deepEqual(plain(review.trouble(notes).map(n=>n.i)),[2]);
  let html=review.detail(view(1));assert.match(html,/✓ 拉准了[^]*← 早了[^]*早了大约四分之一拍。前一个音要拉满一整拍再换。[^]*下一处/);assert.doesNotMatch(html,/不用改/);
  html=review.detail(view(2));assert.match(html,/▼ 偏低[^]*♩ 在拍子上/);assert.doesNotMatch(html,/这个音在拍子上。/,'the pitch comes first');assert.match(review.detail(view(0)),/这个音不用改。这个音在拍子上。/);html=review.detail(view(3));assert.match(html,/这个音不用改。<\/p>/);assert.doesNotMatch(html,/在拍子上/,'nothing is claimed about a beginning that was not heard');
  assert.match(review.panel(view(1)),/8 个音里，2 个没在拍子上[^]*id="note-review-beat"/);assert.match(review.panel({...view(null),focus:{bar:1,last:1,back:{bpm:80}},outcome:{title:'练好了',text:'好',done:true}}),/beat-line/);assert.doesNotMatch(review.panel({...view(1),beat:null}),/beat-/);
});
test('arrows stand in a line of their own under the marks',()=>{
  const score=model.createScore({id:'X',melody:'A4:1 B4:1 C5:1 D5:1'},{numerator:4,denominator:4}),marks={0:'ok',1:'low',2:'ok',3:'ok'},height=svg=>+/viewBox="0 0 [\d.]+ ([\d.]+)"/.exec(svg)[1],row=(svg,state)=>[...svg.matchAll(new RegExp(`staff-mark is-${state}"[^>]*translate\\(([\\d.]+) ([\\d.]+)\\)`,'g'))].map(m=>[+m[1],+m[2]]);
  const alone=staff.svg(score,{marks}),both=staff.svg(score,{marks,beats:{1:'early',3:'late'}});assert.doesNotMatch(alone,/is-early|is-late/);const early=row(both,'early'),late=row(both,'late'),ok=row(both,'ok');assert.equal(early.length+late.length,2);assert.equal(early[0][1],late[0][1]);assert.equal(early[0][1]-ok[0][1],17);assert.equal(early[0][0],row(both,'low')[0][0]);assert.ok(height(both)>=height(alone));
  assert.doesNotMatch(staff.svg(score,{beats:{1:'early'}}),/staff-mark/,'only with a result');
});
test('one note is cut where it was heard to begin and before the next one',()=>{
  const {plan}=tune('A4:1 B4:1 C5:2'),sound={plan,lag:.2,until:4,timing:{notes:[{at:.21},{at:.96},null]}};let part=replay.note(sound,0);near(part.from,.21);near(part.to,.96);part=replay.note(sound,1);near(part.from,.96);near(part.to,1.96);part=replay.note(sound,2);near(part.from,2.25);near(part.to,4.2);assert.equal(part.demo[0].start,0);
  for(const lang of LANGS){assert.match(replay.view(null,lang,true).row,/data-pref="replayBeat" checked>/);assert.doesNotMatch(replay.view(null,lang,false).row,/checked/);assert.doesNotMatch(replay.view(null,lang).row,/replayBeat/);}
});

/* ---- The practice page ---- */
const source=read('client.js'),code=source.slice(source.indexOf('  const practicePositionKey='),source.indexOf('  function recordingPhrase()'))+'\nglobalThis.practice={startPractice,finishPractice,hearAgain,selectNote,review:currentReview,html:reviewPanel,state:()=>drill?.state,beats:()=>noteReview?.timing};';
function page({off=()=>0,bend=()=>0,speedUp=false,take=true,replayBeat=true,melody='A4:1 B4:1 C#5:1 D5:1 E5:1 F#5:1 E5:2',from=1,to=0,back=null}={}){
  let now=1000,id=0,tuner=null;const played=[],counts=[],drawn=[],controls=new Map(),intervals=new Map(),timeouts=new Map(),records=[],score=model.createScore({id:'X',melody},{numerator:4,denominator:4});score.barCount=Math.ceil(score.totalTicks/score.ticksPerBar);
  const context={E:String,SVScoreModel:model,SVNoteReview:review,SVPracticeLog:box.SVPracticeLog,SVBarDrill:drill,SVDailyPlan:box.SVDailyPlan,SVReplay:replay,SVNoteTiming:timing,workspace:box.SVWorkspaces.create({storage:null}),run:null,runId:0,loopRequest:0,loopsPlaying:false,tuner:false,metro:false,chord:null,audioPending:0,
    prefs:{song:'X',bpm:60,meter:'4/4',from,to,semitone:0,repeat:false,countIn:true,speedUp,hearFirst:'off',replayBeat,preset:'Acoustic',demoVoice:'violin-sample',a4:440,lang:'zh',barFocus:back&&{song:'X',meter:'4/4',bar:from,last:to,back},effects:{volume:.75}},
    performance:{now:()=>now},document:{querySelectorAll:()=>[]},navigator:{},$:key=>{if(key==='#note-review .bar-drill')return null;if(!controls.has(key))controls.set(key,{style:{},textContent:'',innerHTML:'',children:[],querySelector:()=>null});return controls.get(key);},seconds:String,song:()=>({id:'X',melody}),isPracticePage:()=>true,
    rangeModel:()=>{const range=model.selectBars(score,context.prefs.from,context.prefs.to);return {score,range,plan:model.plan(range,context.prefs.bpm)};},action:async()=>true,notify(){},persist(){},render(){},userError:e=>e.message,capture:null,capturePending:false,saving:false,T:x=>x,queueMicrotask,maybeBeginnerGuide(){},
    engine:{stop(){},recordTake(){let plan;return take?{mark(){plan=context.run.coverage.plan;},finish:()=>take==='broken'?{rate:RATE,read(){throw Error('no memory');}}:bow(plan,off)}:null;},playTake:async(sound,on)=>{played.push(on);return {started:true};},setPreset(){},setEffects(){},play:async()=>({started:true}),stopTuner(){tuner=null;},startTuner:async fn=>{tuner=fn;return {};},countIn:async(clicks,length,on)=>{counts.push(on);return {started:true};}},
    SVPitch:{freqToNote:()=>null},practiceLog:{record:(entry,marks)=>records.push(plain(marks)),bars:()=>({})},practicePickup:()=>0,title:s=>s.id,shownPitch:x=>x,finger:()=>()=>null,scoreSVG:()=>{drawn.push(context.practice?.beats());return '';},noteCards:()=>'',
    setInterval:fn=>{intervals.set(++id,fn);return id;},clearInterval:key=>intervals.delete(key),setTimeout:(fn,ms)=>{timeouts.set(++id,{fn,ms});return id;},clearTimeout:key=>timeouts.delete(key)};
  context.recordingSessionBusy=()=>false;vm.createContext(context);vm.runInContext(code,context);const settle=()=>new Promise(r=>setImmediate(r));
  return {context,api:context.practice,played,records,controls,async round(){counts.at(-1).onEnd({late:0});const plan=context.run.coverage.plan;for(let t=0;t<plan.at(-1).end+.32;t+=.02){now+=20;const n=plan.find(n=>t-.18>=n.start+off(n)&&t-.18<n.end);if(n)tuner?.(n.freq*2**(bend(n)/1200),{valid:true,confidence:.99});}for(const fn of [...intervals.values()])fn();await settle();},async next(){const [key,{fn}]=[...timeouts][0];timeouts.delete(key);fn();await settle();}};
}
test('after a play-along the page says who was off the beat and starts with that note when every pitch was right',async()=>{
  const h=page({off:n=>n.i===3?-.25:0});await h.api.startPractice('microphone');await h.round();const found=h.api.review();assert.equal(found.selected,3);assert.deepEqual(plain(timing.wrong(found.timing).map(n=>[n.i,n.state])),[[3,'early']]);
  assert.match(h.api.html(),/7 个音里，1 个没在拍子上[^]*带拍子声[^]*D5[^]*← 早了[^]*前一个音要拉满一整拍再换/);h.api.selectNote(5);assert.match(h.controls.get('#note-review-beat').innerHTML,/第 2 小节/,'the picture follows the chosen note');
  const wrong=page({off:n=>n.i===1?.25:0,bend:n=>n.i===4?-50:0});await wrong.api.startPractice('microphone');await wrong.round();assert.equal(wrong.api.review().selected,4,'a wrong pitch comes first');
  assert.match(source,/beats:review&&Object\.fromEntries\(SVNoteTiming\.wrong\(review\.timing\)/);assert.match(source,/SVNoteReview\.trouble\(review\.notes,beatView\(\)\)/);
});
test('listening to oneself comes with the beat it was played to, unless that is switched off',async()=>{
  const h=page();await h.api.startPractice('microphone');await h.round();await h.api.hearAgain('mine');const {clicks,from,to}=h.played[0];assert.equal(clicks.length,8);near(clicks[0].at,.2,.03);near(clicks[4].at-clicks[0].at,4);assert.deepEqual(plain(clicks.map(c=>c.first)),[true,false,false,false,true,false,false,false]);assert.ok(clicks[0].at>=from&&clicks[7].at<to);
  const off=page({replayBeat:false});await off.api.startPractice('microphone');await off.round();await off.api.hearAgain('mine');assert.equal(off.played[0].clicks.length,0);assert.match(source,/if\(key==='replayBeat'\)\{prefs\.replayBeat=value===true;persist\(\);if\(listening\?\.what==='mine'\)\{endListening\(\);await hearAgain\('mine'\);\}return;\}/);
  assert.match(source,/hearFirst:'every',replayBeat:true,/);assert.match(source,/prefs\.replayBeat=prefs\.replayBeat!==false;/);
});
test('no sound kept or a broken one: the verdicts on the pitch are there all the same',async()=>{
  const none=page({take:false});await none.api.startPractice('microphone');await none.round();assert.ok(none.api.review());assert.doesNotMatch(none.api.html(),/拍子/);
  const broken=page({take:'broken'});await broken.api.startPractice('microphone');await broken.round();assert.match(broken.api.html(),/听清的 7 个音都拉准了[^]*没有判断拍子/);
});
test('while bars repeat, the beat is mentioned but does not decide the speed',async()=>{
  const h=page({off:n=>n.i===5?.25:0,speedUp:true,from:1,to:2,back:{from:1,to:0,bpm:80}});await h.api.startPractice('microphone');await h.round();assert.match(h.api.html(),/data-drill="beat" role="status">拍子：F♯5 晚了。</);assert.equal(h.api.state().event,'once');assert.equal(timing.wrong(h.api.beats()).length,1,'the arrows are on the staff as well');
  await h.next();assert.match(h.api.html(),/data-drill="beat" role="status"></,'gone while playing');await h.round();assert.equal(h.api.state().event,'up','twice in tune goes up');await h.api.finishPractice();assert.match(h.api.html(),/1 个没在拍子上/);assert.deepEqual(h.records.at(-1),{1:'',2:''},'nor does it go into the practice log');
});
test('the files are loaded, cached and described',()=>{
  for(const file of ['index.html','client.html']){const html=read(file);assert.ok(html.indexOf('note-timing.js')>0&&html.indexOf('note-timing.js')<html.indexOf('client.js?'),file);}assert.match(read('sw.js'),/"note-timing\.js"/);
});
