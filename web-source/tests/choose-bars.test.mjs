// V29.20: bars are chosen on the score itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=file=>fs.readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');
const box={};box.globalThis=box;box.window=box;vm.createContext(box);for(const file of ['seed.js','score-model.js','score-staff.js','note-review.js'])vm.runInContext(read(file),box);
const {SVScoreModel:model,SVScoreStaff:staff,SVNoteReview:review}=box;
const scoreOf=(melody,numerator=4)=>model.createScore(melody,{numerator,denominator:4}),bars={label:n=>`第 ${n} 小节`};
const eight=scoreOf(Array.from({length:8},()=>'A4:1 B4:1 C5:1 D5:1').join(' '));
const attrs=tag=>Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(m=>[m[1],m[2]])),all=(svg,name)=>(svg.match(new RegExp(`<rect class="${name}"[^>]*>`,'g'))||[]).map(attrs);

test('every bar of every tune can be tapped once, in order, and the bars of a row never overlap',()=>{
  for(const song of box.SV_SEED.songs){
    const [numerator,denominator]=song.practice.meter.split('/').map(Number),score=model.createScore(song,{numerator,denominator,pickup:song.practice.pickup}),count=Math.ceil(score.totalTicks/score.ticksPerBar);
    for(const marks of [null,{0:'ok'}]){
      const picks=all(staff.svg(score,{bars,marks}),'bar-pick');assert.deepEqual(picks.map(p=>Number(p['data-bar'])),Array.from({length:count},(_,i)=>i+1),song.id);
      picks.forEach((p,i)=>{const next=picks[i+1],end=Number(p.x)+Number(p.width);assert.ok(Number(p.width)>=36&&Number(p.height)>=38,`${song.id} ${p.height}`);if(next&&Number(next.x)>Number(p.x))assert.ok(end<=Number(next.x)+.11,`${song.id}: ${p['data-bar']}`);});
    }
  }
});
test('the chosen bars stand on one ground per row, with a bold number; the rest is faded',()=>{
  const svg=staff.svg(eight,{bars,from:3,to:6}),grounds=all(svg,'bar-ground');assert.equal(grounds.length,2,'bars 3–4 and 5–6 are in two rows');
  assert.deepEqual([...svg.matchAll(/class="bar-label is-chosen"[^>]*>(\d+)</g)].map(m=>m[1]),['3','4','5','6']);assert.deepEqual(all(svg,'bar-pick').map(p=>p['aria-pressed']),['false','false','true','true','true','true','false','false']);
  assert.deepEqual([...svg.matchAll(/data-note="(\d+)"( opacity)?/g)].filter(m=>!m[2]).map(m=>Number(m[1])),Array.from({length:16},(_,i)=>i+8));
  const picks=all(svg,'bar-pick'),near=(a,b)=>assert.ok(Math.abs(a-b)<.2,`${a} ≠ ${b}`);near(Number(grounds[0].x),Number(picks[2].x));near(Number(grounds[0].width),Number(picks[2].width)+Number(picks[3].width));
  for(const whole of [{},{from:1,to:0},{from:1,to:8}])assert.equal(all(staff.svg(eight,{bars,...whole}),'bar-ground').length,0,'the whole tune needs no ground');
  assert.ok(svg.indexOf('bar-ground')<svg.indexOf('staff-line'),'behind the notes');assert.ok(svg.lastIndexOf('bar-pick')>svg.lastIndexOf('staff-bar'),'in front of them');
});
test('with a result on the staff only the numbers choose bars, so a tap on a note still opens its advice',()=>{
  const plainPicks=all(staff.svg(eight,{bars}),'bar-pick'),picks=all(staff.svg(eight,{bars,marks:{0:'low'}}),'bar-pick');
  assert.ok(plainPicks.every(p=>Number(p.y)+Number(p.height)>48),'the whole bar');assert.ok(picks.every(p=>Number(p.y)+Number(p.height)<=0&&Number(p.width)<=72),'only above the lines');
});
test('for a screen reader the score is a group of named buttons with one tab stop; without choosing it stays a picture',()=>{
  const svg=staff.svg(eight,{bars,from:3,to:3,label:'乐谱'}),picks=all(svg,'bar-pick');assert.match(svg,/role="group" aria-label="乐谱"/);assert.ok(picks.every(p=>p.role==='button'));assert.equal(picks[2]['aria-label'],'第 3 小节');
  assert.equal(svg.match(/<g aria-hidden="true">/g).length,svg.match(/<g transform="translate\(0 /g).length,'the drawing of each row is left out');assert.deepEqual(picks.filter(p=>p.tabindex==='0').map(p=>p['data-bar']),['3']);const picture=staff.svg(eight,{label:'乐谱'});assert.match(picture,/role="img"/);assert.equal(all(picture,'bar-pick').length,0);
});
test('a passage has one name everywhere, and its numbers are large enough to read and tap',()=>{
  const name=(a,b,lang,title)=>review.passage(a,b,lang,{title});
  assert.deepEqual(['zh','en','ja','de'].map(l=>name(2,2,l)),['第 2 小节','bar 2','2小節目','Takt 2']);assert.deepEqual(['zh','en','ja','de'].map(l=>name(2,5,l,true)),['第 2–5 小节','Bars 2–5','2〜5小節目','Takte 2–5']);
  const css=read('style.css'),client=read('client.js');assert.match(css,/\.score-svg \.bar-label \{\s*font-size:18px;/);assert.match(css,/\.bar-pick:focus-visible \{\s*stroke:var\(--am-focus\);/);assert.match(css,/\.score-range \.log-hint \{\s*min-height:44px;/);
  assert.match(client,/class="button secondary log-hint" data-action="choose-all"/);assert.match(client,/bars:\{label:n=>E\(SVNoteReview\.passage\(n,n,prefs\.lang,\{title:true\}\)\)\}/);assert.doesNotMatch(client,/谱面与播放共用时间刻度/);
});
