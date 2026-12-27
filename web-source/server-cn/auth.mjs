/* Phone-number accounts for the mainland China edition: graphic captcha, SMS code,
   WeChat mini program phone sign-in with a one-time ticket, session cookie, age declaration,
   account deletion with a cooling-off period, personal-data export and the access log. */
import { createHash, createHmac, createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { captchaAnswer, captchaSvg } from './captcha.mjs';

export const COOKIE='sv_sid';
const MINUTE=60000,HOUR=60*MINUTE,DAY=24*HOUR;
export const LIMITS=Object.freeze({
  captchaPerIpPer10Min:30,
  smsCooldownMs:MINUTE,smsPerPhonePerHour:5,smsPerPhonePerDay:10,smsPerIpPerHour:10,smsPerIpPerDay:30,
  codeTtlMs:5*MINUTE,codeAttempts:5,captchaTtlMs:5*MINUTE,
  verifyFailuresPerPhonePerHour:10,verifyFailuresPerIpPerHour:30,
  exportsPerDay:5,
  wechatPerIpPer10Min:20,ticketTtlMs:MINUTE,
});
export const AGE_GROUPS=Object.freeze(['adult','teen','child']);
const PHONE=/^1[3-9]\d{9}$/;
const iso=ms=>new Date(ms).toISOString();
const sha256=value=>createHash('sha256').update(value).digest('hex');

export class AuthError extends Error{constructor(status,code,message,headers={}){super(message);this.status=status;this.code=code;this.headers=headers;}}
const fail=(status,code,message,headers)=>{throw new AuthError(status,code,message,headers);};

export function normalisePhone(value){
  if(typeof value!=='string'||value.length>32)return null;
  const clean=value.replace(/[\s-]/g,'').replace(/^(?:\+?86)(?=1\d{10}$)/,'');
  return PHONE.test(clean)?clean:null;
}
export const maskPhone=phone=>phone.slice(0,3)+'****'+phone.slice(-4);
export function parseCookies(header){
  const out={};for(const part of String(header||'').split(';')){const i=part.indexOf('=');if(i<1)continue;const k=part.slice(0,i).trim();if(!(k in out))out[k]=part.slice(i+1).trim();}return out;
}
export function safeReturnPath(value){
  const path=String(value||'/');let decoded;try{decoded=decodeURIComponent(path);}catch{return '/';}
  return path.startsWith('/')&&!path.startsWith('//')&&!decoded.startsWith('//')&&!/[\\\u0000-\u001f\u007f]/.test(decoded)?path:'/';
}

export function createAuth({db,config,sms,wechat=null,bucket,now=()=>Date.now(),log:writeLog}){
  const key=info=>Buffer.from(hkdfSync('sha256',config.secret,'silvio-cn-v1',info,32));
  const phoneKey=key('phone-lookup'),encKey=key('phone-encryption'),codeKey=key('one-time-codes');
  const phoneHash=phone=>createHmac('sha256',phoneKey).update(phone).digest('hex');
  const codeHash=(scope,value)=>createHmac('sha256',codeKey).update(scope+'\n'+value).digest('hex');
  const adminHashes=new Set((config.adminPhones||[]).map(p=>{const n=normalisePhone(p);if(!n)throw Error('管理员手机号格式不正确：'+p);return phoneHash(n);}));
  const secure=config.publicOrigin.startsWith('https:');
  const signInPath='/login.html?return_to=%2F%23account',signOutPath='/auth/signout?return_to=%2F%23account';

  function encryptPhone(phone){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',encKey,iv),data=Buffer.concat([cipher.update(phone,'utf8'),cipher.final()]);return 'v1:'+Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64');}
  function decryptPhone(value){const raw=Buffer.from(String(value).slice(3),'base64'),decipher=createDecipheriv('aes-256-gcm',encKey,raw.subarray(0,12));decipher.setAuthTag(raw.subarray(12,28));return Buffer.concat([decipher.update(raw.subarray(28)),decipher.final()]).toString('utf8');}

  function log(entry){
    try{
      if(writeLog)writeLog(entry);
      db.run('INSERT INTO cn_logs (at,kind,account_id,ip,method,path,status,detail) VALUES (?,?,?,?,?,?,?,?)',iso(now()),entry.kind,entry.accountId||'',entry.ip||'',entry.method||'',String(entry.path||'').slice(0,300),entry.status||0,String(entry.detail||'').slice(0,500));
    }catch(error){console.error('log write failed',error.message);}
  }
  const count=(bucketName,windowMs)=>db.get('SELECT COUNT(*) AS n FROM cn_rate_events WHERE bucket=? AND at>?',bucketName,now()-windowMs).n;
  const hit=bucketName=>db.run('INSERT INTO cn_rate_events (bucket,at) VALUES (?,?)',bucketName,now());
  function limit(rules){
    for(const [name,windowMs,max,message] of rules){
      if(count(name,windowMs)>=max){
        const oldest=db.get('SELECT at FROM cn_rate_events WHERE bucket=? AND at>? ORDER BY at ASC LIMIT 1 OFFSET ?',name,now()-windowMs,Math.max(0,count(name,windowMs)-max));
        const retry=Math.max(1,Math.ceil(((oldest?.at??now())+windowMs-now())/1000));
        fail(429,'RATE_LIMITED',message||'操作太频繁，请稍后再试。',{'Retry-After':String(retry)});
      }
    }
  }

  function accountView(row,tokenHash=null){
    const deletion=row.purge_after?{requestedAt:row.deletion_requested_at,purgeAfter:row.purge_after}:null;
    return {id:row.id,phoneHash:row.phone_hash,displayName:row.phone_masked,ageGroup:row.age_group||null,consentVersion:row.consent_version,createdAt:row.created_at,lastLoginAt:row.last_login_at,deletion,isAdmin:adminHashes.has(row.phone_hash),canPublish:Boolean(row.age_group&&row.age_group!=='child'&&!deletion),tokenHash};
  }
  const ACCOUNT_COLUMNS='a.id,a.phone_hash,a.phone_masked,a.age_group,a.consent_version,a.created_at,a.last_login_at,a.deletion_requested_at,a.purge_after';
  function identify(cookieHeader){
    const token=parseCookies(cookieHeader)[COOKIE];
    if(!token||!/^[A-Za-z0-9_-]{43}$/.test(token))return null;
    const hash=sha256(token),row=db.get(`SELECT s.expires_at,s.last_seen_at,${ACCOUNT_COLUMNS} FROM cn_sessions s JOIN cn_accounts a ON a.id=s.account_id WHERE s.token_hash=?`,hash);
    if(!row)return null;
    if(Date.parse(row.expires_at)<=now()){db.run('DELETE FROM cn_sessions WHERE token_hash=?',hash);return null;}
    if(now()-Date.parse(row.last_seen_at)>10*MINUTE)db.run('UPDATE cn_sessions SET last_seen_at=? WHERE token_hash=?',iso(now()),hash);
    return accountView(row,hash);
  }
  function cookie(token,maxAge){return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure?'; Secure':''}`;}
  const clearCookie=()=>cookie('',0);
  function startSession(accountId){
    const token=randomBytes(32).toString('base64url'),at=now();
    db.run('INSERT INTO cn_sessions (token_hash,account_id,created_at,expires_at,last_seen_at) VALUES (?,?,?,?,?)',sha256(token),accountId,iso(at),iso(at+config.sessionDays*DAY),iso(at));
    return cookie(token,config.sessionDays*24*3600);
  }

  function sessionBody(account){
    return {ok:true,schemaVersion:1,authenticated:Boolean(account),user:account?{id:account.id,displayName:account.displayName}:null,
      account:account?{ageGroup:account.ageGroup,canPublish:account.canPublish,isAdmin:account.isAdmin,deletion:account.deletion,createdAt:account.createdAt}:null,
      signInPath,signOutPath};
  }
  function configBody(){
    return {ok:true,schemaVersion:1,identityAuthority:'phone',optionalLogin:true,guest:{enabled:true,canBrowseCommunity:true,canPublishCommunity:false},
      providers:[{id:'phone',configured:sms.configured,available:sms.configured,status:sms.configured?'available':'unconfigured',signInPath}],
      wechat:{configured:Boolean(wechat?.configured)},
      ageGroups:AGE_GROUPS,coolingDays:config.coolingDays,consentVersion:config.consentVersion,signInPath,signOutPath};
  }

  function newCaptcha(ip){
    limit([['captcha:ip:'+ip,10*MINUTE,LIMITS.captchaPerIpPer10Min]]);hit('captcha:ip:'+ip);
    const id=randomUUID(),answer=captchaAnswer();
    db.run('INSERT INTO cn_captchas (id,answer_hash,ip,expires_at) VALUES (?,?,?,?)',id,codeHash('captcha:'+id,answer),ip,iso(now()+LIMITS.captchaTtlMs));
    return {id,answer,image:'data:image/svg+xml;base64,'+Buffer.from(captchaSvg(answer)).toString('base64')};
  }
  function consumeCaptcha(id,answer){
    if(typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id)||typeof answer!=='string')return false;
    const row=db.get('SELECT answer_hash,expires_at FROM cn_captchas WHERE id=?',id);
    db.run('DELETE FROM cn_captchas WHERE id=?',id);
    if(!row||Date.parse(row.expires_at)<=now())return false;
    const given=Buffer.from(codeHash('captcha:'+id,answer.trim().toUpperCase()),'hex'),stored=Buffer.from(row.answer_hash,'hex');
    return given.length===stored.length&&timingSafeEqual(given,stored);
  }

  async function sendCode(body,ip){
    // The captcha is used up by every request, whatever else is wrong with it.
    const captchaOk=consumeCaptcha(body.captchaId,body.captcha),phone=normalisePhone(body.phone);
    if(body.agree!==true)fail(422,'AGREEMENT_REQUIRED','请先阅读并同意用户协议和隐私政策。');
    if(!captchaOk)fail(422,'CAPTCHA_INVALID','图形验证码不正确或已过期，请换一张再试。');
    if(!phone)fail(422,'PHONE_INVALID','请输入正确的 11 位手机号。');
    if(!sms.configured)fail(503,'SMS_UNCONFIGURED','短信服务尚未开通，暂时无法登录。');
    const hash=phoneHash(phone);
    limit([
      ['sms:phone:'+hash,LIMITS.smsCooldownMs,1,'验证码已发送，请 1 分钟后再试。'],
      ['sms:phone:'+hash,HOUR,LIMITS.smsPerPhonePerHour,'这个手机号获取验证码太频繁，请稍后再试。'],
      ['sms:phone:'+hash,DAY,LIMITS.smsPerPhonePerDay,'这个手机号今天获取验证码的次数已用完。'],
      ['sms:ip:'+ip,HOUR,LIMITS.smsPerIpPerHour],['sms:ip:'+ip,DAY,LIMITS.smsPerIpPerDay],
      ['sms:all',DAY,config.smsDailyLimit,'今天的短信发送量已达上限，请明天再试。'],
    ]);
    hit('sms:phone:'+hash);hit('sms:ip:'+ip);hit('sms:all');
    const code=String(randomInt(0,1000000)).padStart(6,'0'),at=now();
    db.run('INSERT INTO cn_sms_codes (phone_hash,code_hash,attempts,sent_at,expires_at) VALUES (?,?,0,?,?) ON CONFLICT(phone_hash) DO UPDATE SET code_hash=excluded.code_hash,attempts=0,sent_at=excluded.sent_at,expires_at=excluded.expires_at',hash,codeHash('sms:'+hash,code),iso(at),iso(at+LIMITS.codeTtlMs));
    try{await sms.send(phone,code);}
    catch(error){db.run('DELETE FROM cn_sms_codes WHERE phone_hash=?',hash);log({kind:'sms-failed',ip,detail:maskPhone(phone)+' '+(error.detail||error.message)});fail(502,'SMS_FAILED','验证码发送失败，请稍后再试。');}
    log({kind:'sms',ip,detail:maskPhone(phone)});
    return {ok:true,cooldownSeconds:LIMITS.smsCooldownMs/1000,expiresInSeconds:LIMITS.codeTtlMs/1000};
  }

  function verifyCode(body,ip){
    const phone=normalisePhone(body.phone);if(!phone)fail(422,'PHONE_INVALID','请输入正确的 11 位手机号。');
    if(typeof body.code!=='string'||!/^\d{6}$/.test(body.code.trim()))fail(422,'CODE_INVALID','请输入 6 位短信验证码。');
    const hash=phoneHash(phone);
    limit([['verify-fail:phone:'+hash,HOUR,LIMITS.verifyFailuresPerPhonePerHour,'验证码错误次数太多，请 1 小时后再试。'],['verify-fail:ip:'+ip,HOUR,LIMITS.verifyFailuresPerIpPerHour]]);
    const row=db.get('SELECT code_hash,attempts,expires_at FROM cn_sms_codes WHERE phone_hash=?',hash);
    const given=Buffer.from(codeHash('sms:'+hash,body.code.trim()),'hex');
    const ok=row&&Date.parse(row.expires_at)>now()&&timingSafeEqual(given,Buffer.from(row.code_hash,'hex'));
    if(!ok){
      hit('verify-fail:phone:'+hash);hit('verify-fail:ip:'+ip);
      if(row){if(row.attempts+1>=LIMITS.codeAttempts||Date.parse(row.expires_at)<=now())db.run('DELETE FROM cn_sms_codes WHERE phone_hash=?',hash);else db.run('UPDATE cn_sms_codes SET attempts=attempts+1 WHERE phone_hash=?',hash);}
      log({kind:'login-failed',ip,detail:maskPhone(phone)});
      fail(422,'CODE_INVALID','短信验证码不正确或已过期。');
    }
    db.run('DELETE FROM cn_sms_codes WHERE phone_hash=?',hash);
    const {account,created}=signInPhone(phone,ip,'sms');
    const setCookie=startSession(account.id);
    return {body:{...sessionBody(account),created,needsAge:!account.ageGroup},setCookie};
  }
  /* Shared by SMS and WeChat sign-in: the phone number is already proven; find or create its account. */
  function signInPhone(phone,ip,via){
    const hash=phoneHash(phone),at=iso(now());let created=false;
    const existing=db.get(`SELECT ${ACCOUNT_COLUMNS} FROM cn_accounts a WHERE a.phone_hash=?`,hash);
    if(!existing){
      created=true;
      db.run('INSERT INTO cn_accounts (id,phone_hash,phone_enc,phone_masked,consent_version,created_at,last_login_at) VALUES (?,?,?,?,?,?,?)',randomUUID(),hash,encryptPhone(phone),maskPhone(phone),config.consentVersion,at,at);
    }else db.run('UPDATE cn_accounts SET last_login_at=?,consent_version=? WHERE id=?',at,config.consentVersion,existing.id);
    const account=accountView(db.get(`SELECT ${ACCOUNT_COLUMNS} FROM cn_accounts a WHERE a.phone_hash=?`,hash));
    log({kind:created?'register':'login',accountId:account.id,ip,detail:via==='sms'?'':via});
    return {account,created};
  }

  /* WeChat mini program: phone-number button code -> account -> one-time ticket for the web-view. */
  async function wechatPhone(body,ip){
    if(body.agree!==true)fail(422,'AGREEMENT_REQUIRED','请先阅读并同意用户协议和隐私政策。');
    if(typeof body.code!=='string'||!/^[A-Za-z0-9_-]{8,128}$/.test(body.code))fail(422,'WECHAT_CODE_INVALID','微信授权已失效，请重新点击登录。');
    if(!wechat?.configured)fail(503,'WECHAT_UNCONFIGURED','微信登录尚未开通，请使用短信验证码登录。');
    limit([['wechat:ip:'+ip,10*MINUTE,LIMITS.wechatPerIpPer10Min],['wechat:all',DAY,config.wechatDailyLimit||5000,'今天的微信登录次数已达上限，请使用短信验证码登录。']]);
    hit('wechat:ip:'+ip);hit('wechat:all');
    let result;
    try{result=await wechat.phoneNumber(body.code);}
    catch(error){log({kind:'wechat-failed',ip,detail:String(error.detail||error.message).slice(0,200)});fail(error.code==='code'?422:502,error.code==='code'?'WECHAT_CODE_INVALID':'WECHAT_FAILED',error.message||'微信登录没有完成，请稍后再试。');}
    const phone=result.countryCode==='86'?normalisePhone(result.phone):null;
    if(!phone){log({kind:'wechat-failed',ip,detail:'unsupported number +'+String(result.countryCode).slice(0,4)});fail(422,'PHONE_UNSUPPORTED','目前只支持中国大陆手机号登录。');}
    const {account,created}=signInPhone(phone,ip,'wechat');
    const ticket=randomBytes(32).toString('base64url'),at=now();
    db.run('INSERT INTO cn_login_tickets (ticket_hash,account_id,created_at,expires_at) VALUES (?,?,?,?)',sha256(ticket),account.id,iso(at),iso(at+LIMITS.ticketTtlMs));
    return {ok:true,ticket,ticketPath:'/auth/ticket',expiresInSeconds:LIMITS.ticketTtlMs/1000,created,needsAge:!account.ageGroup};
  }
  /* Used once, within a minute. Returns the session cookie, or null when the ticket is unknown, used or expired. */
  function redeemTicket(ticket,ip){
    if(typeof ticket!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(ticket))return null;
    const hash=sha256(ticket),row=db.get('SELECT account_id,expires_at FROM cn_login_tickets WHERE ticket_hash=?',hash);
    db.run('DELETE FROM cn_login_tickets WHERE ticket_hash=?',hash);
    if(!row||Date.parse(row.expires_at)<=now()){log({kind:'ticket-invalid',ip});return null;}
    const account=identifyById(row.account_id,null);
    log({kind:'ticket-login',accountId:account.id,ip});
    return {setCookie:startSession(account.id),needsAge:!account.ageGroup};
  }

  function exportData(account){
    const id=account.id,row=db.get('SELECT * FROM cn_accounts WHERE id=?',id),all=(sql)=>{try{return db.all(sql,id);}catch{return [];}};
    const parse=value=>{try{return JSON.parse(value);}catch{return value;}};
    const presets=all('SELECT presets_json,updated_at FROM user_preset_backups WHERE user_id=?')[0];
    return {
      format:'silvio-cn-export-v1',app:config.appName,exportedAt:iso(now()),
      account:{id,phone:decryptPhone(row.phone_enc),createdAt:row.created_at,lastLoginAt:row.last_login_at,ageGroup:row.age_group,ageDeclaredAt:row.age_declared_at,consentVersion:row.consent_version,deletion:account.deletion},
      community:{
        profile:all('SELECT name,disabled,created_at,updated_at FROM community_users WHERE id=?')[0]||null,
        posts:all('SELECT id,title,text,topic,attachments_json,status,moderation_reason,created_at,updated_at FROM community_posts WHERE user_id=? ORDER BY created_at').map(p=>({...p,attachments_json:undefined,attachments:parse(p.attachments_json)})),
        comments:all('SELECT id,post_id,text,status,moderation_reason,created_at,updated_at FROM community_comments WHERE user_id=? ORDER BY created_at'),
        likes:all('SELECT post_id,created_at FROM community_likes WHERE user_id=? ORDER BY created_at'),
        reports:all('SELECT id,target_type,target_id,reason,status,resolution,created_at FROM community_reports WHERE user_id=? ORDER BY created_at'),
        images:all('SELECT id,mime,size,created_at FROM community_media WHERE user_id=? ORDER BY created_at'),
        videos:all('SELECT id,mime,size,duration_ms,width,height,state,created_at FROM community_videos WHERE user_id=? ORDER BY created_at'),
        quotes:all('SELECT q.post_id,q.source_post_id FROM community_post_quotes q JOIN community_posts p ON p.id=q.post_id WHERE p.user_id=? ORDER BY p.created_at'),
        replies:all('SELECT r.comment_id,r.parent_comment_id FROM community_comment_replies r JOIN community_comments c ON c.id=r.comment_id WHERE c.user_id=? ORDER BY c.created_at'),
        savedPosts:all('SELECT post_id,created_at FROM community_bookmarks WHERE user_id=? ORDER BY created_at'),
        following:all('SELECT u.name,f.created_at FROM community_follows f JOIN community_users u ON u.id=f.followed_id WHERE f.follower_id=? ORDER BY f.created_at'),
        blockedUsers:all('SELECT u.name,b.created_at FROM community_blocks b JOIN community_users u ON u.id=b.blocked_id WHERE b.blocker_id=? ORDER BY b.created_at'),
        notifications:all('SELECT n.kind,u.name AS from_name,n.post_id,n.comment_id,n.created_at,n.read_at FROM community_notifications n JOIN community_users u ON u.id=n.actor_id WHERE n.user_id=? ORDER BY n.created_at'),
      },
      presets:presets?{items:parse(presets.presets_json),updatedAt:presets.updated_at}:null,
      lessonProgress:all('SELECT lesson_id,progress_json,updated_at FROM lesson_progress WHERE user_id=? ORDER BY lesson_id').map(p=>({lessonId:p.lesson_id,progress:parse(p.progress_json),updatedAt:p.updated_at})),
      loginHistory:all("SELECT at,kind,ip FROM cn_logs WHERE account_id=? AND kind IN ('register','login','logout') ORDER BY at DESC LIMIT 200"),
      note:'图片和视频的原文件可以在应用里查看；需要原文件副本时，请按隐私政策中的联系方式联系我们。',
    };
  }

  async function purgeAccount(id,reason='cooling-period-ended'){
    const keys=[...db.all('SELECT object_key FROM community_media WHERE user_id=?',id),...db.all('SELECT object_key FROM community_videos WHERE user_id=?',id)].map(r=>r.object_key);
    const posts='SELECT id FROM community_posts WHERE user_id=?',comments=`SELECT id FROM community_comments WHERE user_id=? OR post_id IN (${posts})`,phone=db.get('SELECT phone_hash FROM cn_accounts WHERE id=?',id)?.phone_hash;
    db.transaction(()=>{
      db.run(`DELETE FROM cn_moderation WHERE (target_type='profile' AND target_id=?) OR (target_type='post' AND target_id IN (${posts})) OR (target_type='comment' AND target_id IN (${comments}))`,id,id,id,id);
      // Quotes and replies by other people stay; only their link to the deleted post or comment goes.
      db.run(`DELETE FROM community_notifications WHERE user_id=? OR actor_id=? OR post_id IN (${posts}) OR comment_id IN (${comments})`,id,id,id,id,id);
      db.run(`DELETE FROM community_post_quotes WHERE post_id IN (${posts}) OR source_post_id IN (${posts})`,id,id);
      db.run(`DELETE FROM community_comment_replies WHERE comment_id IN (${comments}) OR parent_comment_id IN (${comments})`,id,id,id,id);
      db.run(`DELETE FROM community_bookmarks WHERE user_id=? OR post_id IN (${posts})`,id,id);
      db.run('DELETE FROM community_follows WHERE follower_id=? OR followed_id=?',id,id);
      db.run('DELETE FROM community_blocks WHERE blocker_id=? OR blocked_id=?',id,id);
      db.run('DELETE FROM community_social_profiles WHERE user_id=?',id);
      db.run(`DELETE FROM community_reports WHERE user_id=? OR (target_type='post' AND target_id IN (${posts})) OR (target_type='comment' AND target_id IN (${comments}))`,id,id,id,id);
      db.run(`DELETE FROM community_likes WHERE user_id=? OR post_id IN (${posts})`,id,id);
      db.run(`DELETE FROM community_comments WHERE user_id=? OR post_id IN (${posts})`,id,id);
      for(const table of ['community_posts','community_media','community_videos','user_preset_backups','lesson_progress'])db.run(`DELETE FROM ${table} WHERE user_id=?`,id);
      db.run('DELETE FROM community_users WHERE id=?',id);
      db.run('DELETE FROM cn_sessions WHERE account_id=?',id);
      db.run('DELETE FROM cn_login_tickets WHERE account_id=?',id);
      db.run('DELETE FROM cn_accounts WHERE id=?',id);
    });
    let failed=0;
    for(const objectKey of keys){try{await bucket?.delete(objectKey);}catch(error){failed++;log({kind:'purge-object-failed',accountId:id,detail:objectKey+' '+error.message});}}
    // The keyed phone hash stays in this log entry for the log retention period, so a lawful request that names
    // a phone number can still be matched to the network log after the account is gone.
    log({kind:'account-purged',accountId:id,detail:reason+(failed?` (${failed} 个文件待人工清理)`:'')+(phone?' phone:'+phone:'')});
    return {objects:keys.length,failed};
  }

  async function sweep(){
    const at=now(),out={purged:0};
    for(const {id} of db.all('SELECT id FROM cn_accounts WHERE purge_after IS NOT NULL AND purge_after<=?',iso(at))){await purgeAccount(id);out.purged++;}
    out.sessions=Number(db.run('DELETE FROM cn_sessions WHERE expires_at<=?',iso(at)).changes);
    db.run('DELETE FROM cn_captchas WHERE expires_at<=?',iso(at));
    db.run('DELETE FROM cn_sms_codes WHERE expires_at<=?',iso(at));
    db.run('DELETE FROM cn_login_tickets WHERE expires_at<=?',iso(at));
    db.run('DELETE FROM cn_rate_events WHERE at<?',at-2*DAY);
    out.logs=Number(db.run('DELETE FROM cn_logs WHERE at<?',iso(at-config.logRetentionDays*DAY)).changes);
    // Handled reports and machine-check results are kept for the same period as the network log.
    try{out.reports=Number(db.run("DELETE FROM community_reports WHERE status<>'open' AND updated_at<?",iso(at-config.logRetentionDays*DAY)).changes);}catch{out.reports=0;}
    try{db.run('DELETE FROM cn_moderation WHERE created_at<?',iso(at-config.logRetentionDays*DAY));}catch{}
    return out;
  }

  function requireAccount(account){if(!account)fail(401,'AUTH_REQUIRED','请先登录。');return account;}

  // ctx: {method, pathname, headers (lower-case), ip, account, readJson()}
  async function route(ctx){
    const {method,pathname,ip}=ctx;
    // The WeChat route carries no cookie and is proven by WeChat's one-time code, so it has no page origin to check.
    if(method==='POST'&&pathname!=='/api/auth/wechat/phone'){
      const origin=ctx.headers.origin;
      if(origin!==config.publicOrigin||ctx.headers['sec-fetch-site']==='cross-site')fail(403,'FORBIDDEN_ORIGIN','请从当前站点提交操作。');
    }
    const get=method==='GET'||method==='HEAD';
    switch(pathname){
      case '/api/auth/config':if(!get)break;return {body:configBody()};
      case '/api/auth/session':if(!get)break;return {body:sessionBody(ctx.account)};
      case '/api/auth/captcha':{if(!get)break;const c=newCaptcha(ip);return {body:{ok:true,id:c.id,image:c.image,expiresInSeconds:LIMITS.captchaTtlMs/1000},captchaAnswer:c.answer};}
      case '/api/auth/sms':if(method!=='POST')break;return {body:await sendCode(await ctx.readJson(),ip)};
      case '/api/auth/wechat/phone':if(method!=='POST')break;return {body:await wechatPhone(await ctx.readJson(),ip)};
      case '/api/auth/verify':{if(method!=='POST')break;const r=verifyCode(await ctx.readJson(),ip);if(ctx.account)db.run('DELETE FROM cn_sessions WHERE token_hash=?',ctx.account.tokenHash);return {body:r.body,setCookie:r.setCookie};}
      case '/api/auth/age':{
        if(method!=='POST')break;const account=requireAccount(ctx.account),body=await ctx.readJson();
        if(!AGE_GROUPS.includes(body.ageGroup))fail(422,'AGE_INVALID','请选择年龄段。');
        if(account.ageGroup)fail(409,'AGE_ALREADY_SET','年龄段已确认；如需更正，请联系客服。');
        db.run('UPDATE cn_accounts SET age_group=?,age_declared_at=? WHERE id=? AND age_group IS NULL',body.ageGroup,iso(now()),account.id);
        log({kind:'age-declared',accountId:account.id,ip,detail:body.ageGroup});
        return {body:sessionBody(identifyById(account.id,account.tokenHash))};
      }
      case '/api/auth/logout':{if(method!=='POST')break;if(ctx.account){db.run('DELETE FROM cn_sessions WHERE token_hash=?',ctx.account.tokenHash);log({kind:'logout',accountId:ctx.account.id,ip});}return {body:sessionBody(null),setCookie:clearCookie()};}
      case '/api/auth/deletion':{
        if(method!=='POST')break;const account=requireAccount(ctx.account),body=await ctx.readJson();
        if(body.action==='request'){
          if(!account.deletion){const at=now();db.run('UPDATE cn_accounts SET deletion_requested_at=?,purge_after=? WHERE id=?',iso(at),iso(at+config.coolingDays*DAY),account.id);log({kind:'deletion-requested',accountId:account.id,ip});}
        }else if(body.action==='cancel'){
          if(account.deletion){db.run('UPDATE cn_accounts SET deletion_requested_at=NULL,purge_after=NULL WHERE id=?',account.id);log({kind:'deletion-cancelled',accountId:account.id,ip});}
        }else fail(422,'INVALID_INPUT','不支持的操作。');
        return {body:sessionBody(identifyById(account.id,account.tokenHash))};
      }
      case '/api/auth/export':{
        if(!get)break;const account=requireAccount(ctx.account);
        limit([['export:'+account.id,DAY,LIMITS.exportsPerDay,'今天导出的次数已用完，请明天再试。']]);hit('export:'+account.id);
        log({kind:'export',accountId:account.id,ip});
        const date=new Date(now()).toISOString().slice(0,10).replace(/-/g,'');
        return {body:exportData(account),headers:{'Content-Disposition':`attachment; filename="silvio-data-${date}.json"`}};
      }
      default:fail(404,'NOT_FOUND','身份服务路由不存在。');
    }
    fail(405,'METHOD_NOT_ALLOWED','请求方法不支持。');
  }
  function identifyById(id,tokenHash){return accountView(db.get(`SELECT ${ACCOUNT_COLUMNS} FROM cn_accounts a WHERE a.id=?`,id),tokenHash);}

  function signOut(account,ip){if(account){db.run('DELETE FROM cn_sessions WHERE token_hash=?',account.tokenHash);log({kind:'logout',accountId:account.id,ip});}return clearCookie();}

  return {route,identify,signOut,redeemTicket,sweep,purgeAccount,log,phoneHash,decryptPhone,configBody,sessionBody,signInPath};
}
