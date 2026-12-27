/* The administrator's status page (/developer): who may open it and what the server says about itself. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {guardAdminAsset,handleAPI} from '../worker/community.mjs';
import {createD1,applyMigrations} from './d1-sqlite.mjs';
const env={ADMIN_USER_IDS:'["owner"]',APP_RELEASE:'V40',CATALOG_SOURCE:[{id:'S001'}],LESSON_SOURCE:[{},{}],DB:{},BUCKET:{}};
const req=(path,actor,method='GET')=>new Request('https://example.test'+path,{method,headers:actor?{'oai-authenticated-user-id':actor}:{}});
const status=async extra=>{const r=await handleAPI(req('/api/admin/developer','owner'),{...env,...extra});assert.equal(r.status,200);return r.json();};

test('the page sends guests to sign in and comes back to itself; others cannot load it',()=>{
  const r=guardAdminAsset(req('/developer.html'),env,'/developer.html');assert.equal(r.status,302);assert.equal(new URL(r.headers.get('Location'),'https://example.test').searchParams.get('return_to'),'/developer');
  assert.equal(new URL(guardAdminAsset(req('/admin.html'),env,'/admin.html').headers.get('Location'),'https://example.test').searchParams.get('return_to'),'/admin');
  for(const path of ['/developer.js','/library-admin.js'])assert.equal(guardAdminAsset(req(path),env,path).status,401);
  for(const path of ['/developer.html','/developer.js','/library-admin.js']){assert.equal(guardAdminAsset(req(path,'visitor'),env,path).status,403);assert.equal(guardAdminAsset(req(path,'owner'),env,path),null);assert.equal(guardAdminAsset(req(path,'owner'),{},path).status,503);}
});
test('only an administrator reads the status, and only reads it',async()=>{
  assert.equal((await handleAPI(req('/api/admin/developer'),env)).status,401);assert.equal((await handleAPI(req('/api/admin/developer','visitor'),env)).status,403);assert.equal((await handleAPI(req('/api/admin/developer','owner'),{})).status,503);assert.equal((await handleAPI(req('/api/admin/developer','owner','POST'),env)).status,405);
});
test('the status names the edition, the release and the real state of the database, without personal data',async()=>{
  const missing=await status({DB:undefined,BUCKET:undefined});assert.equal(missing.database,'missing');assert.equal(missing.media,false);assert.equal(missing.songs,1);assert.equal(missing.lessons,2);assert.equal(missing.switches,null);assert.equal(missing.release,'V40');assert.equal(missing.edition,'international');
  const DB=createD1();assert.equal((await status({DB})).database,'outdated','migrations have not run');
  applyMigrations(DB,fileURLToPath(new URL('../drizzle/',import.meta.url)));const ready=await status({DB,PRODUCT_REALM:'mainland'});
  assert.equal(ready.database,'ready');assert.equal(ready.edition,'mainland');assert.equal(ready.media,true);assert.equal(ready.labelledSongs,0);assert.equal(ready.publishedLessons,0);assert.deepEqual(ready.switches,{postingEnabled:true,commentsEnabled:true,likesEnabled:true,allowExternalLinks:true,cloudPresetBackupEnabled:true});
  assert.ok(!JSON.stringify(ready).includes('owner'));assert.equal(DB.sqlite.prepare('SELECT COUNT(*) AS n FROM community_users').get().n,0,'looking does not write');DB.close();
  assert.equal((await status({DB:{batch(){throw Error('disk');},prepare(){return {};}}})).database,'error');
});
