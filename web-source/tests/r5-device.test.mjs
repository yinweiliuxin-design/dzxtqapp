import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('../dist/r5-device.js',import.meta.url),'utf8');
const context=vm.createContext({ArrayBuffer,Uint8Array,DataView,Promise,Date,setTimeout,clearTimeout});
vm.runInContext(source,context,{filename:'r5-device.js'});
const R5=context.SVR5Device;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function events(target={}){
  const handlers=new Map();
  target.addEventListener=(name,fn)=>{if(!handlers.has(name))handlers.set(name,new Set());handlers.get(name).add(fn);};
  target.removeEventListener=(name,fn)=>handlers.get(name)?.delete(fn);
  target.emit=name=>{for(const fn of [...(handlers.get(name)||[])])fn({target});};
  return target;
}

/* Fake peripheral that follows the bench firmware rules in main/ble.c:
 * output write must be 1 byte <= 3, params write must be 4 bytes each <= 100,
 * any accepted write re-notifies output and params after ~50 ms. */
function benchDevice({name='SmartVio-R5-bench',battery=87,withR5=true}={}){
  const log=[];let busy=false;
  const store={out:0,params:[70,50,60,50],battery};
  const view=bytes=>new DataView(Uint8Array.from(bytes).buffer);
  function characteristic(kind,read,writeRule){
    const c=events({value:null,notifying:false,
      async readValue(){guard();log.push('read:'+kind);this.value=view(read());return this.value;},
      async startNotifications(){guard();this.notifying=true;log.push('notify:'+kind);return this;},
      async writeValueWithResponse(data){
        guard();const bytes=[...new Uint8Array(data.buffer,data.byteOffset,data.byteLength)];
        if(!writeRule)throw Error('write not permitted');
        writeRule(bytes);log.push('write:'+kind+':'+bytes.join(','));
        setTimeout(()=>{for(const k of ['output','params']){const t=chars[k];if(t.notifying){t.value=view(k==='output'?[store.out]:store.params);t.emit('characteristicvaluechanged');}}},50);
      }});
    return c;
  }
  async function guard(){if(busy)throw Error('GATT operation already in progress');}
  const chars={
    output:characteristic('output',()=>[store.out],b=>{if(b.length!==1||b[0]>3)throw Error('invalid length');store.out=b[0];}),
    params:characteristic('params',()=>store.params,b=>{if(b.length!==4||b.some(v=>v>100))throw Error('invalid length');store.params=b;}),
    battery:characteristic('battery',()=>[store.battery],null)
  };
  const r5={async getCharacteristic(id){if(id===R5.R5_OUTPUT)return chars.output;if(id===R5.R5_PARAMS)return chars.params;throw Error('no characteristic');}};
  const bas={async getCharacteristic(id){assert.equal(id,R5.BATTERY_LEVEL);return chars.battery;}};
  const server={async getPrimaryService(id){if(id===R5.R5_SERVICE&&withR5)return r5;if(id===R5.BATTERY_SERVICE)return bas;throw Error('no service');}};
  const device=events({name,gatt:{connected:false,async connect(){this.connected=true;return server;},disconnect(){this.connected=false;device.emit('gattserverdisconnected');}}});
  const bluetooth={query:null,async requestDevice(query){this.query=query;return device;}};
  return {bluetooth,device,store,chars,log,
    setBattery(v){store.battery=v;chars.battery.value=view([v]);chars.battery.emit('characteristicvaluechanged');},
    knobTurn(params){store.params=params;chars.params.value=view(params);chars.params.emit('characteristicvaluechanged');}};
}

test('UUIDs and formats match the R5 bench firmware GATT table',()=>{
  assert.equal(R5.R5_SERVICE,'5a0e5000-7e4b-4c1e-9c2a-52355f425231');
  assert.equal(R5.R5_OUTPUT,'5a0e5001-7e4b-4c1e-9c2a-52355f425231');
  assert.equal(R5.R5_PARAMS,'5a0e5002-7e4b-4c1e-9c2a-52355f425231');
  assert.equal(R5.BATTERY_SERVICE,0x180f);assert.equal(R5.BATTERY_LEVEL,0x2a19);
  assert.deepEqual([...R5.encodeParams({vol:70,tone:50,fx:60,mix:50})],[70,50,60,50]);
  assert.deepEqual({...R5.decodeParams(Uint8Array.of(1,2,3,100))},{vol:1,tone:2,fx:3,mix:100});
  assert.deepEqual([...R5.encodeOutput(3)],[3]);
  assert.throws(()=>R5.encodeOutput(4),/0–3/);
  assert.throws(()=>R5.encodeParams({vol:101,tone:0,fx:0,mix:0}),/0–100/);
  assert.throws(()=>R5.decodeParams(Uint8Array.of(1,2,3)),/4 字节/);
  assert.throws(()=>R5.decodeBattery(Uint8Array.of(120)),/0–100/);
});

test('connect asks for the R5 service through optionalServices and reads the initial state',async()=>{
  const fx=benchDevice(),client=R5.createClient({},{bluetooth:fx.bluetooth});
  const s=await client.connect();
  assert.deepEqual(JSON.parse(JSON.stringify(fx.bluetooth.query)),{filters:[{namePrefix:'SmartVio-R5'}],optionalServices:[R5.R5_SERVICE,0x180f]});
  assert.equal(s.connected,true);assert.equal(s.deviceName,'SmartVio-R5-bench');
  assert.equal(s.output,0);assert.deepEqual({...s.params},{vol:70,tone:50,fx:60,mix:50});assert.equal(s.battery,87);
  assert.deepEqual(fx.log.filter(x=>x.startsWith('notify')),['notify:output','notify:params','notify:battery']);
});

test('output and parameter writes reach the device and the echo notification updates the round trip',async()=>{
  let clock=1000;const fx=benchDevice(),client=R5.createClient({},{bluetooth:fx.bluetooth,now:()=>clock});
  await client.connect();
  await client.setOutput(1);assert.equal(fx.store.out,1);
  clock+=63;await wait(80);
  assert.equal(client.getState().lastRoundTripMs,63);
  await client.setParams({vol:85});
  assert.deepEqual(fx.store.params,[85,50,60,50],'unchanged parameters must be resent with their current values');
  await wait(80);assert.deepEqual({...client.getState().params},{vol:85,tone:50,fx:60,mix:50});
});

test('rapid slider writes are serialised: no overlapping GATT operations and the last value wins',async()=>{
  const fx=benchDevice(),client=R5.createClient({},{bluetooth:fx.bluetooth});
  await client.connect();
  let inFlight=0,maxInFlight=0;const original=fx.chars.params.writeValueWithResponse.bind(fx.chars.params);
  fx.chars.params.writeValueWithResponse=async data=>{inFlight++;maxInFlight=Math.max(maxInFlight,inFlight);await wait(5);try{return await original(data);}finally{inFlight--;}};
  await Promise.all([10,20,30,40,50].map(v=>client.setParams({vol:v})));
  assert.equal(maxInFlight,1);assert.equal(fx.store.params[0],50);
});

test('changes made on the instrument (knob, battery) arrive as notifications',async()=>{
  const fx=benchDevice(),client=R5.createClient({},{bluetooth:fx.bluetooth}),seen=[];
  await client.connect();client.subscribe(type=>seen.push(type));
  fx.knobTurn([40,55,60,20]);fx.setBattery(86);
  assert.deepEqual({...client.getState().params},{vol:40,tone:55,fx:60,mix:20});
  assert.equal(client.getState().battery,86);assert.deepEqual(seen,['params','battery']);
});

test('invalid values are refused before anything is sent',async()=>{
  const fx=benchDevice(),client=R5.createClient({},{bluetooth:fx.bluetooth});
  await client.connect();const before=fx.log.length;
  assert.throws(()=>client.setOutput(7),/0–3/);
  assert.throws(()=>client.setParams({mix:150}),/0–100/);
  assert.equal(fx.log.length,before);
});

test('disconnect from the device side is reported and further writes are refused',async()=>{
  const fx=benchDevice(),client=R5.createClient({},{bluetooth:fx.bluetooth}),seen=[];
  await client.connect();client.subscribe(type=>seen.push(type));
  fx.device.gatt.disconnect();
  assert.equal(client.getState().connected,false);assert.deepEqual(seen,['disconnected']);
  assert.throws(()=>client.setOutput(0),/请先连接/);
});

test('a device without the R5 service is rejected with a clear message',async()=>{
  const fx=benchDevice({withR5:false}),client=R5.createClient({},{bluetooth:fx.bluetooth});
  await assert.rejects(client.connect(),/没有 R5 控制服务/);
});

test('environment detection explains why the Android App shell and iPhone cannot connect yet',async()=>{
  const webview={isSecureContext:true,navigator:{userAgent:'Mozilla/5.0 (Linux; Android 14; V2243A Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/129.0 Mobile Safari/537.36'}};
  assert.equal(R5.detectEnvironment(webview).androidWebView,true);
  await assert.rejects(R5.createClient(webview).connect(),/Android WebView/);
  const iphone={isSecureContext:true,navigator:{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'}};
  await assert.rejects(R5.createClient(iphone).connect(),/iPhone/);
  const chrome={isSecureContext:true,navigator:{userAgent:'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/129.0 Mobile Safari/537.36',bluetooth:{requestDevice(){}}}};
  const env=R5.detectEnvironment(chrome);assert.equal(env.webBluetooth,true);assert.equal(env.androidWebView,false);
});

test('a native transport injected by the App shell is used when present',async()=>{
  const fx=benchDevice(),client=R5.createClient({SilvioNativeBle:fx.bluetooth,navigator:{}});
  const s=await client.connect();assert.equal(s.connected,true);
});

test('each accepted write produces exactly one roundtrip event from the device echo',async()=>{
  const fx=benchDevice(),client=R5.createClient({},{bluetooth:fx.bluetooth}),seen=[];
  await client.connect();client.subscribe(type=>seen.push(type));
  await client.setParams({fx:30});await wait(80);
  assert.equal(seen.filter(t=>t==='written').length,1);
  assert.equal(seen.filter(t=>t==='roundtrip').length,1);
  assert.deepEqual(seen.filter(t=>t==='output'||t==='params'),['output','params'],'firmware re-notifies both characteristics');
});

test('a re-notification left over from an earlier write is not mistaken for the echo of the next write',async()=>{
  let clock=0;const fx=benchDevice(),client=R5.createClient({},{bluetooth:fx.bluetooth,now:()=>clock});
  await client.connect();
  await client.setOutput(2);            /* firmware will re-notify output and params in ~50 ms */
  clock=100;await client.setParams({vol:33});
  fx.chars.params.value=new DataView(Uint8Array.of(70,50,60,50).buffer);fx.chars.params.emit('characteristicvaluechanged');
  assert.equal(client.getState().lastRoundTripMs,null,'stale params notification must not close the round trip');
  clock=160;await wait(80);
  assert.equal(client.getState().lastRoundTripMs,60);
});
