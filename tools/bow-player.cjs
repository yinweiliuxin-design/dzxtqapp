// A player for the browser checks: takes the place of the microphone, watches which note the app highlights and plays it, some notes early or late on purpose.
// Runs inside the page: await p.evaluate(require('./bow-player.cjs'),{4:-.25,6:.25}) with {number of the note: part of a beat it comes early (−) or late (+)}.
// p.evaluate(()=>window.__microphone()) gives the microphone back.
'use strict';
module.exports=async function bowPlayer(off){
  const devices=navigator.mediaDevices,original=devices.getUserMedia.bind(devices);
  window.__microphone=()=>{Object.defineProperty(devices,'getUserMedia',{configurable:true,value:original});};
  Object.defineProperty(devices,'getUserMedia',{configurable:true,value:async()=>{
    const context=new AudioContext();await context.resume();const out=context.createMediaStreamDestination(),track=out.stream.getAudioTracks()[0];
    let current=null,voice=null,waiting=0,ahead=null;
    const quiet=()=>{if(!voice)return;const {gain,osc}=voice,now=context.currentTime;gain.gain.cancelScheduledValues(now);gain.gain.setTargetAtTime(0,now,.01);osc.stop(now+.08);voice=null;};
    const sound=card=>{quiet();const osc=context.createOscillator(),filter=context.createBiquadFilter(),gain=context.createGain(),now=context.currentTime;osc.type='sawtooth';osc.frequency.value=window.SVScoreModel.frequency(card.querySelector('strong').textContent.trim().replace('♯','#').replace('♭','b'));filter.frequency.value=3500;gain.gain.setValueAtTime(0,now+.02);gain.gain.linearRampToValueAtTime(.3,now+.06);osc.connect(filter);filter.connect(gain);gain.connect(out);osc.start(now);voice={osc,gain};};
    const timer=setInterval(()=>{
      if(track.readyState==='ended'){clearInterval(timer);clearTimeout(waiting);context.close();return;}
      const card=window.SVAudioEngine.status().playing?null:document.querySelector('.note-card.current'),id=card?.dataset.note??null;if(id===current)return;
      current=id;clearTimeout(waiting);if(!card){quiet();return;}
      const beat=60000/Number(document.querySelector('.transport-bpm strong').textContent),late=off[id]||0,next=card.nextElementSibling,early=-(off[next?.dataset.note]||0);
      if(id!==ahead)late>0?waiting=setTimeout(()=>sound(card),late*beat):sound(card);
      if(early>0)waiting=setTimeout(()=>{ahead=next.dataset.note;sound(next);},(parseFloat(card.querySelector('small').textContent)-early)*beat);
    },15);
    return out.stream;
  }});
};
