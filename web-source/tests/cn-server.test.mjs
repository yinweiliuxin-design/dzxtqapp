// Mainland China edition server: phone sign-in, sessions, identity hand-off, admin
// whitelist, deletion cooling-off, export, logs, static files, request signing and
// the community rules (age, keyword and content-safety checks, the shared social rules, video switch, log search)
// and the WeChat mini program sign-in with its one-time web-view ticket.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {execFileSync} from 'node:child_process';
import {cpSync,mkdtempSync,readFileSync,rmSync,existsSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createApp,CSP} from '../server-cn/server.mjs';
import {openDatabase,migrate} from '../server-cn/sqlite.mjs';
import {createSms,aliyunSignature,tencentAuthorization} from '../server-cn/sms.mjs';
import {signV4,fileBucket} from '../server-cn/storage.mjs';
import {captchaSvg,captchaAnswer,CAPTCHA_ALPHABET} from '../server-cn/captcha.mjs';
import {normalisePhone,maskPhone,LIMITS} from '../server-cn/auth.mjs';
import {normaliseText,chunks,createSafety,createKeywordList} from '../server-cn/moderation.mjs';
import {createWechat} from '../server-cn/wechat.mjs';
import {loadConfig} from '../server-cn/config.mjs';
import {randomUUID} from 'node:crypto';

const web=join(dirname(fileURLToPath(import.meta.url)),'..');
const DAY=86400000,ADMIN='13900000001';
let staticDir,workDir;
test.before(()=>{
  workDir=mkdtempSync(join(tmpdir(),'silvio-cn-server-'));staticDir=join(workDir,'static');
  execFileSync(process.execPath,['scripts/build-edition.cjs','cn','--out',staticDir],{cwd:web,stdio:'pipe'});
});
test.after(()=>{if(workDir)rmSync(workDir,{recursive:true,force:true});});

async function harness(extra={},over={}){
  let app=null;const clock={now:Date.now()};
  const server=http.createServer((req,res)=>app.handle(req,res));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin=`http://127.0.0.1:${server.address().port}`,dataDir=mkdtempSync(join(workDir,'data-'));
  const config={dev:true,staticDir,dataDir,publicOrigin:origin,secret:'x'.repeat(40),trustProxy:false,appName:'Silvio 小提琴',consentVersion:'2026-12-21',adminPhones:[ADMIN],sessionDays:30,coolingDays:15,logRetentionDays:183,smsDailyLimit:2000,sms:{provider:'mock'},keywordsFile:join(web,'server-cn','keywords.txt'),storage:{kind:'file',dir:join(dataDir,'media')},...extra};
  app=await createApp(config,{sms:createSms({provider:'mock'}),testHooks:true,now:()=>clock.now,...over});
  let cookie='';
  async function call(path,{method='GET',body,headers={},raw=false,keepCookie=true}={}){
    const response=await fetch(origin+path,{method,redirect:'manual',headers:{...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json',Origin:origin}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
    const set=response.headers.get('set-cookie');if(set&&keepCookie){const value=/^sv_sid=([^;]*)/.exec(set)?.[1];cookie=value?'sv_sid='+value:'';}
    if(raw)return response;
    const text=await response.text();let data=null;try{data=JSON.parse(text);}catch{}
    return {status:response.status,data,text,headers:response.headers};
  }
  async function captcha(){const r=await call('/api/auth/captcha');assert.equal(r.status,200);return {id:r.data.id,answer:app.captchaAnswers.get(r.data.id),image:r.data.image};}
  async function sendCode(phone,options={}){const c=await captcha();return call('/api/auth/sms',{method:'POST',body:{phone,captchaId:c.id,captcha:c.answer,agree:true},...options});}
  async function login(phone,age='adult'){
    const sent=await sendCode(phone);assert.equal(sent.status,200,sent.text);
    const code=app.sms.outbox.at(-1).code;const r=await call('/api/auth/verify',{method:'POST',body:{phone,code}});assert.equal(r.status,200,r.text);
    if(age&&r.data.needsAge){const a=await call('/api/auth/age',{method:'POST',body:{ageGroup:age}});assert.equal(a.status,200,a.text);}
    clock.now+=LIMITS.smsCooldownMs+1000;return r.data;
  }
  return {app,server,origin,clock,call,captcha,sendCode,login,get cookie(){return cookie;},set cookie(v){cookie=v;},async close(){await new Promise(r=>server.close(r));app.close();}};
}

test('request signing matches the published Aliyun, Tencent Cloud and AWS examples',()=>{
  const ali=aliyunSignature({AccessKeyId:'testid',Action:'DescribeRegions',Format:'XML',SignatureMethod:'HMAC-SHA1',SignatureNonce:'3ee8c1b8-83d3-44af-a94f-4e0ad82fd6cf',SignatureVersion:'1.0',Timestamp:'2016-02-23T12:46:24Z',Version:'2014-05-26'},'testsecret');
  assert.equal(ali.signature,'OLeaidS1JvxuMvnyHOwuJ+uX5qY=');
  const tc=tencentAuthorization({secretId:'example-secret-id',secretKey:'Gu5t9xGARNpq86cd98joQYCN3EXAMPLE',host:'cvm.tencentcloudapi.com',service:'cvm',action:'DescribeInstances',payload:'{"Limit": 1, "Filters": [{"Values": ["\\u672a\\u547d\\u540d"], "Name": "instance-name"}]}',timestamp:1551113065,signAction:false});
  assert.match(tc.authorization,/Signature=72e494ea809ad7a8c8f7a4507b9bddcbaa8e581f516e8da2f66e2c5a96525168$/);
  const aws=signV4({method:'GET',pathname:'/',headers:{host:'example.amazonaws.com','x-amz-date':'20150830T123600Z'},payloadHash:'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',region:'us-east-1',service:'service',accessKeyId:'AKIDEXAMPLE',secretAccessKey:'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY'});
  assert.match(aws.authorization,/Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31$/);
});

test('SMS providers send the code in the expected request and report failures',async()=>{
  const calls=[];const fetch=async(url,init)=>{calls.push({url,init});return {json:async()=>calls.length===1?{Code:'OK'}:{Code:'isv.BUSINESS_LIMIT_CONTROL',Message:'limit'}};};
  const ali=createSms({provider:'aliyun',accessKeyId:'id',accessKeySecret:'secret',signName:'Silvio',templateCode:'SMS_1'},{fetch,now:()=>Date.parse('2026-12-21T00:00:00Z')});
  await ali.send('13800000000','123456');
  const url=new URL(calls[0].url);assert.equal(url.host,'dysmsapi.aliyuncs.com');assert.equal(url.searchParams.get('PhoneNumbers'),'13800000000');assert.equal(url.searchParams.get('TemplateParam'),'{"code":"123456"}');assert.ok(url.searchParams.get('Signature'));
  await assert.rejects(()=>ali.send('13800000000','123456'),/短信发送失败/);
  const tcCalls=[];const tc=createSms({provider:'tencent',secretId:'id',secretKey:'key',sdkAppId:'1400000000',signName:'Silvio',templateId:'100'},{fetch:async(u,init)=>{tcCalls.push(init);return {json:async()=>({Response:{SendStatusSet:[{Code:'Ok'}]}})};}});
  await tc.send('13800000000','654321');
  const payload=JSON.parse(tcCalls[0].body);assert.deepEqual(payload.PhoneNumberSet,['+8613800000000']);assert.deepEqual(payload.TemplateParamSet,['654321']);
  assert.match(tcCalls[0].headers.Authorization,/^TC3-HMAC-SHA256 Credential=id\/\d{4}-\d{2}-\d{2}\/sms\/tc3_request, SignedHeaders=content-type;host;x-tc-action, Signature=[0-9a-f]{64}$/);
  assert.throws(()=>createSms({provider:'aliyun'}),/缺少配置/);
  assert.throws(()=>createSms({provider:'console'}),/本机开发/);
  assert.equal(createSms({}).configured,false);
});

test('captcha images are drawn with paths only and phone numbers are checked',()=>{
  const answer=captchaAnswer();assert.equal(answer.length,5);assert.ok([...answer].every(c=>CAPTCHA_ALPHABET.includes(c)));
  const svg=captchaSvg(answer);assert.match(svg,/^<svg /);assert.doesNotMatch(svg,/<text|<tspan|font/i);assert.ok(!svg.includes(answer));
  assert.equal(normalisePhone('+86 138-0000-0000'),'13800000000');assert.equal(normalisePhone('8613800000000'),'13800000000');
  assert.equal(normalisePhone('12800000000'),null);assert.equal(normalisePhone('1380000000'),null);assert.equal(normalisePhone(13800000000),null);
  assert.equal(maskPhone('13800001234'),'138****1234');
});

test('phone sign-in: agreement, captcha, SMS code, cookie, age and sign-out',async()=>{
  const h=await harness();
  try{
    const config=await h.call('/api/auth/config');assert.equal(config.data.identityAuthority,'phone');assert.equal(config.data.providers[0].id,'phone');assert.equal(config.data.providers[0].available,true);assert.equal(config.data.coolingDays,15);
    const c=await h.captcha();assert.match(c.image,/^data:image\/svg\+xml;base64,/);
    let r=await h.call('/api/auth/sms',{method:'POST',body:{phone:'13800000000',captchaId:c.id,captcha:c.answer}});assert.equal(r.data.error.code,'AGREEMENT_REQUIRED');
    r=await h.call('/api/auth/sms',{method:'POST',body:{phone:'13800000000',captchaId:c.id,captcha:c.answer,agree:true}});assert.equal(r.data.error.code,'CAPTCHA_INVALID','a captcha works once only, even after a refused request');
    const c2=await h.captcha();r=await h.call('/api/auth/sms',{method:'POST',body:{phone:'13800000000',captchaId:c2.id,captcha:'WRONG',agree:true}});assert.equal(r.data.error.code,'CAPTCHA_INVALID');
    r=await h.call('/api/auth/sms',{method:'POST',body:{phone:'13800000000',captchaId:c2.id,captcha:c2.answer,agree:true}});assert.equal(r.data.error.code,'CAPTCHA_INVALID');
    const c3=await h.captcha();r=await h.call('/api/auth/sms',{method:'POST',body:{phone:'13800000000',captchaId:c3.id,captcha:c3.answer.toLowerCase(),agree:true},headers:{Origin:'https://evil.example'}});assert.equal(r.status,403);
    r=await h.sendCode('13800000000');assert.equal(r.status,200);assert.equal(r.data.cooldownSeconds,60);assert.equal(h.app.sms.outbox.length,1);assert.match(h.app.sms.outbox[0].code,/^\d{6}$/);
    r=await h.sendCode('13800000000');assert.equal(r.status,429);assert.ok(Number(r.headers.get('retry-after'))>0);
    const code=h.app.sms.outbox[0].code,wrong=code==='000000'?'111111':'000000';
    r=await h.call('/api/auth/verify',{method:'POST',body:{phone:'13800000000',code:wrong}});assert.equal(r.data.error.code,'CODE_INVALID');
    r=await h.call('/api/auth/verify',{method:'POST',body:{phone:'13800000000',code}});assert.equal(r.status,200);
    assert.equal(r.data.authenticated,true);assert.equal(r.data.created,true);assert.equal(r.data.needsAge,true);assert.equal(r.data.user.displayName,'138****0000');assert.equal(r.data.account.canPublish,false);
    const set=r.headers.get('set-cookie');assert.match(set,/^sv_sid=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2592000$/);
    r=await h.call('/api/auth/verify',{method:'POST',body:{phone:'13800000000',code}});assert.equal(r.data.error.code,'CODE_INVALID','a code works once only');
    r=await h.call('/api/auth/age',{method:'POST',body:{ageGroup:'teen'}});assert.equal(r.data.account.ageGroup,'teen');assert.equal(r.data.account.canPublish,true);
    r=await h.call('/api/auth/age',{method:'POST',body:{ageGroup:'adult'}});assert.equal(r.status,409);
    const session=await h.call('/api/auth/session');assert.equal(session.data.authenticated,true);assert.equal(session.data.account.isAdmin,false);
    const identity=await h.call('/api/identity');assert.equal(identity.status,200);assert.equal(identity.data.viewer.id,session.data.user.id);
    const spoof=await h.call('/api/identity',{headers:{'oai-authenticated-user-id':'someone-else'}});assert.equal(spoof.data.viewer.id,session.data.user.id,'browser-sent identity headers are replaced');
    const row=h.app.db.get('SELECT phone_hash,phone_enc,phone_masked FROM cn_accounts');assert.ok(!JSON.stringify(row).includes('13800000000'),'the phone number is stored hashed and encrypted');assert.equal(h.app.auth.decryptPhone(row.phone_enc),'13800000000');
    r=await h.call('/api/auth/logout',{method:'POST',body:{}});assert.equal(r.data.authenticated,false);assert.match(r.headers.get('set-cookie'),/Max-Age=0/);
    assert.equal((await h.call('/api/identity')).status,401);
    assert.equal(h.app.db.get('SELECT COUNT(*) AS n FROM cn_sessions').n,0);
  }finally{await h.close();}
});

test('code attempts, per-phone and per-IP limits stop guessing and SMS abuse',async()=>{
  const h=await harness();
  try{
    await h.sendCode('13800000002');const code=h.app.sms.outbox[0].code,wrong=code==='000000'?'111111':'000000';
    for(let i=0;i<LIMITS.codeAttempts;i++)await h.call('/api/auth/verify',{method:'POST',body:{phone:'13800000002',code:wrong}});
    let r=await h.call('/api/auth/verify',{method:'POST',body:{phone:'13800000002',code}});assert.equal(r.data.error.code,'CODE_INVALID','the code is void after 5 wrong tries');
    for(let i=0;i<LIMITS.smsPerPhonePerHour-1;i++){h.clock.now+=LIMITS.smsCooldownMs+1;r=await h.sendCode('13800000002');assert.equal(r.status,200,r.text);}
    h.clock.now+=LIMITS.smsCooldownMs+1;r=await h.sendCode('13800000002');assert.equal(r.status,429);assert.match(r.data.error.message,/太频繁/);
    for(let i=0;i<LIMITS.smsPerIpPerHour-LIMITS.smsPerPhonePerHour;i++){r=await h.sendCode('1380000010'+i);assert.equal(r.status,200,r.text);}
    r=await h.sendCode('13800000199');assert.equal(r.status,429,'one address cannot request codes for many numbers');
  }finally{await h.close();}
});

test('admin access follows the phone whitelist',async()=>{
  const h=await harness();
  try{
    let r=await h.call('/admin',{raw:true});assert.equal(r.status,302);assert.equal(r.headers.get('location'),'/login.html?return_to=%2Fadmin');
    assert.equal((await h.call('/admin.js',{raw:true})).status,401);
    await h.login('13800000003');
    assert.equal((await h.call('/admin.html',{raw:true})).status,403);assert.equal((await h.call('/api/admin/state')).status,403);
    for(const path of ['/admin-cn.html','/admin-cn.js','/library-admin.js','/developer.html','/developer.js'])assert.equal((await h.call(path,{raw:true})).status,403,path);
    assert.equal((await h.call('/api/admin/developer')).status,403);
    await h.call('/api/auth/logout',{method:'POST',body:{}});
    const admin=await h.login(ADMIN);assert.equal(admin.account.isAdmin,true);
    r=await h.call('/admin.html',{raw:true});assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'private, no-store');
    r=await h.call('/api/admin/state');assert.equal(r.status,200,r.text);const pieces=r.data.catalog.length;
    r=await h.call('/admin-cn.html',{raw:true});assert.equal(r.status,200);assert.match(await r.text(),/合规管理 · Silvio 小提琴/);
    r=await h.call('/developer',{raw:true});assert.equal(r.status,200);r=await h.call('/api/admin/developer');assert.equal(r.status,200,r.text);assert.equal(r.data.edition,'mainland');assert.equal(r.data.release,JSON.parse(readFileSync(join(web,'release.json'),'utf8')).label);assert.equal(r.data.database,'ready');assert.equal(r.data.songs,pieces,'only the pieces this edition carries');
    h.cookie='';r=await h.call('/developer',{raw:true});assert.equal(r.status,302);assert.equal(r.headers.get('location'),'/login.html?return_to=%2Fdeveloper');
    r=await h.call('/admin-cn.html',{raw:true});assert.equal(r.status,302);assert.equal(r.headers.get('location'),'/login.html?return_to=%2Fadmin-cn.html');
    assert.equal((await h.call('/admin-cn.js',{raw:true})).status,401);
  }finally{await h.close();}
});

test('deletion: 15-day cooling-off, writes frozen, cancel, then everything purged',async()=>{
  const h=await harness();
  try{
    const me=await h.login('13800000004');const id=me.user.id;
    let r=await h.call('/api/presets');assert.equal(r.status,200,r.text);
    const db=h.app.db,now=new Date().toISOString();
    const other=(await (async()=>{h.cookie='';const o=await h.login('13800000005');return o.user.id;})());
    db.run("INSERT OR IGNORE INTO community_users (id,name,disabled,version,created_at,updated_at,mutation_token) VALUES (?,'琴友',0,1,?,?,'')",other,now,now);
    db.run("INSERT INTO community_posts (id,user_id,client_request_id,request_hash,title,text,status,created_at,updated_at,mutation_token) VALUES ('p1',?,'c1','h','我的练习','内容','published',?,?,'m')",id,now,now);
    db.run("INSERT INTO community_comments (id,post_id,user_id,client_request_id,request_hash,text,status,created_at,updated_at,mutation_token) VALUES ('c1','p1',?,'c1','h','好听','published',?,?,'m')",other,now,now);
    db.run("INSERT INTO community_media (id,user_id,object_key,mime,size,created_at,mutation_token) VALUES ('m1',?,'community/m1.png','image/png',4,?,'m')",id,now);
    await h.app.bucket.put('community/m1.png',new Uint8Array([1,2,3,4]));
    // Another person's post, on which this account commented; that person quotes, answers, follows and saves.
    db.run("INSERT INTO community_posts (id,user_id,client_request_id,request_hash,title,text,status,created_at,updated_at,mutation_token) VALUES ('p2',?,'c2','h','','引用你的练习','published',?,?,'m')",other,now,now);
    for(const [cid,who,text] of [['c2',id,'我的评论'],['c3',other,'回复你']])db.run("INSERT INTO community_comments (id,post_id,user_id,client_request_id,request_hash,text,status,created_at,updated_at,mutation_token) VALUES (?,'p2',?,?,'h',?,'published',?,?,'m')",cid,who,cid,text,now,now);
    db.run("INSERT INTO community_post_quotes VALUES ('p2','p1')");db.run("INSERT INTO community_comment_replies VALUES ('c3','c2')");
    for(const [a,b] of [[id,other],[other,id]]){db.run('INSERT INTO community_follows VALUES (?,?,?)',a,b,now);db.run('INSERT INTO community_blocks VALUES (?,?,?)',a,b,now);}
    db.run("INSERT INTO community_bookmarks VALUES (?,'p1',?)",other,now);db.run("INSERT INTO community_bookmarks VALUES (?,'p2',?)",id,now);
    for(const who of [id,other]){h.cookie='';await h.login(who===id?'13800000004':'13800000005',null);assert.equal((await list(h,'?view=notifications')).status,200);}
    db.run("INSERT INTO user_preset_backups (user_id,presets_json,updated_at,mutation_token) VALUES (?,'[]',?,'m')",id,now);
    h.cookie='';await h.login('13800000004',null);
    r=await h.call('/api/auth/deletion',{method:'POST',body:{action:'request'}});assert.equal(r.status,200);
    const purgeAfter=Date.parse(r.data.account.deletion.purgeAfter)-Date.parse(r.data.account.deletion.requestedAt);assert.equal(purgeAfter,15*DAY);assert.equal(r.data.account.canPublish,false);
    r=await h.call('/api/presets',{method:'POST',body:{}});assert.equal(r.status,403);assert.equal(r.data.error.code,'ACCOUNT_DELETION_PENDING');
    assert.equal((await h.call('/api/presets')).status,200,'reading stays possible during the cooling-off period');
    r=await h.call('/api/auth/deletion',{method:'POST',body:{action:'cancel'}});assert.equal(r.data.account.deletion,null);
    await h.call('/api/auth/deletion',{method:'POST',body:{action:'request'}});
    h.clock.now+=14*DAY;let swept=await h.app.sweep();assert.equal(swept.purged,0);
    h.clock.now+=1*DAY+60000;swept=await h.app.sweep();assert.equal(swept.purged,1);
    for(const [sql,n] of [['SELECT COUNT(*) AS n FROM cn_accounts WHERE id=?',0],['SELECT COUNT(*) AS n FROM community_posts WHERE user_id=?',0],['SELECT COUNT(*) AS n FROM community_media WHERE user_id=?',0],['SELECT COUNT(*) AS n FROM user_preset_backups WHERE user_id=?',0],['SELECT COUNT(*) AS n FROM community_users WHERE id=?',0],['SELECT COUNT(*) AS n FROM cn_sessions WHERE account_id=?',0]])assert.equal(db.get(sql,id).n,n,sql);
    assert.equal(db.get("SELECT COUNT(*) AS n FROM community_comments WHERE post_id='p1'").n,0,'comments under a purged post go with it');
    for(const table of ['community_post_quotes','community_comment_replies','community_follows','community_blocks','community_bookmarks','community_notifications'])assert.equal(db.get('SELECT COUNT(*) AS n FROM '+table).n,0,table);
    assert.deepEqual(db.all('SELECT user_id FROM community_social_profiles').map(row=>row.user_id),[other]);
    assert.equal(db.get("SELECT text FROM community_posts WHERE id='p2'").text,'引用你的练习','the other person keeps their post');assert.deepEqual(db.all("SELECT id FROM community_comments WHERE post_id='p2'").map(row=>row.id),['c3'],'and their reply');assert.deepEqual(db.all('PRAGMA foreign_key_check'),[]);
    assert.equal(await h.app.bucket.head('community/m1.png'),null,'stored files are deleted');
    assert.equal(db.get('SELECT COUNT(*) AS n FROM cn_accounts WHERE id=?',other).n,1,'other accounts stay');
    assert.ok(db.get("SELECT COUNT(*) AS n FROM cn_logs WHERE kind='account-purged' AND account_id=?",id).n===1);
    assert.equal((await h.call('/api/auth/session')).data.authenticated,false);
  }finally{await h.close();}
});

test('export returns the account owner\'s data as a download, at most 5 times a day',async()=>{
  const h=await harness();
  try{
    assert.equal((await h.call('/api/auth/export')).status,401);
    const me=await h.login('13800000006','child');
    const now=new Date().toISOString();
    h.app.db.run("INSERT OR IGNORE INTO community_users (id,name,disabled,version,created_at,updated_at,mutation_token) VALUES (?,'琴友',0,1,?,?,'')",me.user.id,now,now);
    h.app.db.run("INSERT INTO community_posts (id,user_id,client_request_id,request_hash,title,text,status,created_at,updated_at,mutation_token) VALUES ('p9',?,'c9','h','标题','正文','published',?,?,'secret-token')",me.user.id,now,now);
    let r=await h.call('/api/auth/export');assert.equal(r.status,200);
    assert.match(r.headers.get('content-disposition'),/^attachment; filename="silvio-data-\d{8}\.json"$/);
    assert.equal(r.data.format,'silvio-cn-export-v1');assert.equal(r.data.account.phone,'13800000006');assert.equal(r.data.account.ageGroup,'child');
    assert.equal(r.data.community.posts[0].title,'标题');assert.ok(!r.text.includes('secret-token'),'internal fields are left out');
    assert.ok(r.data.loginHistory.some(e=>e.kind==='register'));
    for(let i=1;i<LIMITS.exportsPerDay;i++)assert.equal((await h.call('/api/auth/export')).status,200);
    assert.equal((await h.call('/api/auth/export')).status,429);
  }finally{await h.close();}
});

test('access log records API calls and is kept for at least 6 months',async()=>{
  const h=await harness();
  try{
    const me=await h.login('13800000007');await h.call('/api/identity');
    const rows=h.app.db.all("SELECT * FROM cn_logs WHERE kind='api' AND path='/api/identity'");assert.equal(rows.length,1);assert.equal(rows[0].account_id,me.user.id);assert.equal(rows[0].status,200);assert.equal(rows[0].ip,'127.0.0.1');
    const old=new Date(h.clock.now-184*DAY).toISOString(),kept=new Date(h.clock.now-179*DAY).toISOString();
    h.app.db.run("INSERT INTO cn_logs (at,kind) VALUES (?,'old')",old);h.app.db.run("INSERT INTO cn_logs (at,kind) VALUES (?,'kept')",kept);
    h.app.db.run("INSERT OR IGNORE INTO community_users (id,name,disabled,version,created_at,updated_at,mutation_token) VALUES (?,'琴友',0,1,?,?,'')",me.user.id,old,old);
    for(const [id,status] of [['r-done','resolved'],['r-open','open']])h.app.db.run("INSERT INTO community_reports (id,user_id,target_type,target_id,reason,status,resolution,version,created_at,updated_at,mutation_token) VALUES (?,?,'post','p','r',?,'',1,?,?,'m')",id,me.user.id,status,old,old);
    await h.app.sweep();
    assert.deepEqual(h.app.db.all('SELECT id FROM community_reports').map(r=>r.id),['r-open'],'handled reports go after 6 months; open ones stay');
    assert.equal(h.app.db.get("SELECT COUNT(*) AS n FROM cn_logs WHERE kind='old'").n,0);assert.equal(h.app.db.get("SELECT COUNT(*) AS n FROM cn_logs WHERE kind='kept'").n,1);
    assert.ok(!JSON.stringify(h.app.db.all('SELECT detail FROM cn_logs')).includes('13800000007'),'logs carry masked numbers only');
  }finally{await h.close();}
});

test('static files: security headers, ranges, no path escapes, sign-out link',async()=>{
  const h=await harness();
  try{
    let r=await h.call('/',{raw:true});assert.equal(r.status,200);assert.equal(r.headers.get('content-security-policy'),CSP);assert.equal(r.headers.get('x-content-type-options'),'nosniff');
    assert.match(await r.text(),/Silvio 小提琴/);
    r=await h.call('/sw.js',{raw:true});assert.equal(r.headers.get('service-worker-allowed'),'/');
    const etag=r.headers.get('etag');r=await h.call('/sw.js',{raw:true,headers:{'If-None-Match':etag}});assert.equal(r.status,304);
    r=await h.call('/icons/icon-512.png',{raw:true,headers:{Range:'bytes=0-7'}});assert.equal(r.status,206);assert.deepEqual([...new Uint8Array(await r.arrayBuffer())],[137,80,78,71,13,10,26,10]);
    for(const bad of ['/../package.json','/%2e%2e/package.json','/.openai/hosting.json','/server/index.js'])assert.equal((await h.call(bad,{raw:true})).status,404,bad);
    assert.equal((await h.call('/',{raw:true,method:'POST'})).status,405);
    await h.login('13800000008');const before=h.cookie;
    r=await h.call('/auth/signout?return_to=%2F%23account',{raw:true,headers:{'Sec-Fetch-Site':'cross-site'},keepCookie:false});assert.equal(r.status,302);assert.equal(r.headers.get('set-cookie'),null,'cross-site sign-out links do nothing');
    h.cookie=before;r=await h.call('/auth/signout?return_to=%2F%23account',{raw:true,headers:{'Sec-Fetch-Site':'same-origin'}});assert.equal(r.headers.get('location'),'/#account');assert.match(r.headers.get('set-cookie'),/Max-Age=0/);
    r=await h.call('/auth/signout?return_to=https%3A%2F%2Fevil.example',{raw:true});assert.equal(r.headers.get('location'),'/');
    assert.equal((await h.call('/api/identity')).status,401);
  }finally{await h.close();}
});

test('file storage keeps objects inside its folder and serves byte ranges',async()=>{
  const dir=mkdtempSync(join(workDir,'bucket-')),bucket=fileBucket(dir);
  await bucket.put('community/a.bin',new Uint8Array([1,2,3,4,5]));
  assert.deepEqual((await bucket.head('community/a.bin')),{size:5});
  const part=await bucket.get('community/a.bin',{range:{offset:1,length:3}});assert.deepEqual([...part.body],[2,3,4]);assert.deepEqual(part.range,{offset:1,length:3});
  await assert.rejects(()=>bucket.put('../x',new Uint8Array([1])),/Invalid object key/);
  await bucket.delete('community/a.bin');await bucket.delete('community/a.bin');assert.equal(await bucket.head('community/a.bin'),null);
});

/* ---- Community rules ---- */
const act=(h,body)=>h.call('/api/community/action',{method:'POST',body});
const social=(h,body,headers)=>h.call('/api/community/social',{method:'POST',body,headers});
const list=(h,query)=>h.call('/api/community/social'+query);
async function draft(h,title='今天练了音阶',text='换把还不稳，继续练。',extra={}){
  const r=await act(h,{type:'post-save',clientRequestId:randomUUID(),title,text,topic:'practice',attachments:[],rightsConfirmed:false,...extra});
  assert.equal(r.status,200,r.text);return r.data.result;
}
async function publish(h,adminCookie,userCookie,title){
  const post=await draft(h,title);
  let r=await act(h,{type:'post-submit',id:post.id,version:post.version});assert.equal(r.status,200,r.text);
  const back=h.cookie;h.cookie=adminCookie;
  r=await h.call('/api/admin/action',{method:'POST',body:{type:'moderate',targetType:'post',id:post.id,version:r.data.result.version,action:'approve'}});assert.equal(r.status,200,r.text);
  h.cookie=userCookie??back;return post.id;
}

test('keyword matching ignores spacing, punctuation and width; long text is split for the cloud checks',()=>{
  assert.equal(normaliseText(' 加 微·信 ＶＸ！'),'加微信vx');
  const list=createKeywordList(join(web,'server-cn','keywords.txt'));
  assert.ok(list.info().count>=20);
  assert.deepEqual(list.match('练琴请加 微-信 abc'),['加微信']);
  assert.deepEqual(list.match('今天练了《梁祝》的开头'),[],'ordinary practice notes pass');
  assert.deepEqual(chunks('一二三四五',{chars:2}),['一二','三四','五']);
  assert.deepEqual(chunks('ab一',{bytes:4}),['ab','一']);
});

test('content-safety services get the expected requests and their answers are mapped',async()=>{
  const calls=[];
  const tencent=createSafety({provider:'tencent',secretId:'id',secretKey:'key'},{now:()=>Date.parse('2026-12-21T00:00:00Z'),fetch:async(url,init)=>{calls.push({url,init});return {json:async()=>({Response:{Suggestion:calls.length===1?'Review':'Block',Label:'Ad',SubLabel:''}})};}});
  let r=await tencent.text('练琴群','post-1');assert.deepEqual(r,{suggestion:'review',labels:['Ad']});
  assert.equal(calls[0].url,'https://tms.tencentcloudapi.com/');assert.equal(calls[0].init.headers['X-TC-Action'],'TextModeration');
  assert.equal(Buffer.from(JSON.parse(calls[0].init.body).Content,'base64').toString(),'练琴群');
  assert.match(calls[0].init.headers.Authorization,/Credential=id\/2026-12-21\/tms\/tc3_request/);
  r=await tencent.image(new Uint8Array([1,2,3]),'image-1');assert.equal(r.suggestion,'block');
  assert.equal(calls[1].url,'https://ims.tencentcloudapi.com/');assert.equal(JSON.parse(calls[1].init.body).FileContent,'AQID');
  const logs=[];const broken=createSafety({provider:'tencent',secretId:'id',secretKey:'key'},{log:e=>logs.push(e),fetch:async()=>({json:async()=>({Response:{Error:{Code:'AuthFailure',Message:'bad'}}})})});
  assert.equal((await broken.text('x','d')).suggestion,'error','a service failure never blocks; people still review');assert.equal(logs[0].kind,'safety-error');
  const aliCalls=[];const aliyun=createSafety({provider:'aliyun',accessKeyId:'id',accessKeySecret:'secret'},{fetch:async(url,init)=>{aliCalls.push({url,init});return {json:async()=>({Code:200,Data:{labels:aliCalls.length===1?'':'ad'}})};}});
  r=await aliyun.text('x'.repeat(700),'post-2');assert.deepEqual(r,{suggestion:'block',labels:['ad']});assert.equal(aliCalls.length,2,'600 characters per request');
  const form=new URLSearchParams(aliCalls[0].init.body);assert.equal(form.get('Action'),'TextModeration');assert.equal(form.get('Service'),'comment_detection');assert.equal(JSON.parse(form.get('ServiceParameters')).content.length,600);assert.ok(form.get('Signature'));
  assert.equal((await aliyun.image()).suggestion,'unchecked');
  assert.equal((await createSafety({}).text('x')).suggestion,'unchecked');
  assert.throws(()=>createSafety({provider:'other'}),/只能是/);
});

test('under-14s and accounts without an age can read the community but not post, comment or like',async()=>{
  const h=await harness();
  try{
    const admin=await h.login(ADMIN),adminCookie=h.cookie;
    h.cookie='';await h.login('13800000011');const adultCookie=h.cookie;
    const postId=await publish(h,adminCookie,adultCookie,'公开的练习');
    h.cookie='';await h.login('13800000012','child');
    let r=await h.call('/api/community/state');assert.equal(r.status,200,r.text);
    assert.equal(r.data.settings.postingEnabled,false);assert.equal(r.data.settings.commentsEnabled,false);assert.equal(r.data.settings.likesEnabled,false);
    assert.equal(r.data.settings.readOnlyReason,'未满 14 周岁的用户只能浏览社区，不能发帖、评论、点赞和关注。');
    assert.ok(r.data.posts.some(p=>p.id===postId),'reading is allowed');
    for(const body of [{type:'post-save',clientRequestId:randomUUID(),title:'a',text:'b',topic:'practice',attachments:[],rightsConfirmed:false},{type:'comment-create',postId,text:'好听',clientRequestId:randomUUID()},{type:'like-set',postId,liked:true},{type:'profile-save',name:'小琴手'}]){
      r=await act(h,body);assert.equal(r.status,403,body.type);assert.equal(r.data.error.code,'MINOR_READ_ONLY');
    }
    const authorKey=(await list(h,'?view=post&id='+postId)).data.post.authorKey;
    for(const body of [{type:'quote-create',postId,text:'好听',clientRequestId:randomUUID(),rightsConfirmed:true},{type:'reply-create',postId,parentCommentId:randomUUID(),text:'好听',clientRequestId:randomUUID()},{type:'follow-set',authorKey,followed:true}]){r=await social(h,body);assert.equal(r.data.error.code,'MINOR_READ_ONLY',body.type);}
    for(const body of [{type:'bookmark-set',postId,saved:true},{type:'follow-set',authorKey,followed:false},{type:'block-set',authorKey,blocked:true},{type:'block-set',authorKey,blocked:false},{type:'notification-read',all:true}])assert.equal((await social(h,body)).status,200,'children may still '+body.type);
    r=await h.call('/api/community/media',{method:'POST',raw:true,headers:{'Content-Type':'image/png',Origin:h.origin},body:undefined});assert.equal(r.status,403);
    r=await act(h,{type:'report-create',targetType:'post',targetId:postId,reason:'内容不适合'});assert.equal(r.status,200,'children can still report');
    r=await act(h,{type:'onboarding-save',guideVersion:2,step:1,status:'in-progress'});assert.notEqual(r.status,403,'learning progress is not community content');
    h.cookie='';await h.login('13800000013',null);
    r=await h.call('/api/community/state');assert.match(r.data.settings.readOnlyReason,/确认年龄段/);
    r=await act(h,{type:'like-set',postId,liked:true});assert.equal(r.data.error.code,'AGE_REQUIRED');
    h.cookie='';r=await h.call('/api/community/public');assert.equal(r.data.settings.readOnlyReason,undefined);
    assert.ok(admin);
  }finally{await h.close();}
});

test('keyword list and content-safety service run before content reaches the review queue',async()=>{
  let answer={suggestion:'review',labels:['Ad']};const checked=[];
  const safety={provider:'test',configured:true,images:true,async text(content,id){checked.push(['text',content,id]);return answer;},async image(bytes,id){checked.push(['image',bytes.length,id]);return {suggestion:'pass',labels:[]};}};
  const h=await harness({},{safety});
  try{
    await h.login('13800000021');
    let r=await act(h,{type:'post-save',clientRequestId:randomUUID(),title:'招生',text:'想学琴请加 微·信',topic:'practice',attachments:[],rightsConfirmed:false});
    assert.equal(r.status,422);assert.equal(r.data.error.code,'CONTENT_BLOCKED');assert.doesNotMatch(r.text,/微信/,'the matched word is not revealed');
    assert.equal(checked.length,0,'drafts are checked against the keyword list only');
    const post=await draft(h);
    const png=Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b70000000049454e44ae426082','hex');
    r=await h.call('/api/community/media',{method:'POST',raw:true,headers:{'Content-Type':'image/png',Origin:h.origin},body:undefined});
    const upload=await fetch(h.origin+'/api/community/media',{method:'POST',headers:{Cookie:h.cookie,'Content-Type':'image/png',Origin:h.origin},body:png});assert.equal(upload.status,201);const media=(await upload.json()).media;
    r=await act(h,{type:'post-save',id:post.id,version:post.version,clientRequestId:randomUUID(),title:post.title,text:post.text,topic:'practice',attachments:[{kind:'media',mediaId:media.id,url:media.url,mime:media.mime,size:media.size}],rightsConfirmed:true});assert.equal(r.status,200,r.text);
    r=await act(h,{type:'post-submit',id:post.id,version:r.data.result.version});assert.equal(r.status,200,r.text);assert.equal(r.data.result.status,'pending');
    assert.deepEqual(checked.map(c=>c[0]),['text','image']);assert.match(checked[0][1],/今天练了音阶/);assert.equal(checked[1][1],png.length);
    let row=h.app.db.get("SELECT * FROM cn_moderation WHERE target_type='post' AND target_id=?",post.id);assert.equal(row.suggestion,'review');assert.equal(row.labels,'Ad');
    answer={suggestion:'block',labels:['Porn']};
    const second=await draft(h,'第二篇','正文');
    r=await act(h,{type:'post-submit',id:second.id,version:second.version});assert.equal(r.status,422);assert.equal(r.data.error.code,'CONTENT_BLOCKED');
    assert.equal(h.app.db.get('SELECT status FROM community_posts WHERE id=?',second.id).status,'draft','a refused post stays a private draft');
    assert.ok(h.app.db.get("SELECT COUNT(*) AS n FROM cn_logs WHERE kind='content-blocked'").n>=2);
    assert.ok(!JSON.stringify(h.app.db.all("SELECT detail FROM cn_logs WHERE kind='content-blocked'")).includes('微信'),'logs keep the reason, not the content');
    r=await act(h,{type:'profile-save',name:'加微信送谱'});assert.equal(r.status,422);assert.match(r.data.error.message,/昵称/);
    answer={suggestion:'pass',labels:[]};
    r=await act(h,{type:'profile-save',name:'练琴的小周'});assert.equal(r.status,200,r.text);
    const used=checked.length;for(let i=0;i<70&&checked.length-used<70;i++){r=await act(h,{type:'profile-save',name:'琴友'+i});if(r.status===429)break;}
    assert.equal(r.status,429,'paid checks are limited per account');assert.equal(r.data.error.code,'RATE_LIMITED');
  }finally{await h.close();}
});

test('follows, saves, quotes, replies, notices and blocks use the shared rules on the mainland server',async()=>{
  const h=await harness();
  try{
    await h.login(ADMIN);const adminCookie=h.cookie,db=h.app.db;
    const approve=async(targetType,id)=>{const back=h.cookie;h.cookie=adminCookie;const row=db.get(`SELECT version FROM ${targetType==='post'?'community_posts':'community_comments'} WHERE id=?`,id),r=await h.call('/api/admin/action',{method:'POST',body:{type:'moderate',targetType,id,version:row.version,action:'approve'}});assert.equal(r.status,200,r.text);h.cookie=back;};
    h.cookie='';const author=await h.login('13800000031');const authorCookie=h.cookie;
    const postId=await publish(h,adminCookie,authorCookie,'甲的练习');
    let r=await act(h,{type:'profile-save',name:'作者甲'});assert.equal(r.status,200,r.text);
    const authorKey=(await list(h,'?view=post&id='+postId)).data.post.authorKey;
    r=await social(h,{type:'block-set',authorKey,blocked:true});assert.equal(r.status,422);assert.equal(r.data.error.code,'CANNOT_BLOCK_SELF');
    h.cookie='';const reader=await h.login('13800000032'),readerCookie=h.cookie;
    // quotes and replies go through the keyword list and are recorded for the review
    r=await social(h,{type:'quote-create',postId,text:'想学琴请加 微·信',clientRequestId:randomUUID(),rightsConfirmed:true});assert.equal(r.status,422);assert.equal(r.data.error.code,'CONTENT_BLOCKED');
    r=await social(h,{type:'quote-create',postId,text:'我也练这一段',clientRequestId:randomUUID(),rightsConfirmed:true});assert.equal(r.status,200,r.text);const quoteId=r.data.result.id;
    assert.equal(db.get("SELECT suggestion FROM cn_moderation WHERE target_type='post' AND target_id=?",quoteId).suggestion,'unchecked');await approve('post',quoteId);
    r=await act(h,{type:'comment-create',postId,text:'换把很稳',clientRequestId:randomUUID()});const commentId=r.data.result.id;await approve('comment',commentId);
    h.cookie=authorCookie;r=await social(h,{type:'reply-create',postId,parentCommentId:commentId,text:'加 微 信 聊',clientRequestId:randomUUID()});assert.equal(r.data.error.code,'CONTENT_BLOCKED');
    r=await social(h,{type:'reply-create',postId,parentCommentId:commentId,text:'谢谢',clientRequestId:randomUUID()});assert.equal(r.status,200,r.text);assert.ok(db.get("SELECT id FROM cn_moderation WHERE target_type='comment' AND target_id=?",r.data.result.id));await approve('comment',r.data.result.id);
    assert.deepEqual((await list(h,'?view=notifications')).data.notifications.map(n=>n.type).sort(),['comment','quote']);
    h.cookie=readerCookie;assert.deepEqual((await list(h,'?view=notifications')).data.notifications.map(n=>n.type),['reply']);
    for(const body of [{type:'follow-set',authorKey,followed:true},{type:'bookmark-set',postId,saved:true}]){r=await social(h,body);assert.equal(r.status,200,r.text);}
    r=await h.call('/api/auth/export');const own=r.data.community;assert.deepEqual(own.following.map(f=>f.name),['作者甲']);assert.deepEqual(own.savedPosts.map(s=>s.post_id),[postId]);assert.equal(own.quotes[0].source_post_id,postId);assert.equal(own.notifications[0].kind,'reply');
    // a block works both ways, in every list
    r=await social(h,{type:'block-set',authorKey,blocked:true},{Origin:'https://evil.example'});assert.equal(r.status,403);
    r=await social(h,{type:'block-set',authorKey,blocked:true});assert.equal(r.status,200,r.text);
    r=await list(h,'?view=blocks');assert.deepEqual(r.data.blocks.map(b=>b.name),['作者甲']);assert.ok(!r.text.includes(author.user.id),'the blocked account id is not shown');
    r=await h.call('/api/community/state');assert.ok(!r.data.posts.some(p=>p.id===postId),'their posts are hidden');assert.equal((await act(h,{type:'like-set',postId,liked:true})).status,404);
    h.cookie=authorCookie;r=await h.call('/api/community/state');assert.ok(!r.data.posts.some(p=>p.id===quoteId),'and the other way round');assert.ok(r.data.posts.some(p=>p.id===postId));
    h.cookie=adminCookie;assert.equal((await h.call('/api/cn-admin/state')).data.counts.blocks,1);h.cookie=readerCookie;
    r=await h.call('/api/auth/export');assert.deepEqual(r.data.community.blockedUsers.map(b=>b.name),['作者甲']);assert.deepEqual(r.data.community.following,[],'a block ends the follow');
    r=await social(h,{type:'block-set',authorKey,blocked:false});assert.equal(r.status,200);assert.deepEqual((await list(h,'?view=blocks')).data.blocks,[]);
    r=await h.call('/api/community/state');assert.ok(r.data.posts.some(p=>p.id===postId),'visible again after unblocking');
    assert.deepEqual(db.all("SELECT kind FROM cn_logs WHERE kind IN ('block','unblock') ORDER BY id").map(row=>row.kind),['block','unblock']);
    h.cookie='';r=await list(h,'?view=blocks');assert.equal(r.status,401);assert.match(r.data.signInPath,/^\/login\.html\?return_to=/);assert.equal((await h.call('/api/community/blocks')).status,401,'the old address is gone');
    await social(Object.assign(h,{cookie:readerCookie}),{type:'block-set',authorKey,blocked:true});
    await h.app.auth.purgeAccount(reader.user.id);assert.equal(db.get('SELECT COUNT(*) AS n FROM community_blocks').n,0);
  }finally{await h.close();}
});

test('an install that already has a block list keeps it when it moves to the shared table',()=>{
  const own=join(web,'server-cn','migrations'),drizzle=join(web,'drizzle'),before=mkdtempSync(join(workDir,'before-')),at='2026-12-21T00:00:00.000Z';
  cpSync(own,join(before,'own'),{recursive:true});rmSync(join(before,'own','0004_cn_shared_blocks.sql'));cpSync(drizzle,join(before,'drizzle'),{recursive:true});
  const file=join(before,'drizzle','meta','_journal.json'),journal=JSON.parse(readFileSync(file,'utf8'));writeFileSync(file,JSON.stringify({...journal,entries:journal.entries.filter(entry=>entry.idx<6)}));
  const db=openDatabase(':memory:');
  try{
    migrate(db,{drizzleDir:join(before,'drizzle'),ownDir:join(before,'own')});
    for(const id of ['a','b','c'])db.run('INSERT INTO community_users (id,created_at,updated_at) VALUES (?,?,?)',id,at,at);
    for(const [id,who,whom] of [['1','a','b'],['2','b','a'],['3','a','gone']])db.run('INSERT INTO cn_blocks (id,user_id,blocked_id,created_at) VALUES (?,?,?,?)',id,who,whom,at);
    assert.deepEqual(migrate(db,{drizzleDir:drizzle,ownDir:own}),['drizzle/0006_library_profiles','drizzle/0007_community_social','cn/0004_cn_shared_blocks.sql']);
    assert.deepEqual(db.all('SELECT blocker_id,blocked_id,created_at FROM community_blocks ORDER BY blocker_id'),[{blocker_id:'a',blocked_id:'b',created_at:at},{blocker_id:'b',blocked_id:'a',created_at:at}]);
    assert.equal(db.get("SELECT COUNT(*) AS n FROM sqlite_master WHERE name LIKE 'cn_blocks%'").n,0);assert.equal(db.get('SELECT COUNT(*) AS n FROM community_social_profiles').n,3,'everybody has a key, so every entry can be lifted');
    assert.deepEqual(db.all('PRAGMA foreign_key_check'),[]);
  }finally{db.close();}
});

test('video uploads stay off until an administrator confirms the licence',async()=>{
  const h=await harness();
  try{
    await h.login(ADMIN);const adminCookie=h.cookie;
    h.cookie='';const me=await h.login('13800000041');
    let r=await h.call('/api/community/state');assert.equal(r.data.settings.videoUploadsEnabled,false);
    r=await h.call('/api/community/videos',{method:'POST',raw:true,headers:{'Content-Type':'video/mp4',Origin:h.origin}});assert.equal(r.status,403);assert.equal((await r.json()).error.code,'VIDEO_DISABLED');
    r=await act(h,{type:'post-save',clientRequestId:randomUUID(),title:'视频',text:'正文',topic:'work',attachments:[{kind:'video',mediaId:randomUUID()}],rightsConfirmed:true});assert.equal(r.status,403);assert.equal(r.data.error.code,'VIDEO_DISABLED');
    const now=new Date().toISOString(),vid=randomUUID(),pid=randomUUID();
    h.app.db.run("INSERT OR IGNORE INTO community_users (id,name,disabled,version,created_at,updated_at,mutation_token) VALUES (?,'琴友',0,1,?,?,'')",me.user.id,now,now);
    h.app.db.run("INSERT INTO community_posts (id,user_id,client_request_id,request_hash,title,text,attachments_json,status,created_at,updated_at,mutation_token) VALUES (?,?,?,'h','旧视频帖','正文',?,'published',?,?,'m')",pid,me.user.id,randomUUID(),JSON.stringify([{kind:'video',mediaId:vid,url:'/api/community/videos/'+vid}]),now,now);
    r=await h.call('/api/community/state');assert.deepEqual(r.data.posts.find(p=>p.id===pid).attachments,[],'published videos are not shown while uploads are off');
    assert.deepEqual((await list(h,'?view=clips')).data.posts,[]);assert.deepEqual((await list(h,'')).data.posts.find(p=>p.id===pid).attachments,[]);assert.deepEqual((await list(h,'?view=post&id='+pid)).data.post.attachments,[]);
    assert.equal((await h.call('/api/community/videos/'+vid)).status,403);
    assert.equal((await h.call('/api/cn-admin/state')).status,403,'compliance tools need an administrator');
    h.cookie=adminCookie;
    r=await h.call('/api/cn-admin/settings',{method:'POST',body:{videoUploadsEnabled:true}});assert.equal(r.status,422);assert.equal(r.data.error.code,'LICENSE_CONFIRM_REQUIRED');
    r=await h.call('/api/cn-admin/settings',{method:'POST',body:{videoUploadsEnabled:true,licenseConfirmed:true}});assert.equal(r.status,200,r.text);assert.equal(r.data.settings.videoUploadsEnabled,true);
    assert.equal(h.app.db.get("SELECT COUNT(*) AS n FROM cn_logs WHERE kind='cn-setting'").n,1);
    r=await h.call('/api/community/state');assert.equal(r.data.settings.videoUploadsEnabled,true);assert.equal(r.data.posts.find(p=>p.id===pid).attachments.length,1);assert.deepEqual((await list(h,'?view=clips')).data.posts.map(p=>p.id),[pid]);
    r=await h.call('/api/cn-admin/settings',{method:'POST',body:{videoUploadsEnabled:false}});assert.equal(r.data.settings.videoUploadsEnabled,false);
  }finally{await h.close();}
});

test('compliance tools: machine-check list, keyword test and network log search by phone',async()=>{
  const h=await harness();
  try{
    const user=await h.login('13800000051');await h.call('/api/identity');
    h.cookie='';await h.login(ADMIN);
    let r=await h.call('/api/cn-admin/state');assert.equal(r.status,200,r.text);
    assert.ok(r.data.keywords.count>=20);assert.equal(r.data.safety.configured,false);assert.equal(r.data.logRetentionDays,183);assert.equal(r.data.settings.videoUploadsEnabled,false);
    r=await h.call('/api/cn-admin/keyword-test',{method:'POST',body:{text:'有需要请加我微信，兼职刷单'}});assert.deepEqual(r.data.matches,['加我微信','刷单']);
    r=await h.call('/api/cn-admin/logs');assert.equal(r.status,422);assert.equal(r.data.error.code,'FILTER_REQUIRED');
    r=await h.call('/api/cn-admin/logs?phone=13800000051');assert.equal(r.status,200,r.text);
    assert.ok(r.data.rows.some(row=>row.path==='/api/identity'&&row.accountId===user.user.id));assert.match(r.data.label,/138\*\*\*\*0051/);
    assert.ok(h.app.db.get("SELECT COUNT(*) AS n FROM cn_logs WHERE kind='log-query'").n===1,'searching the log is itself logged');
    r=await h.call('/api/cn-admin/logs?phone=13800000051&format=csv',{raw:true});assert.equal(r.status,200);assert.match(r.headers.get('content-disposition'),/silvio-logs-\d{8}\.csv/);
    const csv=Buffer.from(await r.arrayBuffer());assert.deepEqual([...csv.subarray(0,3)],[0xef,0xbb,0xbf],'BOM so spreadsheet apps read Chinese correctly');assert.ok(csv.subarray(3).toString().startsWith('beijingTime,at,kind,accountId'));
    await h.app.auth.purgeAccount(user.user.id);
    r=await h.call('/api/cn-admin/logs?phone=13800000051');assert.ok(r.data.rows.some(row=>row.kind==='account-purged'),'logs can still be found by phone after the account is deleted');
    r=await h.call('/api/cn-admin/logs?from=2026-13-01');assert.equal(r.status,422);
    h.app.db.run("INSERT INTO cn_logs (at,kind) VALUES ('2026-12-20T16:30:00.000Z','edge')");
    r=await h.call('/api/cn-admin/logs?kind=edge&from=2026-12-21&to=2026-12-21');assert.equal(r.data.count,1,'00:30 Beijing time on the 21st is the 21st');assert.equal(r.data.rows[0].beijingTime,'2026-12-21 00:30:00');
    r=await h.call('/api/cn-admin/logs?kind=edge&to=2026-12-20');assert.equal(r.data.count,0);
  }finally{await h.close();}
});

test('WeChat phone-number sign-in: token caching, code exchange and checks on the answer',async()=>{
  const calls=[];let clock=Date.parse('2026-12-21T00:00:00Z');
  const answers=[
    {access_token:'TOKEN1',expires_in:7200},
    {errcode:0,phone_info:{phoneNumber:'13800000000',purePhoneNumber:'13800000000',countryCode:'86',watermark:{appid:'wx123',timestamp:1}}},
    {errcode:40001,errmsg:'invalid credential'},{access_token:'TOKEN2',expires_in:7200},
    {errcode:0,phone_info:{purePhoneNumber:'13800000001',countryCode:'86',watermark:{appid:'wx123'}}},
    {errcode:40029,errmsg:'invalid code'},
    {errcode:0,phone_info:{purePhoneNumber:'13800000002',countryCode:'86',watermark:{appid:'wx-other'}}},
  ];
  const fetch=async(url,init)=>{calls.push({url,body:JSON.parse(init.body),method:init.method});return {status:200,json:async()=>answers.shift()};};
  const wechat=createWechat({appId:'wx123',appSecret:'secret'},{fetch,now:()=>clock});
  assert.equal(wechat.configured,true);assert.equal(createWechat({}).configured,false);
  assert.deepEqual(await wechat.phoneNumber('code-0001'),{phone:'13800000000',countryCode:'86'});
  assert.equal(calls[0].url,'https://api.weixin.qq.com/cgi-bin/stable_token');assert.deepEqual(calls[0].body,{grant_type:'client_credential',appid:'wx123',secret:'secret',force_refresh:false});
  assert.equal(calls[1].url,'https://api.weixin.qq.com/wxa/business/getuserphonenumber?access_token=TOKEN1');assert.deepEqual(calls[1].body,{code:'code-0001'});
  assert.deepEqual(await wechat.phoneNumber('code-0002'),{phone:'13800000001',countryCode:'86'},'a replaced token is fetched again once');
  assert.equal(calls[2].url.endsWith('access_token=TOKEN1'),true,'the cached token is used first');assert.equal(calls[3].url,'https://api.weixin.qq.com/cgi-bin/stable_token');assert.equal(calls[4].url.endsWith('access_token=TOKEN2'),true);
  await assert.rejects(()=>wechat.phoneNumber('code-0003'),error=>error.code==='code');
  await assert.rejects(()=>wechat.phoneNumber('code-0004'),error=>error.code==='failed'&&/appid/.test(error.detail),'an answer for another mini program is refused');
  assert.equal(calls.filter(c=>c.url.includes('stable_token')).length,2,'the token is cached until shortly before it expires');
  await assert.rejects(()=>createWechat({}).phoneNumber('code-0005'),error=>error.code==='unconfigured');
});

test('WeChat sign-in hands the web-view a one-time ticket that sets the session cookie',async()=>{
  const numbers=new Map([['code-adult-1','13800000300'],['code-new-0001','13800000301'],['code-new-0002','13800000301'],['code-new-0003','13800000301']]);
  const wechat={configured:true,async phoneNumber(code){if(code==='code-foreign-1')return {phone:'2025550100',countryCode:'1'};if(code==='code-broken-1'){const e=Error('微信登录没有完成，请稍后再试。');e.code='failed';e.detail='errcode -1';throw e;}return {phone:numbers.get(code)||'13800000399',countryCode:'86'};}};
  const h=await harness({wechatVerifyFile:{name:'MP_verify_abc123.txt',content:'abc123xyz'}},{wechat});
  const ua={'User-Agent':'Mozilla/5.0 (Linux; Android 14) MicroMessenger/8.0.50 miniProgram/wx123'};
  // wx.request comes from the mini program, not from a page on this site: no Origin header and no cookie.
  const wx=(body)=>fetch(h.origin+'/api/auth/wechat/phone',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(async r=>({status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')}));
  const open=(path,headers=ua)=>fetch(h.origin+path,{redirect:'manual',headers}).then(r=>({status:r.status,location:r.headers.get('location'),cookie:r.headers.get('set-cookie')}));
  try{
    assert.equal((await h.call('/api/auth/config')).data.wechat.configured,true);
    let r=await wx({code:'code-new-0001'});assert.equal(r.status,422);assert.equal(r.data.error.code,'AGREEMENT_REQUIRED');
    r=await wx({code:'bad code!',agree:true});assert.equal(r.data.error.code,'WECHAT_CODE_INVALID');
    r=await wx({code:'code-foreign-1',agree:true});assert.equal(r.data.error.code,'PHONE_UNSUPPORTED');
    r=await wx({code:'code-broken-1',agree:true});assert.equal(r.status,502);assert.equal(r.data.error.code,'WECHAT_FAILED');
    assert.equal(h.app.db.get("SELECT COUNT(*) AS n FROM cn_logs WHERE kind='wechat-failed'").n,2);
    r=await wx({code:'code-new-0001',agree:true});assert.equal(r.status,200);assert.equal(r.cookie,null,'wx.request gets no session cookie');
    assert.equal(r.data.created,true);assert.equal(r.data.needsAge,true);assert.match(r.data.ticket,/^[A-Za-z0-9_-]{43}$/);assert.equal(r.data.expiresInSeconds,60);
    const ticket=r.data.ticket;
    assert.ok(!JSON.stringify(h.app.db.all('SELECT * FROM cn_login_tickets')).includes(ticket),'only a hash of the ticket is stored');
    let page=await open('/auth/ticket?t='+ticket+'&return_to=%2F%23account',{'User-Agent':'Mozilla/5.0 Chrome/120'});
    assert.equal(page.status,302);assert.equal(page.cookie,null,'an ordinary browser cannot use a ticket');assert.match(page.location,/^\/login\.html\?return_to=/);
    page=await open('/auth/ticket?t='+ticket+'&return_to=%2F%23account',{...ua,'Sec-Fetch-Site':'cross-site'});assert.equal(page.cookie,null,'nor can a link from another site');
    page=await open('/auth/ticket?t='+ticket+'&return_to=%2F%23account');
    assert.equal(page.status,302);assert.match(page.cookie,/^sv_sid=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Lax/);
    assert.equal(page.location,'/login.html?return_to='+encodeURIComponent('/?sv_consent=2026-12-21#account'),'a new account goes on to the age step, then back with the consent hand-off');
    h.cookie=/^(sv_sid=[^;]*)/.exec(page.cookie)[1];
    const session=await h.call('/api/auth/session');assert.equal(session.data.authenticated,true);assert.equal(session.data.user.displayName,'138****0301');
    assert.equal((await open('/auth/ticket?t='+ticket)).cookie,null,'a ticket works once only');
    assert.equal(h.app.db.get('SELECT COUNT(*) AS n FROM cn_login_tickets').n,0);
    r=await wx({code:'code-new-0002',agree:true});assert.equal(r.data.created,false,'the same number signs in to the same account');
    h.clock.now+=61000;assert.equal((await open('/auth/ticket?t='+r.data.ticket)).cookie,null,'a ticket expires after a minute');
    await h.call('/api/auth/age',{method:'POST',body:{ageGroup:'adult'}});
    r=await wx({code:'code-new-0003',agree:true});assert.equal(r.data.needsAge,false);
    const before=h.app.db.get('SELECT COUNT(*) AS n FROM cn_sessions').n;
    page=await fetch(h.origin+'/auth/ticket?t='+r.data.ticket+'&return_to=%2F%23community',{redirect:'manual',headers:{...ua,Cookie:h.cookie}}).then(x=>({location:x.headers.get('location'),cookie:x.headers.get('set-cookie')}));
    assert.equal(page.location,'/?sv_consent=2026-12-21#community');assert.ok(page.cookie);
    assert.equal(h.app.db.get('SELECT COUNT(*) AS n FROM cn_sessions').n,before,'the web-view\'s previous session is replaced, not kept');
    assert.equal((await open('/auth/ticket?t='+r.data.ticket+'&return_to=%2F%2Fevil.example')).cookie,null);
    const logins=h.app.db.all("SELECT kind,detail FROM cn_logs WHERE kind IN ('register','login','ticket-login','ticket-refused')").map(x=>x.kind+':'+x.detail);
    assert.deepEqual(logins.slice(0,3),['register:wechat','ticket-refused:not the mini program web-view','ticket-refused:not the mini program web-view']);
    assert.ok(logins.includes('ticket-login:')&&logins.includes('login:wechat'));
    const verify=await fetch(h.origin+'/MP_verify_abc123.txt');assert.equal(verify.status,200);assert.equal(await verify.text(),'abc123xyz');
    for(let i=0;i<LIMITS.wechatPerIpPer10Min;i++)await wx({code:'code-spam-'+String(i).padStart(4,'0'),agree:true});
    r=await wx({code:'code-spam-last',agree:true});assert.equal(r.status,429,'one address cannot keep calling the paid WeChat check');
  }finally{await h.close();}
  const plain=await harness();
  try{
    const r=await fetch(plain.origin+'/api/auth/wechat/phone',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:'code-0001',agree:true})});
    assert.equal(r.status,503);assert.equal((await r.json()).error.code,'WECHAT_UNCONFIGURED');
    assert.equal((await plain.call('/api/auth/config')).data.wechat.configured,false);
    assert.equal((await fetch(plain.origin+'/MP_verify_abc123.txt')).status,404);
  }finally{await plain.close();}
  const env={SV_CN_DEV:'1',SV_CN_STATIC_DIR:staticDir,SV_CN_DATA_DIR:workDir};
  assert.throws(()=>loadConfig({...env,SV_CN_WECHAT_APPID:'wx123'}),/同时设置/);
  assert.throws(()=>loadConfig({...env,SV_CN_WECHAT_VERIFY_FILE:'../x.txt:abc'}),/格式/);
  const config=loadConfig({...env,SV_CN_WECHAT_APPID:'wx123',SV_CN_WECHAT_SECRET:'s',SV_CN_WECHAT_VERIFY_FILE:'MP_verify_x.txt:abc'});
  assert.deepEqual(config.wechat,{appId:'wx123',appSecret:'s'});assert.deepEqual(config.wechatVerifyFile,{name:'MP_verify_x.txt',content:'abc'});
});
