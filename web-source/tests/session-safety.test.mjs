import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../dist/client.js',import.meta.url),'utf8');
const functions=source.slice(source.indexOf('  function recordingSessionBusy()'),source.indexOf("  window.addEventListener('beforeunload'"));
const navigation=source.slice(source.indexOf('  async function navigate('),source.indexOf('  async function refreshMedia('));
function harness(flags={}){
  const calls=[],notices=[],history=[];
  const ctx={capture:null,capturePending:false,saving:false,backupBusy:false,media:[],page:'studio',performanceState:{},midiState:{},document:{hidden:false},Promise,
    performanceStudio:{state:()=>ctx.performanceState,pause:()=>calls.push('pause-backing'),stopRecording:async()=>{calls.push('save-backing');ctx.performanceState={};}},
    midiStudio:{captureStatus:()=>ctx.midiState,stop:async reason=>{calls.push('stop-midi:'+reason);ctx.midiState={};}},
    async stopRecord(){calls.push('save-take');ctx.capture=null;ctx.capturePending=false;},
    run:null,tuner:false,metro:false,chord:null,
    async finishPractice(){calls.push('finish-practice');},endStand(){},
    history:{replaceState:(_a,_b,url)=>history.push(url)},W:zh=>zh,notify:value=>notices.push(value),
    recoveryChecked:true,views:{home(){},studio(){}},noteReview:null,navigationId:0,captureGeneration:0,
    lessons:{unmount:()=>calls.push('unmount-lessons'),state:()=>({mic:ctx.lessonMic||false})},videoManager:{cancel:()=>calls.push('cancel-video')},
    engine:{stopTuner:()=>calls.push('stop-tuner'),stop:()=>calls.push('stop-audio')},
    workspace:{select:async()=>{}},render:()=>calls.push('render'),window:{scrollTo:()=>calls.push('scroll')},
    ...flags
  };
  vm.createContext(ctx);vm.runInContext(functions+navigation+'\nglobalThis.actual={recordingSessionBusy,handleBeforeUnload,handleVisibilityChange,navigate};',ctx);
  return {ctx,calls,notices,history,api:ctx.actual};
}
for(const [name,flags] of [
  ['audio recording',{capture:{kind:'recording'}}],['camera recording',{capture:{kind:'video'}}],
  ['microphone permission',{capturePending:true}],['media save',{saving:true}],
  ['backing recording',{performanceState:{recording:true}}],['backing permission',{performanceState:{capturePending:true}}],
  ['backing save',{performanceState:{captureSaving:true}}],['MIDI capture',{midiState:{active:true}}],['MIDI permission',{midiState:{pending:true}}]
]){
  test('navigation preserves '+name+' and restores the current route',async()=>{
    const h=harness(flags);await h.api.navigate('home');assert.equal(h.ctx.page,'studio');assert.deepEqual(h.calls,[]);assert.deepEqual(h.history,['#studio']);assert.equal(h.notices.length,1);
    let prevented=false;const event={preventDefault(){prevented=true;}};h.api.handleBeforeUnload(event);assert.equal(prevented,true);assert.equal(event.returnValue,'');
  });
}
test('idle navigation remains available and an idle unload is not prevented',async()=>{
  const h=harness();let prevented=false;h.api.handleBeforeUnload({preventDefault(){prevented=true;}});assert.equal(prevented,false);
  await h.api.navigate('home');assert.equal(h.ctx.page,'home');assert(h.calls.includes('render'));assert.equal(h.notices.length,0);
});
test('unload warns for volatile media and workspace backup without blocking ordinary page navigation',async()=>{
  for(const flags of [{media:[{persisted:false}]},{backupBusy:true}]){const h=harness(flags);let prevented=false;h.api.handleBeforeUnload({preventDefault(){prevented=true;}});assert.equal(prevented,true);}
  const h=harness({media:[{persisted:false}]});await h.api.navigate('home');assert.equal(h.ctx.page,'home');
});
test('backgrounding finalizes audio, backing and MIDI before releasing practice input',async()=>{
  const h=harness({capture:{kind:'recording'},performanceState:{recording:true},midiState:{active:true}});h.ctx.document.hidden=true;
  await h.api.handleVisibilityChange();assert.deepEqual(h.calls,['save-take','save-backing','stop-midi:background','finish-practice']);assert.equal(h.api.recordingSessionBusy(),false);
  await h.api.handleVisibilityChange();assert.equal(h.calls.filter(c=>c==='save-take').length,1);
});
test('out of sight the microphone is closed, while a metronome or a demonstration goes on beside another window',async()=>{
  for(const flags of [{metro:true},{run:{mode:'synth'}},{}]){const h=harness(flags);h.ctx.document.hidden=true;await h.api.handleVisibilityChange();assert.deepEqual(h.calls,[],JSON.stringify(flags));assert.equal(h.ctx.metro,Boolean(flags.metro));}
  for(const flags of [{tuner:true,page:'tuner'},{run:{mode:'microphone'}},{lessonMic:true}]){const h=harness({...flags,metro:true});h.ctx.document.hidden=true;await h.api.handleVisibilityChange();assert(h.calls.includes('finish-practice'),JSON.stringify(flags));assert.equal(h.ctx.tuner,false);assert.equal(h.ctx.metro,false);assert.equal(h.calls.includes('render'),flags.page==='tuner');}
});
test('foreground visibility and already saving captures do not trigger a duplicate stop',async()=>{
  const h=harness({capture:{kind:'video'}});await h.api.handleVisibilityChange();assert.deepEqual(h.calls,[]);
  h.ctx.capture=null;h.ctx.saving=true;h.ctx.document.hidden=true;await h.api.handleVisibilityChange();assert(!h.calls.includes('save-take'));
});
test('failed background stop cannot leave other input sessions running',async()=>{
  const h=harness({capture:{kind:'video'},midiState:{active:true},stopRecord:async()=>{throw Error('camera unplugged');}});h.ctx.document.hidden=true;
  await h.api.handleVisibilityChange();assert(h.calls.includes('stop-midi:background'));assert(h.calls.includes('finish-practice'));
});
