import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
// The teacher shown before an exercise: short words, nothing from the video site before a tap, and an edition without overseas videos.
const read=file=>readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');
const LANGS=['zh','en','ja','de'],TOPICS=['prepare','hold','tune','open','fingers','melody','settle','single-open','open-strings','rhythm-pulse','crossing','first-finger','three-fingers','low-second','g-major','vibrato','first-melody','dawn-melody','call-response'];
function harness({videos=true}={}){
 const listeners={},made=[],node=tag=>{const n={tag,dataset:{},className:'',innerHTML:'',children:[],style:{},contentWindow:{sent:[],postMessage(data,origin){this.sent.push([JSON.parse(data),origin]);}},handlers:{},
  setAttribute(k,v){n[k]=v;},addEventListener(k,f){n.handlers[k]=f;},removeEventListener(k){delete n.handlers[k];},remove(){n.removed=true;},contains:()=>true,append(){},replaceChildren(...list){n.children=list;},focus(){},
  querySelector(q){if(q==='.hl-player')return slot;if(q==='.hl-status')return status;return null;}};made.push(n);return n;};
 const slot=node('div'),status=node('p'),document={hidden:false,createElement:node,addEventListener(k,f){listeners[k]=f;},removeEventListener(k){delete listeners[k];}};
 const context={document,location:{origin:'https://silvio.test'},addEventListener(k,f){listeners[k]=f;},removeEventListener(k){delete listeners[k];},encodeURIComponent,JSON};context.globalThis=context;vm.createContext(context);
 vm.runInContext(videos?read('human-lesson-data.js'):'globalThis.SVHumanLessonData={"schema":1,"videos":[]};',context);vm.runInContext(read('human-lessons.js'),context);
 const host={ownerDocument:document,querySelector:()=>null,prepend(n){host.first=n;}};
 return {api:context.SVHumanLessons,data:context.SVHumanLessonData,host,slot,status,listeners,made,mount(topic,lang='zh',options={}){context.SVHumanLessons.mount(host,topic,lang,options);return host.first;},click(dataset){host.first.handlers.click({target:{closest:()=>({dataset})}});}};
}
test('every step and lesson has a short piece of advice and at least one video, in four languages',()=>{
 for(const lang of LANGS){const h=harness();for(const topic of TOPICS){const html=h.mount(topic,lang).innerHTML;assert.match(html,/<header><h3>[^<]{4,}<\/h3><p>[^<]{12,}<\/p><\/header>/,topic+' '+lang);assert(h.api.sourceList(topic).length>=1,topic);assert.doesNotMatch(html,/undefined|null/);if(['en','de'].includes(lang))assert.doesNotMatch(html,/[\u3040-\u30ff\u3400-\u9fff]/,topic+' '+lang);}}
 const labels=harness().data.videos.map(v=>v.label);assert.equal(labels.length,16);for(const l of labels)for(const lang of LANGS)assert(l[lang]&&l[lang].length<=32,JSON.stringify(l));
});
test('nothing is asked of the video site before a tap, and the tap quiets everything else first',()=>{
 const h=harness();let quiet=0;const section=h.mount('hold','zh',{beforePlay:()=>quiet++});assert.doesNotMatch(section.innerHTML,/<iframe|youtube-nocookie/);assert.match(section.innerHTML,/data-hl="play"/);assert.match(section.innerHTML,/preload="none"/);
 h.click({hl:'choose',index:'2'});assert.match(section.innerHTML,/data-index="2" aria-pressed="true"/);assert.equal(quiet,0);h.click({hl:'play'});assert.equal(quiet,1);
 const frame=h.slot.children[0];assert.equal(frame.tag,'iframe');assert.match(frame.src,/^https:\/\/www\.youtube-nocookie\.com\/embed\/[\w-]{11}\?playsinline=1&rel=0&autoplay=1&enablejsapi=1&origin=https%3A%2F%2Fsilvio\.test$/);
 h.listeners.message({origin:'https://other.test',source:frame.contentWindow,data:'{"event":"onError"}'});assert.equal(h.status.textContent,undefined);
 h.listeners.message({origin:'https://www.youtube-nocookie.com',source:frame.contentWindow,data:'{"event":"onError"}'});assert.match(h.status.textContent,/播放器打不开/);
 h.api.unmount(h.host);assert(frame.removed);assert.deepEqual(frame.contentWindow.sent.at(-1),[{event:'command',func:'pauseVideo',args:[]},'https://www.youtube-nocookie.com']);assert.equal(h.listeners.message,undefined);
});
test('an edition without overseas videos keeps the advice and the clip that comes with the app',()=>{
 const h=harness({videos:false}),html=h.mount('open').innerHTML;assert.doesNotMatch(html,/youtube|data-hl=|hl-player|播放器/i);assert.match(html,/看弓毛贴着弦/);assert.match(html,/retorica-observation\.mp4/);assert.match(html,/CC BY 3\.0/);
});
