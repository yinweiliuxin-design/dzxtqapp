/* Online preview only: the page host blocks the microphone, so play-along can listen to the app's bundled violin recordings instead. Nothing in the app
 * is changed: this only answers the app's microphone request, after asking the viewer. The "player" watches which note the app highlights and plays it,
 * a moment late like a person, with a few mistakes on purpose. When one to four bars are being practised the first round has one flat note and the others are
 * in tune, so the viewer sees the speed stay and then go up. While the app itself plays the bars first, the player listens. */
(function(){
  'use strict';
  const RECORDINGS=[['A3',57],['E4',64],['A4',69],['E5',76],['A5',81],['E6',88],['A6',93]];
  const SEMITONES={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
  const midiOf=name=>{const m=/^([A-G])([♯♭]?)(-?\d)$/.exec(name);return m?SEMITONES[m[1]]+(m[2]==='♯'?1:m[2]==='♭'?-1:0)+(Number(m[3])+1)*12:null;};
  // Which notes go wrong, counted from the first note played: cents off, or silent.
  const slip=count=>({2:{cents:-52},5:{cents:52},8:{silent:true},11:{cents:-200}}[count%14]||{cents:count%2?4:-4});
  const practising=()=>document.getElementById('practice-live')&&/^#(practice|lessons)$/.test(location.hash);
  function fewBars(){try{const p=JSON.parse(localStorage.getItem('sv12-prefs')||'{}');return p.to>0&&p.to-p.from<4;}catch{return false;}}
  function ask(){
    return new Promise(resolve=>{
      const dialog=document.getElementById('svp-violin');let yes=false;
      if(!dialog?.showModal){resolve(false);return;}
      dialog.querySelector('[data-violin=yes]').onclick=()=>{yes=true;dialog.close();};dialog.querySelector('[data-violin=no]').onclick=()=>dialog.close();
      dialog.onclose=()=>resolve(yes);dialog.showModal();
    });
  }
  async function play(){
    const context=new (window.AudioContext||window.webkitAudioContext)();context.resume?.();
    const sounds=await Promise.all(RECORDINGS.map(async([name,midi])=>({midi,buffer:await context.decodeAudioData(await (await fetch('assets/audio/violin/'+name+'.wav')).arrayBuffer())})));
    const out=context.createMediaStreamDestination(),speaker=context.createGain(),track=out.stream.getAudioTracks()[0];speaker.gain.value=.35;speaker.connect(context.destination);
    let current=null,voice=null,count=-1,round=1,quietSince=0;const steady=fewBars();
    const quiet=()=>{if(!voice)return;const {gain,source}=voice,now=context.currentTime;gain.gain.cancelScheduledValues(now);gain.gain.setTargetAtTime(0,now,.012);source.stop(now+.08);voice=null;};
    const timer=setInterval(()=>{
      if(track.readyState==='ended'){clearInterval(timer);quiet();setTimeout(()=>context.close().catch(()=>{}),200);return;}
      const card=window.SVAudioEngine?.status().playing?null:document.querySelector('.note-card.current'),id=card?.dataset.note??null;if(id===current)return;
      // More than a second without a note is the pause before the next round, not a rest in the music.
      if(current===null&&count>=0&&performance.now()-quietSince>1000){round++;count=-1;}
      if(id===null)quietSince=performance.now();
      current=id;quiet();const midi=card&&midiOf(card.querySelector('strong').textContent.trim());if(!midi)return;
      count++;const {cents=0,silent=false}=steady?{cents:round===1&&count===1?-52:3}:slip(count);if(silent)return;
      const nearest=sounds.reduce((a,b)=>Math.abs(b.midi-midi)<Math.abs(a.midi-midi)?b:a),source=context.createBufferSource(),gain=context.createGain(),now=context.currentTime;
      source.buffer=nearest.buffer;source.playbackRate.value=2**((midi-nearest.midi+cents/100)/12);source.loop=true;source.loopStart=.7;source.loopEnd=2.2;
      gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(.7,now+.03);source.connect(gain);gain.connect(out);gain.connect(speaker);source.start(now,.04);voice={gain,source};
    },20);
    return out.stream;
  }
  const devices=navigator.mediaDevices,original=devices?.getUserMedia?.bind(devices);
  const getUserMedia=async constraints=>{
    if(constraints?.audio&&!constraints.video&&practising()){
      if(await ask())return play();
      throw new DOMException('Cancelled','NotAllowedError');
    }
    if(original)return original(constraints);
    throw new DOMException('Not available in the online preview','NotAllowedError');
  };
  if(devices)Object.defineProperty(devices,'getUserMedia',{configurable:true,value:getUserMedia});
  else Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia,enumerateDevices:async()=>[],addEventListener(){},removeEventListener(){}}});
})();
