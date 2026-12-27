import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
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

test('the cn edition fixes mainland China and simplified Chinese, lists every checked song and hides the product page',()=>{
  assert.equal(config.id,'cn');
  assert.equal(config.name,'Silvio 小提琴');
  assert.deepEqual(config.locale,{region:'cn',lang:'zh'});
  assert.equal(config.library,'all');
  assert.equal(config.songSources,'verified');
  assert.equal(config.features.shop,false);
  assert.equal(config.features.community,true);
  assert.match(config.consent.version,/^\d{4}-\d{2}-\d{2}$/);
  for(const key of ['icp','app','psb'])assert.ok(key in config.filings,key);
  assert.deepEqual(config.legal.map(p=>p.id),['terms','privacy','children','community','permissions','collection','sharing']);
});

test('the cn build ships only tunes checked against a public score, and its server catalog follows',async()=>{
  const {loadSources}=await import('../server-cn/server.mjs');
  const seedOf=text=>{const box={window:{}};vm.runInNewContext(text,box);return JSON.parse(JSON.stringify(box.window.SV_SEED));};
  const full=seedOf(read('dist/seed.js')),cn=seedOf(build().read('seed.js'));
  const check=JSON.parse(read('catalog/source-check-20261221.json'));
  const unverified=check.songs.filter(e=>e.result!=='verified').map(e=>e.id);
  assert.equal(full.songs.length,68);
  assert.equal(cn.songs.length,68-unverified.length);
  assert.ok(cn.songs.every(s=>s.rights.status==='verified-source'&&s.source.url.startsWith('https://')));
  for(const id of unverified)assert.ok(!cn.songs.some(s=>s.id===id),id+' must stay out of the cn build');
  for(const id of ['S030','S026','S035'])assert.ok(unverified.includes(id),id);
  for(const id of ['S003','S018','S019','S021','S032','S034'])assert.ok(cn.songs.some(s=>s.id===id),id+' came back after its correction');
  assert.ok(cn.songs.some(s=>s.id==='S001'),'the default tune stays');
  const {songs,...rest}=cn,{songs:_,...fullRest}=full;assert.deepEqual(rest,fullRest,'only the song list changes');
  assert.deepEqual([...loadSources(build().out).CATALOG_SOURCE.map(s=>s.id)],cn.songs.map(s=>s.id));
});

test('the cn build has no player, link or address of an overseas video site; the clip and the drawings stay',()=>{
  assert.equal(config.externalVideos,false);
  const box={};vm.runInNewContext(build().read('human-lesson-data.js'),box);
  assert.deepEqual(JSON.parse(JSON.stringify(box.SVHumanLessonData)),{schema:1,videos:[]});
  for(const file of readdirSync(build().out).filter(f=>/\.(js|mjs|html|json|css|webmanifest)$/.test(f)))assert.doesNotMatch(build().read(file),/youtube(-nocookie)?\.com|youtu\.be/i,file);
  for(const file of ['assets/lessons/retorica-observation.mp4','human-lessons.js','technique-viewer.mjs','visuals/technique-v35/bow-full.webp'])assert.ok(build().has(file),file);
  assert.match(read('dist/human-lesson-data.js'),/youtube-nocookie\.com/,'the global edition keeps its videos');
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
  assert.ok(read('editions/cn/legal/children.html').includes('不能在社区发帖、评论、点赞和关注'));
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
    assert.deepEqual(scripts.slice(0,3),['theme-boot.js','edition-config.js','edition.js'],page);
    assert.ok(html.indexOf('edition-config.js')>html.indexOf('<body>'),page+' loads the edition before the page exists');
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

test('phone sign-in page ships with the cn build and replaces the overseas sign-in links',()=>{
  const b=build();
  for(const file of ['login.html','login.js','login.css'])assert.ok(b.has(file),file);
  const html=b.read('login.html');
  assert.match(html,/<title>手机号登录 · Silvio 小提琴<\/title>/);assert.doesNotMatch(html,/\{\{|<script>/,'no placeholders or inline scripts (the server CSP forbids them)');
  for(const page of ['legal/terms.html','legal/privacy.html','legal/children.html'])assert.ok(html.includes(`href="${page}"`),page);
  assert.match(html,/id="agree"(?![^>]*checked)/,'the agreement box starts unchecked');
  for(const value of ['adult','teen','child'])assert.ok(html.includes(`value="${value}"`),value);
  const js=b.read('login.js');
  for(const path of ['/api/auth/captcha','/api/auth/sms','/api/auth/verify','/api/auth/age'])assert.ok(js.includes(path),path);
  assert.match(js,/if\(!\$\('agree'\)\.checked\)/);assert.match(js,/ageGroup==='child'&&!\$\('guardian'\)\.checked/);
  assert.match(js,/function safeReturn\(value\)/);
  for(const file of ['admin.js','preset-cloud.js']){assert.ok(!b.read(file).includes('/signin-with-chatgpt'),file);assert.ok(b.read(file).includes('/login.html?return_to='),file);}
  assert.ok(read('dist/admin.js').includes('/signin-with-chatgpt?return_to='),'the global build keeps its sign-in');
  assert.ok(!b.read('sw.js').includes('"login.html"'),'the sign-in page always comes from the network');
});

test('account sheet understands the mainland phone sign-in without changing the overseas one',()=>{
  const account=read('dist/account.js');
  assert.match(account,/value\.identityAuthority==='phone'/);assert.match(account,/\['sites','phone'\]\.includes\(values\[0\]\.identityAuthority\)/);
  assert.match(account,/config\.identityAuthority==='phone'\?'\/login\.html':'\/signin-with-chatgpt'/);
  assert.match(account,/env\.SVEdition\?\.accountCopy/);
  assert.match(account,/\$\{config\.providers\.length\?`<div class="sv-account-divider">/,'no reserved Google/Apple rows when signing in by phone');
  const edition=read('editions/cn/edition.js');
  assert.match(edition,/const accountCopy=Object\.freeze\(\{/);assert.match(edition,/consent,aboutPanel,legalHref,accountCopy,manageAccount/);assert.match(edition,/id="sve-account-title" tabindex="-1"/,'"manage account" moves the focus to the panel');
  for(const action of ['account-export','account-logout','account-delete','account-cancel-deletion'])assert.ok(edition.includes(`data-sve-action="${action}"`),action);
  assert.match(edition,/if\(choice\)\{record\('declined'\);signOutQuietly\(\);\}/,'withdrawing consent also signs out');
  assert.match(edition,/consentState\(\)!=='accepted'\|\|appMode==='offline'/,'basic mode never contacts the account service');
  assert.match(read('dist/client.js'),/edition\.aboutPanel\(\{appMode:prefs\.appMode\}\)/);
});

test('community rules: the shared feed reacts to the mainland settings only when the server sends them',()=>{
  const js=read('dist/community.js');
  assert.match(js,/cloud\.settings\.readOnlyReason\|\|T\('postingDisabled'\)/,'under-14s see why they can only read');
  assert.match(js,/\(cloud&&cloud\.settings\.videoUploadsEnabled===false\?'':'<label class="svc-file">'\+E\(T\('uploadVideo'\)\)/,'no video upload while video posts are closed');
  assert.match(js,/k!=='clips'\|\|!\(cloud&&cloud\.settings\.videoUploadsEnabled===false\)/,'no short-video tab while video posts are closed');
  assert.match(js,/!on&&!!\(cloud&&cloud\.settings\.readOnlyReason\)/,'under-14s can stop following, but not start');
  assert.doesNotMatch(js+read('editions/cn/edition.js')+read('server-cn/community-cn.mjs'),/\/api\/community\/blocks|blockingEnabled/,'blocking is the shared one in both editions');
  const copy=/block:\[('[^']*'),('[^']*'),('[^']*'),('[^']*')\]/.exec(js);assert.ok(copy,'block copy in four languages');
  assert.doesNotMatch(read('worker/community.mjs'),/blockingEnabled|videoUploadsEnabled|readOnlyReason/,'the overseas API never sends these, so its feed is unchanged');
  const edition=read('editions/cn/edition.js');
  assert.ok(edition.includes('data-sve-action="account-unblock"'));assert.match(edition,/fetch\('\/api\/community\/social\?view=blocks'/);assert.match(edition,/post\('\/api\/community\/social',\{type:'block-set',authorKey:key,blocked:false\}\)/);
  const legal=name=>read('editions/cn/legal/'+name+'.html');
  for(const [name,words] of [['community',['你们互相看不到对方的帖子、评论和通知','屏蔽名单']],['collection',['点赞、关注、收藏','社区通知','屏蔽名单']],['privacy',['带有你昵称的通知','不会推送','只看你关注的人']],['children',['收藏的帖子、屏蔽名单和提交的举报']]])for(const word of words)assert.ok(legal(name).includes(word),name+' says: '+word);
  for(const name of ['community','privacy','children'])assert.match(legal(name),/不能发帖、评论、点赞和关注|不能在社区发帖、评论、点赞和关注/,name+' names what under-14s cannot do');
assert.ok(edition.includes('href="/admin-cn.html"'));
  const b=build();
  for(const file of ['admin-cn.html','admin-cn.js','admin-cn.css'])assert.ok(b.has(file),file);
  assert.ok(!b.read('admin-cn.html').includes('{{'),'placeholders filled');assert.doesNotMatch(b.read('admin-cn.html'),/<script>|onclick=/,'no inline script (the server CSP forbids it)');
  assert.ok(!b.read('sw.js').includes('admin-cn'),'admin tools are not cached offline');
});

test('app shells hand over their consent answer once; a browser cannot fake it',async()=>{
  const {runInNewContext}=await import('node:vm');
  const version=config.consent.version;
  function run(userAgent,href,stored=null){
    const store=new Map(stored?[['sv-edition-consent',JSON.stringify(stored)]]:[]),replaced=[],events=[];
    const url=new URL(href);
    const window={
      SVEditionConfig:{...config,consent:{version}},
      localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v))},
      navigator:{userAgent},
      location:{href:url.href,pathname:url.pathname,search:url.search,hash:url.hash},
      history:{state:null,replaceState:(state,title,next)=>replaced.push(next)},
      document:{readyState:'loading',addEventListener(){},querySelector:()=>null},
      dispatchEvent:event=>events.push(event.detail),
      CustomEvent:class{constructor(type,init){this.type=type;this.detail=init.detail;}},
      URL,
    };
    window.window=window;
    runInNewContext(read('editions/cn/edition.js'),window);
    const saved=store.get('sv-edition-consent');
    return {edition:window.SVEdition,saved:saved?JSON.parse(saved):null,replaced,events};
  }
  const android='Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 SilvioShell/cn-android/0.29.9';
  let r=run(android+` SilvioConsent/${version}/declined`,'https://app.example.cn/');
  assert.equal(r.edition.shell,'android');assert.equal(r.saved.decision,'declined');assert.equal(r.saved.source,'android');assert.equal(r.edition.consent.state(),'declined');
  r=run(android+` SilvioConsent/${version}/accepted`,'https://app.example.cn/',{version,decision:'declined',at:'x'});
  assert.equal(r.saved.decision,'declined','an answer already given in the page wins (for example a withdrawal)');
  r=run(android+' SilvioConsent/2000-01-01/accepted','https://app.example.cn/');
  assert.equal(r.saved,null,'an answer to an older policy is not used');
  r=run('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 SilvioShell/cn-ios/0.29.9 SilvioConsent/'+version+'/accepted','https://app.example.cn/');
  assert.equal(r.edition.shell,'ios');assert.equal(r.saved.source,'ios');
  r=run('Mozilla/5.0 SilvioShell/global-android/0.27.1 SilvioConsent/'+version+'/accepted','https://app.example.cn/');
  assert.equal(r.edition.shell,'');assert.equal(r.saved,null,'another edition\'s app is not this one');
  const wechat='Mozilla/5.0 (Linux; Android 14) MicroMessenger/8.0.50 miniProgram/wx0123456789';
  r=run(wechat,`https://app.example.cn/?sv_consent=${version}#account`);
  assert.equal(r.edition.shell,'wechat');assert.equal(r.saved.decision,'accepted');assert.equal(r.saved.source,'wechat');
  assert.deepEqual(r.replaced,['/#account'],'the hand-off is removed from the address');
  r=run('Mozilla/5.0 Chrome/131.0',`https://app.example.cn/?x=1&sv_consent=${version}#account`);
  assert.equal(r.saved,null,'a browser link cannot answer for the person');assert.deepEqual(r.replaced,['/?x=1#account']);
  r=run(wechat,'https://app.example.cn/?sv_consent=2000-01-01');assert.equal(r.saved,null);
  r=run('Mozilla/5.0 Chrome/131.0 SilvioConsent/'+version+'/accepted','https://app.example.cn/');
  assert.equal(r.saved,null,'the answer counts only next to the app marker');
});
