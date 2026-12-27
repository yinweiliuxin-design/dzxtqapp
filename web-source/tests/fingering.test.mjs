// V29.26: which string and which finger, for every note in first position: on the staff, in the advice and for a screen reader.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=file=>fs.readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');
const box={};box.globalThis=box;box.window=box;vm.createContext(box);for(const file of ['seed.js','score-model.js','score-staff.js','note-review.js','fingering.js'])vm.runInContext(read(file),box);
const {SVScoreModel:model,SVScoreStaff:staff,SVFingering:fingering,SVNoteReview:review}=box,songs=box.SV_SEED.songs,LANGS=['zh','en','ja','de'];
const plain=value=>JSON.parse(JSON.stringify(value)),code=place=>place?place.string+place.finger:null;
const tuneScore=song=>{const [numerator,denominator]=song.practice.meter.split('/').map(Number);return model.createScore(song,{numerator,denominator,pickup:song.practice.pickup});};
const played=song=>tuneScore(song).events.filter(n=>n.pitch!=='R'),OPEN={E:76,A:69,D:62,G:55};
const at=(names,semitone=0)=>{const list=names.split(' '),find=fingering.finder(list,semitone);return list.map(name=>code(find(name))).join(' ');};

test('string and finger of the notes a beginner meets, with the open string wherever there is one',()=>{
  assert.equal(at('G3 A3 B3 C4 D4 E4 F4 F#4 G4 A4 B4 C5 C#5 D5 E5 F5 F#5 G5 G#5 A5 B5'),'G0 G1 G2 G3 D0 D1 D2 D2 D3 A0 A1 A2 A2 A3 E0 E1 E1 E2 E2 E3 E4');
});
test('the letter decides where the pitch alone leaves two fingers',()=>{
  assert.equal(at('C#5 Db5 D#5 Eb5 G#4 Ab4 C#4 Db4 A#5 Bb5'),'A2 A3 A3 A4 D3 D4 G3 G4 E3 E4');
  assert.equal(at('E#4 F4 E#5 D#4 A#4 G#3 Gb5 Cb5'),'D1 D2 E1 D1 A1 G1 E2 A2','a sharp above an open string is a low first finger; E♯ after F♯ stays with the first');
});
test('nothing is said of notes first position does not reach, or of a rest',()=>{
  assert.equal(at('F#3 C6 G3 B5'),[null,null,'G0','E4'].join(' ').replace(/null/g,''));const find=fingering.finder(['R','A4','C7']);assert.equal(find('R'),null);assert.equal(find('C7'),null);assert.equal(find('B4'),null,'only the notes of the tune are known');
  assert.equal(fingering.finder([])('A4'),null);
});
/* The fifty notes of the tunes that lie six semitones above an open string, where a high third and a low fourth finger are both possible. They were decided one by one
   from the notes around them; a tune that is respelled one day has to be looked at again. */
const HIGH_THIRD={S008:['D#5'],S010:['D#5','D#5'],S012:['G#4','D#5'],S019:['G#4'],S036:['D#5'],S041:['C#4','C#4','C#4'],S042:['C#4','C#4'],S050:['G#4','G#4'],S058:['G#4'],S059:['G#4','G#4','G#4','G#4','G#4','D#5'],S063:['C#4']};
const LOW_FOURTH={S012:['Bb5'],S039:['Eb5','Eb5'],S040:['Eb5','Eb5','Eb5'],S043:['Ab4','Ab4','Ab4','Ab4','Ab4','Eb5','Ab4','Ab4','Ab4'],S044:['Ab4','Eb5'],S045:['Eb5','Ab4','Eb5','Eb5'],S048:['Eb5','Eb5'],S049:['Eb5'],S052:['Eb5','Ab4','Ab4','Ab4']};
test('all 1718 notes of the 68 tunes have a place, and the fifty open questions are answered as decided',()=>{
  let count=0;const third={},fourth={};
  for(const song of songs){
    const notes=played(song),find=fingering.finder(notes.map(n=>n.pitch));count+=notes.length;
    for(const {pitch} of notes){
      const place=find(pitch),step=model.midi(pitch)-OPEN[place.string];assert.ok(step>=0&&step<=7,song.id+' '+pitch);assert.equal(place.finger===0,step===0);
      assert.equal(place.string,['E','A','D','G'].find(s=>model.midi(pitch)>=OPEN[s]),'the highest string that has the note');
      if(step===6){const list=place.finger===3?third:fourth;(list[song.id]??=[]).push(pitch);}else assert.ok({1:[1],2:[1],3:[1,2],4:[2,3],5:[3],7:[4]}[step]?.includes(place.finger)??step===0,`${song.id} ${pitch} ${place.finger}`);
    }
  }
  assert.equal(count,1718);assert.deepEqual(third,HIGH_THIRD);assert.deepEqual(fourth,LOW_FOURTH);assert.equal([...Object.values(third),...Object.values(fourth)].flat().length,50);
});
test('a tune that is moved gets the fingers of its new key',()=>{
  const twinkle='A4 E5 F#5 D5 C#5 B4';assert.equal(at(twinkle),'A0 E0 E1 A3 A2 A1');
  assert.equal(at(twinkle,-1),'D4 A4 E1 A3 A2 A1','in A♭: E♭5 is a low fourth and D♭5 a low third, although the staff writes D♯5 and C♯5');
  assert.equal(at(twinkle,-2),'D3 A3 E0 A2 A1 A0');assert.equal(at(twinkle,1),'A1 E1 E2 A4 A3 A2','B♭');assert.equal(at(twinkle,2),'A1 E1 E2 E0 A3 A2');
  for(const song of songs)for(let semitone=-12;semitone<=12;semitone++){
    const notes=played(song),find=fingering.finder(notes.map(n=>n.pitch),semitone);
    for(const {pitch} of notes){const midi=model.midi(pitch)+semitone,place=find(pitch);if(midi<55||midi>83){assert.equal(place,null);continue;}const step=midi-OPEN[place.string];assert.ok({0:[0],1:[1],2:[1,2],3:[1,2],4:[2,3],5:[2,3],6:[3,4],7:[4]}[step].includes(place.finger),`${song.id} ${semitone} ${pitch}: ${step} ${place.finger}`);}
  }
});

/* ---- On the staff ---- */
const view=(score,mode='all',lang='zh',semitone=0)=>fingering.view(fingering.finder(score.events.map(n=>n.pitch),semitone),mode,lang);
const draw=(score,mode,more={})=>staff.svg(score,{fingers:view(score,mode),...more});
const digits=svg=>[...svg.matchAll(/<text class="staff-finger" x="([\d.]+)" y="(-?[\d.]+)"[^>]*?( opacity=".28")?>(\d)</g)].map(m=>({x:+m[1],y:+m[2],faded:Boolean(m[3]),finger:+m[4]}));
const strings=svg=>[...svg.matchAll(/<g class="staff-string"( opacity=".28")?><path d="M([\d.]+) ([\d.]+)H([\d.]+)"\/><text x="([\d.]+)" y="([\d.]+)">([^<]+)</g)].map(m=>({faded:Boolean(m[1]),from:+m[2],y:+m[3],to:+m[4],x:+m[5],text:+m[6],name:m[7]}));
const TWINKLE=songs[0];

test('every note, only where the string changes, or nothing',()=>{
  const score=tuneScore(TWINKLE),all=draw(score,'all'),change=draw(score,'change'),none=draw(score,'none');
  assert.deepEqual(digits(all).map(d=>d.finger),[0,0,0,0,1,1,0,3,3,2,2,1,1,0]);assert.deepEqual(digits(change).map(d=>d.finger),[0,0,3]);
  for(const svg of [all,change])assert.deepEqual(strings(svg).map(s=>s.name),['A 弦','E 弦','A 弦']);
  assert.equal(none,staff.svg(score),'the staff without fingers is what it was before');assert.equal(view(score,'none'),null);
});
test('a tied note gets one finger, a rest none, and neither breaks the line of the string',()=>{
  const score=model.createScore('B4:3 C5:2 R:1 D5:2',{numerator:4,denominator:4}),svg=draw(score,'all');assert.deepEqual(digits(svg).map(d=>d.finger),[1,2,3]);assert.deepEqual(strings(svg).map(s=>s.name),['A 弦']);
});
test('a chosen passage starts afresh: its first note is marked even when the string stays the same',()=>{
  const score=model.createScore('B4:4 C5:4 D5:4 B4:4',{numerator:4,denominator:4}),whole=draw(score,'change'),part=draw(score,'change',{from:2,to:3});
  assert.deepEqual(digits(whole).map(d=>d.finger),[1]);assert.deepEqual(digits(part).filter(d=>!d.faded).map(d=>d.finger),[2]);assert.deepEqual(strings(part).map(s=>[s.name,s.faded]),[['A 弦',true],['A 弦',false],['A 弦',true]]);
});
test('a note out of reach has no finger and ends the line; the next one is marked again',()=>{
  const score=model.createScore('B5:1 C6:1 B5:1 A5:1',{numerator:4,denominator:4}),svg=draw(score,'change');assert.deepEqual(digits(svg).map(d=>d.finger),[4,4]);assert.equal(strings(svg).length,2);
});
test('in all 68 tunes a finger stands above its note and clear of the next one, and the strings below everything',()=>{
  for(const song of songs)for(const marks of [null,{0:'low'}]){
    const score=tuneScore(song),rows=staff.layout(score),svg=draw(score,'all',{marks}),parts=svg.split('<g transform="translate(0 ').slice(1),before=staff.svg(score,{marks}).split('<g transform="translate(0 ').slice(1);assert.equal(parts.length,rows.length);
    rows.forEach((row,r)=>{
      const notes=row.flatMap(b=>b.symbols).filter(s=>!s.rest&&!s.tieIn),marked=digits(parts[r]),lines=strings(parts[r]),numbers=[...parts[r].matchAll(/class="bar-label"[^>]* y="(-?[\d.]+)"/g)].map(m=>+m[1]);
      assert.equal(marked.length,notes.length,song.id);marked.forEach((d,i)=>{assert.ok(Math.abs(d.x-notes[i].x)<.1);assert.ok(d.y<=Math.min(-7,notes[i].y-11),song.id+' is above');assert.ok(!i||d.x-marked[i-1].x>=17,`${song.id}: ${marked[i-1]?.x} and ${d.x}`);});
      assert.equal(new Set(numbers).size,1,'the bar numbers share one line');assert.ok(numbers[0]<=Math.min(...row.map(b=>marked.find(d=>Math.abs(d.x-(b.symbols.find(s=>!s.rest)?.x??-99))<.1&&d.x<b.x+32)?.y??0))-20+.1,song.id+': above the fingers');
      const heads=[...parts[r].matchAll(/<ellipse cx="[\d.]+" cy="(-?[\d.]+)"/g)].map(m=>+m[1]);assert.ok(lines.length&&lines.every(l=>l.y===lines[0].y&&l.y>=56&&l.y>Math.max(...heads)+8&&l.x>=25&&l.x+l.name.length*9<=920),song.id);
      lines.forEach((l,i)=>assert.ok(!i||l.from>lines[i-1].to,song.id+': two strings at once'));
      if(marks)for(const m of parts[r].matchAll(/staff-mark[^>]*translate\([\d.]+ ([\d.]+)\)/g))assert.ok(+m[1]>lines[0].text+4,'the marks come below');
      assert.equal(parts[r].match(/data-note="\d+"/g).join(),before[r].match(/data-note="\d+"/g).join(),'the notes are the same');
    });
  }
});
test('the name of a string is written out unless the next one is near',()=>{
  const names=(score,lang)=>strings(staff.svg(score,{fingers:view(score,'all',lang)})).map(s=>s.name),four=model.createScore('A4:1 E5:1 A4:1 E5:1 A4:4 D4:4 D4:4',{numerator:4,denominator:4}),eight=model.createScore('A4:0.5 E5:0.5 A4:0.5 E5:0.5 A4:1 E5:1 A4:4 D4:4 D4:4',{numerator:4,denominator:4});
  assert.deepEqual(names(four,'zh'),['A 弦','E 弦','A 弦','E 弦','A 弦','D 弦'],'quarter notes leave room for it');assert.deepEqual(names(eight,'zh'),['A','E','A','E','A 弦','E 弦','A 弦','D 弦']);
  assert.deepEqual(names(four,'de'),['A','E','A','E-Saite','A-Saite','D-Saite']);assert.deepEqual(names(four,'en').slice(4),['A string','D string']);assert.deepEqual(names(four,'ja').slice(4),['A 線','D 線']);
});
test('on a small screen the name of the string stands in every bar, so it stays in sight when the staff moves on',()=>{
  const again=svg=>svg.split('<g class="staff-string"').slice(1).map(part=>[...part.split('</g>')[0].matchAll(/<text class="again" x="([\d.]+)" y="[\d.]+">([^<]+)</g)].map(m=>[+m[1]+8,m[2]]));
  const long=model.createScore('A4:4 B4:2 C5:2 D5:4 B4:0.5 E5:3.5',{numerator:4,denominator:4}),first=long=>staff.layout(long)[0].map(b=>b.symbols[0].x);
  assert.deepEqual(again(draw(long,'all')),[[[first(long)[1],'A 弦'],[first(long)[2],'A 弦'],[first(long)[3],'A']],[]],'in short where the next string is near');
  assert.deepEqual(again(draw(long,'change')),[[],[]],'who marks only the changes knows the rest');
  assert.deepEqual(again(draw(tuneScore(TWINKLE),'all')).map(a=>a.map(x=>x[1])),[[],['E 弦'],['A 弦']]);
  const near=model.createScore('A4:3 E5:1 F#5:4 G#5:4',{numerator:4,denominator:4}),names=lang=>again(staff.svg(near,{fingers:view(near,'all',lang)})).map(a=>a.map(x=>x[0]));for(const lang of LANGS)assert.deepEqual(names(lang),[[],[first(near)[2]]],'not in the second bar, where the first name is still beside it');
  for(const song of songs)for(const lang of LANGS){
    const score=tuneScore(song);for(const row of staff.svg(score,{fingers:view(score,'all',lang)}).split('<g transform="translate(0 ').slice(1)){
      const texts=[...row.matchAll(/<text(?: class="again")? x="([\d.]+)" y="[\d.]+">([A-Z][^<]*)</g)].map(m=>({x:+m[1],wide:[...m[2]].reduce((n,c)=>n+(c>'\u2e80'?18:/[A-Z]/.test(c)?12:/[a-z]/.test(c)?8.7:6),0)}));
      texts.forEach((t,i)=>assert.ok(!i||t.x>=texts[i-1].x+texts[i-1].wide,`${song.id} ${lang}: names touch`));assert.ok(texts.at(-1).x+texts.at(-1).wide<=920,song.id);
    }
  }
  assert.match(read('style.css'),/@media \(min-width:641px\) \{\s*\.staff-string \.again \{\s*display:none/,'on a wide screen the whole row is in sight');
});

/* ---- Words, settings, wiring ---- */
test('the choice and its explanation exist in four languages',()=>{
  const seen=new Set();for(const lang of LANGS){
    assert.deepEqual(Object.keys(fingering.copy(lang)).sort(),Object.keys(fingering.copy('zh')).sort());
    for(const mode of fingering.MODES){const html=fingering.setting(mode,lang);assert.equal(html.match(/<option /g).length,3);assert.match(html,new RegExp(`<option value="${mode}" selected>`));assert.equal(html.match(/ selected>/g).length,1);assert.match(html,/data-pref="fingering" aria-describedby="fingering-note"/);assert.doesNotMatch(html,/undefined|NaN/);if(['en','de'].includes(lang))assert.doesNotMatch(html,/[\u3000-\u9fff]/);seen.add(html);}
  }
  assert.equal(seen.size,12);assert.deepEqual(plain(fingering.MODES),['all','change','none']);assert.match(fingering.setting('all','xx'),/Every note/);
});
test('a screen reader hears string and finger with the note cards',()=>{
  const score=model.createScore('A4:1 F#5:1 C6:1 R:1',{numerator:4,denominator:4}),says=lang=>['A4','F#5','C6','R'].map(view(score,'change',lang).says);
  assert.deepEqual(says('zh'),['A 弦空弦','E 弦 1 指','','']);assert.deepEqual(says('en'),['open A string','finger 1 on the E string','','']);assert.deepEqual(says('ja'),['A 線の開放弦','E 線 1 の指','','']);assert.deepEqual(says('de'),['leere A-Saite','1. Finger auf der E-Saite','','']);
});
test('the staff and the advice after a play-along name the same finger',()=>{
  const find=fingering.finder(['G#4','Eb5']),low=name=>review.advice({state:'low',cents:-40},{lang:'zh',name,heard:name,place:find(name)});assert.equal(low('G#4'),'按第一把位，是 D 弦 3 指。手指往琴马方向挪一点。');assert.equal(low('Eb5'),'按第一把位，是 A 弦 4 指。手指往琴马方向挪一点。');
  const source=read('client.js');assert.match(source,/const finger=\(\)=>SVFingering\.finder\(rangeModel\(\)\.score\.events\.map\(n=>n\.pitch\),prefs\.semitone\),shownFingers=\(\)=>SVFingering\.view\(finger\(\),prefs\.fingering,prefs\.lang\);/);
  assert.match(source,/fingers:shownFingers\(\)/);assert.match(source,/function describing\(\)\{const place=finger\(\);return note=>\(\{name:shownPitch\(note\.pitch\),place:place\(note\.pitch\),/);assert.match(source,/describe:describing\(\)\};\}/);assert.doesNotMatch(read('note-review.js'),/firstPosition/,'there is one rule only');
});
test('the setting is kept, checked, part of a backup and changes nothing but the staff and the cards',()=>{
  const source=read('client.js');assert.match(source,/beatSound:false,fingering:'all',/);assert.match(source,/if\(!SVFingering\.MODES\.includes\(prefs\.fingering\)\)prefs\.fingering='all';/);assert.match(read('workspace-backup.js'),/fingering:\['all','change','none'\]/);
  const body=source.match(/if\(key==='fingering'\)\{(.*?return;)\}/)[1];assert.match(body,/^if\(!SVFingering\.MODES\.includes\(value\)\)return;prefs\.fingering=value;persist\(\);/);assert.doesNotMatch(body,/render\(\)|finishPractice|stop\(/,'a play-along goes on');
});
test('the file is loaded before the page, cached for offline use, and touches nothing else',()=>{
  for(const file of ['index.html','client.html']){const html=read(file),place=html.indexOf('fingering.js?');assert.ok(place>html.indexOf('score-model.js?')&&place<html.indexOf('client.js?'),file);}
  assert.match(read('sw.js'),/"fingering\.js"/);assert.doesNotMatch(read('fingering.js'),/localStorage|indexedDB|fetch\(|document\.|navigator/);
  const css=read('style.css');assert.match(css,/\.score-svg \.staff-finger \{\s*font-size:21px;/);assert.match(css,/\.score-svg \.staff-string text \{\s*font-size:18px;/);assert.match(read('theme-apple.css'),/\.staff-finger,\.staff-string text\) \{ font-weight:600 !important; \}/);
});
