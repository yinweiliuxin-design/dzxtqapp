/* Mainland China edition server.
   - Serves the built app (build/cn) with security headers and range support.
   - Owns sign-in: phone + SMS code, session cookie (see auth.mjs).
   - Runs the shared community/lesson API (worker/community.mjs) unchanged: the signed-in
     account id is passed the same way the overseas host passes its identity header, and
     any identity header sent by a browser is removed first.
   Run: node server-cn/server.mjs   (settings in README.md) */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { Readable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { handleAPI } from '../worker/community.mjs';
import { openDatabase, migrate } from './sqlite.mjs';
import { createAuth, AuthError, safeReturnPath } from './auth.mjs';
import { createSms } from './sms.mjs';
import { fileBucket, s3Bucket } from './storage.mjs';
import { loadConfig } from './config.mjs';
import { createKeywordList, createSafety } from './moderation.mjs';
import { createCommunityGuard } from './community-cn.mjs';
import { createWechat } from './wechat.mjs';

const here=path.dirname(fileURLToPath(import.meta.url));
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon','.txt':'text/plain; charset=utf-8','.pdf':'application/pdf','.wav':'audio/wav','.mp3':'audio/mpeg','.m4a':'audio/mp4','.mp4':'video/mp4','.webm':'video/webm','.woff2':'font/woff2','.apk':'application/vnd.android.package-archive'};
export const CSP="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-src 'self'; frame-ancestors 'self'; base-uri 'none'; object-src 'none'; form-action 'self'";
const BASE_HEADERS={'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Permissions-Policy':'camera=(self), microphone=(self), geolocation=()','X-Frame-Options':'SAMEORIGIN'};
const ADMIN_FILES=new Set(['/admin.html','/admin.js','/admin.css','/library-admin.js','/developer.html','/developer.js','/admin-cn.html','/admin-cn.js','/admin-cn.css']);
const ADMIN_PAGES={'/admin':'/admin.html','/admin-cn':'/admin-cn.html','/developer':'/developer.html'};
const APP_RELEASE=JSON.parse(fs.readFileSync(path.join(here,'..','release.json'),'utf8')).label;
/* Shared API responses that carry a community state, and which view of it each one is. */
const STATE_SCOPES={'/api/community/state':'user','/api/community/public':'public','/api/community/action':'user','/api/admin/state':'admin','/api/admin/action':'admin'};

export function loadSources(staticDir){
  const box={window:{}};vm.runInNewContext(fs.readFileSync(path.join(staticDir,'seed.js'),'utf8'),box,{timeout:2000});
  const seed=Object.values(box.window).find(v=>v&&Array.isArray(v.songs));if(!seed)throw Error('seed.js 里没有曲库');
  const CATALOG_SOURCE=seed.songs.map(s=>({id:s.id,title:s.title,titles:s.titles,author:s.author,category:s.category,regions:s.regions,rightsStatus:s.rights?.status||'pending'}));
  const lessonBox={window:{}},lessonFile=path.join(staticDir,'lesson-data.js');
  if(fs.existsSync(lessonFile))vm.runInNewContext(fs.readFileSync(lessonFile,'utf8'),lessonBox,{timeout:2000});
  const LESSON_MEDIA_PATHS=[],lessonDir=path.join(staticDir,'assets','lessons');
  (function walk(dir,rel){if(!fs.existsSync(dir))return;for(const e of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){if(e.isDirectory())walk(path.join(dir,e.name),rel+e.name+'/');else if(/\.(mp4|webm)$/.test(e.name))LESSON_MEDIA_PATHS.push('/assets/lessons/'+rel+e.name);}})(lessonDir,'');
  return {CATALOG_SOURCE,LESSON_SOURCE:lessonBox.window.SVLessonData?.lessons||[],LESSON_MEDIA_PATHS};
}

function clientIp(req,trustProxy){
  let ip=req.socket.remoteAddress||'';
  if(trustProxy){const real=req.headers['x-real-ip'],forwarded=String(req.headers['x-forwarded-for']||'').split(',').map(s=>s.trim()).filter(Boolean);ip=(typeof real==='string'&&real)||forwarded.at(-1)||ip;}
  return ip.replace(/^::ffff:/,'').slice(0,64);
}

function send(res,status,body,headers={}){
  const bytes=body==null?null:Buffer.isBuffer(body)?body:Buffer.from(typeof body==='string'?body:JSON.stringify(body));
  res.writeHead(status,{...BASE_HEADERS,...(bytes?{'Content-Length':String(bytes.length)}:{}),...headers});
  res.end(res.req?.method==='HEAD'?undefined:bytes||undefined);
}
const sendJson=(res,status,value,headers={})=>send(res,status,JSON.stringify(value),{'Content-Type':'application/json;charset=utf-8','Cache-Control':'private, no-store',...headers});

async function readJson(req,limit=16384){
  if(String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase()!=='application/json')throw new AuthError(415,'JSON_REQUIRED','请以 JSON 提交。');
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>limit)throw new AuthError(413,'BODY_TOO_LARGE','提交内容超过大小限制。');chunks.push(chunk);}
  let value;try{value=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new AuthError(422,'INVALID_INPUT','JSON 内容无效。');}
  if(!value||typeof value!=='object'||Array.isArray(value))throw new AuthError(422,'INVALID_INPUT','需要 JSON 对象。');
  return value;
}

function createStatic(root){
  const base=path.resolve(root);
  return function serve(req,res,pathname,account){
    if(req.method!=='GET'&&req.method!=='HEAD')return send(res,405,'Method not allowed',{Allow:'GET, HEAD','Content-Type':'text/plain; charset=utf-8'});
    let decoded;try{decoded=decodeURIComponent(pathname);}catch{decoded=null;}
    if(decoded===null||/[\\\u0000-\u001f\u007f]/.test(decoded)||decoded.split('/').some(part=>part.startsWith('.')))return send(res,404,'Not found',{'Content-Type':'text/plain; charset=utf-8'});
    if(decoded==='/')decoded='/index.html';
    decoded=ADMIN_PAGES[decoded.replace(/\/$/,'')]||decoded;
    const headers={};
    if(ADMIN_FILES.has(decoded)){
      headers['Cache-Control']='private, no-store';
      if(!account){if(decoded.endsWith('.html'))return send(res,302,null,{Location:'/login.html?return_to='+encodeURIComponent({'/admin.html':'/admin','/developer.html':'/developer'}[decoded]||decoded),'Cache-Control':'no-store'});return send(res,401,'Administrator sign-in required.',{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});}
      if(!account.isAdmin)return send(res,403,'该账号不是管理员。',{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
    }
    const file=path.join(base,decoded);if(!file.startsWith(base+path.sep))return send(res,404,'Not found',{'Content-Type':'text/plain; charset=utf-8'});
    let stat;try{stat=fs.statSync(file);}catch{stat=null;}
    if(!stat?.isFile())return send(res,404,'Not found',{'Content-Type':'text/plain; charset=utf-8'});
    const ext=path.extname(file).toLowerCase(),etag=`W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    Object.assign(headers,{'Content-Type':MIME[ext]||'application/octet-stream',ETag:etag,'Accept-Ranges':'bytes'});
    headers['Cache-Control']??='no-cache';
    if(ext==='.html')headers['Content-Security-Policy']=CSP;
    if(decoded==='/sw.js')headers['Service-Worker-Allowed']='/';
    if(ext==='.apk')headers['Content-Disposition']=`attachment; filename="${path.basename(file).replace(/[^a-zA-Z0-9_.-]/g,'_')}"`;
    if(req.headers['if-none-match']===etag)return send(res,304,null,headers);
    const range=/^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range||''));
    if(req.headers.range&&range&&(range[1]||range[2])&&(!req.headers['if-range']||req.headers['if-range']===etag)){
      let start,end;
      if(!range[1]){const n=Number(range[2]);start=Math.max(0,stat.size-n);end=stat.size-1;}else{start=Number(range[1]);end=range[2]?Math.min(Number(range[2]),stat.size-1):stat.size-1;}
      if(start>end||start>=stat.size)return send(res,416,null,{...headers,'Content-Range':`bytes */${stat.size}`});
      res.writeHead(206,{...BASE_HEADERS,...headers,'Content-Range':`bytes ${start}-${end}/${stat.size}`,'Content-Length':String(end-start+1)});
      if(req.method==='HEAD')return res.end();
      return fs.createReadStream(file,{start,end}).pipe(res);
    }
    res.writeHead(200,{...BASE_HEADERS,...headers,'Content-Length':String(stat.size)});
    if(req.method==='HEAD')return res.end();
    fs.createReadStream(file).pipe(res);
  };
}

export async function createApp(config,overrides={}){
  fs.mkdirSync(config.dataDir,{recursive:true});
  const db=overrides.db||openDatabase(path.join(config.dataDir,'silvio.sqlite'));
  migrate(db,{drizzleDir:path.join(here,'..','drizzle'),ownDir:path.join(here,'migrations')});
  const sms=overrides.sms||createSms(config.sms,{log:message=>console.log(message)});
  const bucket=overrides.bucket||(config.storage.kind==='s3'?s3Bucket(config.storage):fileBucket(config.storage.dir));
  const wechat=overrides.wechat||createWechat(config.wechat||{},{now:overrides.now});
  const auth=createAuth({db,config,sms,wechat,bucket,now:overrides.now});
  const keywords=createKeywordList(config.keywordsFile,{now:overrides.now});
  const safety=overrides.safety||createSafety(config.safety,{now:overrides.now,log:entry=>auth.log(entry)});
  const guard=createCommunityGuard({db,config,auth,bucket,keywords,safety,now:overrides.now});
  const sources=loadSources(config.staticDir),serveStatic=createStatic(config.staticDir);
  const captchaAnswers=overrides.testHooks?new Map():null;

  async function proxy(req,res,url,account,ip){
    const pathname=url.pathname,write=!['GET','HEAD'].includes(req.method);
    if(account?.deletion&&write)
      return sendJson(res,403,{ok:false,error:{code:'ACCOUNT_DELETION_PENDING',message:'账号正在注销冷静期。撤销注销后才能继续提交内容。'}});
    guard.gate(req.method,pathname,account);
    const headers=new Headers();
    for(const [name,value] of Object.entries(req.headers)){
      if(name.startsWith('oai-')||['cookie','host','connection','keep-alive','transfer-encoding','upgrade','expect'].includes(name))continue;
      headers.set(name,Array.isArray(value)?value.join(', '):value);
    }
    if(account)headers.set('oai-authenticated-user-id',account.id);
    const init={method:req.method,headers};
    let afterAction=null;
    if(['/api/community/action','/api/community/social'].includes(pathname)&&req.method==='POST'&&account){
      // Community actions are read here first so the mainland rules can run, then passed on unchanged.
      const body=await readJson(req,32768);
      // A request from another site is refused by the shared API's origin check; skip the paid checks for it.
      if(req.headers.origin===config.publicOrigin)afterAction=await guard.beforeAction(account,body,ip);
      headers.delete('content-length');init.body=JSON.stringify(body);
    }else if(write){init.body=Readable.toWeb(req);init.duplex='half';}
    const env={DB:db,BUCKET:bucket,ADMIN_USER_IDS:JSON.stringify([account?.isAdmin?account.id:'cn-no-admin']),APP_RELEASE,PRODUCT_REALM:'mainland',...sources};
    let response=await handleAPI(new Request(url.href,init),env);
    if(!response)return sendJson(res,404,{ok:false,error:{code:'NOT_FOUND',message:'API 路由不存在。'}});
    if(response.status===401&&/json/.test(response.headers.get('content-type')||'')){
      const text=(await response.text()).replaceAll('/signin-with-chatgpt?return_to=','/login.html?return_to=');
      response=new Response(text,{status:401,headers:response.headers});
    }
    const scope=STATE_SCOPES[pathname],social=pathname==='/api/community/social';
    if((scope||social)&&response.ok&&/json/.test(response.headers.get('content-type')||'')){
      const data=await response.json(),view=scope==='user'&&!account?'public':scope;
      if(social)guard.rewriteSocial(data);else guard.rewriteState(account,data.state||data,view);
      if(afterAction)afterAction(data);
      const text=JSON.stringify(data),out={};response.headers.forEach((value,name)=>{if(!['content-encoding','content-length'].includes(name))out[name]=value;});
      return send(res,response.status,text,out);
    }
    const out={...BASE_HEADERS};response.headers.forEach((value,name)=>{if(name!=='content-encoding')out[name]=value;});
    res.writeHead(response.status,out);
    if(req.method==='HEAD'||!response.body){await response.body?.cancel?.();return res.end();}
    await new Promise((resolve,reject)=>{const stream=Readable.fromWeb(response.body);stream.on('error',reject);res.on('close',resolve);stream.pipe(res);});
  }

  async function handle(req,res){
    const ip=clientIp(req,config.trustProxy);
    let url;try{url=new URL(req.url,config.publicOrigin);}catch{return send(res,400,'Bad request');}
    const pathname=url.pathname,api=pathname.startsWith('/api/');
    let account=null;
    try{
      account=auth.identify(req.headers.cookie);
      if(pathname.startsWith('/api/auth/')){
        const result=await auth.route({method:req.method,pathname,headers:req.headers,ip,account,readJson:()=>readJson(req)});
        if(captchaAnswers&&result.captchaAnswer)captchaAnswers.set(result.body.id,result.captchaAnswer);
        sendJson(res,200,result.body,{...(result.headers||{}),...(result.setCookie?{'Set-Cookie':result.setCookie}:{})});
      }else if(pathname.startsWith('/api/cn-admin/')){
        const result=await guard.route({method:req.method,pathname,url:url.href,headers:req.headers,ip,account,readJson:()=>readJson(req)});
        if(result.raw!==undefined)send(res,200,result.raw,{'Cache-Control':'private, no-store',...result.headers});
        else sendJson(res,200,result.body,result.headers||{});
      }else if(api)await proxy(req,res,url,account,ip);
      else if(pathname==='/auth/signout'){
        const back=safeReturnPath(url.searchParams.get('return_to')||'/'),site=req.headers['sec-fetch-site'];
        if(req.method!=='GET')send(res,405,'Method not allowed',{Allow:'GET'});
        else if(site&&site!=='same-origin'&&site!=='none')send(res,302,null,{Location:back,'Cache-Control':'no-store'});
        else send(res,302,null,{Location:back,'Cache-Control':'no-store','Set-Cookie':auth.signOut(account,ip)});
      }
      else if(pathname==='/auth/ticket'){
        // Opened by the WeChat mini program's web-view right after the phone-number sign-in.
        if(req.method!=='GET')return send(res,405,'Method not allowed',{Allow:'GET'});
        const back=new URL(safeReturnPath(url.searchParams.get('return_to')||'/'),config.publicOrigin);
        // Only the mini program's web-view may use a ticket, so a ticket sent as a link cannot sign a browser in
        // to someone else's account. WeChat puts "miniProgram" in that web-view's user agent.
        const site=req.headers['sec-fetch-site'],fromWebView=/miniProgram/i.test(String(req.headers['user-agent']||''))&&(!site||site==='none'||site==='same-origin');
        const result=fromWebView?auth.redeemTicket(url.searchParams.get('t'),ip):null;
        if(!fromWebView)auth.log({kind:'ticket-refused',ip,detail:'not the mini program web-view'});
        if(!result)return send(res,302,null,{Location:'/login.html?return_to='+encodeURIComponent(back.pathname+back.search+back.hash),'Cache-Control':'no-store'});
        if(account)auth.signOut(account,ip);
        // The person agreed to the current policy on the mini program's sign-in page; edition.js reads this once.
        back.searchParams.set('sv_consent',config.consentVersion);
        const target=back.pathname+back.search+back.hash;
        send(res,302,null,{Location:result.needsAge?'/login.html?return_to='+encodeURIComponent(target):target,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','Set-Cookie':result.setCookie});
      }
      else if(config.wechatVerifyFile&&pathname==='/'+config.wechatVerifyFile.name)send(res,200,config.wechatVerifyFile.content,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-cache'});
      else serveStatic(req,res,pathname,account);
    }catch(error){
      if(error instanceof AuthError)sendJson(res,error.status,{ok:false,error:{code:error.code,message:error.message}},error.headers);
      else{console.error(error);if(!res.headersSent)sendJson(res,500,{ok:false,error:{code:'INTERNAL_ERROR',message:'服务暂时出错，请稍后再试。'}});else res.destroy();}
    }finally{
      if(api)auth.log({kind:'api',accountId:account?.id,ip,method:req.method,path:pathname,status:res.statusCode});
    }
  }
  return {handle,auth,guard,keywords,safety,wechat,db,sms,bucket,config,captchaAnswers,sweep:()=>auth.sweep(),close(){db.close();}};
}

export async function start(config=loadConfig()){
  const app=await createApp(config);
  const server=http.createServer(app.handle);
  server.requestTimeout=180000;server.headersTimeout=30000;
  await new Promise(resolve=>server.listen(config.port,config.host,resolve));
  const sweep=async()=>{try{const r=await app.sweep();if(r.purged||r.logs)console.log('定时清理',JSON.stringify(r));}catch(error){console.error('定时清理失败',error);}};
  await sweep();const timer=setInterval(sweep,3600000);timer.unref();
  console.log(JSON.stringify({server:`http://${config.host}:${config.port}`,publicOrigin:config.publicOrigin,staticDir:config.staticDir,dataDir:config.dataDir,sms:app.sms.provider||'未配置',wechat:app.wechat.configured?'已配置':'未配置',storage:app.bucket.kind,contentSafety:app.safety.provider||'未接入（只用关键词和人工审核）',keywords:app.keywords.info().count,admins:config.adminPhones.length,dev:config.dev}));
  const stop=()=>server.close(()=>{app.close();process.exit(0);});
  process.on('SIGTERM',stop);process.on('SIGINT',stop);
  return {server,app};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  start().catch(error=>{console.error('启动失败：'+error.message);process.exit(1);});
}
