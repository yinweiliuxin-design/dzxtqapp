import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {inflateSync} from 'node:zlib';

// V29.3 Apple-style theme, recoloured in V29.4 with the Mist palette (app icon in V29.5): checks the shipped stylesheet and how it is loaded.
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
  assert.match(dark,/--bg:#13171d; --paper:#1e242c;/);
  assert.doesNotMatch(dark,/--bg:#000000|--paper:#000000/);
  assert.match(css,/@media \(prefers-contrast:more\)/);
  assert.match(css,/@media \(prefers-reduced-motion:reduce\)/);
});

const luminance=hex=>{const [r,g,b]=hex.match(/[0-9a-f]{2}/gi).slice(0,3).map(v=>parseInt(v,16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b;};
const ratio=(a,b)=>{const [x,y]=[luminance(a),luminance(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
const block=(from,to)=>css.slice(css.indexOf(from),to?css.indexOf(to,css.indexOf(from)+1):undefined);
const light=block(':root {',':root[data-theme=dark] {'),dark=block(':root[data-theme=dark] {','@media (prefers-contrast:more)'),more=block('@media (prefers-contrast:more)',':root:lang(ja)');
const token=(b,name)=>new RegExp('--'+name+':(#[0-9a-f]{6})').exec(b)[1];

test('text colour pairs meet 4.5:1 in light, dark and increased contrast',()=>{
  for(const [b,label] of [[light,'light'],[dark,'dark']]){
    assert.ok(ratio(token(b,'muted'),token(b,'paper'))>=4.5,label+' secondary text on cards');
    assert.ok(ratio(token(b,'muted'),token(b,'bg'))>=4.5,label+' secondary text on the page');
    assert.ok(ratio(token(b,'am-action'),token(b,'am-soft'))>=4.5,label+' accent text on its tint');
    assert.ok(ratio('#ffffff',token(b,'am-solid'))>=4.5,label+' white on filled buttons');
    assert.ok(ratio(token(b,'sv-signal-ink'),token(b,'sv-signal-soft'))>=4.5,label+' in-tune label');
    assert.ok(ratio(token(b,'sv-off-ink'),token(b,'sv-off-soft'))>=4.5,label+' low/high label');
  }
  assert.ok(ratio(token(more,'muted'),'#ffffff')>=7,'increased contrast secondary text');
  for(const [b,label] of [[light,'light'],[dark,'dark']]){
    assert.ok(ratio(token(b,'green'),token(b,'paper'))>=4.5,label+' green text on cards');
    assert.ok(ratio(token(b,'sv-graphic'),token(b,'paper'))>=3,label+' progress fill on cards');
    assert.ok(ratio(token(b,'ink'),token(b,'sv-pale'))>=4.5,label+' glyphs on the pale accent');
  }
});

// The recolour of V29.4 had left dark brown text on the deep blue card (1.7:1), and a deep blue head is hard to find among black ones.
test('the note being played stands out: white on deep blue in its card, a ringed head on the staff',()=>{
  const sheets=[...read('client.html').matchAll(/<link rel="stylesheet" href="([^"?]+)\?v=/g)].map(m=>m[1]).map(name=>[name,read(name)]);
  const rules=selector=>sheets.flatMap(([name,text])=>[...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m=>m[1].split(',').some(s=>s.trim().endsWith(selector))).map(m=>[name,m[2].replace(/\s+/g,'')]));
  assert.deepEqual(rules('.note-card.current'),[['style.css','background:var(--am-solid);border-color:var(--am-solid);color:#fff']],'one rule, not overridden later');
  assert.deepEqual(rules('.staff-note.current ellipse'),[['style.css','stroke:var(--sv-pale);stroke-width:7;paint-order:stroke;fill:var(--accent)']]);
  const solid=[token(light,'am-solid'),token(dark,'am-solid'),...[...more.matchAll(/--am-solid:(#[0-9a-f]{6})/g)].map(m=>m[1])];assert.equal(solid.length,4);
  for(const hex of solid)assert.ok(ratio('#ffffff',hex)>=4.5,'white on '+hex);
  for(const [b,label] of [[light,'light'],[dark,'dark']])assert.ok(ratio(token(b,'accent'),token(b,'sv-pale'))>=3,label+' head on its ring');
});

test('V29.4 Mist palette: pale blue page, deep blue actions, no warm accent left in the theme',()=>{
  const light=css.slice(css.indexOf(':root {'),css.indexOf(':root[data-theme=dark] {'));
  for(const pair of ['--bg:#f4f7fb','--paper:#ffffff','--ink:#1e2733','--muted:#5d6878','--am-solid:#2e5a8c','--am-action:#2e5a8c','--am-soft:#e3ecf8','--sv-pale:#8fb2de','--sv-graphic:#6d93c1'])
    assert.ok(light.includes(pair+';'),pair);
  assert.doesNotMatch(css,/#bb422d|#a63a27|#9c3322|#ff8f78|#c9472f/i,'no terracotta left');
  // Modules that kept their own greens and creams now use the tokens.
  assert.match(css,/\.badge \{ background:var\(--am-soft\); color:var\(--am-action\); \}/);
  assert.match(css,/\.sl-course:nth-child\(n\) \.sl-course-number \{ background:var\(--am-soft\); color:var\(--am-action\); \}/);
  assert.match(css,/\.goal-ring \{ background:conic-gradient\(var\(--sv-graphic\)/);
  // The selected recording mode is readable: card colour behind accent text, not accent on accent.
  assert.match(css,/\.recording-center \.rc-mode button\[aria-pressed=true\] \{ background:var\(--paper\); color:var\(--am-action\);/);
  assert.match(css,/\.v29-strings \.string-button\.active small \{ color:inherit; \}/);
  // Green is kept for "in tune" and "done"; the old brand-green icon tiles, hints and bars are blue.
  assert.match(css,/:is\(\.tile-icon,\.lesson-icon,\.avatar,\.avatar-button\),\.preset-card:nth-child\(n\) \.preset-icon \{ background:var\(--am-soft\); color:var\(--am-action\); \}/);
  assert.match(css,/\.v29-tuner-main \.tuner-feedback \{ color:var\(--ink\); \}/);
  assert.match(css,/\.v29-tuner-main\[data-tuner-state=in-tune\] \.tuner-needle::before \{ background:var\(--sv-signal\); \}/);
  // Browser bar, install splash and the Android shell match the page colour.
  for(const file of ['index.html','client.html']) assert.match(read(file),/<meta name="theme-color" content="#f4f7fb">/,file);
  const manifest=JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.background_color,'#f4f7fb');
  assert.equal(manifest.theme_color,'#f4f7fb');
  const android=readFileSync(new URL('../../android-source/res/values/styles.xml',import.meta.url),'utf8');
  assert.match(android,/colorAccent">#2E5A8C</);
  assert.match(android,/statusBarColor">#F4F7FB</);
});

test('V29.5 Mist icon: every manifest, the favicon and the PNG icons use the blue mark, no dark green left',()=>{
  const manifests=readdirSync(new URL('../dist/',import.meta.url)).filter(name=>/^manifest.*\.webmanifest$/.test(name));
  assert.equal(manifests.length,9);
  for(const name of manifests){
    const manifest=JSON.parse(read(name));
    assert.equal(manifest.background_color,'#f4f7fb',name);
    assert.equal(manifest.theme_color,'#f4f7fb',name);
  }
  const favicon=read('favicon.svg'),source=readFileSync(new URL('../assets-src/app-icon.svg',import.meta.url),'utf8');
  for(const svg of [favicon,source]){
    assert.doesNotMatch(svg,/#17634e/i);
    assert.match(svg,/stop-color="#4576ad"/);
    assert.match(svg,/stop-color="#2b5486"/);
  }
  // Top-left pixel of an 8-bit RGB PNG: every PNG row filter leaves the first pixel of the first row unchanged.
  const corner=file=>{
    const png=readFileSync(new URL(file,import.meta.url)),idat=[];let size,offset=8;
    while(offset<png.length){
      const length=png.readUInt32BE(offset),type=png.toString('latin1',offset+4,offset+8),data=png.subarray(offset+8,offset+8+length);
      if(type==='IHDR')size=[data.readUInt32BE(0),data.readUInt32BE(4),data[8],data[9]];
      if(type==='IDAT')idat.push(data);
      offset+=12+length;
    }
    return {size,rgb:[...inflateSync(Buffer.concat(idat)).subarray(1,4)]};
  };
  for(const [file,width] of [['../dist/icons/icon-512.png',512],['../dist/icons/icon-192.png',192],['../dist/icons/apple-touch-icon.png',180],['../../android-source/res/drawable/app_icon.png',192]]){
    const {size,rgb}=corner(file);
    assert.deepEqual(size,[width,width,8,2],file);
    [0x45,0x76,0xad].forEach((channel,i)=>assert.ok(Math.abs(rgb[i]-channel)<=3,file+' '+rgb));
  }
  assert.deepEqual(readFileSync(new URL('../../android-source/res/drawable/app_icon.png',import.meta.url)),readFileSync(new URL('../dist/icons/icon-192.png',import.meta.url)));
});
