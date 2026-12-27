import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const module={exports:{}};vm.runInNewContext(readFileSync(new URL('../dist/technique-studio.js',import.meta.url),'utf8'),{module,URL});const API=module.exports;
const flush=async()=>{for(let i=0;i<10;i++)await Promise.resolve();};
test('rendered topic controls expose all fingers, bow parts and position selectors beside the model',async()=>{
 const h=harness();await flush();for(const finger of ['thumb','index','middle','ring','pinky'])assert.match(h.host.innerHTML,new RegExp('data-ts-finger="'+finger+'"'));
 assert(h.host.innerHTML.indexOf('data-ts-finger="thumb"')<h.host.innerHTML.indexOf('class="ts-viewer"'));
 await h.studio.choose('bow');for(const part of ['stick','hair','frog','tip','screw'])assert.match(h.host.innerHTML,new RegExp('data-ts-finger="'+part+'"'));assert.match(h.host.innerHTML,/data-ts-input="explode"/);
 await h.studio.choose('positions');assert.match(h.host.innerHTML,/data-ts-position="3"/);assert.match(h.host.innerHTML,/data-ts-input="finger"/);h.studio.dispose();
});
function harness({reduced=false,forceDiagram=false,gate,lang='en'}={}){
 const frames=new Map(),calls=[],listeners=new Map(),nodes=new Map();let counter=0,markup='';
 const doc={hidden:false,activeElement:null,addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k)};
 const host={addEventListener:(k,v)=>listeners.set('host:'+k,v),removeEventListener:k=>listeners.delete('host:'+k),contains:()=>true,set innerHTML(value){markup=value;nodes.clear();},get innerHTML(){return markup;},querySelector(key){if(!nodes.has(key))nodes.set(key,{textContent:'',hidden:false,value:0,innerHTML:'',setAttribute(k,v){this[k]=v;}});return nodes.get(key);},querySelectorAll(key){return key==='[data-ts-progress]'?[this.querySelector('[data-ts-progress]')]:[];}};
 const env={document:doc,location:{href:'https://test.invalid/#technique'},SVRelease:{assetsVersion:'fixture'},matchMedia:()=>({matches:reduced}),requestAnimationFrame(fn){const id=++counter;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id)};
 const studio=API.create({environment:env,forceDiagram,importViewer:()=>gate||Promise.resolve({createViewer(){calls.push('create');return {pose(...v){calls.push(['pose',...v]);},highlight(){},view(){},rotate(){},dispose(){calls.push('dispose');},info:()=>({renderer:'fixture'})};}})});
 const click=dataset=>listeners.get('host:click')?.({target:{dataset,closest(){return this;}}});
 studio.mount(host,{lang,instrument:'acoustic'});return {studio,host,frames,calls,doc,listeners,click,async input(key,value){const target=host.querySelector(key==='progress'?'[data-ts-progress]':'[data-ts-input='+key+']');target.dataset={tsInput:key};target.value=value;listeners.get('host:input')({target});await flush();},tick(now){for(const [id,fn]of [...frames]){frames.delete(id);fn(now);}}};
}
test('technique studio requests no sensors, starts paused and frees a loaded viewer on departure',async()=>{
 const h=harness();await flush();assert.equal(h.studio.state().playing,false);assert.equal(h.frames.size,0);assert.equal(h.studio.state().renderer,'3d');h.studio.unmount();assert.equal(h.frames.size,0);assert.equal(h.studio.state().mounted,false);assert(h.calls.includes('dispose'));assert.equal(h.listeners.size,0);
});
test('scrubbing captures the requested value before pause redraw, including programmatic input',async()=>{
 const h=harness();await flush();await h.input('progress',75);assert.equal(h.studio.state().progress,.75);assert.equal(h.frames.size,0);assert(h.calls.some(v=>Array.isArray(v)&&v[0]==='pose'&&v[1]===.75));h.studio.dispose();
});
test('play schedules one frame and pauses on background without automatically resuming',async()=>{
 const h=harness();await flush();await h.click({tsAction:'play'});assert.equal(h.frames.size,1);h.tick(100);h.tick(200);assert(h.studio.state().progress>0);h.doc.hidden=true;h.listeners.get('visibilitychange')();assert.equal(h.studio.state().playing,false);assert.equal(h.frames.size,0);h.doc.hidden=false;h.listeners.get('visibilitychange')();assert.equal(h.frames.size,0);h.studio.dispose();
});
test('a late module import after unmount cannot create a renderer',async()=>{
 let resolve;const gate=new Promise(r=>resolve=r),h=harness({gate});h.studio.unmount();resolve({createViewer(){throw Error('Late renderer must not be created');}});await flush();assert.equal(h.calls.length,0);assert.equal(h.studio.state().mounted,false);
});
test('reduced motion and diagram fallback keep instructions and manual progress controls',async()=>{
 const h=harness({reduced:true,forceDiagram:true});await flush();await h.click({tsAction:'play'});assert.equal(h.frames.size,0);assert.equal(h.studio.state().renderer,'diagram');await h.input('progress',25);assert.equal(h.studio.state().progress,.25);assert.match(h.host.innerHTML,/Reduced motion|Motion progress/);h.studio.dispose();
});
test('a failed 3D import falls back without losing topic, position controls or text',async()=>{
 const h=harness({gate:Promise.reject(Error('WebGL unavailable'))});await flush();assert.equal(h.studio.state().renderer,'diagram');assert.match(h.host.innerHTML,/data-ts-topic="positions"/);assert.match(h.host.innerHTML,/WebXR Input Profiles \(MIT\)/);h.studio.dispose();
});
test('all four teaching languages render their own controls and valid note names',async()=>{
 for(const lang of ['zh','en','ja','de']){const h=harness({lang,forceDiagram:true});await flush();assert.match(h.host.innerHTML,/data-ts-action="play"/);if(['en','de'].includes(lang))assert.doesNotMatch(h.host.innerHTML,/[\u3400-\u9fff]/);h.studio.dispose();}
 assert.equal(API.pitch(1,1),'B4');assert.equal(API.pitch(3,3),'F♯5');assert.equal(API.pitch(3,4),'G5');
});


test('five-step grip can be inspected manually and playback ends at the completed grip',async()=>{
 const h=harness();await flush();assert.equal(h.studio.state().progress,1);for(let i=0;i<5;i++)assert(h.host.innerHTML.includes('data-ts-hold-step="'+i+'"'));await h.click({tsHoldStep:'1'});assert.equal(h.studio.state().progress,.42);await h.click({tsHoldStep:'4'});await h.input('rate','1');await h.click({tsAction:'play'});for(let i=0;i<=90;i++)h.tick(i*100);assert.equal(h.studio.state().progress,1);assert.equal(h.studio.state().playing,false);assert.equal(h.frames.size,0);h.studio.dispose();
});
