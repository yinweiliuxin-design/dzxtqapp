// V29.17: one bar is counted before a microphone play-along. V29.25: the beat goes on while the player plays.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=file=>fs.readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');
const load=file=>{const box={module:{exports:{}}};vm.runInNewContext(read(file),box);return box.module.exports;};
const model=load('score-model.js'),timing=load('note-timing.js'),audio=load('audio-engine.js'),workspaceState=load('workspace-state.js');
const near=(a,b,message)=>assert.ok(Math.abs(a-b)<1e-6,`${message||''} ${a} ≠ ${b}`);
const range=(melody,numerator,denominator,pickup=0,from=1,to=0)=>model.selectBars(model.createScore(melody,{numerator,denominator,pickup}),from,to);
const beats=count=>count.clicks.map(c=>c.beat).join(' ');

test('one bar is counted in the time signature and tempo of the passage',()=>{
  const four=model.countIn(range('A4:1 B4:1 C5:1 D5:1 E5:4',4,4),80);
  assert.equal(beats(four),'1 2 3 4');near(four.length,3);four.clicks.forEach((c,i)=>near(c.at,i*.75));assert.equal(four.entry,null);
  assert.equal(beats(model.countIn(range('A4:3 B4:3',3,4),60)),'1 2 3');near(model.countIn(range('A4:3 B4:3',3,4),60).length,3);
  const six=model.countIn(range('A4:1.5 B4:1.5',6,8),60);assert.equal(beats(six),'1 2 3 4 5 6');near(six.length,3);near(six.clicks[1].at,.5);
  const half=model.countIn(range('A4:4',2,2),120);assert.equal(beats(half),'1 2');near(half.length,2);
});

test('an upbeat is counted as a full bar plus the beats before it',()=>{
  const one=model.countIn(range('G4:1 C5:4',4,4,1),60);assert.equal(beats(one),'1 2 3 4 1 2 3');near(one.length,7);assert.equal(one.entry,4,'the player comes in on beat 4');
  const off=model.countIn(range('G4:0.5 C5:3',3,4,.5),60);assert.equal(beats(off),'1 2 3 1 2 3');near(off.length,5.5);assert.equal(off.entry,null,'between two beats');
  assert.equal(beats(model.countIn(range('G4:1 C5:4 D5:4',4,4,1,2,2),60)),'1 2 3 4','a later bar of the same tune starts on beat 1');
});

test('a play-along picks up at the start of a bar, never inside a note',()=>{
  const r=range('A4:1 B4:1 C5:1 D5:1 E5:2 F5:2 G5:4',4,4);
  for(const [at,start] of [[0,0],[1.5,0],[2.999,3],[3,3],[4.2,3],[6.7,6]])near(model.barStart(r,80,at),start,at+' s');
  const up=range('G4:1 C5:4 D5:4',4,4,1);near(model.barStart(up,60,.5),0);near(model.barStart(up,60,3),1,'bar 2 begins after the one-beat upbeat');
  near(model.barStart(range('A4:4 B4:4 C5:4',4,4,0,2,3),60,5),4,'measured from the first selected bar');
});

test('every tune in the library has a count that ends exactly on its first note',()=>{
  const box={window:{}};vm.runInNewContext(read('seed.js'),box);
  for(const song of box.window.SV_SEED.songs){
    const [n,d]=song.practice.meter.split('/').map(Number),score=model.createScore(song,{numerator:n,denominator:d,pickup:song.practice.pickup}),r=model.selectBars(score),count=model.countIn(r,80);
    assert.ok(count.clicks.length>=n&&count.clicks.length<=2*n,song.id);assert.ok(count.length>=count.clicks.at(-1).at+.05,song.id);
    near(count.length/(60/80/score.ppq)%score.ticksPerBar,r.startTick%score.ticksPerBar,song.id);
    // A click lasts 0.04 s and one pitch reading looks back 0.085 s: even at the fastest tempo the last click is over before the first note is judged.
    const fast=model.countIn(r,240);assert.ok(fast.length-fast.clicks.at(-1).at>=.125-1e-9,song.id);
  }
});

/* ---- Sound ---- */
class Param{constructor(){this.value=0;}setValueAtTime(v){this.value=v;}linearRampToValueAtTime(v){this.value=v;}setTargetAtTime(v){this.value=v;}cancelScheduledValues(){}}
function sound({latency=.05,volume}={}){
  const tones=[],timers=new Map();let id=0;
  class Node{constructor(){for(const k of ['gain','frequency','Q','delayTime','threshold','ratio','attack','release'])this[k]=new Param();}connect(){}disconnect(){}}
  class Context{
    constructor(){this.state='running';this.currentTime=5;this.sampleRate=8000;this.outputLatency=latency;this.destination=new Node();Context.last=this;this.listeners=[];}
    addEventListener(type,fn){this.listeners.push(fn);}removeEventListener(){}resume(){return Promise.resolve();}close(){return Promise.resolve();}
    createBuffer(){return {getChannelData:()=>new Float32Array(1)};}
    createOscillator(){const node=new Node();node.start=at=>tones.push({at,hz:node.frequency.value,node});node.stop=at=>{node.stopped=at;};return node;}
  }
  for(const name of ['Gain','DynamicsCompressor','Analyser','Convolver','Delay','BiquadFilter'])Context.prototype['create'+name]=()=>new Node();
  const engine=audio.createAudioEngine({environment:{AudioContext:Context,performance:{now:()=>0},navigator:{},setInterval:fn=>{timers.set(++id,fn);return id;},clearInterval:key=>timers.delete(key),setTimeout,clearTimeout}});
  if(volume!==undefined)engine.setEffects({volume,reverb:0,delay:0,compression:0});
  return {engine,tones,timers,ctx:()=>Context.last,to(t){Context.last.currentTime=t;for(const fn of [...timers.values()])fn();}};
}
const bar=[0,.75,1.5,2.25].map((at,i)=>({at,beat:i+1}));

test('beats and start follow the sound that has left the speaker',async()=>{
  const h=sound({latency:.2}),seen=[],ends=[];await h.engine.countIn(bar,3,{onBeat:i=>seen.push(i),onEnd:end=>ends.push(end)});
  const first=h.tones[0].at;assert.deepEqual(h.tones.map(t=>t.hz),[1400,900,900,900]);h.tones.forEach((t,i)=>near(t.at-first,i*.75));
  h.to(first+.1);assert.deepEqual(seen,[],'the first click is still on its way to the speaker');h.to(first+.21);assert.deepEqual(seen,[0]);
  h.to(first+1);h.to(first+1);h.to(first+2.5);assert.deepEqual(seen,[0,1,3],'a late timer shows the current beat, each one once');
  h.to(first+3.1);assert.equal(ends.length,0);h.to(first+3.23);assert.equal(ends.length,1);near(ends[0].late,.03);assert.equal(h.timers.size,0);h.to(first+4);assert.equal(ends.length,1);assert.equal(h.engine.status().metronome,false);
});
test('stop ends the count without starting; an interruption is reported once',async()=>{
  const h=sound(),ends=[];await h.engine.countIn(bar,3,{onEnd:end=>ends.push(end)});h.engine.stop();assert.equal(h.timers.size,0);assert.equal(h.engine.status().activeVoices,0,'no click is left waiting');assert.deepEqual(ends,[]);
  const cut=sound(),errors=[];await cut.engine.countIn(bar,3,{onEnd:end=>errors.push(end.error?.code)});cut.ctx().state='suspended';for(const fn of cut.ctx().listeners)fn();assert.deepEqual(errors,['AUDIO_INTERRUPTED']);assert.equal(cut.timers.size,0);
});
test('with the volume at 0 the count is silent but still runs; bad input is refused',async()=>{
  const h=sound({volume:0}),seen=[];await h.engine.countIn(bar,3,{onBeat:i=>seen.push(i)});h.to(h.tones[0].at+.1);assert.deepEqual(seen,[0]);
  for(const [clicks,length] of [[[],3],[bar,2],[bar,NaN],[[{at:1,beat:1},{at:0,beat:2}],3],[bar,500]])await assert.rejects(h.engine.countIn(clicks,length),{code:'INVALID_VALUE'});
  for(const beats of ['x',[{at:NaN}],[{at:1},{at:0}],[{at:8000}]])await assert.rejects(h.engine.countIn(bar,3,{beats}),{code:'INVALID_VALUE'});
});
const music=[0,.75,1.5,2.25,3].map((at,i)=>({at,first:i%4===0}));
test('the beat of the music follows the count without a gap, only a little ahead, and is heard only while it is wanted',async()=>{
  const h=sound({latency:.2}),ends=[];let wanted=true;await h.engine.countIn(bar,3,{beats:music,sounding:()=>wanted,onEnd:end=>ends.push(end)});const first=h.tones[0].at;
  h.to(first+2.7);assert.equal(h.tones.length,4,'not yet');h.to(first+2.8);assert.equal(h.tones.length,5,'its first beat is on its way before the count is over: sound needs time to the speaker');near(h.tones[4].at-first,3);assert.equal(ends.length,0);
  h.to(first+3.21);assert.equal(ends.length,1);h.to(first+3.6);wanted=false;h.to(first+4.3);wanted=true;h.to(first+5.2);h.to(first+5.9);
  assert.deepEqual(h.tones.slice(4).map(t=>[Math.round((t.at-first-3)*100)/100,t.hz]),[[0,1400],[.75,900],[2.25,900],[3,1400]],'one beat was not wanted');
  assert.equal(h.timers.size,0,'nothing is left running');assert.equal(h.engine.status().metronome,false);h.to(first+9);assert.equal(ends.length,1);
});
test('without a count the music starts at once with its first beat; late beats are left out; stopping ends the beat',async()=>{
  const h=sound(),ends=[];await h.engine.countIn([],0,{beats:music,onEnd:end=>ends.push(end)});h.to(5.02);assert.equal(h.tones.length,1);const first=h.tones[0].at;assert.equal(h.tones[0].hz,1400);assert.ok(first>5&&first<=5.1);
  h.to(first+.06);assert.equal(ends.length,1);h.to(first+1.6);assert.equal(h.tones.length,1,'a frozen page does not play what it missed all at once');h.to(first+2.1);assert.equal(h.tones.length,2);
  h.engine.stop();assert.equal(h.timers.size,0);assert.equal(h.engine.status().activeVoices,0);
  const cut=sound(),told=[];await cut.engine.countIn(bar,3,{beats:music,onEnd:end=>told.push(end)});cut.to(cut.tones[0].at+3.1);assert.equal(told.length,1);cut.ctx().state='suspended';for(const fn of cut.ctx().listeners)fn();assert.equal(told.length,1,'the count was already over');assert.equal(cut.timers.size,0);
});

/* ---- Practice page ---- */
const source=read('client.js'),from=source.indexOf('  const practicePositionKey='),until=source.indexOf('  function recordingPhrase()',from);
const code=source.slice(from,until)+'\nglobalThis.practice={startPractice,finishPractice,key:practicePositionKey};';
function page({melody='A4:1 B4:1 C5:1 D5:1 E5:2 F5:2',meter='4/4',pickup=0,countIn=true}={}){
  let now=1000,timer=0;const controls=new Map(),timers=new Map(),counts=[],heard=[],sessions=[],notices=[],calls=[],[n,d]=meter.split('/').map(Number);
  const score=model.createScore(melody,{numerator:n,denominator:d,pickup});score.barCount=Math.ceil(score.totalTicks/score.ticksPerBar);
  const circles=[],box={hidden:true,scrollIntoView(){calls.push('scroll');},get children(){return circles;},set innerHTML(html){circles.length=0;for(const m of html.matchAll(/<i>(\d+)<\/i>/g)){const on=new Set();circles.push({textContent:m[1],on,classList:{toggle:(name,value)=>value?on.add(name):on.delete(name)}});}}};
  controls.set('#count-in',box);let tuner=null,engineCount=()=>Promise.resolve({started:true});
  const context={workspace:workspaceState.create({storage:null}),run:null,runId:0,loopRequest:0,loopsPlaying:false,tuner:false,metro:false,chord:null,audioPending:0,page:'practice',
    prefs:{song:'X',bpm:60,meter,from:1,to:0,semitone:0,repeat:false,countIn,a4:440,lang:'zh',beatSound:false,effects:{volume:.75}},performance:{now:()=>now},document:{querySelectorAll:()=>[]},
    $:id=>{if(!controls.has(id))controls.set(id,{style:{},textContent:''});return controls.get(id);},seconds:String,song:()=>({id:context.prefs.song}),isPracticePage:()=>context.page==='practice',
    rangeModel:()=>{const r=model.selectBars(score,context.prefs.from,context.prefs.to);return {score,range:r,plan:model.plan(r,context.prefs.bpm)};},
    action:async value=>{sessions.push(value);return true;},notify:message=>notices.push(message),queueMicrotask,maybeBeginnerGuide(){},
    engine:{stop(){calls.push('stop');},stopTuner(){calls.push('stopTuner');tuner=null;},startTuner:async fn=>{tuner=fn;return {};},countIn:(clicks,length,on)=>{counts.push({clicks,length,on});return engineCount();}},
    SVScoreModel:{...model,observeCoverage:(state,sample,a,b)=>heard.push([a,b])},SVNoteTiming:timing,SVPitch:{freqToNote:()=>null},practiceLog:{record(){},bars:()=>({})},SVPracticeLog:{marks:()=>({}),panel:()=>'',hint:()=>'',fingerprint:()=>'x'},practicePickup:()=>0,title:s=>s.id,SVNoteReview:{panel:()=>'',problems:()=>[],detail:()=>''},shownPitch:x=>x,scoreSVG:()=>'',noteCards:()=>'',
    setInterval:fn=>{timers.set(++timer,fn);return timer;},clearInterval:key=>timers.delete(key)};
  context.recordingSessionBusy=()=>false;vm.createContext(context);vm.runInContext(code,context);
  return {context,counts,heard,sessions,notices,calls,circles,box,timers,api:context.practice,live:()=>controls.get('#practice-live').textContent,advance(ms){now+=ms;for(const fn of [...timers.values()])fn();},lit:()=>circles.map((c,i)=>c.on.has('on')?i+1:0).filter(Boolean),sing:()=>tuner?.(440,{valid:true,confidence:.99}),failCount:e=>engineCount=()=>Promise.reject(e)};
}

test('nothing is timed, judged or highlighted until the count is over',async()=>{
  const h=page();await h.api.startPractice('microphone');assert.equal(h.counts.length,1);assert.equal(h.box.hidden,false);assert.equal(h.circles.length,4);
  assert.equal(h.live(),'先数 4 拍，再从第 1 小节开始。');h.advance(3000);h.sing();assert.deepEqual(h.heard,[]);assert.equal(h.timers.size,0);
  h.counts[0].on.onBeat(2);assert.deepEqual(h.circles.map(c=>c.on.has('on')),[false,false,true,false]);
  h.counts[0].on.onEnd({late:.02});assert.equal(h.box.hidden,false,'the beat stays in sight');assert.match(h.live(),/^正在跟奏/);h.advance(500);h.sing();assert.equal(h.heard.length,1);near(h.heard[0][1],.52,'the clock starts when the first note was due');
  h.advance(8000);await new Promise(setImmediate);assert.equal(h.sessions.length,1);near(h.sessions[0].duration,8);assert.equal(h.box.hidden,true);
});
test('the beats stay above the staff while the player plays: bar after bar, from an upbeat, and in every meter',async()=>{
  const h=page();await h.api.startPractice('microphone');h.counts[0].on.onBeat(3);assert.deepEqual(h.lit(),[4]);assert.ok(h.circles.every(c=>c.on.has('counting')),'the count looks different');h.counts[0].on.onEnd({late:0});
  const seen=[];for(let i=0;i<16;i++){h.advance(500);seen.push(h.lit().join());}assert.equal(seen.join(' '),'1 2 2 3 3 4 4 1 1 2 2 3 3 4 4 4','the last beat stays lit until the end');assert.ok(h.circles.every(c=>!c.on.has('counting')));assert.equal(h.circles.map(c=>c.textContent).join(''),'1234');
  const up=page({melody:'G4:1 C5:4',pickup:1});await up.api.startPractice('microphone');up.counts[0].on.onBeat(6);assert.equal(up.circles[3].textContent,'♪');up.counts[0].on.onEnd({late:0});up.advance(20);assert.deepEqual(up.lit(),[4],'the upbeat is beat 4');assert.equal(up.circles[3].textContent,'4');up.advance(1000);assert.deepEqual(up.lit(),[1]);assert.deepEqual([...up.counts[0].on.beats].map(b=>b.first),[false,true,false,false,false]);
  const six=page({melody:'A4:1.5 B4:1.5',meter:'6/8'});await six.api.startPractice('microphone');six.counts[0].on.onEnd({late:0});six.advance(1300);assert.equal(six.circles.length,6);assert.deepEqual(six.lit(),[3]);
  const later=page();later.context.workspace.savePosition(later.api.key(),5.3,8);await later.api.startPractice('microphone');later.counts[0].on.onEnd({late:0});later.advance(20);assert.deepEqual(later.lit(),[1]);assert.equal(later.counts[0].on.beats.length,4);
});
test('the beats come back when the page is drawn anew, and go when the player stops',async()=>{
  const h=page();await h.api.startPractice('microphone');h.counts[0].on.onEnd({late:0});h.advance(1100);h.box.innerHTML='';h.box.hidden=true;h.advance(20);assert.equal(h.box.hidden,false);assert.deepEqual(h.lit(),[2]);
  await h.api.finishPractice();assert.equal(h.box.hidden,true);assert.equal(h.circles.length,0);
});
test('the beat is silent unless the player asks for it, and that can be changed while playing',async()=>{
  const h=page();await h.api.startPractice('microphone');assert.equal(h.counts[0].on.sounding(),false);h.context.prefs.beatSound=true;assert.equal(h.counts[0].on.sounding(),true);
  assert.match(source,/replayBeat:true,beatSound:false,/);assert.match(source,/prefs\.beatSound=prefs\.beatSound===true;/);assert.match(source,/\['countIn','beatSound'\]\.includes\(key\)/);
  const [,...words]=source.match(/data-pref="beatSound"[^>]*>\$\{E\(W\('([^']+)','([^']+)','([^']+)','([^']+)'\)\)\}<\/label><small class="help-text" id="beat-sound-note">\$\{E\(W\('([^']+)','([^']+)','([^']+)','([^']+)'\)\)/);
  assert.equal(words.length,8);assert.match(words[4],/外放时麦克风会听到，所以默认不响/);for(const i of [1,3,5,7])assert.doesNotMatch(words[i],/[\u3040-\u9fff]/);
});
test('stopping during the count saves nothing and leaves the page ready',async()=>{
  const h=page();await h.api.startPractice('microphone');h.counts[0].on.onBeat(1);await h.api.finishPractice();
  assert.equal(h.context.run,null);assert.deepEqual(h.sessions,[]);assert.equal(h.box.hidden,true);assert.equal(h.live(),'准备好了，从第 1 小节开始。');assert.equal(h.calls.at(-1),'stopTuner');
  h.counts[0].on.onBeat(2);h.counts[0].on.onEnd({late:0});assert.equal(h.context.run,null,'a late answer cannot start it');assert.equal(h.timers.size,0);
});
test('a play-along resumes at its bar and an upbeat shows where to come in',async()=>{
  const h=page();h.context.workspace.savePosition(h.api.key(),5.3,8);await h.api.startPractice('microphone');assert.equal(h.live(),'先数 4 拍，再从第 2 小节开始。');
  await h.api.finishPractice();assert.equal(h.live(),'准备好了，从第 2 小节开始。');await h.api.startPractice('microphone');h.counts[1].on.onEnd({late:0});assert.equal(h.context.run.offset,4);assert.deepEqual([...h.context.run.coverage.plan].map(n=>n.i),[4,5]);
  const up=page({melody:'G4:1 C5:4',pickup:1});await up.api.startPractice('microphone');up.counts[0].on.onBeat(3);assert.equal(up.circles[3].textContent,'4');up.counts[0].on.onBeat(4);assert.equal(up.circles[3].textContent,'♪');assert.ok(up.circles[0].on.has('on'));
});
test('the count can be switched off; a failed or interrupted count releases the microphone',async()=>{
  const off=page({countIn:false});await off.api.startPractice('microphone');assert.deepEqual([off.counts[0].clicks.length,off.counts[0].length],[0,0],'nothing is counted');assert.doesNotMatch(off.live(),/先数/);assert.deepEqual(off.lit(),[]);off.counts[0].on.onEnd({late:0});assert.ok(off.context.run.started);off.advance(20);assert.deepEqual(off.lit(),[1]);
  const cut=page();await cut.api.startPractice('microphone');cut.counts[0].on.onEnd({error:{message:'声音被中断'}});assert.equal(cut.context.run,null);assert.deepEqual(cut.notices,['声音被中断']);assert.equal(cut.calls.at(-1),'stopTuner');assert.equal(cut.box.hidden,true);
  const bad=page();bad.failCount(Error('没有声音'));await bad.api.startPractice('microphone').catch(()=>{});assert.equal(bad.context.run,null);assert.equal(bad.calls.at(-1),'stopTuner');
});
test('the setting is on by default, kept in backups and translated',()=>{
  assert.match(source,/repeat:false,countIn:true,/);assert.match(source,/prefs\.countIn=prefs\.countIn!==false;/);assert.match(source,/data-pref="countIn" \$\{prefs\.countIn\?'checked':''\}>跟奏前先数一小节/);
  assert.match(read('workspace-backup.js'),/\['alignLoops','repeat','countIn','speedUp','replayBeat','beatSound'\]/);
  const box={window:{}};box.globalThis=box;vm.runInNewContext(read('i18n.js'),box);const locale=box.SVLocale||box.window.SVLocale;
  assert.equal(locale.text('先数 7 拍，再从第 1 小节开始。','en','us'),'Counting 7 beats, then start at bar 1.');
  for(const lang of ['en','de'])for(const text of ['跟奏前先数一小节','先数 4 拍，再从第 2 小节开始。'])assert.doesNotMatch(locale.text(text,lang,'de'),/[\u3400-\u9fff]/);
});
