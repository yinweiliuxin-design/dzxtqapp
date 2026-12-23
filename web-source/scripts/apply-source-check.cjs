'use strict';
// Applies catalog/source-check-20261221.json to dist/seed.js: tunes checked note by note against a public score
// get rights.status "verified-source", their source and how the excerpt was adapted. Safe to run more than once.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),file=path.join(root,'dist/seed.js'),context={window:{}};vm.runInNewContext(fs.readFileSync(file,'utf8'),context);
const seed=context.window.SV_SEED,check=JSON.parse(fs.readFileSync(path.join(root,'catalog/source-check-20261221.json'),'utf8'));
if(seed.schema!==11||check.checkVersion!==1)throw Error('Unexpected catalog schema');
const changed=[];
for(const entry of check.songs){
  const song=seed.songs.find(s=>s.id===entry.id);if(!song)throw Error('Missing song '+entry.id);
  if(song.catalogVersion===2)throw Error('Source check covers stock tunes only: '+entry.id);
  if(entry.result!=='verified')continue;
  const before=JSON.stringify(song);
  if(entry.source!=='unchanged')song.source=entry.source;
  if(!song.source?.url?.startsWith('https://'))throw Error('Verified tune without a source '+entry.id);
  if(entry.adaptation!=='unchanged'){if(!song.practice)throw Error('Missing practice metadata '+entry.id);song.practice.adaptation=entry.adaptation;}
  song.rights={status:'verified-source',evidence:song.source.url,territories:[]};
  if(JSON.stringify(song)!==before)changed.push(entry.id);
}
fs.writeFileSync(file,'window.SV_SEED='+JSON.stringify(seed)+';\n');
console.log(JSON.stringify({changed:changed.length,ids:changed}));
