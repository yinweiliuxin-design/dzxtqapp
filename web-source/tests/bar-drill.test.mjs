// V29.19: one bar repeats by itself and gets faster whenever it was in tune twice in a row.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=file=>fs.readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');
const box={};box.globalThis=box;vm.createContext(box);for(const file of ['score-model.js','note-review.js','practice-log.js','bar-drill.js','workspace-state.js'])vm.runInContext(read(file),box);
const {SVScoreModel:model,SVBarDrill:drill,SVNoteReview:review,SVPracticeLog:log}=box;
const LANGS=['zh','en','ja','de'],plain=value=>JSON.parse(JSON.stringify(value)),near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} ≠ ${b}`);
const note={i:1,bar:2,pitch:'F#5',state:'low',share:.2,cents:-52,hz:718},describe=n=>({name:n.pitch,midi:model.midi(n.pitch),heard:'G5'});
const play=(state,...marks)=>marks.reduce((s,mark)=>drill.judge(s,{mark,note:mark?note:null,seconds:1}),state);

test('the speeds go up by 5 BPM and end exactly on the speed of the passage',()=>{
  assert.deepEqual(plain(drill.speeds(60,80)),[60,65,70,75,80]);assert.deepEqual(plain(drill.speeds(67,80)),[67,72,77,80]);
  assert.deepEqual(plain(drill.speeds(55,72)),[55,60,65,72],'no last step of only 2 BPM');assert.deepEqual(plain(drill.speeds(80,80)),[80]);assert.deepEqual(plain(drill.speeds(90,80)),[90]);
  for(let goal=30;goal<=240;goal++){const list=drill.speeds(review.slower(goal),goal);assert.ok(list.length<=8,goal+': '+list);assert.equal(list.at(-1),goal);for(let i=1;i<list.length;i++)assert.ok(list[i]>list[i-1],goal+': '+list);}
});
test('two rounds in tune in a row go up; a miss stays and starts the count again; an unclear round changes nothing',()=>{
  let s=drill.create({bar:2,from:60,goal:70});assert.equal(drill.speed(s),60);
  s=play(s,'');assert.equal(s.event,'once');assert.equal(drill.speed(s),60);
  s=play(s,'F#5l');assert.equal(s.event,'miss');assert.equal(s.clean,0);assert.equal(drill.speed(s),60);
  s=play(s,'',undefined);assert.equal(s.event,'unclear');assert.equal(s.clean,1,'what was in tune still counts');
  s=play(s,'');assert.equal(s.event,'up');assert.equal(drill.speed(s),65);assert.equal(s.clean,0);assert.equal(s.over,null);
  s=play(s,'','');assert.equal(drill.speed(s),70);s=play(s,'','');assert.equal(s.over,'done');
  const before=plain(s=drill.create({bar:2,from:60,goal:70}));play(s,'');assert.deepEqual(plain(s),before,'a state is never changed in place');
});
test('it stops by itself: three rounds without a clear sound, ten minutes, or being told to',()=>{
  const s=drill.create({bar:2,from:60,goal:80});
  assert.equal(play(s,undefined,undefined).over,null);assert.equal(play(s,undefined,undefined,undefined).over,'quiet');assert.equal(play(s,undefined,undefined,'F#5l',undefined,undefined).over,null,'in a row');
  assert.equal(drill.judge(s,{mark:'',seconds:599}).over,null);assert.equal(drill.judge(s,{mark:'',seconds:600}).over,'time');
  assert.equal(drill.judge(play(drill.create({bar:2,from:80,goal:80}),''),{mark:'',seconds:900}).over,'done','finishing counts more than the clock');
  assert.equal(drill.stop(s).over,'stopped');assert.equal(drill.stop(drill.stop(s,'hidden')).over,'hidden');
});
test('however long it went on, the practice log gets one mark, or two when the bar is done',()=>{
  const s=drill.create({bar:2,from:75,goal:80});
  assert.deepEqual(plain(drill.marks(drill.stop(s))),[]);assert.deepEqual(plain(drill.marks(drill.stop(play(s,'','F#5l','F#5l')))),['F#5l']);assert.deepEqual(plain(drill.marks(drill.stop(play(s,'F#5l','',undefined)))),['']);
  const done=play(s,'F#5l','','','','');assert.equal(done.over,'done');assert.deepEqual(plain(drill.marks(done)),['','']);
  // After four bad play-alongs, finishing the bar at full speed takes it off the list of bars to practise.
  assert.equal(log.verdict(['F#5l','F#5l','F#5l',...drill.marks(done)]).kind,'better');
});
test('speeds at which the microphone cannot judge the bar are left out',()=>{
  const plan=(melody,bpm)=>model.plan(model.selectBars(model.createScore(melody,{numerator:4,denominator:4})),bpm);
  assert.equal(model.judgeable(plan('A4:1 B4:1 C5:1 D5:1',240)),true);const fast='A4:0.25 B4:0.25 C5:0.25 D5:0.25 E5:0.25 D5:0.25 C5:0.25 B4:0.25 A4:0.25 B4:0.25 C5:0.25 D5:0.25 E5:0.25 D5:0.25 C5:0.25 B4:0.25';
  assert.equal(model.judgeable(plan(fast,60)),true);assert.equal(model.judgeable(plan(fast,80)),false);assert.equal(model.judgeable(plan('R:4',60)),false,'nothing to judge');
  const hears=bpm=>model.judgeable(plan(fast,bpm)),s=drill.create({bar:1,from:60,goal:80,hears});assert.deepEqual(plain(s.steps),[60,65]);assert.equal(s.limited,true);assert.equal(play(s,'','','','').over,'limited');
  assert.equal(drill.create({bar:1,from:90,goal:120,hears}),null,'then the bar is played once, as before');
});
test('every message exists in four languages and nothing is left out',()=>{
  const keys=o=>Object.keys(o).sort().join();for(const lang of LANGS)assert.equal(keys(drill.copy(lang)),keys(drill.copy('zh')),lang);
  const s=drill.create({bar:2,from:60,goal:70}),last=play(s,'','','','');
  for(const lang of LANGS){
    const view={lang,describe},states=[s,play(s,''),play(s,'F#5l'),play(s,undefined),play(s,'',''),last,play(last,'')];
    const seen=states.map(state=>drill.says(state,view));assert.equal(new Set(seen).size,seen.length,lang);
    for(const html of [...seen,...states.map(state=>drill.panel(state,view)),...states.flatMap(state=>[true,false].map(resting=>drill.chip(state,{...view,resting}))),drill.ready(s,70,lang)]){assert.ok(html.length>3);assert.doesNotMatch(html,/undefined|NaN|\[object/);if(lang!=='zh'&&lang!=='ja')assert.doesNotMatch(html,/[\u3000-\u9fff]/);}
    for(const over of ['done','limited','stopped','quiet','time','hidden']){const o=drill.outcome({...s,over},lang);assert.ok(o.title&&o.text);assert.equal(o.done,over==='done'||over==='limited');assert.doesNotMatch(o.title+o.text,/undefined/);}
  }
  assert.equal(drill.says(play(s,'F#5l'),{lang:'zh',describe}),'F♯5 偏低，手指往琴马方向挪一点。留在 60 BPM 再来一遍。');
  assert.equal(review.nudge({...note,pitch:'E5',state:'high'},{lang:'zh',name:'E5',midi:76}),'E5 偏高，空弦先调音，按弦的话手指往琴头方向退一点。');
  assert.equal(review.nudge({...note,state:'other'},{lang:'zh',name:'F#5',heard:'G5',midi:78}),'F♯5 拉成了别的音，听到的是 G5。');
});
test('after a finished bar the way back is the main button; otherwise the last round can still be looked at',()=>{
  const base={review:{notes:[note],selected:null},focus:{bar:2,back:{bpm:80}},bpm:80,from:2,to:2,lang:'zh',describe},s=drill.create({bar:2,from:75,goal:80});
  const done=review.panel({...base,outcome:drill.outcome({...s,over:'done'},'zh')});assert.match(done,/button primary small" data-action="review-back"/);assert.match(done,/第 2 小节练好了/);assert.doesNotMatch(done,/note-review-counts/);
  const stopped=review.panel({...base,outcome:drill.outcome({...s,over:'stopped'},'zh')});assert.match(stopped,/第 2 小节练到 75 BPM/);assert.match(stopped,/note-review-counts/);assert.match(stopped,/button secondary small" data-action="review-back"/);
  const quiet=review.panel({...base,review:null,outcome:drill.outcome({...s,over:'quiet'},'zh')});assert.match(quiet,/连续 3 遍没听清/);assert.doesNotMatch(quiet,/review-clear/);
  assert.match(review.panel({...base,review:null,ready:drill.ready(s,80,'zh')}),/自动重复/);assert.match(review.panel({...base,review:null}),/再来一遍/);
});

/* ---- The practice page ---- */
const source=read('client.js'),from=source.indexOf('  const practicePositionKey='),until=source.indexOf('  function recordingPhrase()',from);
const code=source.slice(from,until)+'\nglobalThis.practice={startPractice,finishPractice,state:()=>drill?.state,ended:()=>drillEnd?.state,review:currentReview,html:reviewPanel,hint:logHint,hide(){drill.state=SVBarDrill.stop(drill.state,"hidden");return finishPractice();}};';
function page({melody='A4:1 B4:1 C5:1 D5:1 E5:2 F#5:2',bpm=75,goal=80,bar=2,speedUp=true,countIn=true}={}){
  let now=1000,id=0,tuner=null,opened=0,failing=null;const controls=new Map(),intervals=new Map(),timeouts=new Map(),counts=[],sessions=[],records=[],notices=[],locks=[];
  const score=model.createScore(melody,{numerator:4,denominator:4});score.barCount=Math.ceil(score.totalTicks/score.ticksPerBar);
  const context={SVScoreModel:model,SVNoteReview:review,SVPracticeLog:log,SVBarDrill:drill,workspace:box.SVWorkspaces.create({storage:null}),run:null,runId:0,loopRequest:0,loopsPlaying:false,tuner:false,metro:false,chord:null,audioPending:0,page:'practice',
    prefs:{song:'X',bpm,meter:'4/4',from:bar,to:bar,semitone:0,repeat:false,countIn,speedUp,a4:440,lang:'zh',barFocus:{song:'X',meter:'4/4',bar,back:{from:1,to:0,bpm:goal}},effects:{volume:.75}},
    performance:{now:()=>now},document:{querySelectorAll:()=>[]},navigator:{wakeLock:{request:async()=>{locks.push('on');return {release:async()=>{locks.push('off');}};}}},
    $:key=>{if(key==='#note-review .bar-drill')return null;if(!controls.has(key))controls.set(key,{style:{},textContent:'',innerHTML:'',children:[]});return controls.get(key);},seconds:String,song:()=>({id:'X',melody}),isPracticePage:()=>context.page==='practice',
    rangeModel:()=>{const range=model.selectBars(score,context.prefs.from,context.prefs.to);return {score,range,plan:model.plan(range,context.prefs.bpm)};},
    action:async value=>{sessions.push(value);return true;},notify:message=>notices.push(message),persist(){},render(){},queueMicrotask,maybeBeginnerGuide(){},
    engine:{stop(){},stopTuner(){tuner=null;},startTuner:async fn=>{opened++;tuner=fn;return {};},countIn:async(clicks,length,on)=>{if(failing)throw failing;counts.push({length,on});return {started:true};}},
    SVPitch:{freqToNote:()=>null},practiceLog:{record:(entry,marks)=>records.push(plain(marks)),bars:()=>({})},practicePickup:()=>0,title:s=>s.id,shownPitch:x=>x,scoreSVG:()=>'',noteCards:()=>'',
    setInterval:fn=>{intervals.set(++id,fn);return id;},clearInterval:key=>intervals.delete(key),setTimeout:(fn,ms)=>{timeouts.set(++id,{fn,ms});return id;},clearTimeout:key=>timeouts.delete(key)};
  vm.createContext(context);vm.runInContext(code,context);const settle=()=>new Promise(r=>setImmediate(r));
  const h={context,counts,sessions,records,notices,locks,timeouts,intervals,api:context.practice,opened:()=>opened,listening:()=>Boolean(tuner),live:()=>controls.get('#practice-live').textContent,fail(e){failing=e;},
    // One round: the count ends, the player plays with this many cents off (null: silence), the bar runs out.
    async round(cents=0){counts.at(-1).on.onEnd({late:0});const plan=context.run.coverage.plan;for(let t=0;t<plan.at(-1).end+.32;t+=.02){now+=20;const n=plan.find(n=>t>=n.start&&t<n.end);if(n&&cents!==null)tuner?.(n.freq*2**(cents/1200),{valid:true,confidence:.99});}for(const fn of [...intervals.values()])fn();await settle();},
    async next(){const [key,{fn}]=[...timeouts][0];timeouts.delete(key);fn();await settle();},settle};
  return h;
}
test('the bar repeats with the microphone open, goes up, and ends as one entry',async()=>{
  const h=page();assert.match(h.api.html(),/从 75 BPM 开始/);await h.api.startPractice('microphone');assert.equal(h.counts.length,1);assert.match(h.api.html(),/bar-drill/);assert.deepEqual(h.locks,['on']);
  await h.round(-50);assert.equal(h.api.state().event,'miss');assert.match(h.api.html(),/偏低/);assert.match(h.api.hint(),/▼/);assert.equal(h.listening(),true,'the microphone stays open');assert.equal(h.intervals.size,0);assert.equal(h.context.prefs.bpm,75);assert.ok(h.api.review(),'the staff shows what went wrong');
  await h.next();assert.equal(h.counts.length,2);assert.ok(h.api.review(),'still there while counting');near(h.counts[1].length,4*60/75);
  await h.round();assert.equal(h.api.review()?.notes.length,2);await h.next();await h.round();assert.equal(h.api.state().event,'up');assert.equal(h.context.prefs.bpm,80);
  await h.next();near(h.counts.at(-1).length,3);await h.round();await h.next();await h.round();
  assert.equal(h.api.state(),undefined);assert.equal(h.api.ended().over,'done');assert.equal(h.listening(),false);assert.equal(h.opened(),1,'asked for the microphone once');assert.equal(h.timeouts.size,0);assert.deepEqual(h.locks,['on','off']);
  assert.match(h.api.html(),/第 2 小节练好了，已经到 80 BPM/);assert.deepEqual(h.records,[{2:''},{2:''}]);assert.equal(h.sessions.length,1);near(h.sessions[0].duration,3*3.2+2*3);assert.ok(h.sessions[0].score>70&&h.sessions[0].score<100);
  await h.api.startPractice('microphone');assert.equal(h.api.ended(),undefined);assert.equal(h.api.state().steps.length,1,'at full speed there is one step left');
});
test('stopping during a round, a pause or a count always closes the microphone and keeps what was reached',async()=>{
  const playing=page();await playing.api.startPractice('microphone');await playing.round(-50);await playing.next();playing.counts.at(-1).on.onEnd({late:0});await playing.api.finishPractice();
  assert.equal(playing.listening(),false);assert.equal(playing.intervals.size,0);assert.equal(playing.api.ended().over,'stopped');assert.deepEqual(playing.records,[{2:'E5l,F#5l'}]);assert.ok(playing.api.review());assert.equal(playing.live(),'准备好了，从第 2 小节开始。');
  const paused=page();await paused.api.startPractice('microphone');await paused.round();await paused.api.finishPractice();assert.equal(paused.timeouts.size,0,'no round is left waiting');assert.equal(paused.listening(),false);assert.deepEqual(paused.records,[{2:''}]);
  const counting=page();await counting.api.startPractice('microphone');await counting.api.finishPractice();assert.deepEqual(counting.records,[]);assert.deepEqual(counting.sessions,[]);assert.equal(counting.context.run,null);counting.counts[0].on.onEnd({late:0});assert.equal(counting.context.run,null);
  const hidden=page();await hidden.api.startPractice('microphone');await hidden.round();await hidden.api.hide();assert.match(hidden.api.html(),/离开应用时已自动停下/);assert.equal(hidden.listening(),false);
  assert.match(source,/visibilitychange',\(\)=>\{if\(!document\.hidden\|\|!drill\)return;/);
});
test('silence stops it after three rounds; a broken count ends it too',async()=>{
  const h=page();await h.api.startPractice('microphone');for(let i=0;i<3;i++){await h.round(null);if(i<2){assert.equal(h.api.state().event,'unclear');await h.next();}}
  assert.equal(h.api.ended().over,'quiet');assert.equal(h.listening(),false);assert.deepEqual(h.records,[]);assert.equal(h.api.review(),null);assert.match(h.api.html(),/连续 3 遍没听清/);
  const cut=page();await cut.api.startPractice('microphone');await cut.round();await cut.next();cut.counts.at(-1).on.onEnd({error:{message:'声音被中断'}});await cut.settle();
  assert.deepEqual(cut.notices,['声音被中断']);assert.equal(cut.api.state(),undefined);assert.equal(cut.listening(),false);assert.equal(cut.timeouts.size,0);assert.equal(cut.sessions.length,1);
  const lost=page();await lost.api.startPractice('microphone');await lost.round();lost.fail(Error('没有声音'));await lost.next();await lost.settle();assert.deepEqual(lost.notices,['没有声音']);assert.equal(lost.api.state(),undefined);assert.equal(lost.listening(),false);
});
test('only a single bar is repeated, it can be switched off, and it always counts in',async()=>{
  const off=page({speedUp:false});assert.match(off.api.html(),/再来一遍/);await off.api.startPractice('microphone');assert.equal(off.api.state(),undefined);await off.round();assert.equal(off.timeouts.size,0);assert.equal(off.listening(),false);assert.equal(off.sessions.length,1);
  const whole=page();whole.context.prefs.barFocus=null;await whole.api.startPractice('microphone');assert.equal(whole.api.state(),undefined);
  const uncounted=page({countIn:false});await uncounted.api.startPractice('microphone');assert.equal(uncounted.counts.length,1,'a bar that starts again without warning cannot be played');
  assert.match(source,/countIn:true,speedUp:true,/);assert.match(source,/prefs\.speedUp=prefs\.speedUp!==false;/);assert.match(source,/data-pref="speedUp" \$\{prefs\.speedUp\?'checked':''\}>只练一小节时自动重复，拉准就加速/);assert.match(read('workspace-backup.js'),/'countIn','speedUp'\]/);
  assert.match(source,/audioPending\|\|run\|\|drill\|\|tuner/);for(const file of ['index.html','client.html'])assert.match(read(file),/bar-drill\.js/);assert.match(read('sw.js'),/"bar-drill\.js"/);
  const i18n={window:{}};i18n.globalThis=i18n;vm.runInNewContext(read('i18n.js'),i18n);const locale=i18n.SVLocale||i18n.window.SVLocale;for(const lang of ['en','ja','de'])assert.notEqual(locale.text('只练一小节时自动重复，拉准就加速',lang,'us'),'只练一小节时自动重复，拉准就加速');
});
