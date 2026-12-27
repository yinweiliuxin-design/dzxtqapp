import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../dist/client.js',import.meta.url),'utf8');
const start=source.indexOf('  const practicePositionKey='),end=source.indexOf('  function recordingPhrase()',start);
assert.ok(start>0&&end>start);const actual=source.slice(start,end)+'\nglobalThis.practice={startPractice,finishPractice,holdFollowing,key:practicePositionKey};';
const model={module:{exports:{}}};vm.runInNewContext(fs.readFileSync(new URL('../dist/workspace-state.js',import.meta.url),'utf8'),model);
function harness(){
  let now=1000;const rows=new Map(),plays=[],sessions=[],notices=[],controls=new Map(),timers=new Map();let timerId=0,playGate=null,micGate=null;
  const workspace=model.module.exports.create({storage:{getItem:k=>rows.get(k),setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k)}});
  const plan=[{i:0,start:0,end:2,freq:440},{i:1,start:2,end:4,freq:494},{i:2,start:4,end:6,freq:523}];
  const context={workspace,run:null,runId:0,loopRequest:0,loopsPlaying:false,tuner:false,metro:false,chord:null,audioPending:0,page:'practice',
    prefs:{song:'S001',bpm:60,meter:'4/4',from:1,to:0,semitone:0,repeat:false,a4:440,preset:'Acoustic',effects:{volume:.75},demoVoice:'clean-synth'},
    performance:{now:()=>now},document:{querySelectorAll:()=>[]},$:id=>{if(!controls.has(id))controls.set(id,{style:{},textContent:'',children:[]});return controls.get(id);},seconds:n=>String(n),song:()=>({id:context.prefs.song}),
    isPracticePage:()=>['practice','lessons'].includes(context.page),rangeModel:()=>({score:{barCount:2},range:{startTick:0,endTick:2880,score:{barCount:2,ppq:480,ticksPerBar:1920,timeSignature:{numerator:4,denominator:4}},events:[]},plan:plan.map(n=>({...n}))}),
    action:async value=>{sessions.push(value);return true;},notify:message=>notices.push(message),queueMicrotask,maybeBeginnerGuide(){},
    engine:{stop(){},stopTuner(){},setPreset(){},setEffects(){},play(notes,settings){plays.push({notes:JSON.parse(JSON.stringify(notes)),settings});return playGate||Promise.resolve({started:true});},startTuner:()=>micGate||Promise.resolve({started:true}),countIn:async(clicks,length,on)=>{on.onEnd({late:0});return {started:true};}},
    SVScoreModel:{createCoverage:value=>({plan:value}),coverageResult:()=>({validInputFraction:0}),observeCoverage(){},barStart:(range,bpm,seconds)=>seconds},SVPitch:{freqToNote:()=>null},practiceLog:{record(){},bars:()=>({})},SVPracticeLog:{marks:()=>({}),panel:()=>'',hint:()=>'',fingerprint:()=>'x'},practicePickup:()=>0,title:s=>s.id,
    setInterval:fn=>{timers.set(++timerId,fn);return timerId;},clearInterval:id=>timers.delete(id)
  };
  context.recordingSessionBusy=()=>false;vm.createContext(context);vm.runInContext(actual,context);return {context,workspace,plays,sessions,notices,controls,advance(ms){now+=ms;},setPlayGate(value){playGate=value;},setMicGate(value){micGate=value;},api:context.practice};
}
test('catalog source remembers exact seconds and clips resumed audio to that position',async()=>{
  const h=harness();await h.api.startPractice('synth');h.advance(3000);await h.api.finishPractice();assert.equal(h.workspace.position(h.api.key(),6),3);
  await h.api.startPractice('synth');assert.deepEqual(h.plays[1].notes.map(n=>[n.i,n.start,n.end]),[[1,0,1],[2,1,3]]);h.plays[1].settings.onPosition(1,.5,3);assert.equal(h.controls.get('#play-clock').textContent,'3.5');assert.equal(h.sessions[0].duration,3);
});
test('different piece or tempo does not borrow another piece resume position',async()=>{
  const h=harness();await h.api.startPractice('synth');h.advance(3000);await h.api.finishPractice();h.context.prefs.song='S002';await h.api.startPractice('synth');assert.equal(h.plays.at(-1).notes[0].i,0);await h.api.finishPractice();h.context.prefs.song='S001';h.context.prefs.bpm=80;await h.api.startPractice('synth');assert.equal(h.plays.at(-1).notes[0].i,0);
});
test('finishing the whole phrase starts from the beginning on the next play',async()=>{
  const h=harness();await h.api.startPractice('synth');h.advance(6000);await h.api.finishPractice();assert.equal(h.workspace.position(h.api.key(),6),0);await h.api.startPractice('synth');assert.equal(h.plays.at(-1).notes[0].start,0);
});
test('late microphone permission cannot reactivate a departed practice source',async()=>{
  const h=harness();let resolve;h.setMicGate(new Promise(r=>resolve=r));const pending=h.api.startPractice('microphone');await Promise.resolve();await Promise.resolve();h.context.page='studio';await h.api.finishPractice();resolve({started:true});await pending;assert.equal(h.context.run,null);assert.equal(h.plays.length,0);assert.equal(h.sessions.length,0);assert.equal(h.context.audioPending,0);
});
// V29.13: on a phone the note being played used to run out of the staff box and the card strip.
function scrollingBoxes(h,{reduced=false}={}){
  const moves=[],make=name=>{
    const box={name,scrollLeft:0,scrollTop:0,clientWidth:300,clientHeight:160,scrollWidth:2000,scrollHeight:160,getBoundingClientRect:()=>({left:0,top:0}),scrollTo(to){moves.push([name,to.left,to.behavior]);box.scrollLeft=to.left;box.scrollTop=to.top;}};
    const notes=[0,1,2].map(i=>({closest:()=>null,getBoundingClientRect:()=>({left:250*i-box.scrollLeft,top:0,width:40})}));
    box.querySelector=selector=>notes[Number(/^\[data-note="(-?\d+)"\]$/.exec(selector)[1])]||null;return box;
  };
  const boxes=[make('staff'),make('cards')],staff={};vm.runInNewContext(fs.readFileSync(new URL('../dist/score-staff.js',import.meta.url),'utf8'),staff);
  Object.assign(h.context,{SVScoreStaff:staff.SVScoreStaff,matchMedia:()=>({matches:reduced})});h.context.document.querySelectorAll=selector=>selector==='.score-scroll,.note-strip'?boxes:[];
  return {moves,boxes,touch:box=>h.api.holdFollowing({target:{closest:selector=>selector==='.score-scroll,.note-strip'?box:null}}),play:i=>h.plays.at(-1).settings.onPosition(i,i*2,6)};
}
test('playback scrolls the staff and the cards to the current note, once per note',async()=>{
  const h=harness(),s=scrollingBoxes(h);await h.api.startPractice('synth');
  s.play(-1);s.play(0);assert.deepEqual(s.moves,[],'the first note is already in view');
  s.play(1);s.play(1);assert.deepEqual(s.moves,[['staff',175,'smooth'],['cards',175,'smooth']]);
  s.play(0);assert.deepEqual(s.moves.slice(2),[['staff',0,'smooth'],['cards',0,'smooth']],'a repeat goes back to the start');
  const calm=harness(),still=scrollingBoxes(calm,{reduced:true});await calm.api.startPractice('synth');still.play(1);assert.equal(still.moves[0][2],'instant','no animation when the system asks for less motion');
});
test('a hand on one box holds only that box for four seconds; pressing play follows at once',async()=>{
  const h=harness(),s=scrollingBoxes(h);await h.api.startPractice('synth');s.play(0);
  s.touch(s.boxes[0]);s.play(1);assert.deepEqual(s.moves.map(m=>m[0]),['cards']);
  h.advance(3900);s.play(1);assert.equal(s.moves.length,1);h.advance(200);s.play(1);assert.deepEqual(s.moves.map(m=>m[0]),['cards','staff'],'then it catches up, even within the same note');
  s.touch(null);s.touch(s.boxes[0]);s.touch(s.boxes[1]);await h.api.finishPractice();h.context.prefs.song='S002';await h.api.startPractice('synth');s.moves.length=0;s.play(2);assert.deepEqual(s.moves.map(m=>m[0]),['staff','cards']);
  assert.match(source,/for\(const type of \['pointerdown','touchmove','wheel','keydown'\]\)document\.addEventListener\(type,holdFollowing,\{passive:true,capture:true\}\);/);
});
// V29.16: the note-by-note result belongs to one tune, passage and speed.
function reviewHarness(){
  const h=harness(),notes=[{i:0,bar:1,pitch:'A4',state:'ok',share:.9,cents:2,hz:440},{i:1,bar:2,pitch:'B4',state:'low',share:.1,cents:-50,hz:480},{i:2,bar:2,pitch:'C5',state:'unclear',reason:'quiet',share:null,cents:null,hz:null}];
  Object.assign(h.context,{shownPitch:name=>name,finger:()=>()=>null,scoreSVG:()=>'staff',noteCards:()=>'cards',persist(){},render(){h.renders=(h.renders||0)+1;}});h.context.prefs.lang='zh';
  Object.assign(h.context.SVScoreModel,{coverageResult:()=>({validInputFraction:h.heard??.9,score:50,pitchCoverage:.5,notes:h.notes||notes}),midi:()=>71});
  h.context.E=String;for(const file of ['note-review.js','bar-drill.js','daily-plan.js','replay.js','note-timing.js'])vm.runInContext(fs.readFileSync(new URL('../dist/'+file,import.meta.url),'utf8'),h.context);
  vm.runInContext('(function(){'+actual.replace('globalThis.practice={','globalThis.practice={currentReview,currentFocus,practisePassage,focusOn(bar,back){prefs.barFocus={song:prefs.song,meter:prefs.meter,bar,back};},')+'})()',h.context);h.api=h.context.practice;return h;
}
test('a play-along leaves a result for that passage and speed only, and the next one clears it',async()=>{
  const h=reviewHarness();await h.api.startPractice('synth');h.advance(6000);await h.api.finishPractice();assert.equal(h.api.currentReview(),null,'listening is not judged');
  await h.api.startPractice('microphone');h.advance(6000);await h.api.finishPractice();
  assert.equal(h.api.currentReview().selected,1,'the first note to work on is opened');assert.match(h.controls.get('#note-review').innerHTML,/听清了 2 个音，拉准 1 个/);assert.match(h.controls.get('#practice-live').textContent,/^本段音高覆盖 50%/);
  for(const [key,value] of [['bpm',90],['to',1],['song','S002'],['semitone',2],['a4',442],['meter','3/4']]){const before=h.context.prefs[key];h.context.prefs[key]=value;assert.equal(h.api.currentReview(),null,key);h.context.prefs[key]=before;}
  assert.ok(h.api.currentReview());await h.api.startPractice('microphone');assert.equal(h.api.currentReview(),null);assert.equal(h.controls.get('#note-review').innerHTML,'');
});
test('a short but clear start is marked without a score; nothing heard gives no marks',async()=>{
  const h=reviewHarness();h.heard=.1;await h.api.startPractice('microphone');h.advance(2000);await h.api.finishPractice();
  assert.equal(h.sessions.at(-1).score,null);assert.match(h.controls.get('#practice-live').textContent,/只听清了一小段/);assert.ok(h.api.currentReview());
  const silent=reviewHarness();silent.heard=0;silent.notes=[{i:0,state:'unclear',share:null},null];await silent.api.startPractice('microphone');silent.advance(6000);await silent.api.finishPractice();
  assert.equal(silent.api.currentReview(),null);assert.match(silent.controls.get('#practice-live').textContent,/未取得足够可靠/);
});
test('practising one bar starts at its beginning and remembers the way back until the passage changes',async()=>{
  const h=reviewHarness();let focused=0;h.controls.set('.transport [data-action="mic-practice"]',{focus(){focused++;},scrollIntoView(){}});h.api.focusOn(2,{from:1,to:0,bpm:60});await h.api.practisePassage({from:2,to:2,bpm:45});
  assert.deepEqual([h.context.prefs.from,h.context.prefs.to,h.context.prefs.bpm,h.renders],[2,2,45,1]);assert.equal(focused,1,'play-along is the next press');assert.equal(h.workspace.position(h.api.key(),6),0);
  h.context.prefs=JSON.parse(JSON.stringify(h.context.prefs));assert.equal(h.api.currentFocus().back.bpm,60,'still there after the app was closed');h.context.prefs.to=3;assert.equal(h.api.currentFocus(),null);h.context.prefs.to=2;assert.equal(h.api.currentFocus(),null,'a changed passage is the user’s own choice');
  for(const back of [undefined,{},{from:1,to:0,bpm:900},{from:'1',to:0,bpm:60}]){h.api.focusOn(2,back);h.context.prefs.from=2;assert.equal(h.api.currentFocus(),null,'damaged settings are ignored');}
});
