// Mainland China edition server: phone sign-in, sessions, identity hand-off, admin
// whitelist, deletion cooling-off, export, logs, static files and request signing.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,existsSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createApp,CSP} from '../server-cn/server.mjs';
import {createSms,aliyunSignature,tencentAuthorization} from '../server-cn/sms.mjs';
import {signV4,fileBucket} from '../server-cn/storage.mjs';
import {captchaSvg,captchaAnswer,CAPTCHA_ALPHABET} from '../server-cn/captcha.mjs';
import {normalisePhone,maskPhone,LIMITS} from '../server-cn/auth.mjs';

const web=join(dirname(fileURLToPath(import.meta.url)),'..');
const DAY=86400000,ADMIN='13900000001';
let staticDir,workDir;
test.before(()=>{
  workDir=mkdtempSync(join(tmpdir(),'silvio-cn-server-'));staticDir=join(workDir,'static');
  execFileSync(process.execPath,['scripts/build-edition.cjs','cn','--out',staticDir],{cwd:web,stdio:'pipe'});
});
test.after(()=>{if(workDir)rmSync(workDir,{recursive:true,force:true});});

async function harness(extra={}){
  let app=null;const clock={now:Date.now()};
  const server=http.createServer((req,res)=>app.handle(req,res));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin=`http://127.0.0.1:${server.address().port}`,dataDir=mkdtempSync(join(workDir,'data-'));
  const config={dev:true,staticDir,dataDir,publicOrigin:origin,secret:'x'.repeat(40),trustProxy:false,appName:'Silvio 小提琴',consentVersion:'2026-12-21',adminPhones:[ADMIN],sessionDays:30,coolingDays:15,logRetentionDays:183,smsDailyLimit:2000,sms:{provider:'mock'},storage:{kind:'file',dir:join(dataDir,'media')},...extra};
  app=await createApp(config,{sms:createSms({provider:'mock'}),testHooks:true,now:()=>clock.now});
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
    await h.call('/api/auth/logout',{method:'POST',body:{}});
    const admin=await h.login(ADMIN);assert.equal(admin.account.isAdmin,true);
    r=await h.call('/admin.html',{raw:true});assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'private, no-store');
    r=await h.call('/api/admin/state');assert.equal(r.status,200,r.text);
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
    await h.app.sweep();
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
