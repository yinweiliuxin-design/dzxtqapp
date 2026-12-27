/* A stand-in for a SmartVio R5, for the online preview and the browser checks. It is not part of the app.
 * It keeps the rules of the bench firmware (main/ble.c): the output is one byte 0–3, the parameters are four bytes 0–100,
 * and every accepted write is announced again about 50 ms later. Used as window.SilvioNativeBle, the place where a native
 * shell would offer its own Bluetooth. knob() and drop() stand for a hand on the violin and for a lost connection. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.SVR5Sample=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const R5='5a0e5000-7e4b-4c1e-9c2a-52355f425231',OUTPUT='5a0e5001-7e4b-4c1e-9c2a-52355f425231',PARAMS='5a0e5002-7e4b-4c1e-9c2a-52355f425231',BATTERY=0x180f,LEVEL=0x2a19;
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),view=bytes=>new DataView(Uint8Array.from(bytes).buffer);
  function events(target){
    const handlers={};
    target.addEventListener=(name,fn)=>(handlers[name]||=new Set()).add(fn);target.removeEventListener=(name,fn)=>handlers[name]?.delete(fn);
    target.emit=name=>{for(const fn of [...handlers[name]||[]])fn({target});};return target;
  }
  function create({name='SmartVio-R5-bench',battery=87,output=0,params=[70,50,30,50],delay=15}={}){
    const store={output:[output],params:[...params],battery:[battery]};let busy=false;
    const one=async work=>{if(busy)throw Error('GATT operation already in progress');busy=true;try{await wait(delay);if(!device.gatt.connected)throw Error('GATT server is disconnected');return work();}finally{busy=false;}};
    const announce=(...kinds)=>{for(const kind of kinds){const c=chars[kind];if(c.notifying&&device.gatt.connected){c.value=view(store[kind]);c.emit('characteristicvaluechanged');}}};
    const characteristic=(kind,valid)=>events({notifying:false,value:null,readValue(){return one(()=>this.value=view(store[kind]));},startNotifications(){return one(()=>{this.notifying=true;return this;});},
      writeValueWithResponse(data){return one(()=>{const bytes=[...new Uint8Array(data.buffer,data.byteOffset,data.byteLength)];if(!valid?.(bytes))throw Error('invalid attribute value length');store[kind]=bytes;setTimeout(()=>announce('output','params'),50);});}});
    const chars={output:characteristic('output',b=>b.length===1&&b[0]<=3),params:characteristic('params',b=>b.length===4&&b.every(v=>v<=100)),battery:characteristic('battery')};
    const service=map=>({async getCharacteristic(id){if(!map[id])throw Error('No such characteristic');return map[id];}});
    const services={[R5]:service({[OUTPUT]:chars.output,[PARAMS]:chars.params}),[BATTERY]:service({[LEVEL]:chars.battery})};
    const server={async getPrimaryService(id){if(!services[id])throw Error('No such service');return services[id];}};
    const device=events({id:'r5-sample',name,gatt:{connected:false,async connect(){await wait(delay*10);this.connected=true;return server;},disconnect(){if(!this.connected)return;this.connected=false;for(const c of Object.values(chars))c.notifying=false;setTimeout(()=>device.emit('gattserverdisconnected'),0);}}});
    return {async requestDevice(){await wait(delay);return device;},store,
      knob(values){store.params=['vol','tone','fx','mix'].map((key,i)=>values[key]??store.params[i]);announce('params');},level(value){store.battery=[value];announce('battery');},drop(){device.gatt.disconnect();}};
  }
  return Object.freeze({create});
});
