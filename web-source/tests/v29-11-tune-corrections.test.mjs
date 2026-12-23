// V29.11: the seven stock tunes that did not match their public scores were rewritten.
// scripts/validate-catalog.cjs repeats the note-by-note comparison with each score; these tests pin what a player hears and sees.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const read=file=>readFileSync(fileURLToPath(new URL('../'+file,import.meta.url)),'utf8');
const box={window:{}};vm.runInNewContext(read('dist/seed.js'),box);
const songs=JSON.parse(JSON.stringify(box.window.SV_SEED.songs)),song=id=>songs.find(s=>s.id===id);
const context={module:{exports:{}}};vm.runInNewContext(read('dist/score-model.js'),context);const model=context.module.exports;
const check=JSON.parse(read('catalog/source-check-20261221.json')),entry=id=>check.songs.find(e=>e.id===id);
const corrected=['S003','S018','S019','S021','S026','S032','S034'];
const pitches=id=>song(id).melody.split(/\s+/).map(t=>t.split(':')[0]).filter(p=>p!=='R').join(' ');
const bars=id=>{const s=song(id),[numerator,denominator]=s.practice.meter.split('/').map(Number),score=model.createScore(s,{numerator,denominator,pickup:s.practice.pickup});return {score,full:(score.totalTicks-score.leadTicks)/score.ticksPerBar};};

test('all seven corrected tunes carry their reference notes, and six are verified',()=>{
  for(const id of corrected){assert.ok(entry(id).check.referenceNotes,id);assert.equal(entry(id).correction.date,'2026-12-23',id);}
  assert.equal(check.songs.filter(e=>e.kind==='mismatch').length,0,'no known mismatch is left');
  assert.deepEqual(corrected.filter(id=>entry(id).result!=='verified'),['S026']);
  assert.deepEqual(check.summary,{verified:19,unverified:16});
  for(const id of corrected.filter(id=>id!=='S026')){assert.equal(song(id).rights.status,'verified-source',id);assert.equal(song(id).practice.label.zh,'单声部旋律练习短版',id);}
});

test('the tunes sound right: openings, endings, key and meter',()=>{
  // Lightly Row: line 2 comes home to A, with a half-note rest before line 3.
  assert.match(song('S003').melody,/ A4:1 C#5:1 E5:1 E5:1 A4:2 R:2 B4:1 B4:1 B4:1 B4:1 /);
  // Greensleeves: the first phrase ends B (dotted quarter), E.
  assert.match(song('S019').melody,/ A4:0\.75 G#4:0\.25 A4:0\.5 B4:1\.5 E4:1$/);
  // Londonderry Air: "Oh Danny boy, the pipes, the pipes are calling" in G, eight bars back to G.
  assert.match(pitches('S021'),/^F#4 G4 A4 B4 A4 B4 E5 D5 B4 A4 G4 E4 G4 B4 C5 D5 /);assert.match(song('S021').melody,/ G4:2 R:0\.5$/);
  // O Tannenbaum: 3/4 with an eighth-note upbeat, first four bars sung again at the end.
  assert.equal(song('S032').practice.meter,'3/4');assert.equal(song('S032').practice.pickup,0.5);
  assert.match(pitches('S032'),/^D4 G4 G4 G4 A4 B4 B4 B4 B4 A4 B4 C5 F#4 A4 G4 D5 D5 B4 E5 .* D4 G4 G4 G4 A4 B4 B4 B4 B4 A4 B4 C5 F#4 A4 G4$/);
  // Sur le pont d'Avignon: G G G, A A A, B C D G.
  assert.match(pitches('S034'),/^G4 G4 G4 A4 A4 A4 B4 C5 D5 G4 F#4 G4 A4 D4 .* A4 F#4 G4$/);
  // Mo Li Hua: eighth notes inside the first bar, phrase sung twice, ends on C.
  assert.match(song('S026').melody,/^(E4:1 E4:0\.5 G4:0\.5 A4:0\.5 C5:0\.5 C5:0\.5 A4:0\.5 G4:1 G4:0\.5 A4:0\.5 G4:1 R:1 ){2}G4:1 /);assert.match(song('S026').melody,/ C4:2$/);
  const lengths={S003:16,S018:16,S019:4,S021:8,S026:8,S032:12,S034:8};
  for(const [id,count] of Object.entries(lengths)){const {score,full}=bars(id);assert.equal(full,count,id+' has '+count+' bars');for(const n of score.events)if(n.pitch!=='R'){const midi=model.midi(n.pitch);assert.ok(midi>=55&&midi<=83,id+' stays in first position (G3–B5): '+n.pitch);}}
});

test('Scarborough Fair names its version in every language, because it is not the tune known from records',()=>{
  const s=song('S018');
  for(const lang of ['zh','en','ja','de'])assert.match(s.titles[lang],/1891/,lang);
  assert.match(s.source.edition,/Kidson’s 1891 version/);assert.match(entry('S018').rights,/1947/);
  assert.match(pitches('S018'),/^D4 G4 G4 G4 A4 B4 C5 D5 D5 A4 /);
  // Practice records keep the title they were saved with, so the old title must still translate.
  const locale={};vm.runInNewContext(read('dist/i18n.js'),{window:locale});
  for(const zh of [s.titles.zh,'斯卡布罗集市'])for(const lang of ['en','ja','de'])assert.notEqual(locale.SVLocale.text(zh,lang),zh,lang+': '+zh);
});

test('Mo Li Hua is corrected but stays out of the mainland edition until its rights are confirmed',()=>{
  const e=entry('S026');
  assert.equal(e.kind,'rights');assert.equal(song('S026').rights.status,'pending');
  assert.match(e.rights,/1957/);assert.match(e.todo,/IMSLP/);
});

// V29.13. The source prints this refrain twice: as the song's melody, and as a four-part setting whose top staff is the tenor. The app had the tenor.
test('Hard Times plays the melody of the refrain, not the tenor of its four-part setting',()=>{
  const s=song('S044'),refrain=['G4:0.5 Ab4:0.5','Bb4:1 R:0.5 Bb4:0.5 Bb4:1 A4:0.5 Bb4:0.5','C5:2 Bb4:1 R:1','Eb5:1 Bb4:1 C5:1 Bb4:1','G4:0.5 G4:0.5 F4:0.75 Eb4:0.25 F4:1 Eb4:0.5 F4:0.5',
    'G4:1 G4:0.5 G4:0.5 G4:0.5 Bb4:1 G4:0.5','F4:0.75 Eb4:0.25 Eb4:0.5 F4:0.5 G4:1 C5:1','Bb4:1 G4:1 G4:0.5 Eb4:0.5 F4:0.75 F4:0.25','Eb4:3'];
  assert.equal(s.melody,refrain.join(' '));
  assert.deepEqual(refrain.map(bar=>bar.split(' ').reduce((sum,note)=>sum+Number(note.split(':')[1]),0)),[1,4,4,4,4,4,4,4,3],'a one-beat upbeat that the last bar completes');
  assert.deepEqual([s.practice.meter,s.practice.pickup,bars('S044').full],['4/4',1,8]);
  // The source record names the file and the passage these notes come from.
  const record=JSON.parse(read('asset-notes/catalog-source-verification.json')).records.find(r=>r.id==='S044').verification;
  assert.match(record.sourceFile,/\/hardtimes\.mid$/);assert.equal((record.endTick-record.startTick)/record.ppq,32);
});

// “De bonne heure né” means born at a lucky hour, said of a man who holds his lady in a meadow. The titles had read it as an early birth, a carol.
test('a love song is not called a Christmas carol, and songs without a composer say so in every language',()=>{
  const s=song('S058');
  assert.deepEqual(s.titles,{zh:'他生逢良辰（文艺复兴情歌）',en:'Il est de bonne heure né',ja:'よき時に生まれた人（ルネサンスの恋歌）',de:'Er ist zu guter Stunde geboren (Renaissance-Liebeslied)'});
  assert.equal(s.coverId,'S007','a meadow, not the Christmas tree');
  const locale={};vm.runInNewContext(read('dist/i18n.js'),{window:locale});
  for(const id of ['S050','S058']){
    const {author,originalAttribution,source}=song(id);
    assert.equal(author,'Anonymous');assert.match(originalAttribution,/^Anonymous; typeset by /);assert.equal(source.attribution,originalAttribution);
    assert.deepEqual(['zh','en','ja','de'].map(lang=>locale.SVLocale.text(author,lang)),['佚名','Anonymous','作者不詳','Anonym']);
  }
  const records=JSON.parse(read('asset-notes/catalog-source-verification.json')).records.filter(r=>['S050','S058'].includes(r.id));
  for(const r of records)assert.deepEqual([r.titles,r.source.attribution],[song(r.id).titles,song(r.id).source.attribution],r.id+' source record');
  assert.equal(records.length,2);
});
