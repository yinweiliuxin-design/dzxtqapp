// V29.23: which part of the sound of a play-along belongs to which note, and the words around it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=file=>fs.readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');
const box={};box.globalThis=box;vm.createContext(box);for(const file of ['score-model.js','note-review.js','replay.js'])vm.runInContext(read(file),box);
const {SVScoreModel:model,SVNoteReview:review,SVReplay:replay}=box,near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} ≠ ${b}`),plain=value=>JSON.parse(JSON.stringify(value));
const plan=(melody,bpm=60)=>model.plan(model.selectBars(model.createScore(melody,{numerator:4,denominator:4})),bpm),take={};

test('nothing to hear without a take or before the first note',()=>{
  const notes=plan('A4:1 B4:1 C5:2');assert.equal(replay.sound({take:null,plan:notes,until:4}),null);assert.equal(replay.sound({take,plan:notes,until:0}),null);
  assert.deepEqual([...replay.sound({take,plan:notes,until:1.5}).plan].map(n=>n.i),[0,1],'only the notes that were reached');assert.equal(replay.sound({take,plan:notes,until:9}).until,4);
});
test('a note is cut out where it was played, which is a little late',()=>{
  const s=replay.sound({take,plan:plan('A4:1 B4:0.25 C5:0.75 D5:2 R:4 E5:4'),lag:.2,until:12});
  let part=replay.note(s,0);near(part.from,.25);near(part.to,1.2);assert.deepEqual(plain(part.demo).map(n=>[n.i,n.start,n.end]),[[0,0,1]]);
  part=replay.note(s,1);near(part.to-part.from,.2);near(part.demo[0].end,.6);part=replay.note(s,5);near(part.to-part.from,2.45);near(part.demo[0].end,2.5);
  assert.equal(replay.note(s,4),null,'a rest');assert.equal(replay.note(s,99),null);assert.equal(replay.note(s,null),null);
  assert.equal(replay.at(s,.1),-1);assert.equal(replay.at(s,.25),0);assert.equal(replay.at(s,1.25),1);assert.equal(replay.at(s,50),-1);
});
test('the whole passage begins with an early start and lasts until a late end',()=>{
  const notes=plan('A4:2 B4:2');let all=replay.whole(replay.sound({take,plan:notes,lag:-.08,until:4}));near(all.from,-.08);assert.ok(all.to>=4);all=replay.whole(replay.sound({take,plan:notes,lag:.3,until:4}));assert.equal(all.from,0);near(all.to,4.4);assert.equal(all.demo.length,2);
});
test('the verdicts and the sound use the same delay',()=>{
  const notes=plan('A4:1 B4:1 C5:1 D5:1'),state=model.createCoverage(notes);let last=0;for(let t=.02;t<4.5;t+=.02){const heard=t-.0425-.24,n=notes.find(n=>heard>=n.start&&heard<n.end);model.observeCoverage(state,{frequency:n?.freq??null,valid:Boolean(n),confidence:.99},last,t);last=t;}
  const result=model.coverageResult(state);assert.ok(Math.abs(result.lag-.24)<=.0401,String(result.lag));assert.deepEqual(plain(result.notes),plain(model.reviewNotes(state)));assert.equal(model.coverageResult(model.createCoverage(notes)).lag,0);
});
test('the words and buttons exist in four languages and say what is heard',()=>{
  const keys=JSON.stringify(Object.keys(replay.copy('zh')));
  for(const lang of ['zh','en','ja','de']){
    assert.equal(JSON.stringify(Object.keys(replay.copy(lang))),keys);for(const text of Object.values(replay.copy(lang)))assert.ok(text.length>1);
    const idle=replay.view(null,lang),html=Object.values(idle).join('')+replay.pause(lang);assert.doesNotMatch(html,/undefined|\[object/);if(lang==='en'||lang==='de')assert.doesNotMatch(html,/[\u3000-\u9fff]/);
    assert.doesNotMatch(idle.row+idle.note,/aria-pressed="true"/);assert.match(replay.row({what:'mine',part:'mine'},lang),/data-id="mine" aria-pressed="true"/);
    assert.equal(replay.label('note',null,lang),replay.copy(lang).note);assert.equal(replay.label('note',{what:'note',part:'demo'},lang),replay.copy(lang).demo);assert.equal(replay.label('note',{what:'note',part:'mine'},lang),replay.copy(lang).mine);
    assert.equal(replay.chip(null,lang),'');assert.ok(replay.chip({what:'note',part:'mine'},lang).includes(replay.copy(lang).mine));assert.ok(replay.chip({what:'demo',part:'demo'},lang).includes(replay.copy(lang).demo));
  }
  assert.match(replay.copy('zh').kept,/临时留着这一遍.*删掉/);
});
test('the result offers it only when there is a sound, for a finished drill as well',()=>{
  const note={i:1,bar:2,pitch:'F#5',state:'low',share:.2,cents:-52,hz:718},base={review:{notes:[note],selected:1},focus:null,bpm:80,from:1,to:0,lang:'zh',describe:n=>({name:n.pitch,midi:model.midi(n.pitch),heard:'F#5'})},on={...base,replay:replay.view(null,'zh')};
  assert.doesNotMatch(review.panel(base),/data-action="hear"/);assert.equal([...review.panel(on).matchAll(/data-action="hear"/g)].length,3);assert.match(review.panel(on),/对比这个音/);assert.match(review.panel({...on,review:{notes:[note],selected:null}}),/先听示范，再听你拉的/);
  const done=review.panel({...on,outcome:{title:'练好了',text:'好',done:true},focus:{bar:2,last:2,back:{bpm:80}}});assert.equal([...done.matchAll(/data-action="hear"/g)].length,2);assert.match(done,/删掉/);assert.doesNotMatch(review.panel({...on,review:null,outcome:{title:'x',text:'y',done:false},focus:{bar:2,last:2,back:{bpm:80}}}),/data-action="hear"/);
});
