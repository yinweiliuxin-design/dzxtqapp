import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

// Mainland China edition: config, legal pages, the build that layers them on dist/, and the hooks in the shared client.
const web=fileURLToPath(new URL('..',import.meta.url));
const read=file=>readFileSync(join(web,file),'utf8');
const config=JSON.parse(read('editions/cn/edition.json'));

let built;
function build(){
  if(built)return built;
  const out=mkdtempSync(join(tmpdir(),'silvio-cn-'));
  execFileSync(process.execPath,['scripts/build-edition.cjs','cn','--out',out],{cwd:web,stdio:'pipe'});
  built={out,read:file=>readFileSync(join(out,file),'utf8'),has:file=>existsSync(join(out,file))};
  process.on('exit',()=>rmSync(out,{recursive:true,force:true}));
  return built;
}

test('the cn edition fixes mainland China and simplified Chinese, lists every song and hides the product page',()=>{
  assert.equal(config.id,'cn');
  assert.equal(config.name,'Silvio 小提琴');
  assert.deepEqual(config.locale,{region:'cn',lang:'zh'});
  assert.equal(config.library,'all');
  assert.equal(config.features.shop,false);
  assert.equal(config.features.community,true);
  assert.match(config.consent.version,/^\d{4}-\d{2}-\d{2}$/);
  for(const key of ['icp','app','psb'])assert.ok(key in config.filings,key);
  assert.deepEqual(config.legal.map(p=>p.id),['terms','privacy','children','community','permissions','collection','sharing']);
});

test('legal pages exist and cover what PIPL and the app stores ask for',()=>{
  for(const page of config.legal){
    const html=read('editions/cn/'+page.file);
    assert.match(html,new RegExp('<h1>'+page.title+'</h1>'),page.file);
    assert.match(html,/<a class="back" href="\.\.\/">/,page.file);
    assert.doesNotMatch(html,/<script/i,page.file+' must not need scripts');
  }
  const privacy=read('editions/cn/legal/privacy.html');
  for(const phrase of ['存储在中华人民共和国境内','不向境外提供','6 个月','15 天冷静期','撤回同意','注销账号','未满 14 周岁','15 个工作日','不读取设备识别码'])assert.ok(privacy.includes(phrase),'隐私政策缺少：'+phrase);
  assert.ok(read('editions/cn/legal/community.html').includes('先审后发'));
  assert.ok(read('editions/cn/legal/children.html').includes('不能在社区发布内容或评论'));
  const permissions=read('editions/cn/legal/permissions.html');
  for(const p of ['RECORD_AUDIO','CAMERA','INTERNET'])assert.ok(permissions.includes(p),p);
  // Every Android permission the shell declares is explained.
  const manifest=readFileSync(join(web,'..','android-source','AndroidManifest.xml'),'utf8');
  for(const [,name] of manifest.matchAll(/uses-permission android:name="android\.permission\.([A-Z_]+)"/g))assert.ok(permissions.includes(name),'权限说明缺少 '+name);
});

test('the build names the app, loads the edition before the app scripts and after the theme, and caches it offline',()=>{
  const b=build();
  for(const page of ['index.html','client.html']){
    const html=b.read(page);
    assert.match(html,/<title>Silvio 小提琴<\/title>/,page);
    assert.match(html,/<meta name="apple-mobile-web-app-title" content="Silvio 小提琴">/,page);
    const scripts=[...html.matchAll(/<script src="([^"?]+)/g)].map(m=>m[1]);
    assert.deepEqual(scripts.slice(0,2),['edition-config.js','edition.js'],page);
    const sheets=[...html.matchAll(/<link rel="stylesheet" href="([^"?]+)/g)].map(m=>m[1]);
    assert.deepEqual(sheets.slice(-2),['theme-apple.css','edition.css'],page);
    assert.doesNotMatch(html,/data-action="country-settings"/,page+' still offers the country picker');
  }
  const manifest=JSON.parse(b.read('manifest.webmanifest'));
  assert.equal(manifest.name,'Silvio 小提琴');assert.equal(manifest.short_name,'Silvio');assert.equal(manifest.lang,'zh-CN');
  const sw=b.read('sw.js');
  assert.match(sw,/PREFIX='smartvio-cn-static-v1-'/);
  for(const file of ['edition-config.js','edition.js','edition.css',...config.legal.map(p=>p.file)]){
    assert.ok(sw.includes(JSON.stringify(file)),'sw.js does not cache '+file);
    assert.ok(b.has(file),file+' missing from the build');
  }
  const runtime=b.read('edition-config.js');
  assert.match(runtime,/^\/\* Generated/);
  const value=JSON.parse(runtime.slice(runtime.indexOf('=')+1).trim().replace(/;$/,''));
  assert.equal(value.name,'Silvio 小提琴');assert.deepEqual(value.locale,{region:'cn',lang:'zh'});
});

test('legal pages in the build have every placeholder filled, with a visible marker where details are still missing',()=>{
  const b=build();
  for(const page of config.legal){
    const html=b.read(page.file);
    assert.doesNotMatch(html,/\{\{/,page.file);
    assert.ok(html.includes('Silvio 小提琴'),page.file);
    if(!config.operator.name)assert.ok(html.includes('【待填写】'),page.file);
  }
});

test('the global build is untouched: no edition files, the shared client only reacts when SVEdition exists',()=>{
  for(const page of ['index.html','client.html'])assert.doesNotMatch(read('dist/'+page),/edition/,page);
  assert.ok(!existsSync(join(web,'dist','edition.js')));
  const client=read('dist/client.js');
  assert.match(client,/const edition=window\.SVEdition\|\|null;/);
  for(const hook of ["edition?.library==='all'","edition?.features?.shop===false","edition?.locale","edition?.aboutPanel","edition?.consent&&(await edition.consent.ready())!=='accepted'","edition?.consent&&!(await edition.consent.request())","'sv-edition-consent'"])
    assert.ok(client.includes(hook),'client.js is missing the edition hook '+hook);
});

test('the edition runtime asks before the microphone or camera, and asks for consent before any network work',()=>{
  const runtime=read('editions/cn/edition.js');
  assert.match(runtime,/media\.getUserMedia=async function\(constraints\)/);
  assert.match(runtime,/NotAllowedError/);
  for(const kind of ['microphone','camera'])assert.match(runtime,new RegExp(kind+':\\{title:'));
  assert.match(runtime,/async ready\(\)\{return consentState\(\)\|\|askConsent\(\);\}/);
  assert.match(runtime,/async withdraw\(\)/);
  assert.match(runtime,/beian\.miit\.gov\.cn/);
  // The client waits for consent before connectApi(), its first network-facing step.
  const client=read('dist/client.js'),init=client.slice(client.indexOf('async function init(){'));
  assert.ok(init.indexOf('edition.consent.ready()')<init.indexOf('await connectApi()'));
});
