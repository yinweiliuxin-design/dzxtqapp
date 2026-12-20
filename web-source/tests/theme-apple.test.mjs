import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// V29.3 Apple-style theme: checks the shipped stylesheet and how it is loaded.
const read=file=>readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');
const css=read('theme-apple.css');

test('the Apple theme loads after every other stylesheet and is cached for offline use',()=>{
  for(const file of ['index.html','client.html']){
    const links=[...read(file).matchAll(/<link rel="stylesheet" href="([^"?]+)\?v=/g)].map(m=>m[1]);
    assert.equal(links.at(-1),'theme-apple.css',file);
    assert.ok(!links.includes('theme-warm-wood.css'),file);
  }
  assert.match(read('sw.js'),/"theme-apple\.css"/);
  assert.doesNotMatch(read('sw.js'),/theme-warm-wood/);
});

test('system fonts only, weights 400 and 600 only, nothing fetched from the network',()=>{
  assert.doesNotMatch(css,/@import|url\(|https?:/);
  assert.match(css,/--sv-font:-apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC"/);
  const weights=new Set([...css.matchAll(/font-weight:(\d+)/g)].map(m=>m[1]));
  assert.deepEqual([...weights].sort(),['400','600']);
  assert.match(css,/:where\(\*\) \{ font-weight:inherit !important; \}/);
});

test('glass and continuous corners degrade through @supports, dark mode is recoloured, not pure black',()=>{
  assert.match(css,/@supports \(corner-shape:squircle\)/);
  assert.match(css,/@supports \(\(-webkit-backdrop-filter:blur\(1px\)\) or \(backdrop-filter:blur\(1px\)\)\)/);
  const dark=css.slice(css.indexOf(':root[data-theme=dark] {'),css.indexOf('@media (prefers-contrast:more)'));
  assert.match(dark,/--bg:#1c1c1e; --paper:#2c2c2e;/);
  assert.doesNotMatch(dark,/--bg:#000000|--paper:#000000/);
  assert.match(css,/@media \(prefers-contrast:more\)/);
  assert.match(css,/@media \(prefers-reduced-motion:reduce\)/);
});

test('text colour pairs meet 4.5:1 in light, dark and increased contrast',()=>{
  const luminance=hex=>{const [r,g,b]=hex.match(/[0-9a-f]{2}/gi).slice(0,3).map(v=>parseInt(v,16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b;};
  const ratio=(a,b)=>{const [x,y]=[luminance(a),luminance(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
  const block=(from,to)=>css.slice(css.indexOf(from),to?css.indexOf(to,css.indexOf(from)+1):undefined);
  const light=block(':root {',':root[data-theme=dark] {'),dark=block(':root[data-theme=dark] {','@media (prefers-contrast:more)');
  const token=(b,name)=>new RegExp('--'+name+':(#[0-9a-f]{6})').exec(b)[1];
  for(const [b,label] of [[light,'light'],[dark,'dark']]){
    assert.ok(ratio(token(b,'muted'),token(b,'paper'))>=4.5,label+' secondary text on cards');
    assert.ok(ratio(token(b,'muted'),token(b,'bg'))>=4.5,label+' secondary text on the page');
    assert.ok(ratio(token(b,'am-action'),token(b,'am-soft'))>=4.5,label+' accent text on its tint');
    assert.ok(ratio('#ffffff',token(b,'am-solid'))>=4.5,label+' white on filled buttons');
    assert.ok(ratio(token(b,'sv-signal-ink'),token(b,'sv-signal-soft'))>=4.5,label+' in-tune label');
    assert.ok(ratio(token(b,'sv-off-ink'),token(b,'sv-off-soft'))>=4.5,label+' low/high label');
  }
  const more=block('@media (prefers-contrast:more)',':root:lang(ja)');
  assert.ok(ratio(token(more,'muted'),'#ffffff')>=7,'increased contrast secondary text');
});
