#!/usr/bin/env node
/* Checks a built edition (default build/cn) in a phone-sized Chromium, in two parts:
   1. served as static files with no server API (basic mode, consent, settings, legal pages);
   2. served by the mainland server (web-source/server-cn) with a test SMS outbox: phone
      sign-in, age declaration, account panel, export, deletion cooling-off, sign-out, admin.
   Usage: node tools/edition-check.cjs [--dir build/cn] [--shots <dir>] [--static-only]
   Needs Playwright (NODE_PATH="$(npm root -g)"). Writes <tmp>/edition-check.json. */
'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('playwright');
const args=process.argv.slice(2),opt=n=>{const i=args.indexOf('--'+n);return i<0?undefined:args[i+1];};
const dir=path.resolve(opt('dir')||path.join(__dirname,'..','build','cn'));
const shots=opt('shots')?path.resolve(opt('shots')):null;
if(!fs.existsSync(path.join(dir,'edition-config.js')))throw Error('Not an edition build: '+dir+' (run node web-source/scripts/build-edition.cjs cn)');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.wav':'audio/wav','.txt':'text/plain; charset=utf-8','.webp':'image/webp','.mp4':'video/mp4'};
const apiCalls=[];
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://x');
  if(url.pathname.startsWith('/api/')){apiCalls.push({path:url.pathname,at:Date.now()});res.writeHead(404,{'Content-Type':'application/json'});res.end('{"error":{"code":"NOT_FOUND"}}');return;}
  let file=path.join(dir,decodeURIComponent(url.pathname));if(!file.startsWith(dir)){res.writeHead(403);res.end();return;}
  if(fs.existsSync(file)&&fs.statSync(file).isDirectory())file=path.join(file,'index.html');
  if(!fs.existsSync(file)){res.writeHead(404);res.end('not found');return;}
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});fs.createReadStream(file).pipe(res);
});
const results=[];let failed=0;
const ok=(c,m)=>{if(!c)throw Error(m);};
async function step(name,fn){try{const detail=await fn();results.push({name,pass:true,detail});console.log('PASS',name,JSON.stringify(detail??''));}catch(e){failed++;results.push({name,pass:false,error:e.message});console.log('FAIL',name,e.message);}}
const wait=ms=>new Promise(r=>setTimeout(r,ms));

server.listen(0,'127.0.0.1',async()=>{
  const base=`http://127.0.0.1:${server.address().port}/`;
  const browser=await chromium.launch({args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
  const errors=[];
  const newPage=async(options={})=>{const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:shots?2:1,locale:'en-US',permissions:['microphone','camera'],...options});const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(/Content Security Policy|Refused to/i.test(m.text()))errors.push('CSP: '+m.text());});return p;};
  const shot=async(p,name)=>{if(shots){fs.mkdirSync(shots,{recursive:true});await p.screenshot({path:path.join(shots,name+'.png')});}};
  const prefs=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('sv12-prefs')||'{}'));
  const go=async(p,id)=>{await p.evaluate(h=>{location.hash=h;},id);await wait(900);};
  let p=await newPage();

  await step('首次打开先请求隐私同意，同意前没有任何联网请求',async()=>{
    const before=apiCalls.length;
    await p.goto(base,{waitUntil:'domcontentloaded'});
    await p.waitForSelector('#sve-consent',{timeout:10000});await wait(800);
    ok(await p.locator('#startup-layer').count()===0,'同意前就出现了开机动画');
    ok(apiCalls.length===before,'同意前有接口请求：'+apiCalls.slice(before).map(c=>c.path).join(','));
    const links=await p.$$eval('#sve-consent a',a=>a.map(x=>x.getAttribute('href')));
    ok(['legal/terms.html','legal/privacy.html','legal/children.html'].every(h=>links.includes(h)),'缺少协议链接：'+links);
    await shot(p,'consent');
    return {links};
  });
  await step('不同意 → 基本功能模式（离线免注册）',async()=>{
    await p.click('#sve-consent [data-sve-choice="1"]');await p.waitForSelector('#sve-consent-basic');await shot(p,'consent-basic');
    await p.click('#sve-consent-basic [data-sve-choice="1"]');
    await p.waitForSelector('#startup-layer',{timeout:10000});
    const consent=await p.evaluate(()=>JSON.parse(localStorage.getItem('sv-edition-consent')||'null'));
    ok(consent?.decision==='declined','同意记录不是 declined');
    ok((await prefs(p)).appMode==='offline','没有切到离线模式');
    return {consent:consent.decision};
  });
  await step('开机后不再选国家和语言，直接选乐器',async()=>{
    await p.click('[data-action="skip-startup"]');await wait(900);
    ok(await p.locator('#welcome-layer').count()===0,'仍然出现了国家语言选择');
    ok(await p.locator('[data-action="choose-instrument"]').count()===2,'没有出现乐器选择');
    await p.locator('[data-action="choose-instrument"]').first().click();await p.click('[data-action="commit-instrument"]');await wait(1500);
    for(let i=0;i<4&&await p.locator('.tutorial-layer,[role="dialog"]:not(.sve-layer)').count();i++){await p.keyboard.press('Escape');await wait(400);}
    const s=await prefs(p);ok(s.region==='cn'&&s.lang==='zh','地区语言不是 cn/zh：'+s.region+'/'+s.lang);
    return {region:s.region,lang:s.lang};
  });
  await step('标题、主屏幕名称和安装清单使用“Silvio 小提琴”',async()=>{
    await go(p,'home');
    const info=await p.evaluate(async()=>({title:document.title,apple:document.querySelector('meta[name="apple-mobile-web-app-title"]').content,manifest:document.querySelector('link[rel="manifest"]').getAttribute('href'),name:(await (await fetch(document.querySelector('link[rel="manifest"]').href)).json()).name}));
    ok(info.title.startsWith('Silvio 小提琴'),'标题：'+info.title);ok(info.apple==='Silvio 小提琴','主屏幕名称：'+info.apple);
    ok(info.manifest==='manifest.webmanifest'&&info.name==='Silvio 小提琴','安装清单：'+JSON.stringify(info));
    await shot(p,'home');
    return info;
  });
  await step('曲库显示全部 68 首',async()=>{
    await go(p,'library');
    const sub=await p.evaluate(()=>document.querySelector('#main')?.textContent||'');
    const m=/(\d+)\s*首曲目/.exec(sub);ok(m&&Number(m[1])===68,'曲目数：'+(m?m[1]:'未找到'));
    const tab=await p.textContent('[data-action="library-scope"][data-id="all"]');ok(tab.includes('全部曲目'),'范围标签：'+tab);
    await shot(p,'library');
    return {songs:Number(m[1]),tab:tab.trim()};
  });
  await step('产品页隐藏，直接访问也回到首页',async()=>{
    await go(p,'profile');
    ok(await p.locator('#main [data-go="shop"]').count()===0,'设置页仍有产品页入口');
    await go(p,'shop');
    const hash=await p.evaluate(()=>document.querySelector('#page-title')?.textContent||'');
    ok(!hash.includes('产品'),'仍显示产品页：'+hash);
    return {title:hash.trim()};
  });
  await step('设置页：没有语言和地区选择，有“关于与协议”和备案号',async()=>{
    await go(p,'profile');
    ok(await p.locator('select[data-pref="lang"],select[data-pref="region"],[data-action="country-settings"]').count()===0,'仍有语言或地区选择');
    const legal=await p.$$eval('.sve-about .sve-legal-links a',a=>a.map(x=>x.textContent.trim()));
    ok(legal.length===7,'协议页面链接数：'+legal.length);
    const filings=await p.$$eval('.sve-filings dt',a=>a.map(x=>x.textContent));
    ok(filings.includes('ICP 备案号')&&filings.includes('APP 备案号'),'备案号：'+filings);
    const version=await p.textContent('.profile-version');ok(version.includes('大陆版'),'版本行：'+version);
    await p.locator('.sve-about').scrollIntoViewIfNeeded();await shot(p,'about');
    return {legal,filings};
  });
  await step('使用麦克风前先说明用途；“暂不使用”不弹系统权限，“继续”之后只说明一次',async()=>{
    const first=p.evaluate(()=>navigator.mediaDevices.getUserMedia({audio:true}).then(()=>'granted',e=>e.name));
    await p.waitForSelector('#sve-permission-microphone');await shot(p,'microphone');
    await p.click('#sve-permission-microphone [data-sve-choice="1"]');ok(await first==='NotAllowedError','暂不使用后结果：'+await first);
    const second=p.evaluate(()=>navigator.mediaDevices.getUserMedia({audio:true}).then(s=>{s.getTracks().forEach(t=>t.stop());return 'granted';},e=>e.name));
    await p.waitForSelector('#sve-permission-microphone');await p.click('#sve-permission-microphone [data-sve-choice="0"]');
    ok(await second==='granted','继续后结果：'+await second);
    const third=await p.evaluate(()=>navigator.mediaDevices.getUserMedia({audio:true}).then(s=>{s.getTracks().forEach(t=>t.stop());return document.querySelector('.sve-layer')?'dialog':'granted';},e=>e.name));
    ok(third==='granted','第二次仍弹出说明：'+third);
    return {declined:'NotAllowedError',then:'granted',again:third};
  });
  await step('切回完整模式时重新请求同意；同意后才联网',async()=>{
    await go(p,'profile');
    const before=apiCalls.length;
    await p.click('[data-action="set-mode"][data-mode="full"]');await p.waitForSelector('#sve-consent');
    ok(apiCalls.length===before,'同意前有接口请求');
    await p.click('#sve-consent [data-sve-choice="0"]');await wait(1200);
    ok((await prefs(p)).appMode==='full','同意后没有切到完整模式');
    return {mode:'full'};
  });
  await step('撤回隐私授权 → 回到基本功能模式',async()=>{
    await go(p,'profile');
    await p.click('[data-sve-action="withdraw"]');await p.waitForSelector('#sve-withdraw');await p.click('#sve-withdraw [data-sve-choice="0"]');await wait(1200);
    ok((await prefs(p)).appMode==='offline','撤回后没有切到离线模式');
    ok(await p.locator('[data-sve-action="consent"]').count()===1,'撤回后没有“查看并同意”按钮');
    return {mode:'offline'};
  });
  await step('七个协议页面都能打开，并能返回',async()=>{
    const config=await p.evaluate(()=>window.SVEditionConfig.legal);
    const pages=[];
    for(const page of config){await p.goto(base+page.file);const h1=await p.textContent('h1');ok(h1.trim()===page.title,page.file+' 标题：'+h1);ok(await p.locator('a.back[href="../"]').count()>=1,page.file+' 没有返回链接');pages.push(h1.trim());}
    await p.goto(base+'legal/privacy.html');await shot(p,'privacy');
    return {pages};
  });
  await step('页面没有报错',async()=>{ok(!errors.length,errors.join(' | '));return {errors:0};});

  if(!args.includes('--static-only'))await serverPart(browser,newPage,shot,prefs,go,errors);
  await browser.close();server.close();
  const report={dir,at:new Date().toISOString(),passed:results.length-failed,total:results.length,results};
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'silvio-edition-'));fs.writeFileSync(path.join(out,'edition-check.json'),JSON.stringify(report,null,2));
  console.log(`\n${report.passed}/${report.total} passed\n结果：${path.join(out,'edition-check.json')}`);
  process.exit(failed?1:0);
});

/* Part 2: the mainland server, in this process, with a test SMS outbox and fresh storage. */
async function serverPart(browser,newPage,shot,prefs,go,errors){
  const {pathToFileURL}=require('node:url');
  const serverDir=path.join(__dirname,'..','web-source','server-cn');
  const {createApp}=await import(pathToFileURL(path.join(serverDir,'server.mjs')).href);
  const {createSms}=await import(pathToFileURL(path.join(serverDir,'sms.mjs')).href);
  const {loadConfig}=await import(pathToFileURL(path.join(serverDir,'config.mjs')).href);
  const data=fs.mkdtempSync(path.join(os.tmpdir(),'silvio-cn-data-'));
  let app;const srv=http.createServer((q,r)=>app.handle(q,r));
  await new Promise(r=>srv.listen(0,'127.0.0.1',r));
  const port=srv.address().port,origin=`http://127.0.0.1:${port}`,ADMIN='13900000001',PHONE='13800138000';
  app=await createApp(loadConfig({SV_CN_DEV:'1',SV_CN_STATIC_DIR:dir,SV_CN_DATA_DIR:data,SV_CN_PORT:String(port),SV_CN_ADMIN_PHONES:ADMIN}),{sms:createSms({provider:'mock'}),testHooks:true});
  const latestCaptcha=()=>[...app.captchaAnswers.values()].at(-1);
  async function signIn(p,phone,age){
    await p.waitForSelector('#captcha-image[src^="data:image/svg+xml"]');
    await p.fill('#phone',phone);await p.fill('#captcha',latestCaptcha());await p.check('#agree');
    await p.click('#send');await p.waitForFunction(()=>/验证码已发送/.test(document.querySelector('#status').textContent));
    await p.fill('#code',app.sms.outbox.at(-1).code);await p.click('#submit');
    await p.waitForSelector('#step-age:not([hidden])');
    if(age){await p.check(`input[name=age][value=${age}]`);await p.click('#age-submit');}
  }
  const p=await newPage();
  await step('国内服务端：同意隐私政策后进入完整模式，并请你选择是否登录',async()=>{
    await p.goto(origin+'/',{waitUntil:'domcontentloaded'});
    await p.waitForSelector('#sve-consent');await p.click('#sve-consent [data-sve-choice="0"]');
    await p.waitForSelector('#startup-layer',{timeout:10000});await p.click('[data-action="skip-startup"]');await wait(900);
    await p.locator('[data-action="choose-instrument"]').first().click();await p.click('[data-action="commit-instrument"]');
    await p.waitForSelector('.sv-account-dialog[open] .sv-account-site',{timeout:10000});
    const link=await p.getAttribute('.sv-account-dialog .sv-account-site','href'),label=(await p.textContent('.sv-account-dialog .sv-account-site')).trim();
    ok(link.startsWith('/login.html?return_to='),'登录链接：'+link);ok(label.includes('手机号登录'),'按钮文字：'+label);
    ok(await p.locator('.sv-account-dialog .sv-account-provider').count()===0,'仍显示海外登录方式');
    ok((await prefs(p)).appMode==='full','不是完整模式');
    await shot(p,'server-account-dialog');
    return {link,label};
  });
  await step('手机号登录页：要求勾选协议，图形验证码 + 短信验证码登录，新账号确认年龄段',async()=>{
    await p.click('.sv-account-dialog .sv-account-site');await p.waitForURL(/\/login\.html/);
    await p.waitForSelector('#captcha-image[src^="data:image/svg+xml"]');
    await p.fill('#phone',PHONE);await p.fill('#captcha',latestCaptcha());await p.click('#send');
    ok(/勾选同意/.test(await p.textContent('#status')),'没勾选协议也能获取验证码');
    await shot(p,'server-login');
    await signIn(p,PHONE,null);
    await p.check('input[name=age][value=child]');ok(await p.isVisible('#child-note'),'选未满 14 周岁时没有监护人说明');
    await p.click('#age-submit');ok(/监护人/.test(await p.textContent('#age-status')),'没有要求监护人同意');
    await shot(p,'server-age');
    await p.check('input[name=age][value=adult]');await p.click('#age-submit');
    await p.waitForURL(u=>!u.pathname.endsWith('login.html'),{timeout:10000});
    return {returnedTo:new URL(p.url()).pathname+new URL(p.url()).hash};
  });
  await step('设置页“账号与数据”显示已登录的手机号和年龄段',async()=>{
    const skip=p.locator('[data-action="skip-startup"]');if(await skip.isVisible().catch(()=>false)){await skip.click();await wait(900);}
    for(let i=0;i<4&&await p.locator('.tutorial-layer,.sv-account-dialog[open]').count();i++){await p.keyboard.press('Escape');await wait(400);}
    await go(p,'profile');
    await p.waitForFunction(()=>/138\*\*\*\*8000/.test(document.querySelector('[data-sve-account]')?.textContent||''),null,{timeout:10000});
    const text=await p.textContent('[data-sve-account]');ok(text.includes('已满 18 周岁'),'年龄段：'+text);
    const card=await p.textContent('#account-host');ok(card.includes('已登录'),'账号卡片：'+card.trim().slice(0,80));
    await p.locator('[data-sve-account]').scrollIntoViewIfNeeded();await shot(p,'server-account-panel');
    return {panel:text.replace(/\s+/g,' ').trim().slice(0,80)};
  });
  await step('导出我的数据：下载 JSON，包含手机号和登录记录',async()=>{
    const download=p.waitForEvent('download',{timeout:15000});download.catch(()=>{});await p.click('[data-sve-action="account-export"]',{timeout:10000});
    const file=await (await download).path(),json=JSON.parse(fs.readFileSync(file,'utf8'));
    ok(json.account.phone===PHONE,'导出的手机号：'+json.account.phone);ok(json.loginHistory.some(e=>e.kind==='register'),'没有注册记录');
    await p.waitForFunction(()=>/已导出/.test(document.querySelector('[data-sve-account]').textContent));
    return {format:json.format,name:(await download).suggestedFilename()};
  });
  await step('注销账号：确认后进入 15 天冷静期，冻结提交，可以撤销',async()=>{
    await p.click('[data-sve-action="account-delete"]');await p.waitForSelector('#sve-delete-account');
    ok(/15 天冷静期/.test(await p.textContent('#sve-delete-account')),'说明里没有冷静期');await shot(p,'server-delete-confirm');
    await p.click('#sve-delete-account [data-sve-choice="0"]');
    await p.waitForSelector('.sve-account-warning');const warning=await p.textContent('.sve-account-warning');ok(/注销/.test(warning),'没有注销提示');
    const frozen=await p.evaluate(async()=>(await fetch('/api/presets',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status);ok(frozen===403,'冷静期内仍能提交：'+frozen);
    await p.locator('[data-sve-account]').scrollIntoViewIfNeeded();await shot(p,'server-deletion');
    await p.click('[data-sve-action="account-cancel-deletion"]');await p.waitForFunction(()=>/已撤销注销/.test(document.querySelector('[data-sve-account]').textContent));
    ok(await p.locator('.sve-account-warning').count()===0,'撤销后仍有注销提示');
    return {warning:warning.trim().slice(0,40)};
  });
  await step('退出登录后回到未登录状态',async()=>{
    await p.click('[data-sve-action="account-logout"]');await p.waitForLoadState('domcontentloaded');await go(p,'profile');
    await p.waitForSelector('[data-sve-account] a[href^="/login.html"]',{timeout:10000});
    const session=await p.evaluate(async()=>(await (await fetch('/api/auth/session')).json()).authenticated);ok(session===false,'退出后仍是登录状态');
    return {authenticated:session};
  });
  await step('后台：未登录跳到登录页；白名单手机号登录后能打开，普通账号不能',async()=>{
    const a=await newPage();
    await a.goto(origin+'/admin');await a.waitForURL(/\/login\.html\?return_to=%2Fadmin/);
    await signIn(a,ADMIN,'adult');await a.waitForURL(u=>u.pathname==='/admin',{timeout:10000});
    await a.waitForLoadState('networkidle');const title=await a.title();ok(title.includes('管理'),'后台标题：'+title);
    await shot(a,'server-admin');
    const anonymous=await p.evaluate(async()=>{const page=await fetch('/admin.html'),script=await fetch('/admin.js');return {page:new URL(page.url).pathname,script:script.status};});
    ok(anonymous.page==='/login.html'&&anonymous.script===401,'未登录访问后台：'+JSON.stringify(anonymous));
    await a.goto(origin+'/auth/signout?return_to=%2F');const user=await newPage();await user.goto(origin+'/login.html?return_to=%2Fadmin');await signIn(user,'13800138001','adult');
    await user.waitForURL(u=>u.pathname==='/admin',{timeout:10000});const denied=(await user.textContent('body')).trim();ok(/不是管理员/.test(denied),'普通账号打开后台：'+denied.slice(0,60));
    await a.context().close();await user.context().close();
    return {title,anonymous,user:denied};
  });
  await step('国内服务端部分没有页面报错或安全策略拦截',async()=>{ok(!errors.length,errors.join(' | '));return {errors:0};});
  await new Promise(r=>srv.close(r));app.close();fs.rmSync(data,{recursive:true,force:true});
}
