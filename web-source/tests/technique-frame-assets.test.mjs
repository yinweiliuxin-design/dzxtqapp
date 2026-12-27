import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url),manifest=JSON.parse(fs.readFileSync(new URL('dist/visuals/technique-v35/MANIFEST.json',root))),sw=fs.readFileSync(new URL('dist/sw.js',root),'utf8');
test('every teaching frame is intact and included in the offline inventory',()=>{
 assert.equal(manifest.files.length,62);for(const entry of manifest.files){assert(/^[a-z0-9-]+\.webp$/.test(entry.file));const rel='visuals/technique-v35/'+entry.file,bytes=fs.readFileSync(new URL('dist/'+rel,root));assert.equal(bytes.subarray(0,4).toString(),'RIFF');assert.equal(bytes.subarray(8,12).toString(),'WEBP');assert.equal(bytes.length,entry.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);assert(sw.includes(JSON.stringify(rel)),rel+' not available offline');}for(const name of ['hand-anatomy.mjs','hand-anatomy-data.mjs','hand-subdivision.mjs'])assert(sw.includes(JSON.stringify(name)));
});
test('hand source geometry retains its license and recorded source hashes',()=>{
 const credits=JSON.parse(fs.readFileSync(new URL('assets-src/webxr-hand/CREDITS.json',root)));assert.equal(credits.license,'MIT');for(const entry of credits.files){const bytes=fs.readFileSync(new URL('assets-src/webxr-hand/'+entry.name,root));assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);}assert.match(fs.readFileSync(new URL('assets-src/webxr-hand/hand-LICENSE.md',root),'utf8'),/Permission is hereby granted/);
});
