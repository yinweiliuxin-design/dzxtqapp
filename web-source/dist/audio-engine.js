/* SmartVio V12: original browser synthesis, local capture and playback.
 * No device connection, cloud upload, automatic permission request or UI. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SVAudioEngine=api.createAudioEngine({environment:root});
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const PRESETS={
    Acoustic:{type:'triangle',filter:3200,attack:.008,level:.06},
    Warm:{type:'triangle',filter:1300,attack:.025,level:.06},
    Bright:{type:'triangle',filter:6800,attack:.004,level:.055},
    Electric:{type:'sawtooth',filter:2400,attack:.005,level:.04},
    Bass:{type:'sine',filter:600,attack:.01,level:.09},
    Piano:{type:'sine',filter:5200,attack:.002,level:.07},
    Organ:{type:'square',filter:900,attack:.09,level:.028},
    Strings:{type:'sawtooth',filter:1800,attack:.06,level:.05},
    Pad:{type:'triangle',filter:1700,attack:.12,level:.045}
  };
  // CC0 VSCO-2-CE, pinned source and conversion hashes in assets/audio/violin/manifest.json.
  const VIOLIN_SAMPLES=[['A3',57],['E4',64],['A4',69],['E5',76],['A5',81],['E6',88],['A6',93]].map(([note,midi])=>Object.freeze({note,midi,url:'assets/audio/violin/'+note+'.wav',bytes:123524,duration:2.8,loopStart:.84,loopEnd:2.6}));
  class AudioEngineError extends Error{
    constructor(code,message,cause){super(message);this.name='AudioEngineError';this.code=code;this.causeName=cause?.name||null;this.causeMessage=cause?.message||null;}
  }
  // Browser and device APIs reject with English text; show a short localized cause and keep the original on the error.
  const CAUSE_TEXT={NotAllowedError:'权限未开启，请在浏览器或系统设置中允许后重试',PermissionDeniedError:'权限未开启，请在浏览器或系统设置中允许后重试',SecurityError:'当前页面不允许使用该设备',NotFoundError:'没有找到可用的输入设备',DevicesNotFoundError:'没有找到可用的输入设备',OverconstrainedError:'没有找到符合要求的输入设备',NotReadableError:'设备正被其他应用占用或暂时无法读取',TrackStartError:'设备正被其他应用占用或暂时无法读取',AbortError:'操作被中断，请重试',NotSupportedError:'当前浏览器不支持这项功能',EncodingError:'音频格式无法解码'};
  const causeText=cause=>{const text=String(cause?.message||'');return /[\u3400-\u9fff]/.test(text)?text:(CAUSE_TEXT[cause?.name]||'');};
  const error=(code,message,cause)=>{const reason=causeText(cause);return new AudioEngineError(code,message+(reason?'：'+reason:''),cause);};
  // Follow the sample at the output device, not the ahead-of-time render clock.
  function audibleContextTime(ctx,now){
    const current=Number.isFinite(ctx?.currentTime)?Math.max(0,ctx.currentTime):0;
    try{const stamp=ctx.getOutputTimestamp?.(),age=(now-stamp?.performanceTime)/1000;
      if(Number.isFinite(stamp?.contextTime)&&stamp.contextTime>=0&&stamp.performanceTime>0&&Number.isFinite(age)&&age>=0&&age<1)
        return Math.max(0,Math.min(current,stamp.contextTime+age));
    }catch{}
    const delay=[ctx?.baseLatency,ctx?.outputLatency].reduce((sum,v)=>sum+(Number.isFinite(v)&&v>=0&&v<=2?v:0),0);
    return Math.max(0,current-Math.min(2,delay));
  }
  /* The sound of one play-along, in memory only. Blocks of samples arrive with the moment each of them ended, on the clock the notes are timed by, so the sound
   * of one note can be found again. A block that a busy phone lost leaves silence and does not shift what follows. */
  const TAKE_BLOCK=8192,TAKE_SECONDS=300,TAKE_LEVEL=.04; // samples; longest play-along that is kept; as loud as the violin demonstration
  function createTake(rate){
    const blocks=[];let frames=0,base=Infinity,zero=0,open=true;
    const end=()=>blocks.length?blocks.at(-1).at+blocks.at(-1).data.length:0;
    return {
      rate,
      add(data,endedAt){
        if(!open||frames/rate>=TAKE_SECONDS)return;
        const size=data.length,started=()=>endedAt-(frames+size)/rate,lost=Math.floor((started()-base)*rate/size+.15);if(lost>0)frames+=lost*size;
        base=Math.min(base,started());let sum=0,peak=0;const copy=new Int16Array(size);for(let i=0;i<size;i++){const v=Math.max(-1,Math.min(1,data[i]||0));copy[i]=v*32767;sum+=v*v;peak=Math.max(peak,Math.abs(v));}
        blocks.push({at:frames,data:copy,level:Math.sqrt(sum/size),peak});frames+=size;
      },
      // The music starts at `at`. What was heard more than half a second earlier is not needed.
      mark(at){zero=at;while(blocks.length&&base+(blocks[0].at+blocks[0].data.length)/rate<at-.5)blocks.shift();},
      close(){open=false;return blocks.length>0;},
      // The samples between two moments, in seconds after the mark, or null when nothing was kept of them.
      read(from,to){
        const first=Math.round((zero-base+from)*rate),length=Math.min(Math.round((to-from)*rate),end()-first);if(!(length>0))return null;
        const out=new Float32Array(length);let any=false;
        for(const {at,data} of blocks){const a=Math.max(first,at),b=Math.min(first+length,at+data.length);for(let i=a;i<b;i++)out[i-first]=data[i-at]/32767;any||=b>a;}
        return any?out:null;
      },
      // How much louder or softer to play it, so that it can be compared with the demonstration.
      gain(){const levels=blocks.map(b=>b.level).sort((a,b)=>a-b),level=levels[Math.floor(levels.length*.75)]||0;return level?Math.min(8,TAKE_LEVEL/level,.9/blocks.reduce((max,b)=>Math.max(max,b.peak),0)):1;}
    };
  }
  function createAudioEngine(options={}){
    const env=options.environment||(typeof globalThis==='object'?globalThis:{});
    const interval=options.setInterval||((fn,ms)=>env.setInterval(fn,ms));
    const cancel=options.clearInterval||(id=>env.clearInterval(id));
    const delay=options.setTimeout||((fn,ms)=>(env.setTimeout||setTimeout)(fn,ms)),clearDelay=options.clearTimeout||(id=>(env.clearTimeout||clearTimeout)(id));
    const clock=options.now||(()=>env.performance?.now?.()??Date.now());
    let context=null,graph=null,readyPromise=null,disposed=false,preset='Acoustic',resuming=null,contextListener=null,microphonePending=0,sessionPrevious=null,sessionLast=null,sessionListener=null;
    let effects={volume:.65,reverb:.12,delay:0,compression:.2},inputGain=1;
    let sequence=null,playGeneration=0,metro=null,metroGeneration=0,chordRun=null,chordGeneration=0;
    let loopGeneration=0,loopNodes=[],tuner=null,tunerGeneration=0,captureGeneration=0,referenceGeneration=0,lastError=null;
    const voices=new Set(),captures=new Set(),sampleCache=new Map(),sampleLoads=new Set();
    const unit=(v,name)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1)throw error('INVALID_VALUE',name+'必须为0至1');return v;};
    const tempo=bpm=>{if(!Number.isFinite(bpm)||bpm<30||bpm>240)throw error('INVALID_VALUE','速度必须为30至240 BPM');return bpm;};
    const disconnect=node=>{try{node?.disconnect();}catch{}};
    const stopTracks=stream=>stream?.getTracks?.().forEach(track=>track.stop());
    const param=(p,value)=>{if(p.setTargetAtTime)p.setTargetAtTime(value,context.currentTime,.02);else p.value=value;};
    function audioSession(){try{return env.navigator?.audioSession||null;}catch{return null;}}
    function sessionStatus(){try{const session=audioSession();return session?{type:session.type,state:session.state}:null;}catch{return null;}}
    function useSession(type){const session=audioSession();if(!session)return;try{if(sessionPrevious===null)sessionPrevious=session.type;if(!sessionListener&&session.addEventListener){sessionListener=()=>{if(session.state==='interrupted')interrupt('AUDIO_INTERRUPTED');};session.addEventListener('statechange',sessionListener);}session.type=type;sessionLast=type;}catch{}}
    function playbackSession(){if(!disposed)useSession(microphonePending||tuner||[...captures].some(capture=>capture.source==='microphone')?'auto':'playback');}
    function restoreSession(){const session=audioSession();try{if(sessionListener)session?.removeEventListener?.('statechange',sessionListener);if(session&&sessionPrevious!==null&&session.type===sessionLast)session.type=sessionPrevious;}catch{}sessionListener=null;sessionPrevious=sessionLast=null;}
    function assertVolume(){if(effects.volume===0){lastError=error('OUTPUT_MUTED','应用音量为 0，请先调高音量后再播放。');throw lastError;}}
    function restoreOutput(){if(!graph||!context)return;graph.output.gain.cancelScheduledValues?.(context.currentTime);graph.output.gain.setValueAtTime(effects.volume,context.currentTime);}
    function interrupt(code){if(disposed||!(sequence||metro||chordRun||loopNodes.length||voices.size||sampleLoads.size||captures.size))return;const previous=sequence,counting=metro?.onEnd,failure=error(code,'声音被浏览器或系统中断，请回到页面后点击播放重试。');stop();lastError=failure;
      // A processed recording destination can stay live while its AudioContext
      // is suspended. Finish the existing take through MediaRecorder's final
      // data/stop events rather than silently recording the interrupted tail.
      for(const capture of [...captures])capture.stop().catch(()=>{});
      try{previous?.settings?.onError?.(failure);previous?.settings?.onEnd?.({error:failure});counting?.({error:failure});}catch{}}
    function resumeContext(ctx,gesture=false){
      // A new explicit gesture must reach the native resume call, even when an
      // earlier call is still waiting for permission. Internal ready calls share
      // one bounded wait; stale native responses cannot finish a newer attempt.
      if(resuming?.context===ctx){if(gesture)resuming.attempt();return resuming.promise;}
      const timeout=options.resumeTimeoutMs??8000;if(!Number.isFinite(timeout)||timeout<100||timeout>15000)throw error('INVALID_VALUE','音频解锁超时设置无效');
      let resolveResume,rejectResume,timer=null,settled=false,attemptId=0;
      const promise=new Promise((resolve,reject)=>{resolveResume=resolve;rejectResume=reject;});
      const run={context:ctx,promise,attempt(){if(settled)return;const at=++attemptId;let native;try{native=ctx.resume();}catch(cause){finish(cause);return;}Promise.resolve(native).then(()=>{if(at===attemptId)finish();},cause=>{if(at===attemptId)finish(cause);});},cancel(cause=error('DISPOSED','音频引擎已关闭')){finish(cause);}};
      function finish(cause){if(settled)return;settled=true;if(timer!==null)clearDelay(timer);timer=null;if(resuming===run)resuming=null;if(cause)rejectResume(cause);else resolveResume();}
      resuming=run;timer=delay(()=>finish(error('AUDIO_UNLOCK_REQUIRED','浏览器尚未允许声音，请再次点击播放或启用声音。')),timeout);run.attempt();return promise;
    }
    function applyEffects(){
      if(!graph)return;
      param(graph.output.gain,effects.volume);param(graph.reverbWet.gain,effects.reverb*.6);
      param(graph.delayWet.gain,effects.delay*.45);param(graph.feedback.gain,effects.delay*.4);
      param(graph.compressor.threshold,-6-30*effects.compression);param(graph.compressor.ratio,1+11*effects.compression);
    }
    function makeGraph(ctx){
      const mix=ctx.createGain(),compressor=ctx.createDynamicsCompressor(),output=ctx.createGain(),analyser=ctx.createAnalyser();
      const reverb=ctx.createConvolver(),reverbWet=ctx.createGain(),delay=ctx.createDelay(1),delayWet=ctx.createGain(),feedback=ctx.createGain();
      analyser.fftSize=1024;delay.delayTime.value=.28;compressor.attack.value=.006;compressor.release.value=.2;
      const length=Math.round(ctx.sampleRate*1.6),impulse=ctx.createBuffer(2,length,ctx.sampleRate);
      for(let ch=0;ch<2;ch++){const data=impulse.getChannelData(ch);for(let i=0;i<length;i++)data[i]=(Math.random()*2-1)*Math.pow(1-i/length,2.4);}
      reverb.buffer=impulse;mix.connect(compressor);compressor.connect(output);
      compressor.connect(reverb);reverb.connect(reverbWet);reverbWet.connect(output);
      compressor.connect(delay);delay.connect(delayWet);delayWet.connect(output);delay.connect(feedback);feedback.connect(delay);
      output.connect(analyser);analyser.connect(ctx.destination);
      return {mix,compressor,output,analyser,reverb,reverbWet,delay,delayWet,feedback};
    }
    async function ready(settings={}){
      if(disposed)throw error('DISPOSED','音频引擎已关闭');
      if(context?.state==='closed'){if(resuming?.context===context)resuming.cancel(error('CANCELLED','旧音频上下文已关闭'));if(contextListener)context.removeEventListener?.('statechange',contextListener);contextListener=null;Object.values(graph||{}).forEach(disconnect);graph=null;context=null;readyPromise=null;sampleCache.clear();}
      let candidate=context,resumeNow=null;if(context&&context.state!=='running')resumeNow=resumeContext(context,settings?.gesture===true);
      if(!readyPromise)readyPromise=(async()=>{
        const Constructor=options.AudioContext||env.AudioContext||env.webkitAudioContext;
        if(!Constructor)throw error('UNSUPPORTED','当前浏览器不支持Web Audio');
        const ctx=new Constructor({latencyHint:'interactive'});candidate=ctx;context=ctx;let ownGraph=null,ownListener=null;
        try{ownGraph=makeGraph(ctx);graph=ownGraph;applyEffects();ownListener=()=>{if(context===ctx&&ctx.state!=='running')interrupt('AUDIO_INTERRUPTED');};contextListener=ownListener;ctx.addEventListener?.('statechange',ownListener);await resumeContext(ctx);if(disposed)throw error('DISPOSED','音频引擎已关闭');if(context!==ctx)throw error('CANCELLED','旧音频上下文已被替换');if(ctx.state!=='running')throw error('AUDIO_NOT_RUNNING','浏览器音频尚未运行，请再次点击启动');return ctx;}
        catch(cause){if(ownListener)ctx.removeEventListener?.('statechange',ownListener);Object.values(ownGraph||{}).forEach(disconnect);if(context===ctx){contextListener=null;graph=null;context=null;}await ctx.close().catch(()=>{});if(['AUDIO_UNLOCK_REQUIRED','DISPOSED','CANCELLED'].includes(cause?.code))throw cause;throw error('AUDIO_START_FAILED','音频未启动',cause);}
      })();
      const pendingReady=readyPromise;
      try{if(resumeNow)await resumeNow;const ctx=await pendingReady;if(context!==ctx)throw error('CANCELLED','旧音频上下文已被替换');if(ctx.state!=='running')await resumeContext(ctx);if(disposed)throw error('DISPOSED','音频引擎已关闭');if(context!==ctx)throw error('CANCELLED','旧音频上下文已被替换');if(ctx.state!=='running')throw error('AUDIO_NOT_RUNNING','浏览器音频尚未运行，请再次点击启动');applyEffects();restoreOutput();lastError=null;return ctx;}
      catch(cause){const failure=cause instanceof AudioEngineError?cause:error('AUDIO_START_FAILED','音频未启动',cause);if(!context&&readyPromise===pendingReady)readyPromise=null;if(failure.code!=='CANCELLED'&&(!context||context===candidate))lastError=failure;throw failure;}
    }
    function unlock(settings={}){if(disposed)return Promise.reject(error('DISPOSED','音频引擎已关闭'));playbackSession();return ready(settings);}
    function playbackReady(){assertVolume();return unlock();}
    function setPreset(name){if(!Object.prototype.hasOwnProperty.call(PRESETS,name))throw error('INVALID_PRESET','未知浏览器合成音色');preset=name;return {name,source:'browser-synthesis'};}
    function setEffects(update){
      if(!update||typeof update!=='object'||Array.isArray(update))throw error('INVALID_VALUE','音效参数必须为对象');
      const next={...effects};for(const key of Object.keys(update)){if(!(key in next))throw error('INVALID_VALUE','未知音效参数');next[key]=unit(update[key],key);}
      effects=next;applyEffects();return {...effects};
    }
    function setInputGain(value){
      if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>2)throw error('INVALID_VALUE','麦克风输入增益必须为0至2');
      inputGain=value;for(const capture of captures)if(capture.inputGain&&context)param(capture.inputGain.gain,value);return value;
    }
    function stringTone(hz,start,length,style,velocity){
      if(voices.size>=24)throw error('VOICE_LIMIT','请先停止声音再添加新音符');
      const osc=context.createOscillator(),filter=context.createBiquadFilter(),gain=context.createGain();
      if(context.createPeriodicWave&&osc.setPeriodicWave){const real=new Float32Array(17),imag=new Float32Array(17);for(let h=1;h<17;h++)imag[h]=1/Math.pow(h,style==='pluck'?1.6:1.05);osc.setPeriodicWave(context.createPeriodicWave(real,imag));}else osc.type='triangle';
      osc.frequency.value=hz;filter.type='lowpass';filter.frequency.value=style==='pluck'?1900:3200;filter.Q.value=.5;
      const attack=style==='sustain'?.08:.006,peak=.08*Math.pow(velocity,.8);gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(peak,start+attack);
      if(style==='pluck')gain.gain.exponentialRampToValueAtTime(.0001,start+length);else{gain.gain.setValueAtTime(peak,start+length*.7);gain.gain.linearRampToValueAtTime(0,start+length);}
      osc.connect(filter);filter.connect(gain);gain.connect(graph.mix);const voice={osc,nodes:[osc,filter,gain],category:'strings'};voices.add(voice);osc.onended=()=>{voice.nodes.forEach(disconnect);voices.delete(voice);};
      try{osc.start(start);osc.stop(start+length+.01);}catch(cause){voice.nodes.forEach(disconnect);voices.delete(voice);throw cause;}
    }
    const stringParameters=(style,velocity)=>{if(!['sustain','short','pluck'].includes(style)||typeof velocity!=='number'||!Number.isFinite(velocity)||velocity<.1||velocity>1)throw error('INVALID_VALUE','弦乐奏法或力度无效');};
    async function playStringNote(note,style='sustain',velocity=.65){
      stringParameters(style,velocity);const match=/^([A-G])([#b]?)([3-7])$/.exec(note||'');if(!match)throw error('INVALID_VALUE','弦乐音高无效');const midi=12*(Number(match[3])+1)+{C:0,D:2,E:4,F:5,G:7,A:9,B:11}[match[1]]+(match[2]==='#'?1:match[2]==='b'?-1:0);if(midi<55||midi>100)throw error('INVALID_VALUE','弦乐音域无效');
      const generation=referenceGeneration,ctx=await playbackReady();if(disposed||generation!==referenceGeneration)return {started:false,cancelled:true};stringTone(440*2**((midi-69)/12),ctx.currentTime+.02,style==='short'?.22:style==='pluck'?.8:1.3,style,velocity);return {started:true,source:'original-string-synthesis'};
    }
    async function stringChord(name,style='sustain',bpm=80,velocity=.65){
      stringParameters(style,velocity);const frequencies=chordFrequencies(name);tempo(bpm);stopChord();const generation=chordGeneration,ctx=await playbackReady();if(disposed||generation!==chordGeneration)return {started:false,cancelled:true};
      const beat=60/bpm,run={next:ctx.currentTime+.03,step:0,timer:null};chordRun=run;
      const tick=()=>{try{if(run.next<ctx.currentTime-.5)run.next=ctx.currentTime+.02;while(run.next<ctx.currentTime+.12){if(style==='pluck')stringTone(frequencies[run.step%frequencies.length]*2,run.next,beat*.8,style,velocity);else frequencies.forEach(hz=>stringTone(hz*2,run.next,style==='short'?beat*.3:beat*1.8,style,velocity*.7));run.next+=style==='sustain'?beat*2:beat;run.step++;}}
        catch(cause){lastError=error('STRINGS_FAILED','弦乐伴奏未能继续播放',cause);stopChord();stopVoices('strings');return lastError;}};
      const failure=tick();if(failure)throw failure;run.timer=interval(tick,30);return {started:true,source:'original-string-synthesis'};
    }
    function tone(hz,start,length,category,level){
      if(hz===0)return;
      if(voices.size>=64)throw error('VOICE_LIMIT','合成声音超过64个，请先停止播放或缩短片段');
      const p=PRESETS[preset],osc=context.createOscillator(),filter=context.createBiquadFilter(),gain=context.createGain();
      osc.type=p.type;osc.frequency.value=hz;filter.type='lowpass';filter.frequency.value=p.filter;filter.Q.value=.7;
      const attack=Math.min(p.attack,length*.3),amount=level??p.level;
      gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(amount,start+attack);
      gain.gain.setValueAtTime(amount,Math.max(start+attack,start+length-.03));gain.gain.linearRampToValueAtTime(0,start+length);
      osc.connect(filter);filter.connect(gain);gain.connect(graph.mix);
      const voice={osc,nodes:[osc,filter,gain],category};voices.add(voice);
      osc.onended=()=>{voice.nodes.forEach(disconnect);voices.delete(voice);};
      try{osc.start(start);osc.stop(start+length+.01);}catch(cause){voice.nodes.forEach(disconnect);voices.delete(voice);throw cause;}
    }
    function stopVoices(category){for(const voice of [...voices])if(!category||voice.category===category){try{voice.osc.stop();}catch{}voice.nodes.forEach(disconnect);voices.delete(voice);}}
    function neutralTone(hz,start,length,category,level=.07){
      if(!hz)return;if(voices.size>=64)throw error('VOICE_LIMIT','声音超过64个，请先停止播放或缩短片段');
      const osc=context.createOscillator(),gain=context.createGain();osc.type='sine';osc.frequency.value=hz;
      const attack=Math.min(.008,length*.25),release=Math.min(.025,length*.25);
      gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(level,start+attack);gain.gain.setValueAtTime(level,start+length-release);gain.gain.linearRampToValueAtTime(0,start+length);
      osc.connect(gain);gain.connect(graph.output);const voice={osc,nodes:[osc,gain],category};voices.add(voice);osc.onended=()=>{voice.nodes.forEach(disconnect);voices.delete(voice);};
      try{osc.start(start);osc.stop(start+length+.01);}catch(cause){voice.nodes.forEach(disconnect);voices.delete(voice);throw cause;}
    }
    function sampleFor(hz){const pitch=69+12*Math.log2(hz/440);return VIOLIN_SAMPLES.reduce((best,item)=>Math.abs(item.midi-pitch)<Math.abs(best.midi-pitch)?item:best);}
    async function loadSample(item,ctx,generation){
      if(sampleCache.has(item.note))return sampleCache.get(item.note);
      const fetcher=options.fetch||env.fetch?.bind(env);if(!fetcher)throw error('SAMPLE_LOAD_FAILED','无法加载小提琴采样；可主动选择纯净合成音');
      const Controller=options.AbortController||env.AbortController,controller=Controller?new Controller():null;let rejectStop,timer=null;
      const cancelled=new Promise((resolve,reject)=>{rejectStop=reject;}),load={cancel(){controller?.abort();rejectStop(error('CANCELLED','小提琴采样请求已取消'));}};sampleLoads.add(load);
      const operation=(async()=>{
        const response=await fetcher(item.url,{credentials:'same-origin',cache:'force-cache',...(controller?{signal:controller.signal}:{})});
        if(generation!==playGeneration||disposed)throw error('CANCELLED','小提琴采样请求已取消');
        if(!response?.ok)throw error('SAMPLE_LOAD_FAILED','小提琴采样文件不可用');
        const bytes=await response.arrayBuffer();if(generation!==playGeneration||disposed)throw error('CANCELLED','小提琴采样请求已取消');
        if(bytes?.byteLength!==item.bytes)throw error('SAMPLE_LOAD_FAILED','小提琴采样文件不完整');
        const header=new DataView(bytes);if(header.getUint32(0)!==0x52494646||header.getUint32(8)!==0x57415645||header.getUint16(20,true)!==1||header.getUint16(22,true)!==1||header.getUint32(24,true)!==22050||header.getUint16(34,true)!==16)throw error('SAMPLE_LOAD_FAILED','小提琴采样格式错误');
        const buffer=await ctx.decodeAudioData(bytes.slice(0));if(generation!==playGeneration||disposed)throw error('CANCELLED','小提琴采样请求已取消');
        if(buffer.numberOfChannels!==1||!Number.isFinite(buffer.duration)||Math.abs(buffer.duration-item.duration)>.02||!Number.isFinite(buffer.length)||buffer.length>192000*3)throw error('SAMPLE_LOAD_FAILED','小提琴采样解码结果无效');
        return buffer;
      })();
      try{timer=delay(()=>{controller?.abort();rejectStop(error('SAMPLE_LOAD_FAILED','小提琴采样加载超时；可主动选择纯净合成音'));},15000);const buffer=await Promise.race([operation,cancelled]);if(generation!==playGeneration||disposed)throw error('CANCELLED','小提琴采样请求已取消');sampleCache.set(item.note,buffer);return buffer;}
      catch(cause){if(generation!==playGeneration||disposed||cause?.code==='CANCELLED')throw error('CANCELLED','小提琴采样请求已取消');throw cause instanceof AudioEngineError?cause:error('SAMPLE_LOAD_FAILED','小提琴采样加载失败；可主动选择纯净合成音',cause);}
      finally{if(timer!==null)clearDelay(timer);sampleLoads.delete(load);}
    }
    function sampleTone(note,start,length){
      if(!note.freq)return;if(voices.size>=64)throw error('VOICE_LIMIT','声音超过64个，请先停止播放或缩短片段');
      const item=sampleFor(note.freq),buffer=sampleCache.get(item.note);if(!buffer)throw error('SAMPLE_LOAD_FAILED','小提琴采样尚未加载');
      const source=context.createBufferSource(),gain=context.createGain(),rate=note.freq/(440*2**((item.midi-69)/12)),peak=.22*Math.pow((note.velocity??96)/127,.8),attack=Math.min(.010,length*.25),release=Math.min(.045,length*.25);
      source.buffer=buffer;source.playbackRate.value=rate;source.loop=true;source.loopStart=item.loopStart;source.loopEnd=item.loopEnd;
      gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(peak,start+attack);gain.gain.setValueAtTime(peak,start+length-release);gain.gain.linearRampToValueAtTime(0,start+length);
      source.connect(gain);gain.connect(graph.output);const voice={osc:source,nodes:[source,gain],category:'score'};voices.add(voice);source.onended=()=>{voice.nodes.forEach(disconnect);voices.delete(voice);};
      try{source.start(start);source.stop(start+length+.01);}catch(cause){voice.nodes.forEach(disconnect);voices.delete(voice);throw cause;}
    }
    function stopSequence(){playGeneration++;for(const load of [...sampleLoads])load.cancel();if(sequence){cancel(sequence.timer);sequence=null;}stopVoices('score');}
    async function play(plan,settings={}){
      if(settings.voice!==undefined&&!['violin-sample','clean-synth'].includes(settings.voice))throw error('INVALID_VALUE','未知示范音色');
      if(!Array.isArray(plan)||!plan.length||plan.length>4096)throw error('INVALID_PLAN','曲谱计划为空或过长');
      const notes=plan.map((note,index)=>{
        if(!Number.isFinite(note.start)||!Number.isFinite(note.end)||note.start<0||note.end-note.start<.01||!Number.isFinite(note.freq)||note.freq<0||note.freq>20000)throw error('INVALID_PLAN','曲谱音符时间或频率无效');
        if(settings.voice&&note.velocity!==undefined&&(!Number.isInteger(note.velocity)||note.velocity<1||note.velocity>127))throw error('INVALID_PLAN','示范音符力度必须为1至127');
        return {...note,i:note.i??index};
      }).sort((a,b)=>a.start-b.start);
      const duration=Math.max(...notes.map(n=>n.end));if(duration>7200)throw error('INVALID_PLAN','片段超过两小时');
      stopSequence();const generation=playGeneration,ctx=await playbackReady();if(generation!==playGeneration)return {started:false,cancelled:true};
      if(settings.voice==='violin-sample')try{const needed=new Map(notes.filter(note=>note.freq>0).map(note=>{const item=sampleFor(note.freq);return [item.note,item];}));for(const item of needed.values())await loadSample(item,ctx,generation);}
      catch(cause){if(cause?.code==='CANCELLED')return {started:false,cancelled:true};lastError=cause;settings.onError?.(cause);throw cause;}
      if(generation!==playGeneration||disposed)return {started:false,cancelled:true};
      assertVolume();restoreOutput();const run={base:ctx.currentTime+.04,cursor:0,cycle:0,duration,loop:!!settings.loop,timer:null,voice:settings.voice||null,settings};sequence=run;
      const frame=()=>{
        if(sequence!==run)return;
        try{
          const audible=audibleContextTime(ctx,env.performance?.now?.()),elapsed=Math.max(run.visualElapsed||0,Math.max(0,audible-run.base));run.visualElapsed=elapsed;
          if(!run.loop&&audible>=run.base+duration){settings.onPosition?.(-1,duration,duration);stopSequence();settings.onEnd?.();return;}
          const renderElapsed=Math.max(0,ctx.currentTime-run.base);
          if(run.loop&&renderElapsed>(run.cycle+1)*duration){run.cycle=Math.floor(renderElapsed/duration);run.cursor=0;}
          const time=run.loop?elapsed%duration:Math.min(duration,elapsed);
          const active=audible>=run.base?notes.find(note=>note.start<=time&&note.end>time):null;
          settings.onPosition?.(active?.i??-1,time,duration);
          const horizon=ctx.currentTime+.18;let count=0;
          while(run.cursor<notes.length&&run.base+run.cycle*duration+notes[run.cursor].start<horizon){
            const note=notes[run.cursor],start=run.base+run.cycle*duration+note.start,end=run.base+run.cycle*duration+note.end;
            if(end>ctx.currentTime){const at=Math.max(start,ctx.currentTime),length=end-at;if(settings.voice==='violin-sample')sampleTone(note,at,length);else if(settings.voice==='clean-synth')neutralTone(note.freq,at,length,'score',.08*Math.pow((note.velocity??96)/127,.8));else tone(note.freq,at,length,'score');}
            run.cursor++;
            if(run.cursor===notes.length){if(!run.loop)break;run.cursor=0;run.cycle++;}
            if(++count>4096)throw error('INVALID_PLAN','曲谱调度密度过高');
          }
        }catch(cause){const failure=cause instanceof AudioEngineError?cause:error('PLAYBACK_FAILED','合成播放失败',cause);lastError=failure;stopSequence();settings.onError?.(failure);settings.onEnd?.({error:failure});return failure;}
      };
      run.timer=interval(frame,25);const failure=frame();if(failure)throw failure;
      return {started:true,duration,source:settings.voice==='violin-sample'?'violin-sample':'browser-synthesis',voice:settings.voice||'creation-preset'};
    }
    function stopMetronome(){metroGeneration++;if(metro){cancel(metro.timer);metro=null;}stopVoices('metro');}
    async function metronome(bpm,beats=4,denominator=4){
      tempo(bpm);if(!Number.isInteger(beats)||beats<1||beats>12)throw error('INVALID_VALUE','拍号必须为1至12');
      if(![2,4,8,16].includes(denominator))throw error('INVALID_VALUE','拍号分母须为2、4、8或16');
      stopMetronome();const generation=metroGeneration,ctx=await playbackReady();if(generation!==metroGeneration)return {started:false,cancelled:true};
      const run={next:ctx.currentTime+.04,beat:0,timer:null};metro=run;
      const tick=()=>{try{const beat=60/bpm*4/denominator;if(run.next<ctx.currentTime-.5){const skipped=Math.floor((ctx.currentTime-run.next)/beat);run.beat+=skipped;run.next+=skipped*beat;}while(run.next<ctx.currentTime+.12){if(run.next>=ctx.currentTime)tone(run.beat%beats?900:1400,run.next,.04,'metro',.08);run.beat++;run.next+=beat;}}
        catch(cause){lastError=error('METRONOME_FAILED','节拍器未能继续播放',cause);stopMetronome();return lastError;}};
      const failure=tick();if(failure)throw failure;run.timer=interval(tick,30);return {started:true,bpm,beats,denominator,source:'browser-synthesis'};
    }
    // Counts a player in: clicks at fixed times, then one call when the first note is due. The calls follow the sound that has left the speaker,
    // so ear, eye and score agree. With the app's volume at 0 it counts silently. No clicks and a length of 0 start without a count.
    // `beats` are the beats of the music from that first note on: they are heard for as long as `sounding` says so, on the same clock, so the beat runs through.
    async function countIn(clicks,length,settings={}){
      const {beats=[],sounding=()=>true}=settings,bad=(list,end)=>!Array.isArray(list)||list.some((c,i)=>!Number.isFinite(c?.at)||c.at<(i?list[i-1].at:0)||c.at>=end);
      if(bad(clicks,length)||bad(beats,7200)||clicks.length>32||!Number.isFinite(length)||length>120||!clicks.length&&length!==0)throw error('INVALID_VALUE','预备拍无效');
      stopMetronome();const generation=metroGeneration,ctx=await unlock();if(generation!==metroGeneration)return {started:false,cancelled:true};
      const run={base:ctx.currentTime+.1,shown:-1,next:0,timer:null,onEnd:settings.onEnd,over:false};metro=run;
      try{for(const click of clicks)tone(click.beat===1?1400:900,run.base+click.at,.04,'metro',.08);}catch(cause){stopMetronome();throw cause;}
      run.timer=interval(()=>{
        const at=audibleContextTime(ctx,env.performance?.now?.())-run.base;let i=run.shown;while(i+1<clicks.length&&clicks[i+1].at<=at)i++;
        if(i!==run.shown){run.shown=i;settings.onBeat?.(i);}
        // Only a little ahead, so that switching the sound off is heard at once. A beat that is already too late is left out.
        try{while(run.next<beats.length&&run.base+length+beats[run.next].at<ctx.currentTime+.25){const beat=beats[run.next++],due=run.base+length+beat.at;if(due>=ctx.currentTime&&sounding())tone(beat.first?1400:900,due,.04,'metro',.08);}}
        catch(cause){run.next=beats.length;lastError=error('METRONOME_FAILED','节拍器未能继续播放',cause);}
        const ends=at>=length&&!run.over,{onEnd}=run;if(ends){run.over=true;run.onEnd=null;}
        if(run.over&&run.next>=beats.length){cancel(run.timer);if(metro===run)metro=null;}
        if(ends)onEnd?.({late:at-length});
      },20);
      return {started:true,length,source:'browser-synthesis'};
    }
    function chordFrequencies(name){
      const match=/^([A-G])([#b]?)(maj7|m7|m|7|sus2|sus4|dim)?$/.exec(name);
      if(!match)throw error('INVALID_CHORD','不支持的和弦名称');
      const chromatic={C:0,D:2,E:4,F:5,G:7,A:9,B:11},key=chromatic[match[1]]+(match[2]==='#'?1:match[2]==='b'?-1:0);
      const steps={m:[0,3,7],m7:[0,3,7,10],maj7:[0,4,7,11],'7':[0,4,7,10],sus2:[0,2,7],sus4:[0,5,7],dim:[0,3,6]}[match[3]]||[0,4,7];
      return steps.map(step=>440*Math.pow(2,(48+key+step-69)/12));
    }
    function stopChord(){chordGeneration++;if(chordRun){cancel(chordRun.timer);chordRun=null;}stopVoices('chord');stopVoices('strings');}
    async function chord(name,style='arp',bpm=80){
      const frequencies=chordFrequencies(name);tempo(bpm);if(!['strum','arp','pad'].includes(style))throw error('INVALID_VALUE','伴奏方式须为strum、arp或pad');
      stopChord();const generation=chordGeneration,ctx=await playbackReady();if(generation!==chordGeneration)return {started:false,cancelled:true};
      const beat=60/bpm,run={next:ctx.currentTime+.04,step:0,timer:null};chordRun=run;
      const tick=()=>{try{if(run.next<ctx.currentTime-.5)run.next=ctx.currentTime+.02;while(run.next<ctx.currentTime+.12){
        if(style==='arp')tone(frequencies[run.step%frequencies.length],run.next,beat*.45,'chord',.04);
        else frequencies.forEach((hz,i)=>tone(hz,run.next+(style==='strum'?i*.016:0),style==='pad'?beat*1.9:beat*.45,'chord',.03));
        run.next+=style==='pad'?beat*2:beat/2;run.step++;
      }}catch(cause){lastError=error('CHORD_FAILED','和弦伴奏未能继续播放',cause);stopChord();return lastError;}};
      const failure=tick();if(failure)throw failure;run.timer=interval(tick,30);return {started:true,name,style,source:'browser-synthesis'};
    }
    async function reference(hz){if(!Number.isFinite(hz)||hz<20||hz>12000)throw error('INVALID_VALUE','参考频率无效');const generation=++referenceGeneration;await playbackReady();if(generation!==referenceGeneration)return {started:false,cancelled:true};stopVoices('reference');neutralTone(hz,context.currentTime+.02,1.5,'reference',.07);return {started:true,frequency:hz,source:'browser-synthesis',voice:'clean-synth'};}
    function releaseLoopRows(rows){for(const item of rows){try{item.source.stop();}catch{}disconnect(item.source);disconnect(item.gain);}}
    function stopLoops(){loopGeneration++;releaseLoopRows(loopNodes);loopNodes=[];}
    function setLoopLevels(levels=[],mutes=[]){for(const item of loopNodes){const level=levels[item.slot]??.7;unit(level,'轨道音量');if(mutes[item.slot]!==undefined&&typeof mutes[item.slot]!=='boolean')throw error('INVALID_VALUE','静音状态必须为布尔值');param(item.gain.gain,mutes[item.slot]?0:level);}return loopNodes.length;}
    async function playLoops(records,levels=[],mutes=[],settings={}){
      if(!Array.isArray(records)||records.length>4)throw error('INVALID_LOOP','最多播放四轨');
      if(!settings||typeof settings!=='object'||Array.isArray(settings))throw error('INVALID_VALUE','循环设置无效');
      const slots=new Set();for(const row of records){if(!row||row.completed!==true||row.kind!=='loop'||!Number.isInteger(row.trackIndex)||row.trackIndex<0||row.trackIndex>3||slots.has(row.trackIndex)||!row.blob?.size||typeof row.blob.arrayBuffer!=='function')throw error('INVALID_LOOP','循环轨未完成、无音频或轨号重复');if(row.blob.size>16*1024*1024)throw error('LOOP_RESOURCE_LIMIT','单条循环音频最多16MB，请缩短录音');if(row.duration!==undefined&&(!Number.isFinite(row.duration)||row.duration<0))throw error('INVALID_LOOP','循环录音时长信息无效');if(Number.isFinite(row.duration)&&row.duration>120)throw error('LOOP_RESOURCE_LIMIT','循环录音最多120秒，请缩短录音');slots.add(row.trackIndex);unit(levels[row.trackIndex]??.7,'轨道音量');if(mutes[row.trackIndex]!==undefined&&typeof mutes[row.trackIndex]!=='boolean')throw error('INVALID_VALUE','静音状态必须为布尔值');}
      const generation=++loopGeneration,ctx=await playbackReady(),decoded=[];let decodedSamples=0;
      try{for(const row of records){
        if(generation!==loopGeneration)return {started:false,cancelled:true,count:0};
        const bytes=await row.blob.arrayBuffer();if(generation!==loopGeneration)return {started:false,cancelled:true,count:0};if(!Number.isFinite(bytes?.byteLength)||!bytes.byteLength||bytes.byteLength>16*1024*1024)throw error('LOOP_RESOURCE_LIMIT','循环音频内容超过16MB上限');
        const buffer=await ctx.decodeAudioData(bytes.slice(0));if(generation!==loopGeneration)return {started:false,cancelled:true,count:0};
        if(!Number.isFinite(buffer.duration)||buffer.duration<=0||!Number.isInteger(buffer.length)||buffer.length<1||!Number.isInteger(buffer.numberOfChannels)||buffer.numberOfChannels<1)throw error('DECODE_FAILED','循环音频时长或格式无效');
        if(buffer.duration>120)throw error('LOOP_RESOURCE_LIMIT','解码后的循环录音最多120秒，请缩短录音');
        decodedSamples+=buffer.length*buffer.numberOfChannels;if(decodedSamples>12000000)throw error('LOOP_RESOURCE_LIMIT','循环音频解码样本超过预算，请缩短录音');decoded.push({row,buffer});
      }}catch(cause){lastError=cause instanceof AudioEngineError?cause:error('DECODE_FAILED','循环音频解码失败，旧循环保留',cause);throw lastError;}
      let playback=decoded,alignedDuration=null;
      if(settings.alignLength){
        const bpm=tempo(settings.bpm),meter=/^(\d{1,2})\/(2|4|8|16)$/.exec(settings.meter||''),bars=settings.barCount;
        if(!meter||Number(meter[1])<1||Number(meter[1])>12||!Number.isInteger(bars)||bars<1||bars>128)throw error('INVALID_VALUE','循环工程长度无效');
        alignedDuration=60/bpm*Number(meter[1])*4/Number(meter[2])*bars;
        if(alignedDuration>120)throw error('LOOP_RESOURCE_LIMIT','按工程长度循环最多120秒，请缩短工程');
        const frames=Math.round(alignedDuration*ctx.sampleRate),samples=decoded.reduce((total,item)=>total+frames*Math.min(2,item.buffer.numberOfChannels),0);
        if(samples>12000000)throw error('LOOP_RESOURCE_LIMIT','循环缓冲区过大，请缩短工程');
        playback=decoded.map(item=>{const channels=Math.min(2,item.buffer.numberOfChannels),buffer=ctx.createBuffer(channels,frames,ctx.sampleRate);for(let ch=0;ch<channels;ch++)buffer.getChannelData(ch).set(item.buffer.getChannelData(ch).subarray(0,frames));return {...item,buffer};});
      }
      if(playback.length){assertVolume();restoreOutput();}const start=ctx.currentTime+.05,nextNodes=[];
      try{for(const {row,buffer} of playback){const source=ctx.createBufferSource(),gain=ctx.createGain();nextNodes.push({source,gain,slot:row.trackIndex});source.buffer=buffer;source.loop=true;source.loopStart=0;source.loopEnd=buffer.duration;gain.gain.value=mutes[row.trackIndex]?0:(levels[row.trackIndex]??.7);source.connect(gain);gain.connect(graph.mix);source.start(start);}}
      catch(cause){releaseLoopRows(nextNodes);throw error('LOOP_START_FAILED','新循环未启动，旧循环保留',cause);}
      releaseLoopRows(loopNodes);loopNodes=nextNodes;
      return {started:!!decoded.length,count:decoded.length,startTime:start,alignedDuration,source:'recorded-blobs'};
    }
    async function startCapture(source,limits={}){
      if(!['microphone','synth'].includes(source))throw error('INVALID_SOURCE','录音来源须为microphone或synth');
      if(!limits||typeof limits!=='object'||Array.isArray(limits)||Object.keys(limits).some(key=>key!=='maxDurationMs'))throw error('INVALID_VALUE','录音设置无效');
      const globalDuration=options.maxCaptureDurationMs??600000,maxBytes=options.maxCaptureBytes??200*1024*1024,stopDeadline=options.captureStopTimeoutMs??5000,maxDuration=limits.maxDurationMs??globalDuration;
      if(!Number.isFinite(globalDuration)||globalDuration<1||globalDuration>1800000||!Number.isFinite(maxDuration)||maxDuration<1||maxDuration>globalDuration||!Number.isFinite(maxBytes)||maxBytes<1||maxBytes>200*1024*1024||!Number.isFinite(stopDeadline)||stopDeadline<1||stopDeadline>10000)throw error('INVALID_VALUE','录音资源上限无效');
      const Recorder=options.MediaRecorder||env.MediaRecorder,BlobType=options.Blob||env.Blob;
      if(!Recorder||!BlobType)throw error('UNSUPPORTED','当前浏览器不支持录音');
      const generation=captureGeneration;let ctx=await ready(),stream,rawStream,destination,meterSource,meter,recorder,captureGain,microphoneOpening=false;
      try{
        if(generation!==captureGeneration||disposed)throw error('CANCELLED','录音请求已取消');
        if(source==='microphone'){
          const devices=options.mediaDevices||env.navigator?.mediaDevices;if(!devices?.getUserMedia)throw error('UNSUPPORTED','当前浏览器不支持麦克风');
          microphonePending++;microphoneOpening=true;useSession('auto');stream=await devices.getUserMedia({audio:true});
          if(generation!==captureGeneration||disposed){stopTracks(stream);throw error('CANCELLED','录音请求已取消');}
          // iOS can interrupt Web Audio when microphone permission changes its
          // audio route. Do not record a suspended processed destination.
          ctx=await ready();if(generation!==captureGeneration||disposed){stopTracks(stream);throw error('CANCELLED','录音请求已取消');}
          if(!stream.getAudioTracks?.().some(track=>track.readyState!=='ended'))throw error('MISSING_TRACK','麦克风输入已经结束，请重新连接后开始录音');
          rawStream=stream;meterSource=ctx.createMediaStreamSource(stream);meter=ctx.createAnalyser();meter.fftSize=1024;captureGain=ctx.createGain();captureGain.gain.value=inputGain;destination=ctx.createMediaStreamDestination();meterSource.connect(captureGain);captureGain.connect(meter);captureGain.connect(destination);stream=destination.stream;
        }else{destination=ctx.createMediaStreamDestination();graph.output.connect(destination);stream=destination.stream;}
        const mime=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(type=>Recorder.isTypeSupported?.(type));
        recorder=mime?new Recorder(stream,{mimeType:mime}):new Recorder(stream);
        let resolve,reject,finished=false,captureFailure=null,requestedAt=null,limitTimer=null,stopTimer=null,totalBytes=0;const chunks=[],trackListeners=[],startedAt=clock();
        const finishedPromise=new Promise((yes,no)=>{resolve=yes;reject=no;});finishedPromise.catch(()=>{});
        const capture={source,recorder,meter,inputGain:captureGain,finished:finishedPromise,stop(){if(!finished&&requestedAt===null){requestedAt=clock();stopTimer=delay(()=>fail(error('CAPTURE_TIMEOUT','录音收尾超时，未保存不完整文件')),stopDeadline);try{if(recorder.state!=='inactive')recorder.stop();}catch(cause){fail(cause);}}return finishedPromise;}};
        const cleanup=()=>{clearDelay(limitTimer);clearDelay(stopTimer);limitTimer=stopTimer=null;for(const [track,listener] of trackListeners)track.removeEventListener?.('ended',listener);stopTracks(stream);stopTracks(rawStream);disconnect(meterSource);disconnect(meter);disconnect(captureGain);if(destination){try{graph?.output.disconnect(destination);}catch{}disconnect(destination);}captures.delete(capture);if(source==='microphone')playbackSession();};
        const fail=cause=>{if(finished)return;finished=true;captureFailure=error('CAPTURE_FAILED','录音未完成',cause);lastError=captureFailure;cleanup();try{if(recorder.state!=='inactive')recorder.stop();}catch{}reject(captureFailure);};
        recorder.ondataavailable=event=>{if(finished||!event.data?.size)return;totalBytes+=event.data.size;if(totalBytes>maxBytes){fail(error('CAPTURE_LIMIT','录音超过文件大小上限，未保存不完整文件'));return;}chunks.push(event.data);};
        recorder.onerror=event=>fail(event.error||event);
        recorder.onstop=()=>{if(finished)return;finished=true;const mimeType=recorder.mimeType||chunks[0]?.type||'';const blob=new BlobType(chunks,{type:mimeType});const duration=Math.max(0,((requestedAt??clock())-startedAt)/1000);cleanup();if(!blob.size){captureFailure=error('EMPTY_CAPTURE','录音没有可用音频数据');lastError=captureFailure;reject(captureFailure);}else resolve({blob,mime:blob.type,duration,source});};
        // A raw input ending does not end the processed destination by itself.
        // Stop explicitly, but still wait for the encoder's final data chunk.
        for(const track of rawStream?.getAudioTracks?.()||[]){const ended=()=>capture.stop().catch(()=>{});track.addEventListener?.('ended',ended);trackListeners.push([track,ended]);}
        captures.add(capture);try{recorder.start(1000);if(finished&&captureFailure)throw captureFailure;if(!finished)limitTimer=delay(()=>capture.stop(),maxDuration);}catch(cause){fail(cause);throw captureFailure||cause;}return capture;
      }catch(cause){stopTracks(stream);stopTracks(rawStream);disconnect(meterSource);disconnect(meter);disconnect(captureGain);if(destination){try{graph?.output.disconnect(destination);}catch{}disconnect(destination);}if(cause instanceof AudioEngineError)throw cause;lastError=error('CAPTURE_START_FAILED','未开始录音',cause);throw lastError;}
      finally{if(microphoneOpening){microphonePending--;playbackSession();}}
    }
    // Keeps what the open microphone hears until finish(), which gives the take, or null when there is none. mark() says how many seconds ago the music started.
    function recordTake(){
      const run=tuner,ctx=context,source=run?.monitor?.source;if(!source||typeof ctx?.createScriptProcessor!=='function')return null;
      run.recorder?.finish();const node=ctx.createScriptProcessor(TAKE_BLOCK,1,1),take=createTake(ctx.sampleRate);
      const recorder={mark(ago=0){take.mark(ctx.currentTime-ago);},finish(){node.onaudioprocess=null;try{source.disconnect(node);}catch{}disconnect(node);if(run.recorder===recorder)run.recorder=null;return take.close()?take:null;}};
      node.onaudioprocess=event=>take.add(event.inputBuffer.getChannelData(0),ctx.currentTime);source.connect(node);node.connect(ctx.destination);
      return run.recorder=recorder;
    }
    // Plays part of a take, in seconds after the start of the music, with a click at each of `clicks` ({at, first}) on the same clock. It takes the place of the
    // demonstration, so stop() ends it too.
    async function playTake(take,{from=0,to=TAKE_SECONDS,clicks=[],onPosition,onEnd}={}){
      stopSequence();const generation=playGeneration,ctx=await playbackReady();if(generation!==playGeneration||disposed)return {started:false,cancelled:true};
      assertVolume();const samples=take.read(from,to);if(!samples)return {started:false,empty:true};
      const buffer=ctx.createBuffer(1,samples.length,take.rate),source=ctx.createBufferSource(),gain=ctx.createGain(),start=ctx.currentTime+.04,duration=samples.length/take.rate,edge=Math.min(.015,duration/4),level=take.gain();
      buffer.getChannelData(0).set(samples);source.buffer=buffer;restoreOutput();
      gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(level,start+edge);gain.gain.setValueAtTime(level,start+duration-edge);gain.gain.linearRampToValueAtTime(0,start+duration);
      source.connect(gain);gain.connect(graph.output);const voice={osc:source,nodes:[source,gain],category:'score'},run={timer:null,voice:'own-take',settings:{onEnd}};voices.add(voice);sequence=run;
      source.onended=()=>{voice.nodes.forEach(disconnect);voices.delete(voice);};source.start(start);
      // Clicks are ordered a moment ahead, not all at once: a long take has hundreds. One that is already past is left out.
      let next=0;const click=()=>{for(;next<clicks.length;next++){const due=start+clicks[next].at-from;if(due>=start+duration||due>ctx.currentTime+.4)break;if(due>=Math.max(start,ctx.currentTime))tone(clicks[next].first?1400:900,due,.04,'score',.07);}};click();
      run.timer=interval(()=>{if(sequence!==run)return;try{click();}catch{next=clicks.length;}const at=audibleContextTime(ctx,env.performance?.now?.())-start;if(at>=duration){stopSequence();onEnd?.();}else if(at>=0)onPosition?.(from+at);},25);
      return {started:true,duration,source:'own-take'};
    }
    function stopTuner(){tunerGeneration++;if(tuner){tuner.alive=false;tuner.recorder?.finish();try{tuner.monitor?.stop();}catch{}stopTracks(tuner.stream);tuner=null;playbackSession();}}
    async function startTuner(callback){
      if(typeof callback!=='function')throw error('INVALID_VALUE','调音需要回调函数');
      const pitch=options.pitch||(typeof SVPitch!=='undefined'?SVPitch:env.SVPitch),devices=options.mediaDevices||env.navigator?.mediaDevices;
      if(!pitch?.monitor||!devices?.getUserMedia)throw error('UNSUPPORTED','当前环境不支持麦克风调音');
      stopTuner();const generation=tunerGeneration;let stream,monitor;
      microphonePending++;
      try{useSession('auto');let ctx=await ready();if(generation!==tunerGeneration||disposed)throw error('CANCELLED','调音请求已取消');stream=await devices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false});if(generation!==tunerGeneration||disposed){stopTracks(stream);throw error('CANCELLED','调音请求已取消');}
        ctx=await ready();if(generation!==tunerGeneration||disposed){stopTracks(stream);throw error('CANCELLED','调音请求已取消');}
        // Read back supported settings without exposing persistent device IDs.
        const inputSettings={};let actual={};try{actual=stream.getAudioTracks?.()[0]?.getSettings?.()||{};}catch{}
        for(const key of ['sampleRate','channelCount','echoCancellation','noiseSuppression','autoGainControl','latency'])if(typeof actual[key]==='boolean'||typeof actual[key]==='number'&&Number.isFinite(actual[key]))inputSettings[key]=actual[key];
        const run={stream,monitor:null,alive:true};tuner=run;
        monitor=pitch.monitor(stream,(hz,meta)=>{if(run.alive&&tuner===run)callback(hz,{...meta,inputSettings:{...inputSettings},requestedInputSettings:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});},{context:ctx});run.monitor=monitor;
        if(generation!==tunerGeneration||disposed){run.alive=false;monitor.stop();stopTracks(stream);throw error('CANCELLED','调音请求已取消');}
        return {source:'microphone',stop:()=>{if(tuner===run)stopTuner();}};
      }catch(cause){try{monitor?.stop();}catch{}stopTracks(stream);if(tuner?.stream===stream)tuner=null;const failure=cause instanceof AudioEngineError?cause:error('TUNER_START_FAILED','麦克风调音未启动',cause);if(generation===tunerGeneration||disposed)lastError=failure;throw failure;}
      finally{microphonePending--;playbackSession();}
    }
    function getLevel(){
      const analysers=[graph?.analyser,...[...captures].map(capture=>capture.meter)].filter(Boolean);let rms=0;
      for(const analyser of analysers){const data=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(data);let sum=0;for(const value of data)sum+=value*value;rms=Math.max(rms,Math.sqrt(sum/data.length));}
      return Math.min(1,Number.isFinite(rms)?rms:0);
    }
    function getOutputLevel(){if(!graph?.analyser||context?.state!=='running'||effects.volume===0||graph.output.gain.value<=.000001)return 0;try{const data=new Float32Array(graph.analyser.fftSize);graph.analyser.getFloatTimeDomainData(data);let sum=0;for(const value of data)sum+=value*value;const rms=Math.sqrt(sum/data.length);return Number.isFinite(rms)?Math.min(1,rms):0;}catch{return 0;}}
    function stop(){referenceGeneration++;stopSequence();stopMetronome();stopChord();stopLoops();stopVoices();if(graph&&context){graph.output.gain.cancelScheduledValues?.(context.currentTime);graph.output.gain.setValueAtTime(0,context.currentTime);}}
    async function dispose(){if(disposed)return;disposed=true;captureGeneration++;resuming?.cancel();stop();sampleCache.clear();stopTuner();await Promise.allSettled([...captures].map(capture=>capture.stop()));if(contextListener)context?.removeEventListener?.('statechange',contextListener);contextListener=null;restoreSession();Object.values(graph||{}).forEach(disconnect);graph=null;if(context)await context.close();context=null;}
    function status(){return {ready:!!context,state:context?.state||'not-started',contextTime:Number.isFinite(context?.currentTime)?context.currentTime:null,preset,effects:{...effects},inputGain,outputGain:Number.isFinite(graph?.output.gain.value)?graph.output.gain.value:null,outputRms:getOutputLevel(),muted:effects.volume===0,activeVoices:voices.size,audioSession:sessionStatus(),playing:!!sequence,demoVoice:sequence?.voice||null,sampleBuffers:sampleCache.size,sampleLoading:sampleLoads.size,metronome:!!metro,chord:!!chordRun,loops:loopNodes.length,captures:captures.size,tuning:!!tuner,source:'browser-synthesis',baseLatency:Number.isFinite(context?.baseLatency)?context.baseLatency:null,outputLatency:Number.isFinite(context?.outputLatency)?context.outputLatency:null,error:lastError?{code:lastError.code,message:lastError.message}:null};}
    return {ready,unlock,setPreset,setEffects,setInputGain,playStringNote,stringChord,play,stop,reference,metronome,stopMetronome,countIn,chord,stopChord,startCapture,startTuner,stopTuner,recordTake,playTake,playLoops,stopLoops,setLoopLevels,getLevel,getOutputLevel,status,dispose,presets:Object.keys(PRESETS)};
  }
  return {createAudioEngine,createTake,AudioEngineError,PRESETS,audibleContextTime};
});
