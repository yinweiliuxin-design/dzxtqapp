import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// V29.3 visual direction A ("warm wood"): checks the shipped stylesheet and how it is loaded.
const read=file=>readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');
const css=read('theme-warm-wood.css');

test('the warm-wood theme loads after every other stylesheet and is cached for offline use',()=>{
  for(const file of ['index.html','client.html']){
    const links=[...read(file).matchAll(/<link rel="stylesheet" href="([^"?]+)\?v=/g)].map(m=>m[1]);
    assert.equal(links.at(-1),'theme-warm-wood.css',file);
    assert.ok(links.indexOf('reliability-v29.css')<links.indexOf('theme-warm-wood.css'),file);
  }
  assert.match(read('sw.js'),/"theme-warm-wood\.css"/);
});

test('it uses device fonts only, so it works offline and in every market',()=>{
  assert.doesNotMatch(css,/@import|url\(|https?:/);
  assert.match(css,/--sv-heading:"Songti SC"/);
  assert.match(css,/:root:lang\(ja\) \{\n --sv-heading:"Hiragino Mincho ProN"/);
});

test('shape tokens follow the chosen design: cards 16, buttons 12, tags fully round',()=>{
  assert.match(css,/--sv-card-radius:16px; --sv-button-radius:12px;/);
  assert.match(css,/\.button \{ border-radius:var\(--sv-button-radius\); \}/);
  assert.match(css,/\.badge \{ border-radius:999px; \}/);
});

test('text colour pairs introduced by the theme meet 4.5:1 contrast',()=>{
  const luminance=hex=>{const [r,g,b]=hex.match(/[0-9a-f]{2}/gi).map(v=>parseInt(v,16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b;};
  const ratio=(a,b)=>{const [x,y]=[luminance(a),luminance(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
  const light=css.slice(0,css.indexOf(':root[data-theme=dark]')),dark=css.slice(css.indexOf(':root[data-theme=dark]'),css.indexOf(':root:lang(ja)'));
  const token=(block,name)=>new RegExp('--'+name+':(#[0-9a-f]{6})').exec(block)[1];
  assert.ok(ratio(token(light,'muted'),'#faf8f2')>=4.5,'muted text on the page');
  for(const block of [light,dark]){
    assert.ok(ratio(token(block,'sv-signal-ink'),token(block,'sv-signal-soft'))>=4.5,'in-tune label');
    assert.ok(ratio(token(block,'sv-off'),token(block,'sv-off-soft'))>=4.5,'low/high label');
  }
});
