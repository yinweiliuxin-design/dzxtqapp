import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const load=name=>{const module={exports:{}};vm.runInNewContext(fs.readFileSync(new URL('../dist/'+name,import.meta.url),'utf8'),{module});return JSON.parse(JSON.stringify(module.exports));};
const data=load('lesson-data.js').lessons,byId=id=>data.find(l=>l.id===id),order=id=>byId(id).order;

test('first bowed task stays on one open string with a steady four-beat pulse',()=>{
 const l=byId('single-open');assert.equal(l.bpm,60);for(const e of l.events){assert.equal(e.string,'D');assert.equal(e.finger,0);assert.equal(e.midi,62);assert.equal(e.end-e.start,4);assert.equal(e.vibrato,false);}
});
test('first-finger prerequisite asks only for open A and B, without hidden higher fingers',()=>{
 const l=byId('first-finger');assert.deepEqual([...new Set(l.events.map(e=>e.midi))].sort(),[69,71]);for(const e of l.events){assert.equal(e.string,'A');assert.ok(e.finger<=1);assert.equal(e.midi,e.finger?71:69);}
});
test('first tune introduces neither a new string nor a finger absent from preparation',()=>{
 const prep=byId('three-fingers'),tune=byId('first-melody');const known=new Set(prep.events.map(e=>[e.string,e.finger,e.midi].join(':')));
 assert.equal(tune.events.length,8);assert.equal(tune.bpm,60);for(const e of tune.events){assert.ok(known.has([e.string,e.finger,e.midi].join(':')));assert.equal(e.string,'A');assert.ok(e.finger<=3);assert.equal(e.end-e.start,2);}
});
test('one-string rhythms and open crossings precede fingers; D fingering precedes cross-string melodies',()=>{
 const before=(a,b)=>assert.ok(order(a)<order(b),a+' before '+b);
 before('single-open','rhythm-pulse');before('rhythm-pulse','open-strings');before('open-strings','first-finger');before('first-finger','three-fingers');before('three-fingers','first-melody');before('first-melody','d-fingers');before('d-fingers','crossing');before('crossing','call-response');before('call-response','dawn-melody');
 for(const e of byId('open-strings').events)assert.equal(e.finger,0);
 const known=new Set([...byId('three-fingers').events,...byId('d-fingers').events].map(e=>[e.string,e.finger,e.midi].join(':')));
 for(const id of ['crossing','call-response','dawn-melody'])for(const e of byId(id).events)assert.ok(known.has([e.string,e.finger,e.midi].join(':')),id+': '+e.id);
});
test('higher-finger, scale and vibrato material remains accessible as later optional lessons',()=>{
 for(const id of ['first-fingers','g-major','low-second','vibrato']){assert.ok(order(id)>order('dawn-melody'));assert.equal(byId(id).level,'optional');}
 assert.equal(new Set(data.map(l=>l.id)).size,data.length);assert.equal(new Set(data.map(l=>l.order)).size,data.length);
 for(const l of data){assert.equal(l.reviewStatus,'draft');for(const lang of ['zh','en','ja','de']){assert.ok(l.title[lang]);assert.ok(l.summary[lang]);}}
});
test('curriculum reorder preserves stage identities and uses matching skill-level examples',()=>{
 const stages=load('curriculum-data.js').stages;
 assert.deepEqual(stages.map(s=>s.id),['prepare','open-tone','cross-strings','fingers','first-phrase','vibrato-study','position-and-bow','expression']);
 for(const [id,lesson]of [['open-tone','single-open'],['cross-strings','open-strings'],['fingers','first-finger'],['first-phrase','first-melody']])assert.equal(stages.find(s=>s.id===id).lessonId,lesson);
 for(const s of stages)if(s.lessonId)assert.ok(byId(s.lessonId));
});
