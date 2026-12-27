/* "My violin" (dist/r5-panel.js) and the connection it stands on (dist/r5-device.js), run against the sample violin
 * of tools/r5-sample.js, which follows the rules of the bench firmware. No Bluetooth and no real instrument. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const context=vm.createContext({ArrayBuffer,Uint8Array,DataView,Promise,Date,setTimeout,clearTimeout,Error,Number,Object,Set,Array});
for(const path of ['../dist/r5-device.js','../dist/r5-panel.js','../../tools/r5-sample.js'])vm.runInContext(read(path),context,{filename:path});
const {SVR5Device:R5,SVR5Panel:Panel,SVR5Sample:Sample}=context;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),plain=value=>JSON.parse(JSON.stringify(value));
const phone=extra=>({isSecureContext:true,navigator:{userAgent:'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/129.0 Mobile Safari/537.36'},...extra});

/* A host element with just enough behaviour: the markup is text, and the parts the panel updates in place are recorded. */
function hostElement(){
  const listeners={},regions={};
  const region=name=>regions[name]||={innerHTML:'',textContent:'',classes:new Set(),classList:{toggle(c,on){on?regions[name].classes.add(c):regions[name].classes.delete(c);}}};
  const host={isConnected:true,innerHTML:'',ownerDocument:{activeElement:null},contains:node=>!!node,listeners,live:{},
    addEventListener(type,fn){(listeners[type]||=new Set()).add(fn);},removeEventListener(type,fn){listeners[type]?.delete(fn);},
    querySelector(selector){
      if(selector==='[data-r5-say]')return host.innerHTML?region('say'):null;if(selector==='[data-r5-top]')return region('top');if(selector==='[data-r5-rest]')return region('rest');
      const known=/^\[data-r5-(value|knob)="(\w+)"\]$/.exec(selector)||/^\[data-r5-(battery|delay)\]$/.exec(selector);return known&&host.rest.includes(selector.slice(1,-1))?host.live[selector]||={}:null;
    },querySelectorAll:()=>[],get top(){return region('top').innerHTML;},get rest(){return region('rest').innerHTML;},get say(){return region('say').textContent;},get bad(){return region('say').classes.has('is-bad');}};
  const fire=(type,target)=>Promise.all([...listeners[type]||[]].map(fn=>fn({target})));
  host.tap=(act,data={})=>{assert.match(host.rest,new RegExp('data-r5="'+act+'"'),'button '+act);const b={disabled:false,dataset:{r5:act,...data},closest:()=>b};return fire('click',b);};
  host.drag=(key,value)=>fire('input',{dataset:{r5Knob:key},value:String(value)});host.letGo=(key,value)=>fire('change',{dataset:{r5Knob:key},value:String(value)});
  return host;
}
function setup({sample=Sample.create({delay:0}),env=phone({SilvioNativeBle:sample}),lang='zh',sounds={vol:75,fx:18}}={}){
  const heard=[],notices=[],panel=Panel.create({env,device:R5,icon:n=>`<i ${n}></i>`,escape:s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';'),sounds:()=>sounds,onChange:kind=>{if(!/writ/.test(kind))heard.push(kind);},onNotice:text=>notices.push(text)});
  const host=hostElement();panel.mount(host,{lang});return {sample,panel,host,heard,notices};
}
async function connected(options){const h=setup(options);await h.panel.connect();assert.equal(h.panel.status().phase,'connected');return h;}

test('before the first connection the page has no number at all; then all of them come from the violin',async()=>{
  const h=setup();assert.equal(h.panel.status().battery,null);assert.doesNotMatch(h.host.top+h.host.rest,/\d+ ?%|<output/);assert.match(h.host.top,/未连接/);assert.match(h.host.say,/都从琴上读取/);
  await h.host.tap('connect');await wait(30);
  assert.match(h.host.top,/data-state="connected">已连接/);for(const [key,value] of Object.entries({vol:70,tone:50,fx:30,mix:50}))assert.match(h.host.rest,new RegExp(`data-r5-value="${key}">${value}<`));
  assert.match(h.host.rest,/SmartVio-R5-bench/);assert.match(h.host.rest,/87%/);assert.deepEqual(h.heard,['connected']);assert.equal(plain(h.panel.status()).battery,87);
});
test('sliders and the output reach the violin, and a knob turned on the violin reaches the page',async()=>{
  const h=await connected();
  await h.host.drag('vol',40);await h.host.drag('vol',55);await h.host.letGo('vol',55);await wait(20);assert.deepEqual(plain(h.sample.store.params),[55,50,30,50]);
  await h.host.tap('output',{code:'2'});await wait(20);assert.deepEqual(plain(h.sample.store.output),[2]);
  h.sample.knob({tone:81});assert.equal(h.host.querySelector('[data-r5-value="tone"]').textContent,81);h.sample.level(64);assert.equal(h.host.querySelector('[data-r5-battery]').textContent,'64%');
  await h.host.drag('mix',12);h.sample.knob({mix:90});assert.equal(h.host.querySelector('[data-r5-value="mix"]').textContent,12,'the slider under the finger stays with the finger');await h.host.letGo('mix',12);await wait(80);assert.equal(h.sample.store.params[3],12);
});
test('"send to the violin" writes volume and reverb, leaves the rest alone, and says yes only after reading them back',async()=>{
  const h=await connected();assert.match(h.host.rest,/音量（75）和混响（18）/);assert.match(h.host.rest,/R5 不存预设/);
  assert.equal(await h.panel.apply(),true);assert.deepEqual(plain(h.sample.store.params),[75,50,18,50]);assert.equal(h.host.say,'琴已确认：音量 75，效果 18。');assert.equal(h.host.bad,false);
  const deaf=Sample.create({delay:0});const device=await deaf.requestDevice(),server=await device.gatt.connect(),service=await server.getPrimaryService(R5.R5_SERVICE),params=await service.getCharacteristic(R5.R5_PARAMS);params.writeValueWithResponse=async()=>{};
  const stubborn=await connected({sample:deaf});assert.equal(await stubborn.panel.apply(),false);assert.match(stubborn.host.say,/没有应用成功/);assert.equal(stubborn.host.bad,true);
  assert.equal(await setup().panel.apply(),false,'nothing is claimed without a connection');
});
test('a lost connection keeps the last values in grey and offers the same violin again; closing it yourself is no fault',async()=>{
  const h=await connected();h.sample.drop();await wait(20);
  assert.equal(h.panel.status().phase,'lost');assert.equal(h.panel.status().battery,null);assert.deepEqual(h.notices,['电子琴断开了。']);assert.match(h.host.say,/断开前的数值/);assert.equal((h.host.rest.match(/<input[^>]* disabled>/g)||[]).length,4);
  let asked=0;const request=h.sample.requestDevice;h.sample.requestDevice=()=>{asked++;return request();};await h.host.tap('again');await wait(30);assert.equal(h.panel.status().phase,'connected');assert.equal(asked,0,'no second device list');
  h.sample.drop();await wait(20);assert.equal(h.notices.length,2,'one message per loss, also after a reconnect');await h.host.tap('again');await wait(30);
  await h.host.tap('disconnect');await wait(20);assert.equal(h.panel.status().phase,'off');assert.equal(h.notices.length,2);assert.doesNotMatch(h.host.rest,/<output/);assert.deepEqual(h.heard,['connected','lost','connected','lost','connected','closed']);
});
test('refusals, wrong devices and a violin out of reach each say what happened and leave nothing half open',async()=>{
  const closedList=setup();closedList.sample.requestDevice=async()=>{throw Object.assign(Error('User cancelled'),{name:'NotFoundError'});};await closedList.panel.connect();assert.equal(closedList.host.say,'没有选择电子琴。');
  const foreign=Sample.create({delay:0}),device=await foreign.requestDevice(),connect=device.gatt.connect;device.gatt.connect=async function(){await connect.call(this);return {getPrimaryService:async()=>{throw Error('No Services matching UUID');}};};
  const other=setup({sample:foreign});await other.panel.connect();assert.match(other.host.say,/没有 R5 的控制接口/);assert.equal(device.gatt.connected,false);assert.equal(other.panel.status().phase,'off');
  const far=Sample.create({delay:0}),silent=await far.requestDevice();let given=0;silent.gatt.connect=()=>new Promise((_,reject)=>{silent.gatt.disconnect=()=>{given++;reject(Object.assign(Error('aborted'),{name:'AbortError'}));};});
  const h=setup({sample:far}),attempt=h.panel.connect();await wait(10);assert.match(h.host.rest,/data-r5="stop"/);await h.host.tap('stop');await attempt;assert.ok(given>=1);assert.equal(h.panel.status().phase,'off');assert.equal(h.host.bad,false,'giving up is not an error');
  const client=R5.createClient({},{bluetooth:{requestDevice:async()=>({name:'SmartVio-R5-x',gatt:{connect:()=>new Promise(()=>{}),disconnect(){given=99;}}})},connectTimeoutMs:20});await assert.rejects(client.connect(),{code:'TIMEOUT'});assert.equal(given,99);
});
test('phones that cannot do it are told why, and the button is off',()=>{
  const ua=userAgent=>setup({env:{isSecureContext:true,navigator:{userAgent}}});
  const app=ua('Mozilla/5.0 (Linux; Android 14; V2243A; wv) AppleWebKit/537.36 Version/4.0 Chrome/129.0 Mobile Safari/537.36 SilvioShell/cn-android');assert.match(app.host.say,/安卓应用里还不能用蓝牙/);assert.match(app.host.rest,/data-r5="connect" disabled/);assert.equal(app.panel.status().supported,false);
  assert.match(ua('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1').host.say,/iPhone 和 iPad/);
  assert.match(ua('Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0').host.say,/这个浏览器不支持网页蓝牙/);
  const chrome=setup({env:phone({navigator:{userAgent:'Chrome',bluetooth:{requestDevice(){}}}})});assert.equal(chrome.panel.status().supported,true);assert.doesNotMatch(chrome.host.rest,/disabled/);
});
test('two sliders moved at once do not undo each other, and a failed write does not block the next one',async()=>{
  const sample=Sample.create({delay:5}),client=R5.createClient({},{bluetooth:sample}),errors=[];await client.connect();
  await Promise.all([client.setParams({vol:90}),client.setParams({tone:20}),client.setParams({mix:0})]);assert.deepEqual(plain(sample.store.params),[90,20,30,0]);
  const send=client.createParamWriter(error=>errors.push(error.message));void send({vol:1});void send({vol:2});await send({fx:9,vol:3});assert.deepEqual(plain(sample.store.params),[3,20,9,0]);
  sample.drop();await wait(20);await send({vol:50});assert.equal(errors.length,1);await client.connect({known:true});await send({vol:51});assert.equal(sample.store.params[0],51);
});
test('nothing the violin sends is trusted blindly, and its name is shown as text',async()=>{
  const h=await connected({sample:Sample.create({delay:0,name:'SmartVio-R5-<img src=x>'})});assert.doesNotMatch(h.host.rest,/<img src=x>/);assert.match(h.host.rest,/SmartVio-R5-&#60;img/);
  h.sample.store.params=[250,1,1,1];h.sample.knob({});assert.match(h.host.say,/看不懂/);assert.match(h.host.rest,/data-r5-value="vol">70</,'the last good value stays');
});
test('every sentence exists in four languages, with the same placeholders',()=>{
  for(const [key,texts] of Object.entries(Panel.TEXT)){assert.equal(texts.length,4,key);assert.equal(new Set(texts).size===1&&key!=='device',false,key);const marks=texts.map(text=>(text.match(/\{\w\}/g)||[]).sort().join());assert.equal(new Set(marks).size,1,key);for(const text of texts)assert.ok(text.trim(),key);}
  for(const lang of ['zh','en','ja','de']){const h=setup({lang});assert.ok(h.host.say.length>10);}
});
