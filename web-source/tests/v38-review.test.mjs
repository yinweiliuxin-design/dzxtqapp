import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const root=new URL('../',import.meta.url),c={window:{}};vm.runInNewContext(fs.readFileSync(new URL('dist/seed.js',root),'utf8'),c);const songs=c.window.SV_SEED.songs;
test('anonymous repertoire credits keep typesetter and edition without a null author',()=>{for(const id of ['S050','S058']){const song=songs.find(s=>s.id===id);assert.equal(song.author,'Anonymous');assert.match(song.source.attribution,/typeset by/);assert.doesNotMatch(song.source.attribution,/null/);}});
test('excerpts say what they are: eight full bars of S039, and the theme of S012 checked against its printed edition',()=>{
  const beats=song=>song.melody.trim().split(/\s+/).reduce((n,x)=>n+Number(x.split(':')[1]),0),find=id=>songs.find(s=>s.id===id);
  assert.equal(find('S039').practice.kind,'excerpt');assert.match(find('S039').practice.adaptation,/eight bars aligned/);assert.ok(Math.abs(beats(find('S039'))-32)<.01);
  assert.equal(find('S012').withheld,undefined);assert.match(find('S012').practice.adaptation,/Mutopia 第 2000 号/);assert.equal(beats(find('S012')),24);
});
test('bowing close-up includes a whole matching instrument and the home image uses contain',()=>{const m={exports:{}};vm.runInNewContext(fs.readFileSync(new URL('dist/violin-art.js',root),'utf8'),{module:m});for(const type of ['acoustic','electric']){const svg=m.exports.svg({variant:'learning',instrumentType:type});assert.ok(svg.includes('data-full-instrument="'+type+'"'));assert.ok(svg.includes('stroke-'+type+'-2.webp'));}assert.match(fs.readFileSync(new URL('dist/violin-art.css',root),'utf8'),/data-violin-variant=acoustic\]\{object-fit:contain/);});
