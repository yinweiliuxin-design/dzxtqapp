// V29.18: the practice log keeps the last play-alongs bar by bar and says where to start.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'),plain=value=>JSON.parse(JSON.stringify(value));
const source=read('dist/client.js'),box=vm.createContext({});for(const file of ['score-model.js','note-review.js','practice-log.js','bar-drill.js','daily-plan.js','replay.js','note-timing.js'])vm.runInContext(read('dist/'+file),box);
const {SVScoreModel:model,SVPracticeLog:log}=box;
function memory(start={}){const map=new Map(Object.entries(start));return {map,full:false,getItem:k=>map.has(k)?map.get(k):null,setItem(k,v){if(this.full)throw Error('quota');map.set(k,String(v));},removeItem:k=>map.delete(k)};}
let clock=0;const now=()=>new Date(Date.UTC(2026,11,23)+(clock++)*6e4).toISOString();
const entry=(song='S001',extra={})=>({song,meter:'4/4',semitone:0,tune:'abc',...extra});
const F='F#5l',G='G5h',X='A4o';

test('a bar is judged only when the player reached its end and half of it was heard',()=>{
  const plan=[['F#5',1],['G5',1],['A5',1],['R',2],['B5',2],['C5',2],['D5',2],['E5',3],['F5',3],['G5',4],['A4',5]].map(([pitch,bar],i)=>({i,pitch,bar,freq:pitch==='R'?0:model.frequency(pitch),start:i,end:i+1}));
  const say=(i,state,share)=>({i,bar:plan[i].bar,pitch:plan[i].pitch,state,share}),notes=[say(0,'low',.2),say(1,'high',.1),say(2,'ok',.9),null,say(4,'ok',.9),say(5,'unclear',null),say(6,'unclear',null),say(7,'ok',1),null,say(9,'unclear',null),say(10,'other',0)];
  assert.deepEqual(plain(log.marks(model.createCoverage(plan),notes)),{1:'G5h,F#5l',5:'A4o'},'worst first; bar 2 mostly unheard, bar 3 not finished, bar 4 unheard');
  assert.deepEqual(plain(log.marks(model.createCoverage([plan[0],plan[0]]),[say(0,'low',.2),say(0,'low',.1)])),{1:'F#5l'},'the same mistake counts once');
});
test('what is said about a bar follows its last five play-alongs',()=>{
  const kind=(...marks)=>log.verdict(marks).kind;
  assert.equal(kind('','','','',''),'steady');assert.equal(kind(''),'good');assert.equal(kind(F,F,'','',''),'better');assert.equal(kind('','',F,'',''),'mostly');
  assert.equal(kind(F,''),'better');assert.equal(kind(F,'',''),'better');assert.equal(kind('','','',F,''),'mostly');assert.equal(kind(F,'',G,''),'uneven');assert.equal(kind('','','',F),'last');assert.equal(kind(F),'last');
  const often=log.verdict([F,F,'',F+','+X,F]);assert.equal(often.kind,'often');assert.deepEqual(plain(often.note),{pitch:'F#5',state:'low'});assert.equal(log.verdict([F,X]).note.pitch,'A4','one each: the latest');
});
test('practice starts with the bar that goes wrong most and latest; nothing to do gives no bar',()=>{
  const start=bars=>log.first(log.rows(bars))?.bar??null;
  assert.equal(start({1:['','','','',''],2:[F,F,'',F,F],3:[F,F,'','',''],4:['','',F,'','']}),2,'the drawing on the options page');
  assert.equal(start({3:[F,'','','',X],7:['',F,F]}),7);assert.equal(start({9:[F],4:[F]}),4,'a tie goes to the earlier bar');assert.equal(start({9:[F,F],4:[F]}),9,'known better');
  assert.equal(start({1:[''],2:[F,'']}),null);assert.equal(start({}),null);assert.deepEqual([...log.rows({10:[''],2:[''],1:['']})].map(r=>r.bar),[1,2,10]);
});
test('the store keeps five marks a bar, separate for each meter and transposition, latest tune first',()=>{
  const storage=memory(),store=log.create({storage,now});for(let i=0;i<7;i++)assert.equal(store.record(entry(),{1:i<2?F:'',2:F}),true);store.record(entry(),{2:''});
  assert.deepEqual(plain(store.bars(entry())),{1:['','','','',''],2:[F,F,F,F,'']});store.record(entry('S001',{semitone:2}),{1:G});store.record(entry('S001',{meter:'3/4'}),{1:X});
  assert.deepEqual(plain(store.bars(entry('S001',{semitone:2}))),{1:[G]});assert.equal(store.state().tunes.length,3);assert.equal(store.state().tunes[0].meter,'3/4');store.record(entry(),{1:''});assert.equal(store.state().tunes[0].meter,'4/4');
  assert.equal(store.record(entry(),{}),false,'nothing judged, nothing kept');assert.deepEqual(plain(log.create({storage}).state()),plain(store.state()),'still there after the app was closed');
});
test('a rewritten tune starts again; the oldest tunes make room',()=>{
  const storage=memory(),store=log.create({storage,now});store.record(entry(),{1:F});assert.deepEqual(plain(store.bars(entry('S001',{tune:'new'}))),{});store.record(entry('S001',{tune:'new'}),{2:F});assert.deepEqual(plain(store.bars(entry('S001',{tune:'new'}))),{2:[F]});
  for(let i=0;i<log.TUNES+5;i++)store.record(entry('T'+i),{1:F});assert.equal(store.state().tunes.length,log.TUNES);assert.equal(store.state().tunes[0].song,'T'+(log.TUNES+4));
  const long=Object.fromEntries(Array.from({length:3000},(_,i)=>[i+1,'F#5l,G#5h,A#5o']));for(let i=0;i<30;i++)store.record(entry('L'+i),long);assert.ok(storage.getItem(log.KEY).length<=300000);assert.equal(store.state().tunes[0].song,'L29');
  assert.notEqual(log.fingerprint('A4:1 B4:1|0'),log.fingerprint('A4:1 B4:1|1'));assert.match(log.fingerprint(''),/^[a-z0-9]{1,16}$/);
});
test('damaged, foreign and newer data never break the page',()=>{
  const good={...entry(),at:'2026-12-23T00:00:00.000Z',bars:{1:[F]}};
  for(const raw of ['{','null','[]','{"schema":1}','{"schema":1,"tunes":{}}']){const store=log.create({storage:memory({[log.KEY]:raw}),now});assert.deepEqual(plain(store.state().tunes),[],raw);assert.equal(store.record(entry(),{1:F}),true,raw);}
  const mixed=[null,5,{...good,song:'<img>'},{...good,meter:'x'},{...good,semitone:9},{...good,at:'soon'},{...good,bars:[]},{...good,bars:{0:[F],x:[F],2:['<b>'],3:[],4:['','','','','','']}},good,{...good,bars:{9:[F]}}];
  assert.deepEqual(plain(log.validate({schema:1,tunes:mixed}).tunes),[good]);assert.throws(()=>log.validate({schema:2,tunes:[]}));
  const newer=memory({[log.KEY]:'{"schema":2,"tunes":[]}'}),store=log.create({storage:newer,now});assert.equal(store.record(entry(),{1:F}),false);assert.equal(newer.getItem(log.KEY),'{"schema":2,"tunes":[]}','data of a newer app is left alone');
});
test('without storage it still works until the app is closed; another tab and clearing are seen',()=>{
  const none=log.create({storage:null,now});assert.equal(none.record(entry(),{1:F}),false);assert.deepEqual(plain(none.bars(entry())),{1:[F]});assert.equal(none.clear().committed,false);
  const full=memory();full.full=true;const store=log.create({storage:full,now});assert.equal(store.record(entry(),{1:F}),false);assert.deepEqual(plain(store.bars(entry())),{1:[F]});
  const shared=memory(),a=log.create({storage:shared,now}),b=log.create({storage:shared,now});a.record(entry(),{1:F});b.record(entry(),{1:F});assert.deepEqual(plain(a.bars(entry())),{1:[F,F]});assert.equal(b.clear().committed,true);assert.deepEqual(plain(a.state().tunes),[]);assert.equal(shared.getItem(log.KEY),null);
});

/* ---- What is shown ---- */
const view=(bars,extra={})=>log.panel({lang:'zh',title:'小星星',bars,bpm:80,focus:null,brief:false,name:x=>x,...extra}),words=html=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
const drawn={1:['','','','',''],2:[F,F,'',F,F],3:[F,F,'','',''],4:['','',F,'','']};
test('the practice page names the bar, shows the marks in words and offers that bar more slowly',()=>{
  const html=view(drawn),text=words(html);assert.match(text,/《小星星》今天先练第 2 小节/);
  for(const part of ['一直很稳','常偏低：F♯5','进步了','基本拉准','只练第 2 小节 · 放慢到 60 BPM'])assert.ok(text.includes(part),part);
  assert.match(html,/data-action="review-bar" data-bar="2"/);assert.match(html,/aria-label="最近 5 次，从早到晚：偏低、偏低、拉准了、偏低、偏低"/);assert.equal(html.match(/<i /g).length,20);
  assert.match(words(view({2:[F]},{name:()=>'G#5'})),/上次偏低：G♯5/);assert.doesNotMatch(words(view({1:[F]},{bpm:30})),/放慢/,'30 BPM is the slowest');
  const fine=view({1:['']});assert.match(words(fine),/《小星星》最近都拉准了/);assert.doesNotMatch(fine,/<button/);assert.equal(view({}),'');
});
test('one bar alone shows only itself; a fresh result folds the log; a long tune shows what needs work',()=>{
  assert.match(words(view(drawn,{focus:{bar:2,last:2}})),/^第 2 小节最近几次 ▼ ▼ ✓ ▼ ▼ 常偏低：F♯5/);assert.equal(view(drawn,{focus:{bar:2,last:2}}).match(/<li>/g).length,1);assert.equal(view(drawn,{focus:{bar:9,last:9}}),'');assert.doesNotMatch(view(drawn,{focus:{bar:2,last:2}}),/<button/);
  assert.match(view(drawn,{brief:true}),/^<details class="practice-log">/);assert.match(words(view(drawn,{brief:true})),/^难点本 先练第 2 小节/);assert.doesNotMatch(view(drawn,{brief:true}),/<button/);
  const long=Object.fromEntries(Array.from({length:16},(_,i)=>[i+1,i%3===1?[F,F]:['','','']])),html=view(long),[before,after]=html.split('<details>');
  assert.deepEqual([...before.matchAll(/第 (\d+) 小节<\/span>/g)].map(m=>Number(m[1])),[2,5,8,11]);assert.match(after,/看全部 16 小节/);assert.equal(after.match(/<li>/g).length,16);
});
test('the top of the page names the bar as well, except while one bar is being practised',()=>{
  const hint=(bars,focus=null)=>log.hint({lang:'zh',bars,focus});assert.match(words(hint(drawn)),/^先练第 2 小节 ↓$/);assert.match(hint(drawn),/data-action="log-show"/);assert.equal(hint(drawn,{bar:2,last:2}),'');assert.equal(hint({1:['']}),'');assert.equal(hint({}),'');
  assert.match(source,/<span id="log-hint" data-i18n-ignore>\$\{logHint\(\)\}<\/span>/);assert.match(source,/\['log-hint',logHint\(\)\]/);
});
test('text from tunes is escaped and every language has every line',()=>{
  const evil='<img src=x onerror=alert(1)>"',html=view(drawn,{title:evil})+view({1:['']},{title:evil})+log.overview({lang:'zh',tunes:[{id:evil,title:evil,date:evil,semitone:0,bars:drawn,name:x=>x}]});assert.doesNotMatch(html,/<img/);assert.doesNotMatch(html,/data-id="[^"]*</);
  const shape=value=>typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,shape(v)])):typeof value,zh=plain(shape(log.copy('zh')));
  for(const lang of ['en','ja','de']){assert.deepEqual(plain(shape(log.copy(lang))),zh,lang);if(lang!=='ja')for(const bars of [drawn,{1:[F],2:[G],3:[X],4:[X,X],5:[G,G],6:[F,'',G,''],7:['']}])assert.doesNotMatch(view(bars,{lang,title:'X'})+view(bars,{lang,title:'X',brief:true})+view(bars,{lang,title:'X',focus:{bar:1,last:2}})+log.overview({lang,tunes:[{id:'a',title:'X',date:'',semitone:-2,bars,name:x=>x}]})+log.overview({lang,tunes:[]}),/[\u3400-\u9fff]/);}
});
test('the history page lists the tunes with a way in, and an empty log says what it is for',()=>{
  const html=log.overview({lang:'zh',tunes:[{id:'S001/4/4/2',title:'小星星',date:'12月23日',semitone:2,bars:drawn,name:()=>'G#5'},{id:'S002/3/4/0',title:'欢乐颂',date:'12月22日',semitone:0,bars:{1:['']},name:x=>x}]}),text=words(html);
  assert.match(text,/2 首/);assert.match(text,/12月23日 · 移调 \+2 半音 · 先练第 2 小节 · 常偏低：G♯5/);assert.match(text,/12月22日 · 最近都拉准了/);assert.match(html,/data-action="log-open" data-id="S001\/4\/4\/2" aria-label="去练《小星星》"/);assert.match(html,/data-action="log-clear"/);
  const none=log.overview({lang:'zh',tunes:[]});assert.match(words(none),/跟奏一次后，这里会记下哪几小节没拉准/);assert.doesNotMatch(none,/<button/);
});

/* ---- Practice page, with the real score, judgement and log ---- */
const from=source.indexOf('  const practicePositionKey='),until=source.indexOf('  function recordingPhrase()',from);
const workspaceState={module:{exports:{}}};vm.runInNewContext(read('dist/workspace-state.js'),workspaceState);
function page({melody='A4:1 B4:1 C5:1 D5:1 E5:2 F#5:2 G5:4',storage=memory()}={}){
  let at=1000,listen=null;const controls=new Map(),timers=new Map(),sessions=[];let timer=0;
  const context=vm.createContext({recordingSessionBusy:()=>false,E:String,SVBarDrill:box.SVBarDrill,SVDailyPlan:box.SVDailyPlan,SVReplay:box.SVReplay,SVNoteTiming:box.SVNoteTiming,SVScoreModel:model,SVNoteReview:box.SVNoteReview,SVPracticeLog:log,practiceLog:log.create({storage,now}),workspace:workspaceState.module.exports.create({storage:null}),
    run:null,runId:0,loopRequest:0,loopsPlaying:false,tuner:false,metro:false,chord:null,audioPending:0,page:'practice',svState:{songs:[]},songAvailable:()=>true,date:String,
    prefs:{song:'S001',bpm:60,meter:'4/4',from:1,to:0,semitone:0,repeat:false,countIn:false,a4:440,lang:'zh'},performance:{now:()=>at},document:{querySelectorAll:()=>[]},
    $:id=>{if(!controls.has(id))controls.set(id,{style:{},textContent:'',innerHTML:'',children:[]});return controls.get(id);},seconds:String,title:s=>s.title,isPracticePage:()=>true,practicePickup:()=>0,action:async value=>{sessions.push(value);return true;},notify(){},queueMicrotask,maybeBeginnerGuide(){},persist(){},render(){},scoreSVG:()=>'',noteCards:()=>'',SVPitch:{freqToNote:()=>null},
    engine:{stop(){},stopTuner(){listen=null;},startTuner:async fn=>{listen=fn;return {};},countIn:async(clicks,length,on)=>{on.onEnd({late:0});return {started:true};}},setInterval:fn=>{timers.set(++timer,fn);return timer;},clearInterval:key=>timers.delete(key)});
  const tune=id=>({id,title:'练习曲',melody:context.melody});context.melody=melody;context.song=()=>tune(context.prefs.song);
  context.rangeModel=()=>{const {prefs}=context,[numerator,denominator]=prefs.meter.split('/').map(Number),score=model.createScore(context.song(),{numerator,denominator});score.barCount=Math.ceil(score.totalTicks/score.ticksPerBar);const range=model.selectBars(score,prefs.from,prefs.to);return {score,range,plan:model.plan(range,prefs.bpm,prefs.a4,prefs.semitone)};};
  context.finger=()=>()=>null;context.shownPitch=name=>context.prefs.semitone?model.transposeName(name,context.prefs.semitone):name;
  vm.runInContext(source.slice(from,until)+'\nglobalThis.practice={startPractice,finishPractice,loggedTunes,logPanel,currentReview};',context);const {practice}=context;
  // Plays the passage: `bend(note)` is how many cents off, or null for silence; `until` stops early.
  async function play(bend=()=>0,until=Infinity){
    await practice.startPractice('microphone');const {plan}=context.run.coverage,start=at,end=Math.min(until,plan.at(-1).end+.25);
    while((at-start)/1000<end){at+=50;const t=(at-start)/1000-.0425,n=plan.find(n=>t>=n.start&&t<n.end),off=n?bend(n):null;listen?.(off===null?0:n.freq*2**(off/1200),{valid:off!==null,confidence:.95});}
    await practice.finishPractice();
  }
  return {context,practice,play,storage,bars:()=>plain(context.practiceLog.state().tunes[0]?.bars||{}),panel:()=>words(controls.get('#practice-log').innerHTML)};
}
const flat=n=>n.pitch==='F#5'?-50:0;
test('play-alongs are remembered bar by bar and the page says where to start',async()=>{
  const h=page();for(let i=0;i<3;i++)await h.play(flat);assert.deepEqual(h.bars(),{1:['','',''],2:[F,F,F],3:['','','']});assert.match(h.panel(),/^难点本 先练第 2 小节/,'folded next to the fresh result');
  h.context.prefs.bpm=70;assert.match(words(h.practice.logPanel()),/《练习曲》今天先练第 2 小节.*常偏低：F♯5.*只练第 2 小节 · 放慢到 55 BPM/,'the marks stay when the speed changes');
  const later=page({storage:h.storage});assert.match(words(later.practice.logPanel()),/今天先练第 2 小节/,'after the app was closed');
});
test('one bar alone adds to that bar only; stopping halfway and silence add nothing false',async()=>{
  const h=page();await h.play(flat);Object.assign(h.context.prefs,{from:2,to:2,bpm:45});await h.play();assert.deepEqual(h.bars(),{1:[''],2:[F,''],3:['']});
  Object.assign(h.context.prefs,{from:1,to:0,bpm:60});await h.play(flat,6.5);assert.deepEqual(h.bars(),{1:['',''],2:[F,''],3:['']},'bar 2 was not finished');
  const quiet=page();await quiet.play(()=>null);assert.deepEqual(quiet.bars(),{});await quiet.practice.startPractice('microphone');await quiet.practice.finishPractice();assert.deepEqual(quiet.bars(),{});
});
test('another meter, key or a rewritten tune does not borrow old marks',async()=>{
  const h=page();await h.play(flat);const other=(key,value)=>{const old=h.context.prefs[key];h.context.prefs[key]=value;const text=h.practice.logPanel();h.context.prefs[key]=old;return text;};
  assert.equal(other('meter','2/4'),'');assert.equal(other('semitone',2),'');assert.equal(other('song','S002'),'');assert.notEqual(other('a4',442),'');
  h.context.prefs.semitone=2;await h.play(flat);assert.match(words(h.practice.logPanel()),/上次偏低：G♯5/,'the note as it is shown');h.context.prefs.semitone=0;
  h.context.svState.songs=[{id:'S001',title:'练习曲',melody:h.context.melody}];assert.deepEqual([...h.practice.loggedTunes()].map(t=>t.id),['S001/4/4/2','S001/4/4/0']);
  h.context.svState.songs[0].melody='A4:4';assert.equal(h.practice.loggedTunes().length,0);h.context.svState.songs=[];assert.equal(h.practice.loggedTunes().length,0);h.context.melody='A4:4';assert.equal(h.practice.logPanel(),'');
});
test('it is loaded, kept offline, exported and cleared with the other records',()=>{
  for(const file of ['index.html','client.html']){const html=read('dist/'+file);assert.ok(html.indexOf('practice-log.js')>html.indexOf('note-review.js')&&html.indexOf('practice-log.js')<html.indexOf('client.js?'),file);}
  assert.match(read('dist/sw.js'),/"practice-log\.js"/);assert.match(source,/workspaces:workspace\.state\(\),practiceLog:practiceLog\.state\(\),/);assert.match(source,/if\(!practiceLog\.clear\(\)\.committed\)throw/);
  assert.match(source,/async 'log-open'\(el\)\{[^\n]*await openLogged\(entry\);/);assert.match(source,/async function openLogged\([\s\S]{0,900}?noteReview=null;drillEnd=null;persist\(\);\n  \}/,'the way in from the settings page shows the log, not the last result');
  for(const page of ['collection','privacy'])assert.match(read('editions/cn/legal/'+page+'.html'),/难点本/);
});
