import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../dist/instrument-profile.js',import.meta.url),'utf8');
const context={module:{exports:{}}};
vm.runInNewContext(source,context);
const art=context.module.exports.art;

test('violin artwork uses a fixed local reference asset and is safe to repeat',()=>{
  for(const type of ['electric','acoustic'])for(let i=0;i<3;i++){
    const markup=art(type);
    assert.match(markup,/viewBox="0 0 320 680"/);
    assert.match(markup,/aria-hidden="true" focusable="false"/);
    assert.doesNotMatch(markup,/<script|<foreignObject|\bid=|url\(|(?:href|src)="(?:https?:|data:)|onload=|onerror=/i);
    if(type==='acoustic'){
      assert.deepEqual([...markup.matchAll(/\bhref="([^"]+)"/g)].map(m=>m[1]),['visuals/acoustic-brown-front-v29-3.webp']);
      assert.ok(fs.statSync(new URL('../dist/visuals/acoustic-brown-front-v29-3.webp',import.meta.url)).size>1000);
      assert.match(markup,/viewBox="238 16 539 1500"/);
    }else{
      assert.doesNotMatch(markup,/<image|\bhref=/i);
      for(const part of ['neck','pegbox','scroll','fingerboard','bridge','tailpiece','fine-tuners','chinrest','bow'])assert.ok(markup.includes('data-part="'+part+'"'),part);
      assert.deepEqual([...markup.matchAll(/data-violin-string="([GDAE])"/g)].map(m=>m[1]),['G','D','A','E']);
      assert.deepEqual([...markup.matchAll(/data-peg="([0-3])"/g)].map(m=>m[1]),['0','1','2','3']);
    }
  }
});

test('electronic and acoustic instrument identities remain physically distinct',()=>{
  const electric=art('electric'),acoustic=art('acoustic');
  assert.match(electric,/data-part="open-frame"/);assert.match(electric,/fill-rule="evenodd"/);
  assert.doesNotMatch(electric,/data-part="f-holes"/);
  assert.match(acoustic,/data-sv-instrument="acoustic-v29-3"/);
  assert.match(acoustic,/acoustic-brown-front-v29-3\.webp/);assert.doesNotMatch(acoustic,/data-part="open-frame"/);
  assert.equal(art('unknown'),electric);
});

test('new instrument materials do not introduce motion or browser side effects',()=>{
  const css=fs.readFileSync(new URL('../dist/violin-illustration.css',import.meta.url),'utf8');
  assert.doesNotMatch(css,/@import|url\(|animation:|position:\s*fixed/);
  let effects=0;const blocked=()=>{effects++;throw Error('Unexpected side effect');};
  const browser={fetch:blocked,setTimeout:blocked,navigator:{mediaDevices:{getUserMedia:blocked}}};
  vm.runInNewContext(source,browser);
  assert.match(browser.SVInstrumentProfile.art('electric'),/open-frame-v25/);
  assert.match(browser.SVInstrumentProfile.art('acoustic'),/acoustic-v29-3/);
  assert.equal(effects,0);
});
