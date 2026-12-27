// V29.21: the home page makes a short practice list for the day from the practice log and leads through it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'),plain=value=>JSON.parse(JSON.stringify(value));
const source=read('dist/client.js'),box=vm.createContext({});for(const file of ['score-model.js','note-review.js','practice-log.js','bar-drill.js','daily-plan.js','replay.js','note-timing.js','workspace-state.js'])vm.runInContext(read('dist/'+file),box);
const {SVScoreModel:model,SVPracticeLog:log,SVDailyPlan:daily}=box;
const NOW=new Date(2026,11,23,18,0),ago=(days,hour=9)=>new Date(2026,11,23-days,hour).toISOString(),F='F#5l',G='G5h';
const tune=(song,bars,extra={})=>({id:song+'/4/4/0',song,meter:'4/4',semitone:0,tune:'abc',title:song,name:x=>x,at:ago(0),bars,seconds:()=>24,...extra});
const list=(tunes,minutes=10,extra={})=>daily.build({tunes,minutes,now:NOW,...extra}),brief=plan=>[...plan.items].map(i=>[i.kind,i.song,i.kind==='spot'&&i.from+'-'+i.to,i.minutes].filter(Boolean).join(' '));
const words=html=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
const store=plan=>plain(plan);

test('the list tunes first, takes the places that need work from different tunes, and ends with a whole tune',()=>{
  const plan=list([tune('A',{2:[F,F,F],5:[F,F],7:['','']}),tune('B',{1:[G]})]);
  assert.deepEqual(brief(plan),['tune 1','spot A 2-2 4','spot B 1-1 4','whole A 1']);assert.equal(plan.day,'2026-12-23');assert.equal(plan.at,null);
  assert.deepEqual(brief(list([tune('A',{2:[F,F,F],5:[F]})])),['tune 1','spot A 2-2 4','spot A 5-5 4','whole A 1'],'one tune only: its next place');
});
test('it never takes longer than chosen, and the time goes to the difficult places',()=>{
  const many=['A','B','C','D','E','F'].map((s,i)=>tune(s,{2:[F,F],5:[F],8:[G]},{at:ago(i),seconds:()=>i%2?24:130}));
  for(const minutes of daily.MINUTES)for(const tunes of [many,many.slice(0,1),many.slice(1,2),many.map(t=>({...t,bars:{1:['','']}}))]){
    const plan=list(tunes,minutes),sum=plan.items.reduce((n,i)=>n+i.minutes,0);assert.ok(sum<=minutes,minutes+': '+brief(plan));assert.ok(plan.items.every(i=>Number.isInteger(i.minutes)&&i.minutes>=1&&(i.kind!=='spot'||i.minutes<=5)));
    assert.equal(plan.items[0].kind,'tune');assert.equal(plan.items.at(-1).kind,'whole');
  }
  assert.deepEqual(brief(list(many.slice(1,2),5)),['tune 1','spot B 2-2 3','whole B 1']);assert.equal(list(many.slice(1,2),20).items.filter(i=>i.kind==='spot').length,3);
});
test('two difficult bars side by side are one place; a tune left alone for days gets its turn',()=>{
  const [spot]=daily.spots([tune('A',{3:[F,F],4:[G],6:['']})],NOW);assert.deepEqual([spot.from,spot.to,spot.why],[3,4,'often']);
  assert.deepEqual(daily.spots([tune('A',{1:[F],2:[F,F],3:[F]})],NOW).map(s=>s.from+'-'+s.to).join(),'1-2,3-3','no more than two');
  const fresh=tune('A',{1:['','',F]}),old=tune('B',{1:[F,'',G,'']},{at:ago(6)});assert.ok(log.verdict(fresh.bars[1]).weight>log.verdict(old.bars[1]).weight);assert.equal(daily.spots([fresh,old],NOW)[0].tune.song,'B');
  assert.equal(daily.daysSince(ago(1,23),new Date(2026,11,23,0,5)),1,'calendar days, not 24 hours');assert.equal(daily.daysSince(ago(-1),NOW),0);
});
test('nothing difficult: whole tunes, the one not played for longest first; no record: no list',()=>{
  const plan=list([tune('A',{1:['']}),tune('B',{1:['','']},{at:ago(2)}),tune('C',{1:['']},{at:ago(9)}),tune('D',{1:['']},{at:ago(12)})]);
  assert.deepEqual(brief(plan),['tune 1','whole D 1','whole C 1','whole B 1']);assert.equal(list([]),null);
  assert.deepEqual(brief(list([tune('A',{1:['']})],10,{tuned:true})),['whole A 1'],'the second list of a day does not tune again');
});
test('the kept list is the same all day and gone the next; damage and lost tunes do no harm',()=>{
  const tunes=[tune('A',{2:[F,F]}),tune('B',{1:[G]})],plan=list(tunes);plan.at=2;plan.items[0].done=true;
  assert.deepEqual(plain(daily.read(store(plan),tunes,NOW)),plain(plan));assert.deepEqual(plain(daily.read(store(plan),[tune('A',{2:['','']}),tunes[1]],NOW)),plain(plan),'a better record does not change it');
  assert.equal(daily.read(store(plan),tunes,new Date(2026,11,24,0,1)),null);
  const less=daily.read(store(plan),[tunes[0]],NOW);assert.deepEqual(brief(less),['tune 1','spot A 2-2 4','whole A 1']);assert.equal(less.at,null,'the one that was on is gone');
  assert.equal(daily.read(store(plan),[tune('A',{2:[F]},{tune:'new'})],NOW),null,'rewritten tune');
  for(const bad of [null,5,'x',[],{},{...store(plan),items:'x'},{...store(plan),minutes:7},{...store(plan),items:[null,5,{kind:'spot'},{...store(plan).items[1],from:-1},{...store(plan).items[1],spent:'1'}]}])assert.equal(daily.read(bad,tunes,NOW),null);
  const odd=store(plan);odd.items[1].note={pitch:'<b>',state:'low'};odd.at='1';const kept=daily.read(odd,tunes,NOW);assert.equal(kept.at,null);assert.equal(kept.items[1].why,'uneven');assert.equal(kept.items[1].note,null);
});
test('an item is done when it worked or its time is over; going on ticks what was tried',()=>{
  const tunes=[tune('A',{2:[F,F]}),tune('B',{1:[G]})],fresh=()=>list(tunes),A={song:'A',meter:'4/4',semitone:0},spot={seconds:30,from:2,to:2};
  let plan=fresh();assert.equal(daily.practised(plan,A,spot),false,'not on the list yet');plan.at=1;assert.equal(daily.remaining(plan,A),240);
  assert.equal(daily.practised(plan,{...A,song:'B'},spot),false);assert.equal(daily.remaining(plan,{...A,semitone:2}),0);assert.equal(daily.practised(plan,A,spot),true);assert.equal(plan.items[1].spent,30);assert.equal(plan.items[1].done,false);assert.equal(daily.remaining(plan,A),210);
  daily.practised(plan,A,{...spot,from:3,to:3,passed:true});assert.equal(plan.items[1].done,false,'another bar');daily.practised(plan,A,{...spot,from:1,to:3,passed:true});assert.equal(plan.items[1].done,true);assert.equal(daily.remaining(plan,A),0,'nothing is cut short any more');
  plan=fresh();plan.at=1;daily.practised(plan,A,{...spot,seconds:240});assert.equal(plan.items[1].done,true,'time is over');
  plan=fresh();plan.at=3;daily.practised(plan,A,{seconds:20,from:1,to:4});assert.equal(plan.items[3].done,false);daily.practised(plan,A,{seconds:20,from:1,to:4,through:true});assert.equal(plan.items[3].done,true);
  plan=fresh();plan.at=0;daily.leave(plan);assert.equal(plan.items[0].done,true,'only the player can judge the strings');plan.at=1;daily.leave(plan);assert.equal(plan.items[1].done,false,'skipped');daily.practised(plan,A,{...spot,seconds:59});daily.leave(plan);assert.equal(plan.items[1].done,false,'hardly begun');daily.practised(plan,A,{...spot,seconds:1});daily.leave(plan);assert.equal(plan.items[1].done,true);
  assert.equal(daily.open(plan),2);assert.equal(daily.open(plan,3),2,'back to what was left out');for(const item of plan.items)item.done=true;assert.equal(daily.open(plan),-1);assert.equal(daily.complete(plan),true);
});
test('another number of minutes keeps what was finished today and plans only the time that is left',()=>{
  const tunes=[tune('A',{2:[F,F],6:[F]}),tune('B',{1:[G]})],sum=plan=>plan.items.reduce((n,i)=>n+i.minutes,0),to=(plan,minutes)=>daily.resize(plan,{minutes,tunes,now:NOW}),plan=list(tunes);
  assert.deepEqual(brief(plan),['tune 1','spot A 2-2 4','spot B 1-1 4','whole A 1']);plan.items[2].spent=70;const less=to(plan,5);assert.deepEqual(brief(less),['tune 1','spot A 2-2 3','whole A 1'],'nothing finished: a shorter list');
  plan.items[2].spent=0;plan.items[1].spent=70;assert.equal(to(plan,5).items[1].spent,70,'the time already spent is kept');plan.items[1].spent=200;assert.equal(to(plan,5).items[1].done,true,'and is enough for a shorter item');
  plan.items[0].done=plan.items[1].done=true;const more=to(plan,20);assert.deepEqual(brief(more).slice(0,2),['tune 1','spot A 2-2 4']);assert.equal(more.items.filter(i=>i.kind==='tune').length,1);assert.equal(new Set(brief(more).map(x=>x.replace(/ \d+$/,''))).size,more.items.length,'nothing twice');assert.ok(sum(more)<=20&&sum(more)>10);
  const five=to(plan,5);assert.deepEqual(brief(five),['tune 1','spot A 2-2 4']);assert.equal(daily.complete(five),true,'five minutes are over');for(const minutes of daily.MINUTES)assert.ok(sum(to(plan,minutes))<=minutes);
  for(let open=0;open<2;open++)for(let used=1;used<=20;used++){const odd=list(tunes);odd.items[0].done=!open;Object.assign(odd.items[1],{done:true,minutes:used});for(const minutes of daily.MINUTES){const next=to(odd,minutes);assert.ok(next.items.every(i=>i.minutes>=1),`${used} of ${minutes}: ${brief(next)}`);assert.ok(sum(next)<=Math.max(minutes,used+1));}}
  plan.items[0].done=false;assert.equal(to(plan,15).items[0].kind,'tune','a skipped tuning stays first');assert.equal(to(list(tunes,10,{tuned:true}),15).items.some(i=>i.kind==='tune'),false);
});
test('the card says what to do and why, in four languages, and keeps foreign text harmless',()=>{
  const tunes=[tune('小星星',{2:[F,F,F]}),tune('欢乐颂',{1:[G]},{at:ago(4)})],plan=list(tunes),card=(p=plan,lang='zh')=>daily.card({lang,plan:p,tunes,minutes:10}),text=words(card());
  assert.match(text,/^今天练什么 今天练 10 分钟 每天最多 5 分钟 10 分钟 15 分钟 20 分钟 1 调好四根弦 G、D、A、E 1 分钟 2 《小星星》第 2 小节 常偏低：F♯5 4 分钟 3 《欢乐颂》第 1 小节 上次偏高：G5 · 4 天没练了 4 分钟 4 《小星星》整首拉一遍 看看接起来稳不稳 1 分钟 开始$/);
  assert.match(card(),/<option value="10" selected>/);assert.match(card(),/data-action="plan-open" data-id="1" aria-label="《小星星》第 2 小节，常偏低：F♯5，4 分钟"/);
  plan.at=1;plan.items[0].done=true;assert.match(words(card()),/✓ 调好四根弦/);assert.match(words(card()),/继续 还剩 9 分钟$/);assert.match(card(),/is-next" data-action="plan-open" data-id="1"/);assert.match(card(),/aria-label="4 项里完成了 1 项"><i style="width:10%"/);assert.match(card(),/aria-label="调好四根弦，G、D、A、E，1 分钟，已完成"/);
  plan.items[1].spent=130;assert.match(words(card()),/还剩 7 分钟$/);for(const item of plan.items)item.done=true;assert.match(words(card()),/今天的练完了/);assert.match(words(card()),/再来一组 明天会按难点本重新排。$/);
  const none=daily.card({lang:'zh',plan:null,tunes:[],minutes:10});assert.match(words(none),/^今天练什么 第一次练，先走这三步 1 调好四根弦 G、D、A、E › 2 跟一节空弦课 看老师怎么拉，再跟着慢慢拉 › 3 选一首曲子，跟奏一遍 从入门曲目开始就好 › /);assert.deepEqual([...none.matchAll(/data-(?:go|action)="([\w-]+)"(?: data-id="([\w-]+)")?/g)].map(m=>[m[1],m[2]].filter(Boolean).join(' ')),['tuner','open-lesson single-open','library']);assert.doesNotMatch(none,/<select/);
  const evil='<img src=x onerror=alert(1)>"',bad=[tune('A',{2:[F]},{title:evil})];assert.doesNotMatch(daily.card({lang:'en',plan:list(bad),tunes:bad,minutes:10}),/<img/);
  const shape=value=>typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,shape(v)])):typeof value,zh=plain(shape(daily.copy('zh')));
  for(const lang of ['en','ja','de']){assert.deepEqual(plain(shape(daily.copy(lang))),zh,lang);const plain2=[tune('X',{2:[F],3:[F,F],6:[F,'',G,'']}),tune('Y',{1:['']},{at:ago(5)})],p=list(plain2,20);p.at=1;if(lang!=='ja')assert.doesNotMatch(daily.card({lang,plan:p,tunes:plain2,minutes:20})+daily.step({lang,plan:p}),/[\u3400-\u9fff]/,lang);}
});
test('the line above the play buttons says how far it got and where the button leads',()=>{
  const tunes=[tune('A',{2:[F,F]}),tune('B',{1:[G]})],plan=list(tunes),line=(live=0)=>words(daily.step({lang:'zh',plan,live}));assert.equal(line(),'');
  plan.at=0;assert.equal(line(),'1 今天第 1 项，共 4 项 四根弦都调准后继续 调好了，下一项');plan.at=1;assert.equal(line(),'2 今天第 2 项，共 4 项 大约练 4 分钟 先跳过');assert.match(line(59),/大约练 4 分钟 先跳过$/);assert.match(line(61),/练了 1 分钟，共 4 分钟 下一项$/);assert.match(line(125),/练了 2 分钟，共 4 分钟 下一项$/);
  plan.items[1].done=true;assert.equal(line(),'✓ 今天第 2 项，共 4 项 这一项完成了 下一项');plan.at=3;assert.match(line(),/先跳过|回练习单/);assert.match(line(),/回练习单$/,'nothing after it');
});

/* ---- In the app: the real client code with the log, the drill and the page around it ---- */
const from=source.indexOf('  const practicePositionKey='),until=source.indexOf('  function recordingPhrase()',from),acts=source.slice(source.indexOf("    'plan-open':"),source.indexOf("    'log-show'()"));
function app(){
  const storage={map:new Map(),getItem(k){return this.map.get(k)??null;},setItem(k,v){this.map.set(k,String(v));},removeItem(k){this.map.delete(k);}},visited=[],notices=[],saved=[];let at=1000;
  const songs=[{id:'A',title:'甲',melody:'A4:1 B4:1 C5:1 D5:1 E5:2 F#5:2 G5:4',practice:{}},{id:'B',title:'乙',melody:'D5:2 E5:2 F#5:4 D5:4 A4:4',practice:{}}],stamp=new Date();
  const context=vm.createContext({recordingSessionBusy:()=>false,E:String,SVBarDrill:box.SVBarDrill,SVDailyPlan:daily,SVReplay:box.SVReplay,SVScoreModel:model,SVNoteReview:box.SVNoteReview,SVPracticeLog:log,practiceLog:log.create({storage,now:()=>stamp.toISOString()}),workspace:box.SVWorkspaces.create({storage:null}),stopWorkspaceAudio:async()=>{},practiceMeter:()=>'4/4',
    run:null,runId:0,loopRequest:0,loopsPlaying:false,tuner:false,metro:false,chord:null,audioPending:0,capture:null,capturePending:false,saving:false,page:'home',svState:{songs},songAvailable:()=>true,date:String,T:x=>x,
    prefs:{song:'A',bpm:80,meter:'4/4',from:1,to:0,semitone:0,repeat:false,countIn:true,speedUp:true,planMinutes:10,a4:440,lang:'zh'},performance:{now:()=>at},document:{querySelectorAll:()=>[]},window:{scrollTo(){}},location:{hash:'#home'},history:{pushState(a,b,hash){context.location.hash=hash;}},
    $:()=>({style:{},dataset:{},textContent:'',innerHTML:'',focus(){},scrollIntoView(){}}),seconds:String,title:s=>s.title,isPracticePage:()=>context.page==='practice',practicePickup:()=>0,action:async()=>true,notify:x=>notices.push(x),queueMicrotask,setInterval,clearInterval,setTimeout,clearTimeout,maybeBeginnerGuide(){},persist(){saved.push(plain(context.prefs.dailyPlan||null));},render(){},scoreSVG:()=>'',noteCards:()=>'',SVPitch:{freqToNote:()=>null},engine:{stop(){},stopTuner(){}}});
  context.song=()=>songs.find(s=>s.id===context.prefs.song);context.navigate=async id=>{visited.push(id);await context.api.finishPractice();context.page=id;};
  context.rangeModel=()=>{const {prefs}=context,score=model.createScore(context.song(),{numerator:4,denominator:4});score.barCount=Math.ceil(score.totalTicks/score.ticksPerBar);const range=model.selectBars(score,prefs.from,prefs.to);return {score,range,plan:model.plan(range,prefs.bpm)};};
  vm.runInContext(source.slice(from,until)+'\nconst planActions={'+acts+'};globalThis.api={finishPractice,dailyPlan,keptPlan,planCard,planStep,planPractised,currentFocus,drillState,usualSpeed,logEntry,openLogged,loggedTunes,actions:planActions};',context);
  const entry=id=>context.api.logEntry(songs.find(s=>s.id===id),'4/4',0),h={context,visited,notices,saved,api:context.api,act:context.api.actions,record:(id,bars)=>context.practiceLog.record(entry(id),bars),entry,where:()=>[context.page,context.prefs.song,context.prefs.from,context.prefs.to,context.prefs.bpm].join(' ')};return h;
}
test('“start” leads through the list: strings, places at a slower speed, the whole tune, and home again',async()=>{
  const h=app();assert.match(words(h.api.planCard()),/第一次练，先走这三步/);h.record('A',{1:[''][0],2:F});h.record('B',{3:G});assert.equal(h.context.prefs.dailyPlan,undefined,'nothing is kept before it begins');assert.match(words(h.api.planCard()),/《乙》第 3 小节.*《甲》第 2 小节/);
  h.record('A',{2:F});assert.match(words(h.api.planCard()),/《甲》第 2 小节.*《乙》第 3 小节/,'until then it follows the log');
  await h.act['plan-start']();assert.equal(h.context.page,'tuner');assert.match(words(h.api.planStep()),/今天第 1 项/);h.record('A',{2:''});h.record('A',{2:''});assert.match(words(h.api.planCard()),/《甲》第 2 小节/,'now it stays');
  await h.act['plan-next']();assert.equal(h.where(),'practice A 2 2 60');assert.deepEqual(plain(h.api.currentFocus().back),{from:1,to:0,bpm:80});assert.equal(h.api.drillState().limit,240);assert.match(words(h.api.planStep()),/^2 今天第 2 项/);
  h.api.planPractised(h.entry('A'),{seconds:50,from:2,to:2,passed:true});assert.match(words(h.api.planStep()),/这一项完成了 下一项/);assert.equal(h.api.drillState().limit,0);
  await h.act['plan-next']();assert.equal(h.where(),'practice B 3 3 60','the usual speed is 80, not the slow one before');await h.act['plan-next']();assert.equal(h.where(),'practice A 1 0 80');assert.equal(h.api.currentFocus(),null);assert.match(words(h.api.planStep()),/回练习单$/);
  h.api.planPractised(h.entry('A'),{seconds:9,from:1,to:3,through:true});await h.act['plan-next']();assert.equal(h.context.page,'home');assert.match(words(h.api.planCard()),/继续 还剩 4 分钟/,'the one that was skipped');assert.equal(h.api.planStep(),'');
  await h.act['plan-start']();assert.equal(h.where(),'practice B 3 3 60');h.api.planPractised(h.entry('B'),{seconds:240,from:3,to:3});await h.act['plan-next']();assert.match(words(h.api.planCard()),/今天的练完了/);
  await h.act['plan-again']();assert.doesNotMatch(words(h.api.planCard()),/调好四根弦|练完了/);assert.deepEqual(h.visited,['tuner','practice','practice','practice','home','practice','home']);
});
test('another tune hides the line, a recording is not interrupted, and a slow bar does not slow the next tune',async()=>{
  const h=app();h.record('A',{2:F});await h.act['plan-open']({dataset:{id:'1'}});assert.equal(h.where(),'practice A 2 2 60');assert.equal(h.api.usualSpeed(),80);
  const entry=h.api.loggedTunes()[0];await h.api.openLogged(entry);assert.equal(h.where(),'practice A 1 0 80');h.context.prefs.song='B';assert.equal(h.api.planStep(),'');h.context.prefs.song='A';assert.notEqual(h.api.planStep(),'');
  h.context.capture={};await h.act['plan-next']();await h.act['plan-open']({dataset:{id:'0'}});assert.equal(h.context.page,'practice');assert.equal(h.notices.length,2);h.context.capture=null;
  await h.act['plan-open']({dataset:{id:'77'}});assert.equal(h.context.page,'practice');h.context.practiceLog.clear();assert.equal(h.api.keptPlan(),null);await h.act['plan-next']();assert.equal(h.context.page,'home');
});
test('a drill on the list stops when the time of its item is over, but not between two rounds in tune',()=>{
  const drill=box.SVBarDrill,start=drill.create({from:2,bpm:60,goal:80,limit:120});
  const once=drill.judge(start,{marks:{2:''},seconds:125});assert.equal(once.over,null);assert.equal(once.event,'once');assert.equal(drill.judge(once,{marks:{2:''},seconds:140}).over,'plan');assert.equal(drill.judge(start,{marks:{2:F},seconds:125}).over,'plan');assert.equal(drill.judge(start,{marks:{2:F},seconds:110}).over,null);
  assert.equal(drill.judge({...start,limit:0},{marks:{2:F},seconds:125}).over,null);assert.equal(drill.judge({...start,limit:0},{marks:{2:F},seconds:600}).over,'time');
  const over=drill.judge(once,{marks:{2:''},seconds:140});assert.deepEqual(plain(drill.records(over)),[{2:''}]);for(const lang of ['zh','en','ja','de']){const {title,text,done}=drill.outcome(over,lang);assert.equal(done,false);assert.match(text,/65 BPM/);assert.ok(title);}
});
test('it is loaded, kept offline, saved with the settings and cleared with the log',()=>{
  for(const file of ['index.html','client.html']){const html=read('dist/'+file);assert.ok(html.indexOf('daily-plan.js')>html.indexOf('practice-log.js')&&html.indexOf('daily-plan.js')<html.indexOf('client.js?'),file);}
  assert.match(read('dist/sw.js'),/"daily-plan\.js"/);assert.match(source,/done=practiceLog\.clear\(\)\.committed;if\(done\)\{prefs\.dailyPlan=null;persist\(\);\}/);assert.match(source,/\{prefs\.favorites=\[\];prefs\.dailyPlan=null;/);
  assert.match(source,/if\(!SVDailyPlan\.MINUTES\.includes\(prefs\.planMinutes\)\)prefs\.planMinutes=10;/);assert.match(read('dist/workspace-backup.js'),/\['planMinutes',5,20,true\]/);
  assert.match(source,/if\(changed\)prefs\.bpm=usualSpeed\(\);prefs\.song=selected\.id;/,'choosing another tune gives the usual speed back');
});
