// V29.12: the practice staff prints real note values (dots, sixteenths, rests, ties, triplets). Drawing lives in dist/score-staff.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const read=file=>readFileSync(fileURLToPath(new URL('../'+file,import.meta.url)),'utf8');
const box={window:{}};vm.runInNewContext(read('dist/seed.js'),box);
const songs=JSON.parse(JSON.stringify(box.window.SV_SEED.songs)),song=id=>songs.find(s=>s.id===id);
const context=vm.createContext({});for(const file of ['dist/score-model.js','dist/score-staff.js'])vm.runInContext(read(file),context);
const model=context.SVScoreModel,staff=context.SVScoreStaff;
const scoreOf=(tune,meter='4/4',pickup=0)=>{const [numerator,denominator]=meter.split('/').map(Number);return model.createScore(tune,{numerator,denominator,pickup});};
const tuneScore=s=>scoreOf(s,s.practice.meter,s.practice.pickup);
const count=(svg,name)=>svg.split(`class="${name}"`).length-1;
// C5/8. = dotted eighth, ~ = tied to the next symbol, t = triplet, (D5) = small ornament note, | = bar line.
const written=(tune,meter,pickup)=>staff.notate(scoreOf(tune,meter,pickup)).map((s,i,all)=>(i&&s.bar!==all[i-1].bar?'| ':'')+s.graces.map(g=>`(${g.pitch})`).join('')+`${s.pitch}/${2**s.value}${'.'.repeat(s.dots)}${s.triplet?'t':''}${s.tieOut?'~':''}`).join(' ');
const signs=svg=>[...svg.matchAll(/>([♯♭♮])</g)].map(m=>m[1]).join('');

test('each length has its own symbol, dots included',()=>{
  const values={4:'1',3.5:'2..',3:'2.',2:'2',1.75:'4..',1.5:'4.',1:'4',.75:'8.',.5:'8',.375:'16.',.25:'16',.125:'32',.0625:'64'};
  for(const [beats,value] of Object.entries(values))assert.equal(written('C5:'+beats),'C5/'+value,beats+' beats');
  assert.equal(written('D5:1.5 C5:0.5 B4:0.75 A4:0.25 G4:1'),'D5/4. C5/8 B4/8. A4/16 G4/4');
});

test('dots, flags and beams are really drawn, so a sixteenth no longer looks like an eighth',()=>{
  const draw=(tune,meter)=>staff.svg(scoreOf(tune,meter));
  assert.equal(count(draw('C5:3.5 R:0.5 C5:1.5 R:2.5'),'staff-dot'),3,'two dots, then one');
  assert.equal(count(draw('C5:0.5 R:0.5'),'staff-flag'),1);assert.equal(count(draw('C5:0.25 R:0.75'),'staff-flag'),2);
  const eighths=draw('C5:0.5 C5:0.5'),sixteenths=draw('C5:0.25 C5:0.25 C5:0.25 C5:0.25'),dotted=draw('C5:0.75 C5:0.25');
  assert.equal(count(eighths,'staff-beam'),1);assert.equal(count(sixteenths,'staff-beam'),2);assert.equal(count(dotted,'staff-beam'),2);assert.equal(count(dotted,'staff-dot'),1);
  for(const svg of [eighths,sixteenths,dotted])assert.equal(count(svg,'staff-flag'),0,'beamed notes have no flags');
  // Beams stay inside one beat and stop at a rest: 2+2 eighths in 4/4, 3+3 in 6/8.
  const groups=(tune,meter)=>{const n={};for(const s of staff.notate(scoreOf(tune,meter)))if(s.beam)n[s.beam]=(n[s.beam]||0)+1;return Object.values(n).join('+');};
  assert.equal(groups('C5:0.5 C5:0.5 C5:0.5 C5:0.5'),'2+2');assert.equal(groups(Array(6).fill('C5:0.5').join(' '),'6/8'),'3+3');assert.equal(groups('C5:0.25 R:0.25 C5:0.25 C5:0.25'),'1+2');
});

test('rests have their own shapes and fill the bar',()=>{
  assert.equal(written('C5:1 R:0.75 C5:0.25 R:0.5 C5:0.5 R:1'),'C5/4 R/8. C5/16 R/8 C5/8 R/4');
  assert.equal(written('R:3 C5:3','3/4'),'R/1 | C5/2.','an empty bar has a whole-bar rest in every meter');
  assert.equal(written('C5:1 R:3'),'C5/4 R/4 R/2');assert.equal(written('R:1.5 C5:1.5','6/8'),'R/4. C5/4.');
  const shapes=[4,2,1,.5,.25].map(beats=>staff.svg(scoreOf(`C5:4 R:${beats}`)).match(/data-note="1">(.*?)<\/g>/)[1]);
  assert.equal(new Set(shapes).size,5);for(const shape of shapes){assert.match(shape,/staff-rest/);assert.doesNotMatch(shape,/<text/,'no font glyph that a phone may lack');}
});

test('a sound that crosses a bar line or has no single value is written as tied notes that light up together',()=>{
  assert.equal(written('C5:3 D5:2 E5:3'),'C5/2. D5/4~ | D5/4 E5/2.');assert.equal(written('C5:2.5 D5:1.5'),'C5/2~ C5/8 D5/4.');
  assert.equal(written('C5:0.5 D5:1 E5:0.5 F5:2'),'C5/8 D5/4 E5/8 F5/2','a plain syncopation needs no tie');
  assert.equal(written('C5:0.75 D5:0.5 E5:0.75'),'C5/8. D5/16~ D5/16 E5/8.','the beat stays visible');
  const svg=staff.svg(scoreOf('C5:3 D5:2 E5:3'));assert.equal(count(svg,'staff-tie'),1);assert.equal(svg.split('data-note="1"').length-1,2);
  // Across a line break the tie is drawn in two halves.
  assert.equal(count(staff.svg(scoreOf('C5:15 D5:2 E5:3')),'staff-tie'),5);
});

test('triplets carry a 3, and their notes take exactly the time they sound',()=>{
  assert.equal(written('C5:0.33333 D5:0.33333 E5:0.33334 C5:1'),'C5/8t D5/8t E5/8t C5/4');
  assert.equal(written('C5:0.66667 D5:0.33333'),'C5/4t D5/8t');assert.equal(written('C5:0.16667 '.repeat(6).trim()),Array(6).fill('C5/16t').join(' '));
  assert.equal(count(staff.svg(scoreOf('C5:0.33333 D5:0.33333 E5:0.33334 F5:0.66667 G5:0.33333')),'staff-triplet'),2);
});

test('very short notes are small ornaments; a tune of nothing else still shows a main note',()=>{
  assert.equal(written('D5:0.9375 E5:0.03125 D5:0.03125 C5:1'),'D5/4 (E5)(D5)C5/4');assert.equal(written('D5:0.02'),'D5/64');assert.equal(written('D5:0.01 E5:0.01'),'(D5)E5/64');
  assert.equal(count(staff.svg(scoreOf('D5:0.96875 E5:0.03125')),'staff-note staff-small'),1,'an ornament after the last note is kept');
});

test('sharps and flats hold for the bar, so a later plain note gets a natural sign',()=>{
  const draw=(tune,options)=>signs(staff.svg(scoreOf(tune),options));
  assert.equal(draw('F#5:1 F5:1 F5:2 F5:4'),'♯♮');assert.equal(draw('F#5:2 F5:2 F#5:4'),'♯♮♯');assert.equal(draw('F#5:1 F4:3'),'♯','another octave is another line');
  assert.equal(draw('A4:3 Bb4:2 B4:3'),'♭♮','a tied note repeats no sign, but the note after it is still marked');
  assert.equal(draw('C5:4',{pitch:name=>model.transposeName(name,1)}),'♯','transposing redraws the signs');
});

const drawn=s=>s.whole?null:4*960/2**s.value*(2-2**-s.dots)*(s.triplet?2/3:1);
test('all 68 tunes: every sound is printed at its exact length, bars are full and nothing overlaps',()=>{
  assert.equal(songs.length,68);
  for(const s of songs){
    const score=tuneScore(s),list=[...staff.notate(score)],length={},last=Math.ceil(score.totalTicks/score.ticksPerBar);
    list.forEach((x,i)=>{
      const ticks=drawn(x)??score.ticksPerBar,before=list[i-1];length[x.source]=(length[x.source]||0)+ticks;assert.ok(Math.abs(ticks-x.ticks)<.01,`${s.id} bar ${x.bar} ${x.pitch}`);
      if(before?.bar===x.bar)assert.equal(x.start,before.start+before.ticks,`${s.id} bar ${x.bar} has no gap`);else if(before)assert.equal(before.start+before.ticks,score.ticksPerBar,`${s.id} bar ${before.bar} is full`);
      if(x.beam&&before?.beam===x.beam)assert.equal(before.bar,x.bar);
    });
    assert.equal(list.at(-1).bar,last,s.id);
    const small=new Set(list.flatMap(x=>[...x.graces,...(x.after||[])].map(n=>n.sourceIndex)));
    for(const n of score.events)assert.ok(small.has(n.sourceIndex)||length[n.sourceIndex]>0,`${s.id} prints note ${n.sourceIndex}`);
    if(!small.size)for(const n of score.events)assert.ok(Math.abs(length[n.sourceIndex]-n.durationTicks)<.01,`${s.id} note ${n.sourceIndex} ${n.pitch}:${n.beats}`);
    for(const row of staff.layout(score)){
      const flat=[...row].flatMap(b=>[...b.symbols]);assert.ok(row.at(-1).x+row.at(-1).width<=875.01,s.id+' fits the page');
      flat.forEach((x,i)=>{const p=flat[i-1];if(p?.bar===x.bar)assert.ok(x.x-x.left>=p.x+p.right-.01,`${s.id} bar ${x.bar}: ${p.pitch} and ${x.pitch} overlap`);});
    }
    const svg=staff.svg(score);assert.doesNotMatch(svg,/NaN|undefined|Infinity/,s.id);assert.equal(new Set([...svg.matchAll(/data-note="(\d+)"/g)].map(m=>m[1])).size,score.events.length,s.id);
  }
  assert.match(written(song('S020'),'4/4',1),/^C4\/4 \| F4\/4\. F4\/8 F4\/4 A4\/4 \| G4\/4\. F4\/8 G4\/4 A4\/4 /,'Auld Lang Syne shows its dotted notes');
  assert.match(written(song('S012'),'2/4'),/^A4\/8 R\/16 A4\/16 A4\/16 C5\/16 B4\/16 A4\/16 \| /,'Caprice 24 shows its sixteenths');
});

test('four excerpts now have their bar lines where the source scores have them',()=>{
  const bars=id=>written(song(id),song(id).practice.meter,song(id).practice.pickup).split(' | ');
  assert.equal(bars('S039').length,8);assert.equal(bars('S039')[0],'Bb4/4. A4/16 Bb4/16 D5/4.. C5/16');assert.equal(bars('S039')[3],'D5/4 C#5/8. A4/16 C5/8. Bb4/16 A4/16t C5/16t D5/16t Eb5/16t C5/16t A4/16t');
  assert.deepEqual([song('S044').practice.meter,song('S044').practice.pickup,bars('S044')[0]],['4/4',1,'Eb5/8 Eb5/8']);
  assert.deepEqual(bars('S052').slice(0,3),['R/4 R/4 G4/8 G4/8','Bb4/4. G4/8 G4/4','Bb4/4 R/4 G4/8 Bb4/8']);assert.equal(tuneScore(song('S052')).totalTicks,8*3*960);
  assert.deepEqual([song('S058').practice.meter,song('S058').practice.pickup,bars('S058')[0]],['2/2',2,'A4/4 A4/4']);
});

test('homemade tunes with any lengths and meters lose no note and never break the drawing',()=>{
  let seed=29.12;const next=()=>(seed=(seed*16807+11)%2147483647)/2147483647,pick=list=>list[Math.floor(next()*list.length)];
  const lengths=[4,3,2,1.5,1,.75,.5,.25,.125,.33333,.66667,.2,.37,.9,.07,.03,.001,5.3,64],names=['G3','C4','F#4','Bb4','C5','F5','A5','C7','R'];
  for(let i=0;i<400;i++){
    const meter=pick(['4/4','3/4','2/4','6/8','2/2','9/8','12/8','5/4','7/8','3/8','1/4','12/2','1/16']),tune=Array.from({length:1+Math.floor(next()*16)},()=>pick(names)+':'+pick(lengths)).join(' '),pickup=next()<.3?+(next()*2).toFixed(2):0;
    const score=scoreOf(tune,meter,pickup),svg=staff.svg(score),label=`${meter} ${pickup} ${tune}`;
    assert.doesNotMatch(svg,/NaN|undefined|Infinity/,label);const shown=new Set([...svg.matchAll(/data-note="(\d+)"/g)].map(m=>Number(m[1])));
    for(const n of score.events)if(n.pitch!=='R')assert.ok(shown.has(n.sourceIndex),`note ${n.sourceIndex} of ${label}`);
    for(const s of staff.notate(score))assert.ok(s.start>=0&&s.ticks>0&&s.start+s.ticks<=score.ticksPerBar,label);
  }
});

test('A–B practice fades the other bars, and both pages load and cache the staff offline',()=>{
  const svg=staff.svg(scoreOf('C5:4 D5:4 E5:4'),{from:2,to:2,label:'三小节'});
  assert.deepEqual([...svg.matchAll(/data-note="(\d)"( opacity)?/g)].map(m=>Boolean(m[2])),[true,false,true]);assert.match(svg,/^<svg class="score-svg" viewBox="0 0 920 \d+(\.\d+)?" role="img" aria-label="三小节">/);
  for(const page of ['dist/index.html','dist/client.html']){const html=read(page);assert.ok(html.indexOf('score-staff.js')>html.indexOf('score-model.js')&&html.indexOf('score-staff.js')<html.indexOf('client.js?'),page);}
  assert.match(read('dist/sw.js'),/['"][^'"]*score-staff\.js/);assert.match(read('dist/client.js'),/SVScoreStaff\.svg\(score/);
});

test('the note cards under the staff spell a note as the staff does',()=>{
  const client=read('dist/client.js'),rule=client.match(/const shownPitch=.*?;\n/)[0],card=client.match(/class="note-card".*?<strong>\$\{E\((.*?)\)\}<\/strong>/)[1];
  assert.match(client,/SVScoreStaff\.svg\(score,\{pitch:shownPitch,/,'both use one rule');
  const shown=(pitch,semitone)=>vm.runInNewContext(`${rule}${card}`,{prefs:{semitone},SVScoreModel:model,n:{pitch}});
  assert.deepEqual(['Bb4','F#5','C5','R'].map(p=>shown(p,0)),['B♭4','F♯5','C5','R']);assert.deepEqual(['Bb4','C5'].map(p=>shown(p,1)),['B4','C♯5']);
});
