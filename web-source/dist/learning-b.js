/* The small exercises, what the lessons heard note by note, and the labels of songs. No raw audio or network.
   Records of earlier versions may also hold ticked daily tasks; they are kept as they are. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVLearningB=api;})(typeof globalThis==='object'?globalThis:this,function(){'use strict';
 const KEY='sv36-learning-v1',names=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
 const clone=v=>JSON.parse(JSON.stringify(v));
 const note=m=>Number.isInteger(m)?names[((m%12)+12)%12]+(Math.floor(m/12)-1):'';
 function solfege(midi,key=0,movable=false){return ['Do','Di','Re','Ri','Mi','Fa','Fi','Sol','Si','La','Li','Ti'][((midi-(movable?key:0))%12+12)%12];}
 function initial(){return {schema:1,minutes:10,tasks:{},games:[],sessions:[]};}
 function valid(v){const obj=x=>x&&typeof x==='object'&&!Array.isArray(x),num=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b,id=x=>typeof x==='string'&&/^[a-z0-9_-]{1,80}$/i.test(x),time=x=>typeof x==='string'&&x.length<=40&&Number.isFinite(Date.parse(x));return !!(obj(v)&&v.schema===1&&[5,10,20].includes(v.minutes)&&obj(v.tasks)&&Object.keys(v.tasks).length<=100&&Object.entries(v.tasks).every(([d,t])=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&obj(t)&&Object.entries(t).every(([k,b])=>['prepare','lesson','review'].includes(k)&&typeof b==='boolean'))&&Array.isArray(v.games)&&v.games.length<=100&&v.games.every(g=>obj(g)&&['reading','hearing','rhythm','memory'].includes(g.kind)&&Number.isInteger(g.total)&&num(g.total,1,50)&&Number.isInteger(g.correct)&&num(g.correct,0,g.total)&&time(g.at))&&Array.isArray(v.sessions)&&v.sessions.length<=100&&v.sessions.every(s=>obj(s)&&id(s.id)&&(typeof s.title==='string'&&s.title.length<=500||obj(s.title)&&Object.values(s.title).every(t=>typeof t==='string'&&t.length<=500))&&time(s.at)&&num(s.seconds,0,86400)&&Number.isInteger(s.total)&&num(s.total,1,1000000)&&Number.isInteger(s.valid)&&num(s.valid,0,s.total)&&Array.isArray(s.notes)&&s.notes.length<=6000&&s.notes.every(n=>obj(n)&&id(n.id)&&num(n.index,0,6000)&&Number.isInteger(n.midi)&&num(n.midi,0,127)&&num(n.start,0,7200)&&num(n.end,n.start,7200)&&Number.isInteger(n.total)&&num(n.total,1,1000000)&&Number.isInteger(n.valid)&&num(n.valid,0,n.total)&&num(n.sum,-2400000000,2400000000)&&(n.meanCents===null||num(n.meanCents,-2400,2400)))));}
 function create(options={}){
  const env=options.environment||globalThis;let storage,record=initial(),volatile=false,corrupt=false,attempt=null;
  try{storage=options.storage||env.localStorage;const raw=storage?.getItem(KEY);if(raw){if(raw.length>524288)throw Error('large');const v=JSON.parse(raw);if(!valid(v))throw Error('invalid');record=v;}}catch{corrupt=true;}
  function save(){if(corrupt)return false;try{if(!storage)throw Error('no storage');storage.setItem(KEY,JSON.stringify(record));volatile=false;return true;}catch{volatile=true;return false;}}
  function state(){return {...clone(record),volatile,corrupt};}
  function game(kind,correct,total){if(!['reading','hearing','rhythm','memory'].includes(kind)||!Number.isInteger(total)||total<1||total>50||!Number.isInteger(correct)||correct<0||correct>total)throw Error('Invalid result');record.games.unshift({kind,correct,total,at:new Date().toISOString()});record.games=record.games.slice(0,100);save();return state();}
  function flush(){if(attempt&&attempt.total>0){const notes=Object.values(attempt.notes).map(n=>({...n,meanCents:n.valid?Math.round(n.sum/n.valid):null}));record.sessions.unshift({id:attempt.id,title:attempt.title,at:new Date().toISOString(),seconds:Math.round(attempt.seconds*10)/10,total:attempt.total,valid:attempt.valid,notes});record.sessions=record.sessions.slice(0,100);save();}attempt=null;return state();}
  function frame(lesson,state,frequency,analysis,at){
   if(!lesson||!state?.playing||!['listen','wait'].includes(state.mode)||!state.event||!Number.isFinite(at))return;
   if(attempt?.id!==lesson.id){flush();attempt={id:lesson.id,title:lesson.title,notes:{},total:0,valid:0,seconds:0,last:null};}
   if(attempt.last!==null&&(at-attempt.last<90||at<attempt.last))return;
   const dt=attempt.last===null?0:Math.min(.25,(at-attempt.last)/1000);attempt.last=at;attempt.seconds+=dt;attempt.total++;
   const e=state.event,n=attempt.notes[e.id]||={id:e.id,index:state.index||0,midi:e.midi,start:e.start,end:e.end,total:0,valid:0,sum:0};n.total++;
   if(analysis?.valid===true&&analysis.confidence>=.85&&Number.isFinite(frequency)&&frequency>0){const cents=1200*Math.log2(frequency/(440*2**((e.midi-69)/12)));if(Number.isFinite(cents)&&Math.abs(cents)<=2400){n.valid++;n.sum+=cents;attempt.valid++;}}
  }
  return {state,game,frame,flush,export:()=>clone(record)};
 }
 function question(kind,seed=1){let x=seed>>>0;const random=n=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x%n;};const pool=[60,62,64,65,67,69,71];if(kind==='reading'){const midi=pool[random(pool.length)];return {kind,midi,options:pool,answer:midi};}if(kind==='hearing'){const first=pool[random(pool.length)],delta=random(2)?2:-2;return {kind,sequence:[first,first+delta],answer:delta>0?'higher':'lower'};}if(kind==='memory'){const options=[62,64,66,69];return {kind,options,sequence:Array.from({length:3},()=>options[random(4)])};}if(kind==='rhythm')return {kind,bpm:[60,72,80][random(3)],beats:4};throw Error('Unknown training');}
 function songProfile(song){let low=Infinity,high=-Infinity;for(const m of String(song.melody||'').matchAll(/([A-G])([#b]?)(-?\d+):/g)){const midi=12*(Number(m[3])+1)+{C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0);low=Math.min(low,midi);high=Math.max(high,midi);}return {difficulty:song.category==='beginner'?'starter':'ungraded',key:'unmarked',range:Number.isFinite(low)?[low,high]:null,firstPositionRange:Number.isFinite(low)&&low>=55&&high<=83,format:song.practice?.kind==='excerpt'?'excerpt':'custom'};}
 const MAJOR=['C','G','D','A','E','B','F','Bb','Eb','Ab','Db','Gb'],MINOR=['Am','Em','Bm','F#m','C#m','G#m','Dm','Gm','Cm','Fm','Bbm','Ebm'];
 // The key of a piece in words. German has its own names: B major is H-Dur, B-flat major is B-Dur.
 function keyName(key,lang){const minor=key.endsWith('m'),tone=key[0],sign=key[1]==='b'?'♭':key[1]==='#'?'♯':'';
  if(lang==='de'){const base=tone==='B'?sign?'B':'H':tone+(sign==='♯'?'is':sign?'AE'.includes(tone)?'s':'es':'');return minor?base.toLowerCase()+'-Moll':base+'-Dur';}
  if(lang==='zh')return (sign?sign==='♭'?'降 ':'升 ':'')+tone+(minor?' 小调':' 大调');
  return tone+sign+(lang==='ja'?minor?' 短調':' 長調':minor?' minor':' major');}
 return {KEY,KEYS:[...MAJOR,...MINOR],keyName,note,solfege,create,question,songProfile,valid};
});
