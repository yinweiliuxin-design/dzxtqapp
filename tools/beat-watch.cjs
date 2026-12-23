// For the browser checks: writes down when each beat above the staff lights up, when each note does and when each click leaves the speaker, all on the page's
// own clock in milliseconds. await p.evaluate(require('./beat-watch.cjs').start) once per page, then p.evaluate(require('./beat-watch.cjs').take) gives
// {beats: [[at, beat, 'count' or 'play']], notes: [[at, number]], clicks: [[at, hertz]]} since the last time.
'use strict';
module.exports={
  start(){
    if(window.__beatWatch)return;const log=window.__beatWatch={beats:[],notes:[],clicks:[]};let beat='',note='';
    const make=BaseAudioContext.prototype.createOscillator;
    BaseAudioContext.prototype.createOscillator=function(){const o=make.call(this),begin=o.start,ctx=this;o.start=function(t){if([900,1400].includes(o.frequency.value)){const s=ctx.getOutputTimestamp();log.clicks.push([s.performanceTime+(t-s.contextTime)*1000,o.frequency.value]);}return begin.call(this,t);};return o;};
    const look=()=>{
      const box=document.querySelector('#count-in'),lit=box&&!box.hidden&&box.querySelector('i.on'),now=lit?[...box.children].indexOf(lit)+1+(lit.classList.contains('counting')?' count':' play'):'',at=document.querySelector('.note-card.current')?.dataset.note??'';
      if(now!==beat){beat=now;if(now)log.beats.push([performance.now(),parseInt(now),now.split(' ')[1]]);}
      if(at!==note){note=at;if(at)log.notes.push([performance.now(),Number(at)]);}
      requestAnimationFrame(look);
    };look();
  },
  take(){const {beats,notes,clicks}=window.__beatWatch;return {beats:beats.splice(0),notes:notes.splice(0),clicks:clicks.splice(0)};}
};
