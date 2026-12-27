import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../dist/violin-art.js',import.meta.url),'utf8');
function load(){const module={exports:{}};vm.runInNewContext(source,{module,globalThis:{}});return module.exports;}

test('multiple violin instances keep every paint reference local even with identical or hostile requested IDs',()=>{
  const art=load(),instances=['splash','learning','tutorial','mini'].map(variant=>art.svg({id:'same id"/><script>alert(1)</script>',variant,showBow:false}));
  const allIds=new Set();
  for(const markup of instances){
    const ids=[...markup.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
    assert.ok(ids.length>=5);for(const id of ids){assert.match(id,/^[A-Za-z][A-Za-z0-9_-]+$/);assert.equal(allIds.has(id),false);allIds.add(id);}
    for(const ref of markup.matchAll(/url\(#([^)]+)\)/g))assert.ok(ids.includes(ref[1]),'gradient belongs to its own SVG');
    assert.doesNotMatch(markup,/<script|onload=|(?:href|src)=/i);
  }
});

test('accessible title is escaped while decorative figures stay out of the accessibility tree',()=>{
  const art=load(),markup=art.svg({title:'Violin </title><script>alert("x")</script>',decorative:false});
  assert.match(markup,/role="img" aria-labelledby="([^"]+)-title"/);
  assert.match(markup,/Violin &lt;\/title&gt;&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;/);
  assert.doesNotMatch(markup,/<script/);
  assert.match(art.svg({decorative:true}),/aria-hidden="true"/);
});

test('artwork is available in a browser global without requesting hardware, audio, network or timers',()=>{
  let effects=0;const blocked=()=>{effects++;throw Error('Unexpected artwork side effect');};
  const context={setTimeout:blocked,fetch:blocked,AudioContext:blocked,navigator:{mediaDevices:{getUserMedia:blocked}}};
  context.globalThis=context;vm.runInNewContext(source,context);
  for(const variant of ['splash','learning','tutorial','mini']){
    const markup=context.SVViolinArt.svg({variant,showBow:variant!=='learning'});
    assert.match(markup,/data-sv-violin="open-frame-v18"/);assert.match(markup,/fill-rule="evenodd"/);assert.match(markup,/class="sva-fingerboard"/);
    assert.equal([...markup.matchAll(/class="sva-string"/g)].length,4);
  }
  assert.equal(effects,0);
});


test('preparation and detail diagrams share real object parts and locally scoped rosin gradients',()=>{
 const art=load();const a=art.teaching({step:'prepare',instrumentType:'acoustic'}),b=art.equipmentDetail('rosin');
 for(const type of ['bow','shoulder-rest','rosin'])assert(a.includes('data-real-object="'+type+'"'));
 const ids=[...a.matchAll(/id="(sva-rosin-[^"]+)"/g),...b.matchAll(/id="(sva-rosin-[^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,2);assert.equal(new Set(ids).size,2);
 assert.match(art.equipmentDetail('hold'),/hold-4\.webp/);
 for(const type of ['electric','acoustic'])assert(art.teaching({step:'open',instrumentType:type}).includes('stroke-'+type+'-'));
});

test('model-rendered guides retain escaped accessible titles and selected instrument',()=>{
 const art=load();for(const type of ['electric','acoustic']){const markup=art.svg({variant:'learning',instrumentType:type,decorative:false,title:'Guide </title><script>x</script>'});assert.match(markup,/role="img" aria-labelledby=/);assert.match(markup,/Guide &lt;\/title&gt;&lt;script&gt;x&lt;\/script&gt;/);assert(markup.includes('stroke-'+type+'-2.webp'));assert.doesNotMatch(markup,/<script/);}
});

test('lesson frame selection follows bow direction and does not reload an unchanged frame',()=>{
 const art=load(),nodes=[{value:'',sets:0,getAttribute(){return this.value},setAttribute(k,v){this.value=v;this.sets++}},{value:'',sets:0,getAttribute(){return this.value},setAttribute(k,v){this.value=v;this.sets++}}],host={querySelectorAll(selector){return [nodes[selector.includes('contact')?1:0]]}};
 art.updateLessonFrames(host,{bow:'down'},0,'acoustic');assert(nodes[0].value.endsWith('stroke-acoustic-0.webp'));art.updateLessonFrames(host,{bow:'down'},1,'acoustic');assert(nodes[1].value.endsWith('bowcontact-acoustic-4.webp'));art.updateLessonFrames(host,{bow:'up'},1,'electric');assert(nodes[0].value.endsWith('stroke-electric-8.webp'));const writes=nodes[0].sets;art.updateLessonFrames(host,{bow:'up'},1,'electric');assert.equal(nodes[0].sets,writes);
});
