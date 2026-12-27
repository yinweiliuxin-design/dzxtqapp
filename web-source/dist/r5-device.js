/* SmartVio R5 control link over BLE (Web Bluetooth or an injected native transport).
 * Protocol = R5 bench firmware GATT (vio/design/R5/verify/firmware/main/ble.c, draft v0.1):
 *   Battery Service 0x180F / Battery Level 0x2A19   read, notify   uint8 0..100
 *   R5 service 5a0e5000-7e4b-4c1e-9c2a-52355f425231
 *     5a0e5001 output mode  read, write, notify  uint8: 0 hp, 1 spk, 2 bt, 3 spk+bt
 *     5a0e5002 parameters   read, write, notify  4 x uint8 0..100: vol, tone, fx, mix
 * Events passed to subscribe(): connected, disconnected, written (local write accepted),
 * output / params / battery (device notification), roundtrip (echo of our own write), error.
 * The bench firmware advertises as "SmartVio-R5-bench" and only lists 0x180F, so the
 * R5 service must be requested through optionalServices.
 * One copy serves both editions, the app's own page (r5-panel.js) and the bring-up page (r5-device.html). */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SVR5Device=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const R5_SERVICE='5a0e5000-7e4b-4c1e-9c2a-52355f425231';
  const R5_OUTPUT='5a0e5001-7e4b-4c1e-9c2a-52355f425231';
  const R5_PARAMS='5a0e5002-7e4b-4c1e-9c2a-52355f425231';
  const BATTERY_SERVICE=0x180f,BATTERY_LEVEL=0x2a19;
  const NAME_PREFIX='SmartVio-R5';
  const OUTPUT_MODES=Object.freeze([
    Object.freeze({code:0,key:'hp',label:'耳机'}),
    Object.freeze({code:1,key:'spk',label:'外放'}),
    Object.freeze({code:2,key:'bt',label:'蓝牙耳机'}),
    Object.freeze({code:3,key:'spk+bt',label:'外放 + 蓝牙'})
  ]);
  const PARAM_KEYS=Object.freeze(['vol','tone','fx','mix']);

  class R5DeviceError extends Error{
    constructor(code,message,cause){super(message);this.name='R5DeviceError';this.code=code;this.causeName=cause?.name||null;}
  }
  const fail=(code,message,cause)=>new R5DeviceError(code,message,cause);

  function bytesOf(value){
    if(value instanceof Uint8Array)return value;
    if(value&&value.buffer instanceof ArrayBuffer)return new Uint8Array(value.buffer,value.byteOffset||0,value.byteLength);
    if(value instanceof ArrayBuffer)return new Uint8Array(value);
    throw fail('INVALID_RESPONSE','设备返回的数据格式无法识别');
  }
  function decodeBattery(value){
    const b=bytesOf(value);
    if(b.length!==1||b[0]>100)throw fail('INVALID_RESPONSE','电量数据应为 1 字节 0–100');
    return b[0];
  }
  function decodeOutput(value){
    const b=bytesOf(value);
    if(b.length!==1)throw fail('INVALID_RESPONSE','输出模式数据应为 1 字节');
    const mode=OUTPUT_MODES.find(m=>m.code===b[0]);
    if(!mode)throw fail('INVALID_RESPONSE','未知的输出模式编码：'+b[0]);
    return mode.code;
  }
  function encodeOutput(code){
    if(!OUTPUT_MODES.some(m=>m.code===code))throw fail('INVALID_VALUE','输出模式只能是 0–3');
    return Uint8Array.of(code);
  }
  function decodeParams(value){
    const b=bytesOf(value);
    if(b.length!==4)throw fail('INVALID_RESPONSE','参数数据应为 4 字节');
    for(const v of b)if(v>100)throw fail('INVALID_RESPONSE','参数超出 0–100');
    return {vol:b[0],tone:b[1],fx:b[2],mix:b[3]};
  }
  function encodeParams(params){
    const out=new Uint8Array(4);
    PARAM_KEYS.forEach((key,i)=>{
      const v=params?.[key];
      if(!Number.isInteger(v)||v<0||v>100)throw fail('INVALID_VALUE','参数 '+key+' 必须是 0–100 的整数');
      out[i]=v;
    });
    return out;
  }
  function detectEnvironment(env){
    const nav=env?.navigator||{},ua=String(nav.userAgent||'');
    const androidWebView=/; wv\)/.test(ua)||/\bVersion\/[\d.]+ Chrome\/[\d.]+ Mobile Safari/.test(ua)&&/Android/.test(ua);
    return Object.freeze({
      secureContext:env?.isSecureContext===true,
      webBluetooth:env?.isSecureContext===true&&typeof nav.bluetooth?.requestDevice==='function',
      androidWebView,
      iOS:/iPhone|iPad|iPod/.test(ua),
      nativeTransport:typeof env?.SilvioNativeBle?.requestDevice==='function'
    });
  }

  const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);

  /* One GATT operation at a time: Chrome rejects overlapping operations. */
  function createQueue(){
    let tail=Promise.resolve();
    return task=>{const run=tail.then(task,task);tail=run.catch(()=>{});return run;};
  }

  function createClient(env,options={}){
    const nav=env?.navigator||{};
    const bluetooth=options.bluetooth||env?.SilvioNativeBle||nav.bluetooth;
    const now=typeof options.now==='function'?options.now:()=>Date.now(),connectTimeoutMs=Number(options.connectTimeoutMs)||30000;
    const listeners=new Set(),queue=createQueue();
    const state={connected:false,deviceName:null,battery:null,output:null,params:null,lastRoundTripMs:null};
    let device=null,chars={},pendingEcho=null,disconnectHandler=null,notifying=[];
    /* The browser hands out the same device again after a reconnect: without this every event would be told twice. */
    function release(){
      if(disconnectHandler)device?.removeEventListener?.('gattserverdisconnected',disconnectHandler);
      for(const [characteristic,handler] of notifying)characteristic.removeEventListener?.('characteristicvaluechanged',handler);
      disconnectHandler=null;notifying=[];chars={};pendingEcho=null;
    }

    const snapshot=()=>({...state,params:state.params?{...state.params}:null});
    const emit=type=>{const s=snapshot();for(const fn of [...listeners])try{fn(type,s);}catch(_){}};
    function onNotify(kind){
      return event=>{
        try{
          const value=event?.target?.value;
          if(kind==='battery')state.battery=decodeBattery(value);
          else if(kind==='output')state.output=decodeOutput(value);
          else state.params=decodeParams(value);
          /* The firmware re-notifies output and params after any change, so an echo only counts
           * once our write has completed and the notified bytes equal what we wrote. */
          const echoed=pendingEcho&&pendingEcho.kind===kind&&pendingEcho.armed&&same(bytesOf(value),pendingEcho.bytes);
          if(echoed){state.lastRoundTripMs=now()-pendingEcho.start;pendingEcho=null;}
          emit(kind);
          if(echoed)emit('roundtrip');
        }catch(error){emit('error');}
      };
    }
    async function subscribe(characteristic,kind){
      if(!characteristic)return;
      const handler=onNotify(kind);characteristic.addEventListener('characteristicvaluechanged',handler);notifying.push([characteristic,handler]);
      if(typeof characteristic.startNotifications==='function')await characteristic.startNotifications();
    }
    async function write(characteristic,bytes){
      if(typeof characteristic.writeValueWithResponse==='function')return characteristic.writeValueWithResponse(bytes);
      return characteristic.writeValue(bytes);
    }
    function requireConnected(){
      if(!state.connected||!chars.output||!chars.params)throw fail('NOT_CONNECTED','请先连接 R5 设备');
    }

    /* known: go back to the violin of the last connection without asking the browser to list devices again. */
    async function connect({known=false}={}){
      if(!bluetooth||typeof bluetooth.requestDevice!=='function'){
        const e=detectEnvironment(env);
        if(e.androidWebView)throw fail('UNSUPPORTED','App 外壳（Android WebView）不支持网页蓝牙，需要原生蓝牙桥接；请先用安卓 Chrome 打开');
        if(e.iOS)throw fail('UNSUPPORTED','iPhone 的浏览器不支持网页蓝牙，需要原生 App');
        throw fail('UNSUPPORTED','当前浏览器不支持网页蓝牙，请用安卓 Chrome 在 HTTPS 下打开');
      }
      if(state.connected)return snapshot();
      const chosen=known&&device?device:await bluetooth.requestDevice({filters:[{namePrefix:NAME_PREFIX}],optionalServices:[R5_SERVICE,BATTERY_SERVICE]});
      release();device=chosen;
      if(!device?.gatt||typeof device.gatt.connect!=='function')throw fail('UNSUPPORTED','所选设备没有可用的 GATT 接口');
      disconnectHandler=()=>{const was=state.connected;state.connected=false;chars={};pendingEcho=null;if(was)emit('disconnected');};
      device.addEventListener?.('gattserverdisconnected',disconnectHandler);
      let timer=null;
      const late=new Promise((_,reject)=>{timer=setTimeout(()=>reject(fail('TIMEOUT','设备在规定时间内没有连上')),connectTimeoutMs);});
      try{return await Promise.race([open(device),late]);}
      /* Also ends a connection that is still being made. A violin left half connected would be invisible to every other phone. */
      catch(error){state.connected=false;release();try{device.gatt.disconnect();}catch(_){}throw error;}
      finally{clearTimeout(timer);}
    }
    async function open(target){
      const server=await target.gatt.connect(),stillWanted=()=>{if(!disconnectHandler||target.gatt.connected===false)throw fail('LOST','连接过程中设备断开了');};
      stillWanted();let service;
      try{service=await server.getPrimaryService(R5_SERVICE);}
      catch(error){throw fail('UNSUPPORTED','设备上没有 R5 控制服务',error);}
      chars.output=await service.getCharacteristic(R5_OUTPUT);
      chars.params=await service.getCharacteristic(R5_PARAMS);
      try{
        const bat=await server.getPrimaryService(BATTERY_SERVICE);
        chars.battery=await bat.getCharacteristic(BATTERY_LEVEL);
      }catch(_){chars.battery=null;}
      stillWanted();state.battery=null;state.lastRoundTripMs=null;
      await queue(async()=>{
        state.output=decodeOutput(await chars.output.readValue());
        state.params=decodeParams(await chars.params.readValue());
        if(chars.battery)state.battery=decodeBattery(await chars.battery.readValue());
        await subscribe(chars.output,'output');
        await subscribe(chars.params,'params');
        await subscribe(chars.battery,'battery');
      });
      stillWanted();state.connected=true;state.deviceName=target.name||null;
      emit('connected');
      return snapshot();
    }
    function setOutput(code){
      requireConnected();
      const bytes=encodeOutput(code);
      return queue(async()=>{requireConnected();const echo=pendingEcho={kind:'output',bytes,start:now(),armed:false};await write(chars.output,bytes);echo.armed=true;state.output=code;emit('written');return snapshot();});
    }
    function setParams(partial){
      requireConnected();
      encodeParams({...state.params,...partial});
      /* Merged when this write's turn comes: the one before it may have changed another value. */
      return queue(async()=>{requireConnected();const next={...state.params,...partial},bytes=encodeParams(next);const echo=pendingEcho={kind:'params',bytes,start:now(),armed:false};await write(chars.params,bytes);echo.armed=true;state.params=next;emit('written');return snapshot();});
    }
    function refresh(){
      requireConnected();
      return queue(async()=>{
        requireConnected();
        state.output=decodeOutput(await chars.output.readValue());
        state.params=decodeParams(await chars.params.readValue());
        if(chars.battery)state.battery=decodeBattery(await chars.battery.readValue());
        emit('refresh');return snapshot();
      });
    }
    /* While a connection is being made this gives it up; connect() then ends with an error. */
    function disconnect(){
      const known=disconnectHandler;
      if(state.connected||known)try{device.gatt.disconnect();}catch(_){}
      if(state.connected)known?.();
    }
    function subscribeState(fn){listeners.add(fn);return ()=>listeners.delete(fn);}
    /* For sliders: one write at a time, always the latest value, never one write per moved pixel. */
    function createParamWriter(onError=()=>{}){
      let waiting={},running=null;
      async function drain(){
        await null;
        while(Object.keys(waiting).length){const values=waiting;waiting={};try{await setParams(values);}catch(error){waiting={};onError(error);}}
        running=null;
      }
      return partial=>{Object.assign(waiting,partial);return running||=drain();};
    }
    /* Writes, reads back, and only then says yes. */
    async function applyParams(partial){
      await setParams(partial);const got=(await refresh()).params;
      return Object.keys(partial).every(key=>got[key]===partial[key]);
    }
    return {createParamWriter,applyParams,known:()=>!!device,connect,setOutput,setParams,refresh,disconnect,subscribe:subscribeState,getState:snapshot};
  }

  return Object.freeze({R5_SERVICE,R5_OUTPUT,R5_PARAMS,BATTERY_SERVICE,BATTERY_LEVEL,NAME_PREFIX,OUTPUT_MODES,PARAM_KEYS,
    R5DeviceError,decodeBattery,decodeOutput,encodeOutput,decodeParams,encodeParams,detectEnvironment,createClient});
});
