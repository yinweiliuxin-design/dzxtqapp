// V29.14: everything stays readable in the dark theme (text, staff lines, drawings, hovered buttons, first paint).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const read=file=>readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');
const edition=file=>readFileSync(new URL('../editions/cn/'+file,import.meta.url),'utf8');
const theme=read('theme-apple.css');
const luminance=hex=>{const long=hex.length<6?[...hex.slice(0,3)].map(c=>c+c).join(''):hex.slice(0,6),[r,g,b]=long.match(/../g).map(v=>parseInt(v,16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b;};
const ratio=(a,b)=>{const [x,y]=[luminance(a),luminance(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
const between=(from,to)=>theme.slice(theme.indexOf(from),theme.indexOf(to,theme.indexOf(from)+1));
const themes={light:between(':root {',':root[data-theme=dark] {'),dark:between(':root[data-theme=dark] {','@media (prefers-contrast:more)')};
const contrast=between('@media (prefers-contrast:more)',':root:lang(ja)'),darkAt=contrast.indexOf(':root[data-theme=dark]');
const strong={light:contrast.slice(0,darkAt),dark:contrast.slice(darkAt)};
const token=(block,name)=>new RegExp('--'+name+':#([0-9a-f]{6})').exec(block)[1];

// Every rule of the app's stylesheets in load order, one entry per selector.
const pages=['index.html','client.html'];
const sheets=[...read('index.html').matchAll(/<link rel="stylesheet" href="([^"?]+)/g)].map(m=>m[1]);
const parse=(css,file)=>[...css.replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(m=>m[1].split(/,(?![^(]*\))/).map(selector=>({file,selector:selector.trim(),body:m[2]})));
const rules=[...sheets.flatMap(file=>parse(read(file),file)),...parse(edition('edition.css'),'edition.css')];
const body=(selector,file)=>rules.filter(r=>r.selector===selector&&(!file||r.file===file)).map(r=>r.body).join(';');

test('no colour made for the light theme is left behind in the dark one',()=>{
  // Same colours in both themes on purpose: white chips on a cover or the camera image, and course pictures with their own pastel background.
  const onPictures=new Set(['.song-cover .favorite','.song-card.has-artwork .song-cover>.favorite','.song-cover .favorite.active','.song-cover-cta','.recording-center .rc-expand',
    '.svcu-art','.svcu-theme-beginner .svcu-art','.svcu-theme-intermediate .svcu-art']);
  // Not on screen in the dark theme: brand colour of a sign-in provider, text behind the logo picture, styles of a retired layout.
  const unused=new Set(['.sv-account-google','#startup-layer .startup-logo','.hero-visual','.lesson-home-entry .button.primary','.lesson-home-entry .button.primary:hover']);
  const last=selector=>selector.split(/\s+|>/).at(-1),covers=(other,selector)=>new RegExp(last(selector).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\w-])').test(last(other)),dark=/^(?:html|:root)?\[data-theme=["']?dark["']?\]\s*/;
  const left=[];
  for(const [property,wrong] of [['color',l=>l<.3],['background(?:-color)?',l=>l>.6]]){
    const literal=new RegExp('(?:^|;)\\s*'+property+':\\s*#([0-9a-f]{3,8})\\b','i'),any=new RegExp('(?:^|;)\\s*'+property+':','i');
    rules.forEach((rule,i)=>{
      const value=literal.exec(rule.body);
      if(!value||!wrong(luminance(value[1]))||dark.test(rule.selector)||onPictures.has(rule.selector)||unused.has(rule.selector))return;
      const replaced=rules.some((other,j)=>any.test(other.body)&&(dark.test(other.selector)?covers(other.selector.replace(dark,''),rule.selector):j>i&&!literal.test(other.body)&&last(other.selector)===last(rule.selector)));
      if(!replaced)left.push(`${rule.file} ${rule.selector} #${value[1]}`);
    });
  }
  assert.deepEqual(left,[]);
});

test('focus rings, the coach highlight and the veil behind dialogs follow the theme',()=>{
  const literal=/(?:^|;)\s*outline(?:-color)?:[^;(]*#[0-9a-f]{3,8}/i,rings=rules.filter(r=>/:focus-visible|\.svt-highlight/.test(r.selector)&&/outline/.test(r.body));
  assert.ok(rings.length>20);
  assert.deepEqual(rings.filter(r=>literal.test(r.body)).map(r=>r.selector),['.home-feature-card .feature-cover:focus-visible'],'only the ring on a cover picture is white in both themes');
  for(const [name,block] of Object.entries(themes))for(const surface of ['bg','paper'])assert.ok(ratio(token(block,'am-focus'),token(block,surface))>=3,`${name} focus ring on ${surface}`);
  const channels=value=>value[0]==='#'?value.slice(1,7).match(/../g).map(h=>parseInt(h,16)):value.match(/[\d.]+/g).slice(0,3).map(Number);
  const veils=rules.filter(r=>r.selector.endsWith('::backdrop')).map(r=>[r.selector,/background:(#[0-9a-f]{8}|rgba\([^)]*\))/.exec(r.body)?.[1]]).filter(([,value])=>value);
  assert.ok(veils.length>=4);
  for(const [selector,value] of veils){const [red,green,blue]=channels(value);assert.ok(blue>green&&green>=red,selector+' is still green: '+value);}
  assert.ok(Math.max(...channels(Object.fromEntries(veils)[':root[data-theme=dark] dialog::backdrop']))<Math.min(...channels('#'+token(themes.dark,'bg'))),'the veil darkens the dark page');
});

test('labels on the see-through bars stay readable whatever scrolls behind them',()=>{
  for(const [name,block] of Object.entries(themes)){
    const [,base,alpha]=/--sv-glass:#([0-9a-f]{6})([0-9a-f]{2})/.exec(block),a=parseInt(alpha,16)/255;
    for(const behind of [0,255]){
      const mixed=base.match(/../g).map(h=>Math.round(parseInt(h,16)*a+behind*(1-a)).toString(16).padStart(2,'0')).join('');
      for(const label of ['muted','am-action'])assert.ok(ratio(token(block,label),mixed)>=4.5,`${name} ${label} on #${mixed}: ${ratio(token(block,label),mixed).toFixed(2)}`);
    }
  }
});

test('labels on green and the lines of the staff are visible in both themes',()=>{
  for(const [name,block] of Object.entries(themes)){
    assert.ok(ratio(token(block,'sv-on-green'),token(block,'green'))>=4.5,name+' label on a green button');
    for(const surface of ['paper','am-surface'])assert.ok(ratio(token(block,'sv-staff'),token(block,surface))>=3,`${name} staff lines on ${surface}`);
    assert.ok(ratio(token(strong[name],'sv-staff'),token(block,'paper'))>=4.5,name+' staff lines with increased contrast');
  }
  assert.match(body('.chord-pad.active','style.css'),/background:var\(--green\)[\s\S]*color:var\(--sv-on-green\)/);
  assert.match(body('.svt-coach-actions button:last-child','tutorial.css'),/background:var\(--green\);color:var\(--sv-on-green,#fff\)/);
});

test('the practice staff draws its lines and bar lines in the staff colour, one pixel wide at every size',()=>{
  const context=vm.createContext({});for(const file of ['score-model.js','score-staff.js'])vm.runInContext(read(file),context);
  const score=context.SVScoreModel.createScore('A4:1 A4:1 E5:1 E5:1 F#5:1 F#5:1 E5:2',{numerator:4,denominator:4}),svg=context.SVScoreStaff.svg(score);
  const lines=[...svg.matchAll(/<line [^>]*class="(staff-line|staff-bar)"[^>]*>/g)];
  assert.equal(lines.filter(m=>m[1]==='staff-line').length%5,0);
  assert.ok(lines.filter(m=>m[1]==='staff-line').length>=5);assert.ok(lines.some(m=>m[1]==='staff-bar'));
  for(const [line] of lines)assert.doesNotMatch(line,/opacity|stroke=/,line);
  assert.match(body('.score-svg line','style.css'),/stroke:var\(--sv-staff\)/);
  assert.match(body('.score-svg :is(.staff-line,.staff-bar)','style.css'),/vector-effect:non-scaling-stroke/);
});

// V29.16: the note-by-note result. Triangles, ticks and crosses stand on the paper; labels stand on their own tint; the panel itself is the page colour.
test('every verdict colour can be read on the staff, on its label and in both themes',()=>{
  const css=read('style.css'),pairs=[...css.matchAll(/\.is-(ok|low,\.is-high|other|unclear) \{\n  --verdict:var\(--([\w-]+)\);\n  --verdict-soft:var\(--([\w-]+)\)\n\}/g)].map(m=>[m[2],m[3]]);
  assert.equal(pairs.length,4);
  for(const [name,block] of Object.entries(themes))for(const [ink,tint] of pairs)for(const on of [tint,'paper'])assert.ok(ratio(token(block,ink),token(block,on))>=4.5,`${name} ${ink} on ${on}: ${ratio(token(block,ink),token(block,on)).toFixed(2)}`);
});

test('the lesson staff follows the theme and keeps its lines on the highlighted note',()=>{
  const load=file=>{const module={exports:{}};vm.runInNewContext(read(file),{module,URL,Date});return module.exports;};
  const lesson=load('lesson-data.js').lessons[4],html=load('lesson-client.js').scoreMarkup(lesson,0,'zh',4);
  const notes=html.split('data-lesson-note=').slice(1);
  assert.equal(notes.length,4);
  for(const note of notes){
    const own=/class="sl-note-hit"\/><path d="([^"]+)" class="sl-staff-lines"/.exec(note);
    assert.ok(own,'staff lines are drawn over the highlight');
    assert.equal(own[1].match(/M/g).length,5);
  }
  assert.match(html,/<g class="sl-staff-lines">/);
  assert.match(body('.sl-staff-lines'),/stroke:var\(--sv-staff,/);
  assert.match(body('.sl-clef'),/fill:currentColor/);
  assert.match(body('.sl-score'),/color:var\(--sl-ink\)/);
  assert.match(body('.sl-score [aria-current=true] .sl-note-hit'),/fill:var\(--am-soft,/);
});

test('lesson feedback is green only when the note is in tune',()=>{
  const state=names=>body(`.sl-workspace .sl-feedback:is(${names.map(n=>`[data-status=${n}]`).join(',')})`,'apple-music-theme.css');
  assert.match(state(['in-tune','matched']),/color:var\(--sv-signal-ink\); background:var\(--sv-signal-soft\)/);
  assert.match(state(['low','high']),/color:var\(--sv-off-ink\); background:var\(--sv-off-soft\)/);
  assert.match(body('[data-theme=dark] .sl-workspace .sl-feedback','apple-music-theme.css'),/color:var\(--muted\)/);
});

test('buttons keep their label when pointed at, and green stays a signal',()=>{
  // style.css paints every hovered button in the page colour, which is stronger than a rule with a single class.
  assert.match(body('.button:hover','style.css'),/background:var\(--bg\)/);
  const hover=body(':is(.lj-primary,.svt-primary,.sv-account-guest,.svip-primary):hover:enabled','theme-apple.css');
  assert.match(hover,/background:var\(--am-solid-hover\)/);
  assert.match(body('.svip-primary:hover:disabled','theme-apple.css'),/background:var\(--am-solid\)/);
  assert.match(body('.button.primary:hover:enabled','interface-v27.css'),/background:var\(--am-solid-hover\);[^}]*color:#fff/);
  for(const [name,block] of Object.entries(themes))assert.ok(ratio('ffffff',token(block,'am-solid-hover'))>=4.5,name);
  // On a phone the button that was tapped last stays in its hover state: the theme button used to keep a green square.
  assert.deepEqual(rules.filter(r=>/:hover/.test(r.selector)&&/(?:^|[;:\s])var\(--green/.test(r.body)).map(r=>r.selector),[]);
  for(const [selector,file] of [['.icon-button:hover','style.css'],['.song-title:hover','style.css'],['.svc-button:hover','community.css'],['.sl-workspace .sl-course:hover','lesson-client.css']])assert.match(body(selector,file),/var\(--(?:am-soft|am-action|line-strong)/,selector);
});

test('drawings: scale diagram, string letters, bow and captions follow the theme',()=>{
  const scale=read('performance.js');
  assert.match(scale,/<text x="10" y="\$\{35\+i\*35\}" fill="currentColor">/);
  assert.match(scale,/text-anchor="middle" fill="var\(--paper,#fff\)" font-size="12">\$\{f\}/);
  assert.match(body('.sva-teaching .st-caption'),/fill:var\(--muted,/);
  assert.match(theme,/:root\[data-theme=dark\] :is\(\.sva-bow-frog,\.sva-bow-tip\) \{ stroke:#93a4b5; \}/);
  // Lesson pictures leave a strip for the caption, and the bow close-up shows the whole body.
  assert.match(body('.sl-scene-pane'),/height:calc\(100% - 28px\)/);
  const [,height,cy,ry]=/viewBox="0 0 480 (\d+)" class="sva-bow-detail"[^>]*><ellipse cx="240" cy="(\d+)" rx="91" ry="(\d+)"/.exec(read('violin-art.js').replace(/'\+\([^)]*\)\+'/g,'x')).map(Number);
  assert.ok(cy+ry<height);
  assert.match(body('[data-theme=dark] .svt-brand .brand-wordmark img','tutorial.css'),/filter:invert\(1\)/);
});

test('the saved theme is applied before the first paint, so dark does not open with a white screen',()=>{
  const start=(stored,blocked)=>{
    const root={dataset:{}},bar={content:'#f4f7fb',setAttribute(name,value){this[name]=value;}};
    vm.runInNewContext(read('theme-boot.js'),{document:{documentElement:root,querySelector:s=>s==='meta[name="theme-color"]'?bar:null},localStorage:{getItem(key){assert.equal(key,'sv12-prefs');if(blocked)throw Error('denied');return stored;}}});
    return [root.dataset.theme,bar.content];
  };
  assert.deepEqual(start('{"theme":"dark"}'),['dark','#'+token(themes.dark,'bg')]);
  for(const stored of ['{"theme":"light"}','{}',null,'null','{broken'])assert.deepEqual(start(stored),[undefined,'#f4f7fb'],String(stored));
  assert.deepEqual(start('{"theme":"dark"}',true),[undefined,'#f4f7fb']);
  for(const page of pages){
    const html=read(page),at=html.indexOf('<script src="theme-boot.js?');
    assert.ok(at>html.indexOf('<meta name="theme-color"')&&at<html.indexOf('<link rel="stylesheet"'),page);
  }
  assert.match(read('sw.js'),/"theme-boot\.js"/);
  // Switching later moves the browser's own bar along.
  const client=read('client.js');
  assert.match(client,/dataset\.theme=prefs\.theme==='dark'\?'dark':'light';syncBrowserBar\(\);/);
  assert.match(client,/function syncBrowserBar\(\)\{[^\n]*getPropertyValue\('--bg'\)/);
});

test('mainland edition: the account deletion warning and the sign-in hints are readable in the dark',()=>{
  const warning=body('.sve-account-warning','edition.css');
  assert.match(warning,/background:var\(--red-soft,[^)]*\);color:var\(--ink,/);
  assert.ok(ratio(token(themes.dark,'ink'),token(themes.dark,'red-soft'))>=4.5);
  assert.match(edition('login.css'),/input::placeholder\{color:var\(--muted\);opacity:1\}/);
});
