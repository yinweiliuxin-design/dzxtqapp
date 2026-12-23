// V29.16: after a play-along every note says whether it was in tune, flat, sharp, another note, or not heard clearly.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const read=file=>readFileSync(fileURLToPath(new URL('../'+file,import.meta.url)),'utf8');
const load=file=>{const module={exports:{}};vm.runInThisContext('(function(module){'+read(file)+'\n})')(module);return module.exports;};
const model=load('dist/score-model.js'),pitch=load('dist/pitch.js');
const RATE=48000,WINDOW=4096,STEP=.04;

const planOf=(melody,bpm=80,meter=4)=>model.plan(model.selectBars(model.createScore(melody,{numerator:meter,denominator:4})),bpm);
/* A bowed-string-like tone run through the real detector, 25 readings a second, exactly as the app's microphone monitor does it.
   `play(note,index)` returns {cents,gain,hz,vibrato}; `late` delays the whole performance. */
function perform(plan,play=()=>({}),{late=0,noise=0,stop=Infinity}={}){
  const length=Math.min(stop,plan.at(-1).end+.3),sound=new Float32Array(Math.ceil(length*RATE));let phase=0,seed=7;
  const parts=plan.map((n,i)=>({n,...play(n,i)}));
  for(let k=0;k<sound.length;k++){
    const t=k/RATE-late,part=parts.find(p=>t>=p.n.start&&t<p.n.end);
    seed=(seed*16807)%2147483647;let value=noise*(seed/1073741824-1);
    if(part&&part.n.freq){
      const own=t-part.n.start,left=part.n.end-t,hz=(part.hz||part.n.freq)*2**(((part.cents||0)+(part.vibrato||0)*Math.sin(2*Math.PI*5.5*own))/1200);
      phase+=2*Math.PI*hz/RATE;const bow=(part.gain??.2)*Math.min(1,own/.03,left/.02);
      value+=bow*(Math.sin(phase)+.5*Math.sin(2*phase)+.33*Math.sin(3*phase)+.2*Math.sin(4*phase));
    }
    sound[k]=value;
  }
  const state=model.createCoverage(plan);let last=0;
  for(let t=STEP;t<=length;t+=STEP){
    const end=Math.floor(t*RATE),buffer=new Float32Array(WINDOW);buffer.set(sound.subarray(Math.max(0,end-WINDOW),end),Math.max(0,WINDOW-end));
    const {frequency,valid,confidence}=pitch.estimatePitch(buffer,RATE);
    model.observeCoverage(state,{frequency,valid,confidence},last,t);last=t;
  }
  return model.coverageResult(state);
}
const states=result=>result.notes.map(n=>n&&n.state);
const TUNE='A4:1 B4:1 C#5:1 D5:1 E5:1 F#5:1 G5:1 A5:1';

test('a player who is in tune gets every note right, with vibrato, room noise and a little delay',()=>{
  const plan=planOf(TUNE);
  assert.deepEqual(states(perform(plan)),Array(8).fill('ok'));
  assert.deepEqual(states(perform(plan,()=>({vibrato:25}),{late:.16,noise:.004})),Array(8).fill('ok'));
  const clean=perform(plan).notes;for(const n of clean)assert.ok(n.share>.95&&Math.abs(n.cents)<=3,JSON.stringify(n));
});

test('flat, sharp, wrong and silent notes are told apart, and only those notes',()=>{
  const plan=planOf(TUNE),result=perform(plan,(n,i)=>({1:{cents:-48},3:{cents:50},5:{cents:-100},6:{hz:440},7:{gain:0}})[i]||{});
  assert.deepEqual(states(result),['ok','low','ok','high','ok','low','other','unclear']);
  const [,flat,,sharp,,semitone,wrong,silent]=result.notes;
  assert.ok(Math.abs(flat.cents+48)<=4&&flat.share<.1&&flat.bar===1,JSON.stringify(flat));assert.ok(Math.abs(sharp.cents-50)<=4);
  assert.ok(Math.abs(semitone.cents+100)<=4&&semitone.bar===2);assert.ok(Math.abs(wrong.hz-440)<3);
  assert.deepEqual([silent.reason,silent.share,silent.cents],['quiet',null,null]);
});

test('a late or early player is judged on pitch, not on timing',()=>{
  const plan=planOf('A4:0.5 B4:0.5 C#5:0.5 D5:0.5 E5:0.5 D5:0.5 C#5:0.5 B4:0.5',70);
  assert.deepEqual(states(perform(plan,undefined,{late:.28})),Array(8).fill('ok'));
  assert.deepEqual(states(perform(plan,(n,i)=>i===4?{cents:-55}:{},{late:.24})),['ok','ok','ok','ok','low','ok','ok','ok']);
});

test('a slide into the note counts by how long it was right',()=>{
  const plan=planOf('A4:2 B4:2',60),slow=perform(plan,(n,i)=>i?{cents:-60}:{}).notes[1];
  assert.equal(slow.state,'low');
  const state=model.createCoverage(plan);let last=0;
  for(let t=.04;t<=4.3;t+=.04){const n=t<2?plan[0]:plan[1],hz=n.freq*2**((t>=2&&t<2.5?-60:0)/1200);model.observeCoverage(state,{frequency:hz,valid:true,confidence:.99},last,t);last=t;}
  const slid=model.reviewNotes(state)[1];assert.equal(slid.state,'ok');assert.ok(slid.share>.7&&slid.share<.85,String(slid.share));
});

test('notes too short for the microphone are not judged, and never called wrong',()=>{
  const result=perform(planOf('A4:0.25 B4:0.25 C5:0.25 D5:0.25 E5:1',120));
  assert.deepEqual(states(result),['unclear','unclear','unclear','unclear','ok']);assert.equal(result.notes[0].reason,'short');
});

test('stopping early judges only the notes that were reached; rests have no result',()=>{
  const result=perform(planOf('A4:1 R:1 C#5:1 D5:1',60),undefined,{stop:3.5});
  assert.deepEqual(states(result),['ok',null,'ok',null]);
});

test('silence and noise give no verdict at all',()=>{
  assert.ok(states(perform(planOf(TUNE),()=>({gain:0}),{noise:.05})).every(s=>s==='unclear'));
});

test('the overall score is worked out as before',()=>{
  const plan=[{i:0,pitch:'A4',freq:440,start:0,end:1,bar:1},{i:1,pitch:'B4',freq:493.883,start:1,end:2,bar:1}],state=model.createCoverage(plan);let last=0;
  for(let t=.1;t<=2.001;t+=.1){model.observeCoverage(state,{frequency:t<=1.0001?440:440,valid:true,confidence:.95},last,t);last=t;}
  const result=model.coverageResult(state);assert.equal(result.score,50);assert.ok(Math.abs(result.validInputFraction-1)<1e-9);assert.ok(Math.abs(result.noteCoverage[0]-1)<1e-9&&result.noteCoverage[1]<1e-9);
});

// The bundled CC0 recordings are a real violin with vibrato. Before V29.16 the detector rejected nearly all of it as "several notes or noise".
const HZ={A3:220,E4:329.628,A4:440,E5:659.255,A5:880},recorded=new Map();
function recording(name,move=0){
  const key=name+move;if(recorded.has(key))return recorded.get(key);
  const file=readFileSync(fileURLToPath(new URL('../dist/assets/audio/violin/'+name+'.wav',import.meta.url))),at=file.indexOf('data')+8,rate=file.readUInt32LE(24);
  const raw=new Float32Array((file.length-at)>>1);for(let i=0;i<raw.length;i++)raw[i]=file.readInt16LE(at+i*2)/32768;
  const step=rate/RATE*2**(move/1200),sound=new Float32Array(Math.floor(Math.min(1.4*RATE,(raw.length-20)/step)));
  for(let i=0;i<sound.length;i++){const x=i*step,c=Math.floor(x);let v=0;for(let k=Math.max(0,c-9);k<=c+10;k++){const d=x-k;v+=raw[k]*(.5+.5*Math.cos(Math.PI*d/11))*(d?Math.sin(Math.PI*d)/(Math.PI*d):1);}sound[i]=v;}
  recorded.set(key,sound);return sound;
}
const accepted=sound=>{let ok=0,all=0;for(let end=WINDOW+2000;end<sound.length;end+=1920){const r=pitch.estimatePitch(sound.subarray(end-WINDOW,end),RATE);all++;if(r.valid&&r.confidence>=.85)ok++;}return ok/all;};

test('the detector follows a real violin with vibrato and still rejects two strings at once',()=>{
  for(const name of Object.keys(HZ))assert.ok(accepted(recording(name))>.85,name+' '+accepted(recording(name)));
  for(const [low,high] of [['A3','E4'],['A4','E5']]){
    const a=recording(low),b=recording(high),power=x=>Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length),gain=power(a)/power(b);
    assert.ok(accepted(a.map((v,i)=>v+gain*(b[i]||0)))<.05,low+'+'+high);
  }
});

test('real recordings give the right verdict note by note',()=>{
  const plan=planOf('A4:1 E5:1 A5:1 E4:1 A3:1 A4:1 E5:1 A4:1',60),names=['A4','E5','A5','E4','A3','A4','E5','A4'],moves=[0,0,0,0,0,-55,55,0];
  const sound=new Float32Array(Math.ceil(8.4*RATE));plan.forEach((n,i)=>{const own=recording(names[i],moves[i]),at=Math.round((n.start+.06)*RATE);for(let k=0;k<.96*RATE;k++)sound[at+k]=own[k]*Math.min(1,k/480,(.96*RATE-k)/960);});
  const state=model.createCoverage(plan);let last=0;
  for(let t=.12;t<=8.36;t+=STEP){const end=Math.floor(t*RATE),r=pitch.estimatePitch(sound.subarray(end-WINDOW,end),RATE);model.observeCoverage(state,r,last,t);last=t;}
  const result=model.coverageResult(state);
  assert.deepEqual(states(result),['ok','ok','ok','ok','ok','low','high','ok']);assert.ok(result.score>60,String(result.score));
});

/* ---- What the page shows ---- */
const page=vm.createContext({});for(const file of ['dist/score-model.js','dist/score-staff.js','dist/note-review.js'])vm.runInContext(read(file),page);
const words=page.SVNoteReview,staff=page.SVScoreStaff,LANGS=['zh','en','ja','de'];
const verdict=(state,more={})=>({i:1,bar:2,pitch:'F#5',state,reason:null,share:.34,cents:-42,hz:722,...more});
const about={name:'F#5',heard:'F5',midi:78};

test('the staff marks each judged note once, with a shape as well as a colour',()=>{
  const score=page.SVScoreModel.createScore('A4:1 R:1 C5:3 B4:0.33333 C5:0.33333 D5:0.33334 A4:2',{numerator:4,denominator:4}),plain=staff.svg(score);
  assert.doesNotMatch(plain,/staff-mark|staff-pick|is-(ok|low|high|other|unclear)/,'nothing is marked before a play-along');
  const svg=staff.svg(score,{marks:{0:'ok',2:'low',3:'high',4:'other',6:'unclear'},selected:2});
  assert.equal(svg.match(/class="staff-mark/g).length,5,'a tied sound has one mark');assert.equal(svg.match(/class="staff-pick/g).length,5);
  assert.deepEqual([...svg.matchAll(/staff-pick is-selected" data-pick="(\d+)"/g)].map(m=>m[1]),['2']);
  assert.equal(svg.match(/<g class="staff-note is-low" data-note="2"/g).length,2,'both tied symbols take the colour');
  assert.equal(new Set([...svg.matchAll(/class="staff-mark is-\w+" d="([^"]+)"/g)].map(m=>m[1])).size,5,'five different shapes');
});

test('marks never touch each other in any of the tunes',()=>{
  const box={window:{}};vm.runInNewContext(read('dist/seed.js'),box);
  for(const song of box.window.SV_SEED.songs){
    const [numerator,denominator]=song.practice.meter.split('/').map(Number),score=page.SVScoreModel.createScore(song,{numerator,denominator,pickup:song.practice.pickup});
    const svg=staff.svg(score,{marks:Object.fromEntries(score.events.filter(e=>e.pitch!=='R').map(e=>[e.sourceIndex,'low']))});
    for(const row of svg.split('<g transform="translate(0 ').slice(1)){const at=[...row.matchAll(/class="staff-mark[^>]*translate\(([\d.]+) /g)].map(m=>Number(m[1]));at.forEach((x,i)=>assert.ok(!i||x-at[i-1]>=15,song.id+' '+x));}
  }
});

test('string and finger are named only where first position is certain',()=>{
  const at=name=>{const place=words.firstPosition(page.SVScoreModel.midi(name));return place&&place.string+place.finger;};
  assert.deepEqual(['G3','A3','B3','C4','D4','E4','F4','F#4','G4','A4','B4','C#5','D5','E5','F#5','G#5','A5','B5'].map(at),['G0','G1','G2','G3','D0','D1','D2','D2','D3','A0','A1','A2','A3','E0','E1','E2','E3','E4']);
  assert.deepEqual(['F#3','C#4','G#4','D#5','C6'].map(at),[null,null,null,null,null]);
});

test('the advice points the right way: flat towards the bridge, sharp towards the scroll',()=>{
  const say=(note,more={},lang='zh')=>words.advice(note,{lang,...about,...more});
  assert.equal(say(verdict('low')),'按第一把位，是 E 弦 1 指。手指往琴马方向挪一点。');assert.equal(say(verdict('high',{cents:42})),'按第一把位，是 E 弦 1 指。手指往琴头方向退一点。');
  assert.match(say(verdict('low'),{midi:76,name:'E5'}),/空弦.*调音器/,'an open string is tuned, not fingered');
  assert.equal(say(verdict('low'),{midi:84,name:'C6'}),'手指往琴马方向挪一点。');
  assert.match(say(verdict('low',{cents:-100})),/更接近 F5，不是 F♯5。先核对升降号/);assert.match(say(verdict('other',{cents:-300}),{heard:'D#5'}),/听到的是 D♯5，谱面上是 F♯5/);
  for(const reason of ['quiet','short'])assert.match(say(verdict('unclear',{reason,share:null,cents:null,hz:null})),/不算拉错/);
  assert.match(say(verdict('low'),{},'en'),/towards the bridge/);assert.match(say(verdict('high',{cents:42}),{},'de'),/Schnecke/);assert.match(say(verdict('low'),{},'ja'),/駒/);
  assert.equal(words.measured(verdict('low'),'zh'),'拉准了 34% 的时长 · 大约偏低 42 音分');assert.equal(words.measured(verdict('unclear',{share:null}),'zh'),'');
});

test('the panel is complete in four languages, and only English, Japanese and German leave Chinese out',()=>{
  const notes=[verdict('ok',{i:0,cents:3,share:.9}),verdict('low'),null,verdict('high',{i:3,cents:50}),verdict('other',{i:4,cents:-300}),verdict('unclear',{i:5,share:null,reason:'short'})];
  const view=(lang,more={})=>({review:{notes,selected:1},focus:null,bpm:80,from:1,to:0,lang,describe:()=>about,...more}),seen=new Set();
  for(const lang of LANGS){
    const html=words.panel(view(lang));seen.add(html);assert.doesNotMatch(html,/undefined|NaN|null/);
    for(const action of ['review-bar','review-next','review-clear'])assert.match(html,new RegExp('data-action="'+action+'"'),lang);
    assert.equal((html.match(/<li class="is-/g)||[]).length,5);if(['en','de'].includes(lang))assert.doesNotMatch(html,/[\u3400-\u9fff]/,lang);
    const focus={bar:2,back:{from:1,to:0,bpm:80}};
    assert.match(words.panel(view(lang,{review:null,focus,bpm:60,from:2,to:2})),/data-action="review-back".*80 BPM/);
    assert.match(words.panel(view(lang,{focus,bpm:60,from:2,to:2})),/data-action="review-bar"[^>]*>[^<]*45/,'the same bar can be slowed again');
    assert.doesNotMatch(words.panel(view(lang,{focus,bpm:30,from:2,to:2})),/data-action="review-bar"/,'30 is the slowest');
  }
  assert.equal(seen.size,4);assert.equal(words.panel(view('zh',{review:null})),'','nothing is shown before a play-along');
  assert.match(words.panel(view('zh')),/听清了 4 个音，拉准 1 个/);assert.match(words.panel(view('zh')),/只练第 2 小节 · 放慢到 60 BPM/);
  assert.deepEqual([240,100,80,72,45,35,31,30].map(words.slower),[180,75,60,55,35,30,30,30]);
});
