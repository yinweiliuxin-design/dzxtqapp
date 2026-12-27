/* Online preview only: the page host blocks the microphone, so play-along can listen to the app's bundled violin recordings instead. Nothing in the app
 * is changed: this only answers the app's microphone request, after asking the viewer. The "player" watches which note the app highlights and plays it,
 * a moment late like a person, with a few mistakes on purpose: some notes are flat or sharp, one comes a quarter of a beat early and one as much late. When one to
 * four bars are being practised the first round has one flat note and one late one and the others are right, so the viewer sees the speed stay and then go up. While the app itself plays the bars first, the player listens.
 * When the notes are found one by one, the player tries some of them again until they are right. */
(function(){
  'use strict';
  const RECORDINGS=[['A3',57],['E4',64],['A4',69],['E5',76],['A5',81],['E6',88],['A6',93]];
  const SEMITONES={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
  const midiOf=name=>{const m=/^([A-G])([♯♭]?)(-?\d)$/.exec(name);return m?SEMITONES[m[1]]+(m[2]==='♯'?1:m[2]==='♭'?-1:0)+(Number(m[3])+1)*12:null;};
  // Which notes go wrong, counted from the first note played: cents off, silent, or part of a beat early (negative) or late.
  const slip=count=>({2:{cents:-52},4:{beat:-.25},5:{cents:52},7:{beat:.25},8:{silent:true},11:{cents:-200}}[count%14]||{cents:count%2?4:-4});
  // Finding the notes (慢慢认): how far off each try is, in cents, counted from the first note of the passage. The last one is right, and so is the first after listening.
  const tries=(n,again)=>[...!again&&{2:[-52],4:[200,-54],9:[52]}[n%12]||[],n%2?4:-4],finding=()=>document.getElementById('find-line')?.hidden===false;
  const PLAIN=180; // milliseconds: at a fast speed a quarter of a beat would be hard to hear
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
    const nameOf=card=>card.querySelector('strong').textContent.trim(),mistake=n=>steady?(round>1?{cents:3}:n===1?{cents:-52}:n===2?{cents:3,beat:.25}:{cents:3}):slip(n);let ahead=-1,waiting=0,tried=null;
    const sound=(card,n,off)=>{
      quiet();const midi=midiOf(nameOf(card)),{cents=0,silent=false}=off===undefined?mistake(n):{cents:off};if(silent)return;
      const nearest=sounds.reduce((a,b)=>Math.abs(b.midi-midi)<Math.abs(a.midi-midi)?b:a),source=context.createBufferSource(),gain=context.createGain(),now=context.currentTime;
      source.buffer=nearest.buffer;source.playbackRate.value=2**((midi-nearest.midi+cents/100)/12);source.loop=true;source.loopStart=.7;source.loopEnd=2.2;
      /* The bow turns: a moment of almost nothing. */gain.gain.setValueAtTime(0,now+.02);gain.gain.linearRampToValueAtTime(.7,now+.06);source.connect(gain);gain.connect(out);gain.connect(speaker);source.start(now,.04);voice={gain,source};
    };
    const timer=setInterval(()=>{
      if(track.readyState==='ended'){clearInterval(timer);clearTimeout(waiting);quiet();setTimeout(()=>context.close().catch(()=>{}),200);return;}
      const card=window.SVAudioEngine?.status().playing?null:document.querySelector('.note-card.current'),id=card?.dataset.note??null;if(id===current)return;
      // More than a second without a note is the pause before the next round, not a rest in the music.
      if(current===null&&count>=0&&performance.now()-quietSince>1000){round++;count=-1;ahead=-1;}
      if(id===null)quietSince=performance.now();
      current=id;clearTimeout(waiting);waiting=0;const beat=60000/(Number(document.querySelector('.transport-bpm strong')?.textContent)||80);
      if(!card||!midiOf(nameOf(card))){quiet();return;}
      if(finding()){
        const n=[...card.parentElement.children].indexOf(card),list=tries(n,tried===id);tried=id;
        /* A note that comes twice counts only once the bow has stopped in between. */const go=()=>{sound(card,n,list.shift());if(list.length)waiting=setTimeout(rest,1500);},rest=()=>{quiet();waiting=setTimeout(go,250);};waiting=setTimeout(rest,200);return;
      }
      count++;if(count!==ahead){const {beat:off=0}=mistake(count);if(off>0){const n=count;waiting=setTimeout(()=>sound(card,n),Math.max(PLAIN,off*beat));}else sound(card,count);}
      // To be early the player has to go before the app does: just before the end of this note, if another follows.
      const next=card.nextElementSibling,early=next&&midiOf(nameOf(next))?-(mistake(count+1).beat||0):0,length=parseFloat(card.querySelector('small')?.textContent);
      if(early>0&&length>early)waiting=setTimeout(()=>{ahead=count+1;sound(next,ahead);},length*beat-Math.max(PLAIN,early*beat));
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
