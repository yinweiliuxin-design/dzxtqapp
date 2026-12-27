// V29.19: one bar repeats by itself and gets faster whenever it was in tune twice in a row. V29.20: up to four bars, chosen on the score.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=file=>fs.readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');
const box={};box.globalThis=box;vm.createContext(box);for(const file of ['score-model.js','note-review.js','practice-log.js','bar-drill.js','daily-plan.js','replay.js','note-timing.js','workspace-state.js'])vm.runInContext(read(file),box);
const {SVScoreModel:model,SVBarDrill:drill,SVNoteReview:review,SVPracticeLog:log}=box;
const LANGS=['zh','en','ja','de'],plain=value=>JSON.parse(JSON.stringify(value)),near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} ≠ ${b}`);
const note={i:1,bar:2,pitch:'F#5',state:'low',share:.2,cents:-52,hz:718},describe=n=>({name:n.pitch,place:null,heard:'G5'});
const play=(state,...marks)=>marks.reduce((s,mark)=>drill.judge(s,{marks:mark===undefined?{}:{2:mark},note:mark?note:null,seconds:1}),state);

test('the speeds go up by 5 BPM and end exactly on the speed of the passage',()=>{
  assert.deepEqual(plain(drill.speeds(60,80)),[60,65,70,75,80]);assert.deepEqual(plain(drill.speeds(67,80)),[67,72,77,80]);
  assert.deepEqual(plain(drill.speeds(55,72)),[55,60,65,72],'no last step of only 2 BPM');assert.deepEqual(plain(drill.speeds(80,80)),[80]);assert.deepEqual(plain(drill.speeds(90,80)),[90]);
  for(let goal=30;goal<=240;goal++){const list=drill.speeds(review.slower(goal),goal);assert.ok(list.length<=8,goal+': '+list);assert.equal(list.at(-1),goal);for(let i=1;i<list.length;i++)assert.ok(list[i]>list[i-1],goal+': '+list);}
});
test('two rounds in tune in a row go up; a miss stays and starts the count again; an unclear round changes nothing',()=>{
  let s=drill.create({from:2,bpm:60,goal:70});assert.equal(drill.speed(s),60);
  s=play(s,'');assert.equal(s.event,'once');assert.equal(drill.speed(s),60);
  s=play(s,'F#5l');assert.equal(s.event,'miss');assert.equal(s.clean,0);assert.equal(drill.speed(s),60);
  s=play(s,'',undefined);assert.equal(s.event,'unclear');assert.equal(s.clean,1,'what was in tune still counts');
  s=play(s,'');assert.equal(s.event,'up');assert.equal(drill.speed(s),65);assert.equal(s.clean,0);assert.equal(s.over,null);
  s=play(s,'','');assert.equal(drill.speed(s),70);s=play(s,'','');assert.equal(s.over,'done');
  const before=plain(s=drill.create({from:2,bpm:60,goal:70}));play(s,'');assert.deepEqual(plain(s),before,'a state is never changed in place');
});
test('it stops by itself: three rounds without a clear sound, ten minutes, or being told to',()=>{
  const s=drill.create({from:2,bpm:60,goal:80});
  assert.equal(play(s,undefined,undefined).over,null);assert.equal(play(s,undefined,undefined,undefined).over,'quiet');assert.equal(play(s,undefined,undefined,'F#5l',undefined,undefined).over,null,'in a row');
  assert.equal(drill.judge(s,{marks:{2:''},seconds:599}).over,null);assert.equal(drill.judge(s,{marks:{2:''},seconds:600}).over,'time');
  assert.equal(drill.judge(play(drill.create({from:2,bpm:80,goal:80}),''),{marks:{2:''},seconds:900}).over,'done','finishing counts more than the clock');
  assert.equal(drill.stop(s).over,'stopped');assert.equal(drill.stop(drill.stop(s,'hidden')).over,'hidden');
});
test('however long it went on, the practice log gets one mark, or two when the bar is done',()=>{
  const s=drill.create({from:2,bpm:75,goal:80});
  assert.deepEqual(plain(drill.records(drill.stop(s))),[]);assert.deepEqual(plain(drill.records(drill.stop(play(s,'','F#5l','F#5l')))),[{2:'F#5l'}]);assert.deepEqual(plain(drill.records(drill.stop(play(s,'F#5l','',undefined)))),[{2:''}]);
  const done=play(s,'F#5l','','','','');assert.equal(done.over,'done');assert.deepEqual(plain(drill.records(done)),[{2:''},{2:''}]);
  // After four bad play-alongs, finishing the bar at full speed takes it off the list of bars to practise.
  assert.equal(log.verdict(['F#5l','F#5l','F#5l',...drill.records(done).map(marks=>marks[2])]).kind,'better');
});
test('speeds at which the microphone cannot judge the bar are left out',()=>{
  const plan=(melody,bpm)=>model.plan(model.selectBars(model.createScore(melody,{numerator:4,denominator:4})),bpm);
  assert.equal(model.judgeable(plan('A4:1 B4:1 C5:1 D5:1',240)),true);const fast='A4:0.25 B4:0.25 C5:0.25 D5:0.25 E5:0.25 D5:0.25 C5:0.25 B4:0.25 A4:0.25 B4:0.25 C5:0.25 D5:0.25 E5:0.25 D5:0.25 C5:0.25 B4:0.25';
  assert.equal(model.judgeable(plan(fast,60)),true);assert.equal(model.judgeable(plan(fast,80)),false);assert.equal(model.judgeable(plan('R:4',60)),false,'nothing to judge');
  const hears=bpm=>model.judgeable(plan(fast,bpm)),s=drill.create({from:2,bpm:60,goal:80,hears});assert.deepEqual(plain(s.steps),[60,65]);assert.equal(s.limited,true);assert.equal(play(s,'','','','').over,'limited');
  assert.equal(drill.create({from:1,bpm:90,goal:120,hears}),null,'then the bar is played once, as before');
});
test('every message exists in four languages and nothing is left out',()=>{
  const keys=o=>Object.keys(o).sort().join();for(const lang of LANGS)assert.equal(keys(drill.copy(lang)),keys(drill.copy('zh')),lang);
  const s=drill.create({from:2,bpm:60,goal:70}),last=play(s,'','','','');
  for(const lang of LANGS){
    const view={lang,describe},states=[s,play(s,''),play(s,'F#5l'),play(s,undefined),play(s,'',''),last,play(last,'')];
    const seen=states.map(state=>drill.says(state,view));assert.equal(new Set(seen).size,seen.length,lang);
    for(const html of [...seen,...states.map(state=>drill.panel(state,view)),...states.flatMap(state=>[true,false].map(resting=>drill.chip(state,{...view,resting}))),drill.ready(s,70,lang)]){assert.ok(html.length>3);assert.doesNotMatch(html,/undefined|NaN|\[object/);if(lang!=='zh'&&lang!=='ja')assert.doesNotMatch(html,/[\u3000-\u9fff]/);}
    for(const over of ['done','limited','stopped','quiet','time','hidden']){const o=drill.outcome({...s,over},lang);assert.ok(o.title&&o.text);assert.equal(o.done,over==='done'||over==='limited');assert.doesNotMatch(o.title+o.text,/undefined/);}
  }
  assert.equal(drill.says(play(s,'F#5l'),{lang:'zh',describe}),'F♯5 偏低，手指往琴马方向挪一点。留在 60 BPM 再来一遍。');
  assert.equal(review.nudge({...note,pitch:'E5',state:'high'},{lang:'zh',name:'E5',place:{string:'E',finger:0}}),'E5 偏高，空弦先调音，按弦的话手指往琴头方向退一点。');
  assert.equal(review.nudge({...note,state:'other'},{lang:'zh',name:'F#5',heard:'G5',place:{string:'E',finger:1}}),'F♯5 拉成了别的音，听到的是 G5。');
});
test('after a finished bar the way back is the main button; otherwise the last round can still be looked at',()=>{
  const base={review:{notes:[note],selected:null},focus:{bar:2,last:2,back:{bpm:80}},bpm:80,from:2,to:2,lang:'zh',describe},s=drill.create({from:2,bpm:75,goal:80});
  const done=review.panel({...base,outcome:drill.outcome({...s,over:'done'},'zh')});assert.match(done,/button primary small" data-action="review-back"/);assert.match(done,/第 2 小节练好了/);assert.doesNotMatch(done,/note-review-counts/);
  const stopped=review.panel({...base,outcome:drill.outcome({...s,over:'stopped'},'zh')});assert.match(stopped,/第 2 小节练到 75 BPM/);assert.match(stopped,/note-review-counts/);assert.match(stopped,/button secondary small" data-action="review-back"/);
  const quiet=review.panel({...base,review:null,outcome:drill.outcome({...s,over:'quiet'},'zh')});assert.match(quiet,/连续 3 遍没听清/);assert.doesNotMatch(quiet,/review-clear/);
  assert.match(review.panel({...base,review:null,ready:drill.ready(s,80,'zh')}),/自动重复/);assert.match(review.panel({...base,review:null}),/再来一遍/);
});

/* ---- The practice page ---- */
const source=read('client.js'),from=source.indexOf('  const practicePositionKey='),until=source.indexOf('  function recordingPhrase()',from);
const code=source.slice(from,until)+'\nglobalThis.practice={startPractice,finishPractice,chooseBar,pickOnStaff,barKeys,hearAgain,pickNote,practisePassage,endListening,listening:()=>listening,currentFocus,panel:logPanel,state:()=>drill?.state,ended:()=>drillEnd?.state,review:currentReview,html:reviewPanel,hint:logHint,skip:()=>drill?.skip?.(),turn:()=>drill?.turn,hide(){drill.state=SVBarDrill.stop(drill.state,"hidden");return finishPractice();}};';
function page({melody='A4:1 B4:1 C5:1 D5:1 E5:2 F#5:2',bpm=75,goal=80,bar=2,last=bar,speedUp=true,countIn=true,hearFirst='off',volume=.75}={}){
  let now=1000,id=0,tuner=null,opened=0,failing=null,mute=null;let takes=0,stops=0;const played=[],demos=[],order=[],controls=new Map(),intervals=new Map(),timeouts=new Map(),counts=[],sessions=[],records=[],notices=[],locks=[];
  const score=model.createScore(melody,{numerator:4,denominator:4});score.barCount=Math.ceil(score.totalTicks/score.ticksPerBar);
  const context={E:String,SVScoreModel:model,SVNoteReview:review,SVPracticeLog:log,SVBarDrill:drill,SVDailyPlan:box.SVDailyPlan,SVReplay:box.SVReplay,SVNoteTiming:box.SVNoteTiming,workspace:box.SVWorkspaces.create({storage:null}),run:null,runId:0,loopRequest:0,loopsPlaying:false,tuner:false,metro:false,chord:null,audioPending:0,page:'practice',
    prefs:{song:'X',bpm,meter:'4/4',from:bar,to:last,semitone:0,repeat:false,countIn,speedUp,hearFirst,preset:'Acoustic',demoVoice:'violin-sample',a4:440,lang:'zh',barFocus:{song:'X',meter:'4/4',bar,last,back:{from:1,to:0,bpm:goal}},effects:{volume}},
    performance:{now:()=>now},document:{querySelectorAll:()=>[]},navigator:{wakeLock:{request:async()=>{locks.push('on');return {release:async()=>{locks.push('off');}};}}},
    $:key=>{if(key==='#note-review .bar-drill')return null;if(!controls.has(key))controls.set(key,{style:{},textContent:'',innerHTML:'',children:[]});return controls.get(key);},seconds:String,song:()=>({id:'X',melody}),isPracticePage:()=>context.page==='practice',
    rangeModel:()=>{const range=model.selectBars(score,context.prefs.from,context.prefs.to);return {score,range,plan:model.plan(range,context.prefs.bpm)};},
    action:async value=>{sessions.push(value);return true;},notify:message=>notices.push(message),persist(){},render(){},userError:e=>e.message,capture:null,capturePending:false,saving:false,T:x=>x,queueMicrotask,maybeBeginnerGuide(){},
    engine:{stop(){stops++;},recordTake(){const take={id:++takes};return {mark(ago){take.ago=ago;},finish:()=>take};},playTake:async(take,on)=>{if(mute)throw mute;order.push('mine');played.push({take,on});return {started:true};},setPreset(){},setEffects(){},play:async(plan,on)=>{if(mute)throw mute;order.push('hear');demos.push({plan:plain(plan),on});return {started:true};},stopTuner(){tuner=null;},startTuner:async fn=>{opened++;tuner=fn;return {};},countIn:async(clicks,length,on)=>{if(failing)throw failing;order.push('count');counts.push({length,on});return {started:true};}},
    SVPitch:{freqToNote:()=>null},practiceLog:{record:(entry,marks)=>records.push(plain(marks)),bars:()=>({})},practicePickup:()=>0,title:s=>s.id,shownPitch:x=>x,finger:()=>()=>null,scoreSVG:()=>'',noteCards:()=>'',
    setInterval:fn=>{intervals.set(++id,fn);return id;},clearInterval:key=>intervals.delete(key),setTimeout:(fn,ms)=>{timeouts.set(++id,{fn,ms});return id;},clearTimeout:key=>timeouts.delete(key)};
  context.recordingSessionBusy=()=>false;vm.createContext(context);vm.runInContext(code,context);const settle=()=>new Promise(r=>setImmediate(r));
  const h={context,counts,sessions,records,notices,locks,timeouts,intervals,api:context.practice,opened:()=>opened,listening:()=>Boolean(tuner),live:()=>controls.get('#practice-live').textContent,fail(e){failing=e;},demos,order,played,takes:()=>takes,stops:()=>stops,mute(e){mute=e;},hear(hz){tuner?.(hz,{valid:true,confidence:.99});},
    // One round: the count ends, the player plays with this many cents off (null: silence), the bar runs out.
    async round(bend=0){const off=n=>typeof bend==='function'?bend(n):bend;counts.at(-1).on.onEnd({late:0});const plan=context.run.coverage.plan;for(let t=0;t<plan.at(-1).end+.32;t+=.02){now+=20;const n=plan.find(n=>t>=n.start&&t<n.end);const cents=n?off(n):null;if(cents!==null)tuner?.(n.freq*2**(cents/1200),{valid:true,confidence:.99});}for(const fn of [...intervals.values()])fn();await settle();},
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
test('only chosen bars are repeated, it can be switched off, and it always counts in',async()=>{
  const off=page({speedUp:false});assert.match(off.api.html(),/再来一遍/);await off.api.startPractice('microphone');assert.equal(off.api.state(),undefined);await off.round();assert.equal(off.timeouts.size,0);assert.equal(off.listening(),false);assert.equal(off.sessions.length,1);
  const whole=page();whole.context.prefs.barFocus=null;await whole.api.startPractice('microphone');assert.equal(whole.api.state(),undefined);
  const uncounted=page({countIn:false});await uncounted.api.startPractice('microphone');assert.equal(uncounted.counts.length,1,'a bar that starts again without warning cannot be played');
  assert.match(source,/countIn:true,speedUp:true,/);assert.match(source,/prefs\.speedUp=prefs\.speedUp!==false;/);assert.match(source,/data-pref="speedUp" \$\{prefs\.speedUp\?'checked':''\}>谱面上选一到四小节时自动重复，拉准就加速/);assert.match(read('workspace-backup.js'),/'countIn','speedUp','replayBeat','beatSound'\]/);
  assert.match(source,/audioPending\|\|run\|\|drill\|\|tuner/);for(const file of ['index.html','client.html'])assert.match(read(file),/bar-drill\.js/);assert.match(read('sw.js'),/"bar-drill\.js"/);
  const i18n={window:{}};i18n.globalThis=i18n;vm.runInNewContext(read('i18n.js'),i18n);const locale=i18n.SVLocale||i18n.window.SVLocale;for(const lang of ['en','ja','de'])assert.notEqual(locale.text('谱面上选一到四小节时自动重复，拉准就加速',lang,'us'),'谱面上选一到四小节时自动重复，拉准就加速');
});

/* ---- Up to four bars, chosen on the score ---- */
const LONG='A4:4 B4:4 C5:4 D5:4 E5:4 F#5:4 G5:4 A5:4';
const chosen=h=>{const {from,to,bpm}=h.context.prefs;return [from,to,bpm];};
test('a round counts when every bar is in tune; one wrong bar is a miss, one unclear bar changes nothing',()=>{
  const s=drill.create({from:2,to:4,bars:[2,3,4],bpm:60,goal:70}),round=(state,marks)=>drill.judge(state,{marks,note:{...note,bar:3},seconds:1}),good={2:'',3:'',4:''};
  let t=round(s,good);assert.equal(t.event,'once');t=round(t,{2:'',3:'F#5l',4:''});assert.equal(t.event,'miss');assert.equal(t.clean,0);
  t=round(round(s,good),{2:'',4:''});assert.equal(t.event,'unclear');assert.equal(t.clean,1);assert.equal(round(s,{2:'F#5l'}).event,'miss','a wrong note that was heard counts, whatever else was not');
  t=round(round(s,good),good);assert.equal(t.event,'up');assert.deepEqual(plain(drill.records(drill.stop(round(t,{2:'',3:'F#5l'})))),[{2:'',3:'F#5l',4:''}],'the latest mark of each bar');
  assert.equal(drill.create({from:2,to:3,bars:[],bpm:60,goal:70}),null,'only rests');assert.equal(round(drill.create({from:2,to:3,bars:[2],bpm:60,goal:70}),{2:''}).event,'once','a bar of rests needs no mark');
  assert.match(drill.says(round(s,{2:'',3:'F#5l',4:''}),{lang:'zh',describe}),/^第 3 小节的 F♯5 偏低/,'in a passage the sentence says where');
});
test('the messages name the passage, in four languages',()=>{
  const s=drill.create({from:2,to:3,bars:[2,3],bpm:60,goal:70}),view={describe};
  for(const [lang,name] of [['zh','第 2–3 小节'],['en','Bars 2–3'],['ja','2〜3小節目'],['de','Takte 2–3']]){
    for(const over of ['done','limited','stopped'])assert.ok(drill.outcome({...s,over},lang).title.startsWith(name),lang+' '+over);
    assert.match(drill.ready(s,70,lang).toLowerCase(),new RegExp(name.toLowerCase()));assert.match(drill.long(2,9,80,lang),/2[–〜]9/);assert.notEqual(drill.ready(s,70,lang),drill.ready({...s,to:2},70,lang));
    for(const text of [drill.says(play(s,'F#5l'),{...view,lang}),drill.ready(s,70,lang),drill.long(2,9,80,lang)]){assert.doesNotMatch(text,/undefined|NaN/);if(lang==='en'||lang==='de')assert.doesNotMatch(text,/[\u3000-\u9fff]/);}
    const tips=[drill.tip(1,8,8,lang),drill.tip(2,2,8,lang),drill.tip(2,3,8,lang),drill.tip(1,8,8,lang,true)];assert.equal(new Set(tips).size,4,lang);assert.equal(drill.tip(1,1,1,lang),'','nothing to choose in a tune of one bar');
  }
  assert.equal(drill.outcome({...s,to:2,over:'done'},'en').title,'Bar 2 is done, at 60 BPM');assert.equal(drill.outcome({...s,over:'done'},'en').title,'Bars 2–3 are done, at 60 BPM');
});
test('the first tap takes a bar, the next one everything between, a third starts again',async()=>{
  assert.deepEqual([[1,8,5],[5,5,2],[5,5,7],[2,5,3],[4,4,4]].map(([a,b,bar])=>plain(drill.pick(a,b,bar))),[[5,5],[2,5],[5,7],[3,3],[4,4]]);
  const h=page({melody:LONG,bpm:80});Object.assign(h.context.prefs,{barFocus:null,from:1,to:0});assert.match(h.api.hint(),/点谱面选小节/);
  await h.api.chooseBar(5);assert.deepEqual(chosen(h),[5,5,60],'slower to begin with');assert.deepEqual(plain(h.api.currentFocus().back),{from:1,to:0,bpm:80});assert.match(h.api.hint(),/再点一个小节/);assert.match(h.api.html(),/现在只练第 5 小节，从 60 BPM 开始/);
  await h.api.chooseBar(4);assert.deepEqual(chosen(h),[4,5,60]);assert.match(h.api.html(),/现在只练第 4–5 小节.*每一小节都拉准算一遍.*直到 80 BPM/);assert.match(h.api.html(),/回到原来的段落 · 80 BPM/);
  h.context.prefs.bpm=50;await h.api.chooseBar(7);assert.deepEqual(chosen(h),[7,7,50],'a slower speed the player set stays');h.context.prefs.bpm=75;await h.api.chooseBar(2);
  assert.deepEqual(chosen(h),[2,7,80],'more than four bars keep the speed');assert.match(h.api.html(),/选四小节以内/);await h.api.startPractice('microphone');assert.equal(h.api.state(),undefined,'and are played once');await h.api.finishPractice();
  await h.api.chooseBar(1);assert.deepEqual(chosen(h),[1,1,60]);await h.api.chooseBar(4);assert.deepEqual(chosen(h),[1,4,60]);assert.ok(h.api.currentFocus());
  const own=page({melody:LONG,bpm:80});Object.assign(own.context.prefs,{barFocus:null,from:3,to:6});await own.api.chooseBar(4);assert.deepEqual(plain(own.api.currentFocus().back),{from:3,to:6,bpm:80},'back to the passage set before');
  Object.assign(own.context.prefs,{barFocus:null,from:3,to:3,bpm:80});await own.api.chooseBar(4);assert.deepEqual(chosen(own),[3,4,60]);assert.deepEqual(plain(own.api.currentFocus().back),{from:1,to:0,bpm:80});
});
test('chosen bars repeat together from their first bar; every bar gets its own mark',async()=>{
  const h=page({melody:LONG,bpm:120,goal:125,bar:2,last:3});const key=vm.runInContext('practicePositionKey()',h.context);h.context.workspace.savePosition(key,2.5,4);
  await h.api.startPractice('microphone');assert.equal(h.context.run.offset,0,'not from where the demo was stopped');assert.equal(h.context.run.coverage.plan.length,2);
  await h.round(n=>n.bar===3?-50:0);assert.equal(h.api.state().event,'miss');assert.match(h.api.html(),/第 3 小节的 C5 偏低/);await h.next();await h.round();await h.next();await h.round();assert.equal(h.context.prefs.bpm,125);
  await h.next();await h.round();await h.next();await h.round();assert.equal(h.api.ended().over,'done');assert.match(h.api.html(),/第 2–3 小节练好了，已经到 125 BPM/);assert.deepEqual(h.records,[{2:'',3:''},{2:'',3:''}]);assert.equal(h.sessions.length,1);assert.equal(h.live(),'准备好了，从第 2 小节开始。');
  const silent=page({melody:LONG,bar:2,last:3});await silent.api.startPractice('microphone');await silent.round(n=>n.bar===3?null:0);assert.equal(silent.api.state().event,'unclear','half of it is not enough');await silent.api.finishPractice();assert.deepEqual(silent.records,[{2:''}]);
  const old=page({melody:LONG});delete old.context.prefs.barFocus.last;assert.deepEqual(plain(old.api.currentFocus()),{song:'X',meter:'4/4',bar:2,back:{from:1,to:0,bpm:80},last:2},'chosen with V29.19');
  for(const broken of ['x',5,[],{}]){old.context.prefs.barFocus=broken;assert.equal(old.api.currentFocus(),null,'damaged settings are ignored');}
  const fast='A4:4 '+'B4:0.25 C5:0.25 '.repeat(8).trim(),mixed=page({melody:fast,bpm:80,goal:90,bar:1,last:2});await mixed.api.startPractice('microphone');assert.equal(mixed.api.state(),undefined,'every bar has to be slow enough to judge');
});
test('a tap chooses bars or notes, never both, and nothing changes while the microphone listens',async()=>{
  const h=page({melody:LONG,bpm:80});Object.assign(h.context.prefs,{barFocus:null,from:1,to:0});
  const box=(left,top,right,bottom)=>({getBoundingClientRect:()=>({left,top,right,bottom})}),numbers=[1,2].map((n,i)=>({...box(100*i,20,100*i+40,36),dataset:{bar:String(n)}})),notes=[{...box(10,30,30,90),dataset:{pick:'0'}}];
  const staff={querySelectorAll:selector=>selector==='.bar-pick'?numbers:notes},tap=async(x,y,on=null)=>{h.api.pickOnStaff({clientX:x,clientY:y,target:{closest:selector=>selector==='.score-scroll'?staff:selector==='.bar-pick'?on:null}});await h.settle();};
  await tap(300,200);assert.deepEqual(chosen(h),[1,0,80]);await tap(120,30);assert.deepEqual(chosen(h),[1,0,80],'without a result only the bar itself is tapped');await tap(120,30,numbers[1]);assert.deepEqual(chosen(h),[2,2,60]);
  const whole=()=>Object.assign(h.context.prefs,{barFocus:null,from:1,to:0,bpm:80});whole();await h.api.startPractice('microphone');h.counts.at(-1).on.onEnd({late:0});await h.api.chooseBar(3);assert.deepEqual(chosen(h),[1,0,80]);assert.match(h.notices.at(-1),/先点“停止”/);assert.ok(h.context.run);
  await h.round(n=>n.i?0:-50);assert.ok(h.api.review());h.api.review().selected=null;await tap(20,60);assert.equal(h.api.review().selected,0,'a note opens its advice');assert.deepEqual(chosen(h),[1,0,80]);assert.match(h.api.hint(),/先练第 1 小节|点小节数字/);
  await tap(144,12);assert.deepEqual(chosen(h),[2,2,60],'near a number is the bar');h.context.capture={};await h.api.chooseBar(5);assert.deepEqual(chosen(h),[2,2,60]);assert.match(h.notices.at(-1),/请先停止并保存录制/);
});
test('the score works from the keyboard: arrows move, Enter or space chooses',async()=>{
  const h=page({melody:LONG,bpm:80});Object.assign(h.context.prefs,{barFocus:null,from:1,to:0});let at=null;const picks=Array.from({length:8},(_,i)=>({dataset:{bar:String(i+1)},focus(){at=i+1;},closest:selector=>selector==='.score-scroll'?{querySelectorAll:()=>picks}:picks[i]}));
  const press=async(bar,key,more={})=>{let kept=true;h.api.barKeys({target:picks[bar-1],key,preventDefault(){kept=false;},...more});await h.settle();return kept;};
  assert.equal(await press(1,'ArrowRight'),false);assert.equal(at,2);await press(8,'ArrowRight');assert.equal(at,2,'stops at the end');await press(3,'End');assert.equal(at,8);await press(3,'Home');assert.equal(at,1);assert.equal(await press(3,'Tab'),true);assert.equal(await press(3,'Enter',{ctrlKey:true}),true);
  assert.equal(await press(3,'Enter'),false);assert.deepEqual(chosen(h),[3,3,60]);await press(6,' ',{repeat:true});assert.deepEqual(chosen(h),[3,3,60]);await press(6,' ');assert.deepEqual(chosen(h),[3,6,60]);
  assert.match(source,/document\.addEventListener\('keydown',barKeys\);/);assert.match(source,/async 'choose-all'\(\)\{if\(!mayChoose\(\)\)return;const bpm=currentFocus\(\)\?\.back\.bpm\|\|prefs\.bpm;prefs\.barFocus=null;await practisePassage\(\{from:1,to:0,bpm\},\{stay:true\}\);\}/);
});

/* ---- The app plays the bars first, then it is the player's turn ---- */
test('when the bars are played first: every round, only after a miss, or never',()=>{
  const s=drill.create({from:2,bpm:60,goal:70}),missed=play(s,'F#5l'),good=play(s,'');
  assert.deepEqual([s,missed,good].map(x=>plain(drill.FIRST).map(first=>Boolean(drill.plays(x,first)))),[[true,false,false],[true,true,false],[true,false,false]]);assert.equal(Boolean(drill.plays(play(s,undefined),'miss')),false,'not after a round nobody could judge');
  for(const lang of ['zh','en','ja','de']){
    const view={lang,describe,first:'every',turn:'count'},html=drill.panel(s,view),words=drill.copy(lang).hear;
    assert.equal((html.match(/<li/g)||[]).length,4);assert.match(html,new RegExp(`aria-current="step">${words.turns[1]}<`));assert.equal((html.match(/aria-current/g)||[]).length,1);assert.ok(html.includes(words.mic));
    const off=drill.panel(s,{...view,first:'off'});assert.doesNotMatch(off,/drill-turns/);assert.ok(!off.includes(words.mic));
    const ready=plain(drill.FIRST).map(first=>drill.ready(s,70,lang,first));assert.equal(new Set(ready).size,3);assert.equal(ready[2],drill.ready(s,70,lang));assert.ok(ready[0].startsWith(ready[2]));
    const chip=drill.chip(missed,{...view,turn:'hear',resting:true});assert.match(chip,/data-action="drill-skip"/);assert.ok(chip.includes(words.chip));assert.doesNotMatch(chip,/▼/);assert.match(drill.chip(missed,{...view,turn:'rest',resting:true}),/▼/);
    const setting=drill.setting('miss',{lang});assert.match(setting,/<option value="miss" selected>/);assert.equal((setting.match(/<option/g)||[]).length,3);assert.doesNotMatch(setting,/disabled/);assert.match(drill.setting('off',{lang,off:true}),/ disabled>/);
    for(const text of [html,chip,setting,...ready,words.failed]){assert.doesNotMatch(text,/undefined|NaN/);if(lang==='en'||lang==='de')assert.doesNotMatch(text,/[\u3000-\u9fff]/);}
  }
});
test('listen, count, play: every round plays the same bars at the speed of that round, and what the speaker plays is not judged',async()=>{
  const h=page({hearFirst:'every'});assert.match(h.api.html(),/每遍先放示范，再轮到你拉/);await h.api.startPractice('microphone');
  assert.deepEqual(h.order,['hear']);assert.equal(h.counts.length,0,'the count waits');assert.equal(h.api.turn(),'hear');assert.equal(h.listening(),true,'asked for once, at the start');assert.equal(h.context.run,null);assert.equal(h.live(),'先听一遍示范，这时不用拉。');assert.match(h.api.hint(),/先听示范.*直接拉/);
  assert.equal(h.demos[0].on.voice,'violin-sample');assert.ok(!h.demos[0].on.loop);near(h.demos[0].plan.at(-1).end,3.2);h.hear(200);h.demos[0].on.onPosition(4,.5,3.2);
  h.demos[0].on.onEnd();await h.settle();assert.deepEqual(h.order,['hear','count']);assert.equal(h.api.turn(),'count');h.demos[0].on.onEnd();await h.settle();assert.equal(h.counts.length,1,'it ends once');assert.equal(h.context.run.coverage.plan.length,2);
  await h.round();assert.equal(h.api.state().event,'once','the wrong note from the speaker did not count');assert.equal(h.api.turn(),'rest');assert.match(h.api.hint(),/再来一遍/);
  await h.next();assert.deepEqual(h.order,['hear','count','hear']);h.demos[1].on.onEnd();await h.settle();await h.round();assert.equal(h.context.prefs.bpm,80);
  await h.next();near(h.demos[2].plan.at(-1).end,3);h.demos[2].on.onEnd();await h.settle();await h.round();await h.next();h.demos[3].on.onEnd();await h.settle();await h.round();
  assert.equal(h.api.ended().over,'done');assert.equal(h.opened(),1);assert.equal(h.demos.length,4);assert.deepEqual(h.records,[{2:''},{2:''}]);near(h.sessions[0].duration,2*3.2+2*3);assert.equal(h.api.turn(),undefined);
});
test('only after a miss: the first round and a round after one in tune start with the count',async()=>{
  const h=page({hearFirst:'miss'});await h.api.startPractice('microphone');assert.deepEqual(h.order,['count']);await h.round(-50);await h.next();assert.deepEqual(h.order,['count','hear']);assert.ok(h.api.review(),'the wrong note is still marked while it is played');
  h.demos[0].on.onEnd();await h.settle();await h.round();await h.next();assert.deepEqual(h.order,['count','hear','count','count']);await h.round(null);await h.next();assert.equal(h.demos.length,1);await h.api.finishPractice();
});
test('a player can skip it or stop during it; an interruption ends the drill',async()=>{
  const h=page({hearFirst:'every'});await h.api.startPractice('microphone');h.api.skip();await h.settle();assert.equal(h.counts.length,1);h.demos[0].on.onEnd();await h.settle();assert.equal(h.counts.length,1);h.api.skip();await h.settle();assert.equal(h.counts.length,1,'only while it plays');
  await h.round();await h.next();assert.equal(h.demos.length,2,'only this round');await h.api.finishPractice();assert.equal(h.listening(),false);assert.equal(h.api.ended().over,'stopped');h.demos[1].on.onEnd();h.api.skip();await h.settle();assert.equal(h.counts.length,1);assert.equal(h.context.run,null);assert.deepEqual(h.records,[{2:''}]);
  const first=page({hearFirst:'every'});await first.api.startPractice('microphone');await first.api.finishPractice();assert.deepEqual(first.records,[]);assert.deepEqual(first.sessions,[],'listening alone is not practice');assert.deepEqual(first.locks,['on','off']);
  const gone=page({hearFirst:'every'});await gone.api.startPractice('microphone');await gone.api.hide();assert.match(gone.api.html(),/离开应用时已自动停下/);assert.equal(gone.listening(),false);
  const cut=page({hearFirst:'every'});await cut.api.startPractice('microphone');cut.demos[0].on.onEnd({error:{message:'声音被中断'}});await cut.settle();assert.deepEqual(cut.notices,['声音被中断']);assert.equal(cut.listening(),false);assert.equal(cut.api.state(),undefined);assert.equal(cut.counts.length,0);
  assert.match(source,/'drill-skip'\(\)\{const go=drill\?\.skip;if\(!go\)return;engine\.stop\(\);go\(\);/);
});
test('without sound the drill goes on: a demonstration that fails is left out, and none is tried at volume 0',async()=>{
  const h=page({hearFirst:'every'});h.mute(Error('采样加载失败'));await h.api.startPractice('microphone');await h.settle();assert.equal(h.counts.length,1);assert.match(h.notices[0],/示范没能播放/);assert.doesNotMatch(h.api.html(),/drill-turns/);h.mute(null);await h.round();await h.next();assert.equal(h.demos.length,0,'not tried again');assert.equal(h.notices.length,1);await h.api.finishPractice();
  await h.api.startPractice('microphone');assert.equal(h.demos.length,1,'the next drill tries again');await h.api.finishPractice();
  const silent=page({hearFirst:'every',volume:0});assert.doesNotMatch(silent.api.html(),/先放示范/);await silent.api.startPractice('microphone');assert.deepEqual(silent.order,['count']);assert.deepEqual(silent.notices,[]);
  const once=page({hearFirst:'every',speedUp:false});await once.api.startPractice('microphone');assert.deepEqual(once.order,['count'],'it belongs to bars that repeat');
});
test('the choice is kept, travels with a backup, and the preview violin waits for its turn',()=>{
  assert.match(source,/speedUp:true,hearFirst:'every',/);assert.match(source,/if\(!SVBarDrill\.FIRST\.includes\(prefs\.hearFirst\)\)prefs\.hearFirst='every';/);assert.match(source,/if\(key==='hearFirst'\)\{if\(!SVBarDrill\.FIRST\.includes\(value\)\)return;/);
  assert.match(read('workspace-backup.js'),/hearFirst:\['every','miss','off'\]/);assert.match(fs.readFileSync(new URL('../../tools/online-preview/violin-demo.js',import.meta.url),'utf8'),/status\(\)\.playing\?null:/);
  const i18n={window:{}};i18n.globalThis=i18n;vm.runInNewContext(read('i18n.js'),i18n);const locale=i18n.SVLocale||i18n.window.SVLocale,text='先听一遍示范，这时不用拉。';assert.ok(source.includes(text));for(const lang of ['en','ja','de'])assert.notEqual(locale.text(text,lang,'us'),text);
});

/* ---- Listening again (V29.23) ---- */
test('after a play-along the whole passage can be heard as it should sound and as it was played',async()=>{
  const h=page({speedUp:false,melody:'A4:1 B4:1 C5:1 D5:1 E5:2 F#5:2'});await h.api.startPractice('microphone');await h.round(n=>n.i===5?-50:0);
  assert.equal(h.order.at(-1),'count','a result makes no sound by itself');const {sound,selected}=h.api.review();assert.equal(selected,5);assert.equal(sound.take.id,1);near(sound.take.ago,0);assert.match(h.api.html(),/data-id="demo" aria-pressed="false"[^]*示范[^]*我刚才拉的/);
  await h.api.hearAgain('demo');assert.equal(h.demos.length,1);assert.deepEqual(h.demos[0].plan.map(n=>n.i),[4,5]);assert.match(h.api.html(),/data-id="demo" aria-pressed="true"/);h.demos[0].on.onEnd();assert.equal(h.api.listening(),null);
  await h.api.hearAgain('mine');assert.equal(h.played[0].take.id,1);assert.ok(h.played[0].on.from<=0&&h.played[0].on.to>3.2);await h.api.hearAgain('mine');assert.equal(h.api.listening(),null,'the same button stops');assert.equal(h.played.length,1);
  await h.api.hearAgain('mine');await h.api.hearAgain('demo');assert.equal(h.api.listening().what,'demo');h.played[1].on.onEnd();assert.equal(h.api.listening().what,'demo','what was replaced says nothing any more');
  await h.api.startPractice('microphone');assert.equal(h.api.listening(),null);assert.equal(h.api.review(),null);
});
test('one note: first the demonstration, then the player, unless something else is chosen meanwhile',async()=>{
  const h=page({speedUp:false});await h.api.startPractice('microphone');await h.round(n=>n.i===5?-50:0);const before=h.order.length;
  h.api.pickNote(5);await h.settle();assert.deepEqual(h.order.slice(before),['hear']);assert.deepEqual(h.demos[0].plan.map(n=>[n.i,n.start]),[[5,0]]);assert.equal(h.api.listening().part,'demo');
  h.demos[0].on.onEnd();assert.equal(h.timeouts.size,1);await h.next();assert.deepEqual(h.order.slice(before),['hear','mine']);assert.equal(h.api.listening().part,'mine');assert.match(h.api.hint(),/♪ 我刚才拉的/,'above the staff it says which one is heard');near(h.played[0].on.to-h.played[0].on.from,1.55);assert.ok(Math.abs(h.played[0].on.from-1.6)<.15);
  h.played[0].on.onEnd();assert.equal(h.api.listening(),null);assert.doesNotMatch(h.api.hint(),/♪/);
  h.api.pickNote(4);await h.settle();h.demos.at(-1).on.onEnd();h.api.pickNote(5);await h.settle();assert.equal(h.timeouts.size,0,'the second half of the first note is given up');assert.equal(h.played.length,1);
  h.api.endListening();h.context.prefs.effects.volume=0;const quiet=h.order.length;h.api.pickNote(4);await h.settle();assert.equal(h.api.review().selected,4);assert.equal(h.order.length,quiet,'at volume 0 a tap only shows the note');
  h.context.prefs.effects.volume=.75;h.mute(Error('没有声音'));h.api.pickNote(4);await h.settle();assert.deepEqual(h.notices,['没有声音']);assert.equal(h.api.listening(),null);
});
test('during a drill the last round can be heard; that ends the drill, and only the last take is kept',async()=>{
  const h=page();await h.api.startPractice('microphone');assert.doesNotMatch(h.api.html(),/data-action="hear"/,'nothing to hear yet');await h.round(-50);assert.match(h.api.html(),/停下来，听听刚才拉的/);
  await h.next();await h.round();await h.next();await h.api.hearAgain('mine');assert.equal(h.api.state(),undefined);assert.equal(h.listening(),false,'the microphone is closed first');assert.equal(h.timeouts.size,0);
  assert.equal(h.played.length,1);assert.equal(h.played[0].take.id,2);assert.equal(h.api.ended().over,'stopped');assert.equal(h.api.review().sound.take.id,2);
  const silent=page();await silent.api.startPractice('microphone');await silent.round();await silent.next();await silent.round(null);await silent.api.finishPractice();assert.equal(silent.api.review().sound.take.id,1,'marks and sound are of the same round');
});
test('the sound is dropped with another passage or speed, on leaving the page and when the result is cleared, and is never stored',async()=>{
  const h=page({speedUp:false});await h.api.startPractice('microphone');await h.round();const result=h.api.review();assert.ok(result.sound);h.context.prefs.bpm=90;assert.equal(h.api.review(),null);h.context.prefs.bpm=75;assert.ok(h.api.review());assert.equal(result.sound,null,'it does not come back');assert.doesNotMatch(h.api.html(),/data-action="hear"/);
  assert.equal([...source.matchAll(/await finishPractice\(\);if\(noteReview\)noteReview\.sound=null;/g)].length,2,'changing the page and changing the workspace');assert.match(source,/'review-clear'\(\)\{endListening\(\);noteReview=null;/);
  assert.doesNotMatch(read('replay.js'),/localStorage|indexedDB|fetch\(|XMLHttpRequest/);assert.match(source,/audibleActions=new Set\(\['play','hear','review-note','review-next',/);
  for(const file of ['index.html','client.html']){const html=read(file);assert.ok(html.indexOf('replay.js')>0&&html.indexOf('replay.js')<html.indexOf('client.js?'),file);}assert.match(read('sw.js'),/"replay\.js"/);
});
test('practising one bar while something is being heard stops it and still knows the way back',async()=>{
  const h=page({speedUp:false,melody:LONG}),{prefs}=h.context,back={from:1,to:0,bpm:75};Object.assign(prefs,{from:1,to:0,barFocus:null});await h.api.startPractice('microphone');await h.round(n=>n.i===5?-50:0);
  for(const what of ['mine','demo','note']){
    Object.assign(prefs,{from:1,to:0,bpm:75,barFocus:null});if(!h.api.review()?.sound){await h.api.startPractice('microphone');await h.round(n=>n.i===5?-50:0);}await h.api.hearAgain(what);assert.equal(h.api.listening().what,what);
    prefs.barFocus={song:'X',meter:'4/4',bar:6,last:6,back};await h.api.practisePassage({from:6,to:6,bpm:60},{stay:true});assert.equal(h.api.listening(),null,what);assert.deepEqual(plain(h.api.currentFocus()?.back),back,what);
  }
  assert.match(source,/'review-bar'\(el\)\{[^\n]*prefs\.barFocus=\{[^\n]*await practisePassage\(/,'the button works in this order');
});
