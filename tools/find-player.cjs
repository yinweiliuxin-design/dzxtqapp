// A hand for the browser checks of finding notes (慢慢认): takes the place of the microphone and plays what the check asks for, note by note.
// Runs inside the page: await p.evaluate(require('./find-player.cjs')). Then window.__bow('F#5',-60,.6) is one stroke of the bow, 60 cents flat, for .6 seconds;
// without a name it is the note the staff waits for. window.__find({4:[-60,200]}) plays every note the staff waits for, note 4 with these two mistakes (in cents)
// first, until the app stops waiting or `last` is found. window.__microphone() gives the microphone back.
'use strict';
module.exports=async function findPlayer(){
  const devices=navigator.mediaDevices,original=devices.getUserMedia.bind(devices),wait=ms=>new Promise(r=>setTimeout(r,ms));let player=null;
  window.__microphone=()=>{Object.defineProperty(devices,'getUserMedia',{configurable:true,value:original});};
  Object.defineProperty(devices,'getUserMedia',{configurable:true,value:async()=>{
    const context=new AudioContext();await context.resume();const out=context.createMediaStreamDestination(),track=out.stream.getAudioTracks()[0];player={context,out};
    const timer=setInterval(()=>{if(track.readyState!=='ended')return;clearInterval(timer);player=null;context.close();},50);return out.stream;
  }});
  const waiting=()=>document.getElementById('find-line')?.hidden===false&&document.querySelector('.note-card.current');
  window.__bow=async(name,cents=0,seconds=.42)=>{
    name||=waiting()?.querySelector('strong').textContent;if(!player||!name)return false;const {context,out}=player,osc=context.createOscillator(),filter=context.createBiquadFilter(),gain=context.createGain(),now=context.currentTime+.02;
    osc.type='sawtooth';osc.frequency.value=window.SVScoreModel.frequency(name.trim().replace('♯','#').replace('♭','b'))*2**(cents/1200);filter.frequency.value=3500;
    gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(.3,now+.04);gain.gain.setValueAtTime(.3,now+seconds-.03);gain.gain.linearRampToValueAtTime(0,now+seconds);
    osc.connect(filter);filter.connect(gain);gain.connect(out);osc.start(now);osc.stop(now+seconds+.02);await wait(seconds*1000+100);return true;
  };
  window.__find=async(mistakes={},last=Infinity)=>{
    for(let card=waiting(),tried=null;card&&Number(card.dataset.note)<=last;card=waiting()){
      const name=card.querySelector('strong').textContent;if(tried!==card.dataset.note)for(const cents of mistakes[card.dataset.note]||[])await window.__bow(name,cents,.6);
      tried=card.dataset.note;if(!await window.__bow(name))break;
    }
  };
};
