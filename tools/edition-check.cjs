#!/usr/bin/env node
/* Checks a built edition (default build/cn) in a phone-sized Chromium, in two parts:
   1. served as static files with no server API (basic mode, consent, settings, legal pages);
   2. served by the mainland server (web-source/server-cn) with a test SMS outbox: phone
      sign-in, age declaration, account panel, export, deletion cooling-off, sign-out, admin.
   Usage: node tools/edition-check.cjs [--dir build/cn] [--shots <dir>] [--static-only | --server-only]
   The parts are independent: run both at once to have the result sooner.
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
let serverPartRuns=false;
async function step(name,fn){if(args.includes('--server-only')&&!serverPartRuns)return;try{const detail=await fn();results.push({name,pass:true,detail});console.log('PASS',name,JSON.stringify(detail??''));}catch(e){failed++;results.push({name,pass:false,error:e.message});console.log('FAIL',name,e.message);}}
const wait=ms=>new Promise(r=>setTimeout(r,ms));

server.listen(0,'127.0.0.1',async()=>{
  const base=`http://127.0.0.1:${server.address().port}/`;
  const tone=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'edition-tone-')),'a4.wav');require('./sine-wav.cjs')(tone);
  const browser=await chromium.launch({args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+tone]});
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
  await step('曲库显示已核对来源的全部曲目',async()=>{
    const box={window:{}};require('node:vm').runInNewContext(fs.readFileSync(path.join(dir,'seed.js'),'utf8'),box);
    const shipped=box.window.SV_SEED.songs;ok(shipped.every(s=>s.rights.status==='verified-source'),'打包的曲库里有未核对来源的曲目');
    await go(p,'library');
    const sub=await p.evaluate(()=>document.querySelector('#main')?.textContent||'');
    const m=/(\d+)\s*首曲目/.exec(sub);ok(m&&Number(m[1])===shipped.length,'曲目数：'+(m?m[1]:'未找到')+'，应为 '+shipped.length);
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
  await step('先数一小节再跟奏，谱面标出每个音；只练一小节再回来',async()=>{
    // 模拟麦克风一直是 440 Hz，欢乐颂开头是 F♯4 F♯4 G4 A4。
    await go(p,'library');await p.locator('#main [data-action="choose-song"][data-id="S004"]').first().click();await wait(900);
    await p.click('.transport [data-action="mic-practice"]');await p.locator('#count-in i.on').first().waitFor({timeout:8000});ok(await p.locator('#count-in i').count()===4,'没有数四拍');
    await p.locator('#count-in i:not(.counting)').first().waitFor({timeout:8000});await wait(4600);await p.click('.transport [data-action="stop"]');await wait(500);
    const cards=await p.$$eval('.note-card',e=>e.slice(0,4).map(x=>x.innerText.replace(/\s+/g,' ').trim()));
    ok(cards.join('|')==='F♯4 别的音|F♯4 别的音|G4 别的音|A4 拉准了','逐音结果 '+cards.join('|'));await p.locator('.note-review').scrollIntoViewIfNeeded();await shot(p,'note-review');
    await p.click('[data-action="review-bar"]');await wait(600);const only=await prefs(p);ok(only.from===1&&only.to===1,'只练一小节 '+only.from+'–'+only.to);
    await p.click('[data-action="review-back"]');await wait(600);const back=await prefs(p);ok(back.from===1&&back.to===0,'没有回到原来的段落');
    return {cards,bpm:only.bpm};
  });
  await step('拉准就加速：没拉准就留在原速，一直用同一个麦克风；离开应用或点停止都会关掉麦克风',async()=>{
    await p.evaluate(()=>{const d=navigator.mediaDevices,g=d.getUserMedia.bind(d);window.__tracks=[];d.getUserMedia=async c=>{const s=await g(c);window.__tracks.push(...s.getAudioTracks());return s;};});
    const tracks=()=>p.evaluate(()=>window.__tracks.map(t=>t.readyState).join()),text=async s=>(await p.locator(s).first().innerText()).replace(/\s+/g,' ');
    await p.locator('.note-card.is-other').first().click();await p.click('[data-action="review-bar"]');await wait(600);const bpm=(await prefs(p)).bpm;
    await p.click('.transport [data-action="mic-practice"]');await p.locator('#log-hint .drill-chip.bad').waitFor({timeout:20000});const says=await text('[data-drill=says]');
    ok(says.includes('留在 '+bpm+' BPM 再来一遍')&&/听到的是 A4/.test(says),'第一遍之后 '+says);await p.locator('.bar-drill').scrollIntoViewIfNeeded();await shot(p,'bar-drill');
    await p.locator('#count-in i.on').first().waitFor({timeout:20000});ok(await tracks()==='live','第二遍时麦克风 '+await tracks());
    await p.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;});await wait(600);
    const left=await text('.note-review h4');ok(left==='离开应用时已自动停下'&&await tracks()==='ended','离开应用后 '+left+' '+await tracks());
    await p.click('.transport [data-action="mic-practice"]');await p.locator('#count-in i.on').first().waitFor({timeout:8000});await p.click('.transport [data-action="stop"]');await wait(500);ok(await tracks()==='ended,ended','停止后麦克风 '+await tracks());
    await p.click('[data-action="review-back"]');await wait(600);ok((await prefs(p)).to===0,'没有回到原来的段落');return {says,left};
  });
  await step('听一遍，拉一遍：先放示范再轮到你拉；放示范时离开应用，声音和麦克风都会停',async()=>{
    const text=async s=>(await p.locator(s).first().innerText()).replace(/\s+/g,' '),status=()=>p.evaluate(()=>{const s=window.SVAudioEngine.status();return [s.playing===true,s.tuning===true].join();});
    await p.locator('.bar-pick[data-bar="2"]').click();await wait(500);const ready=await text('#note-review');ok(/每遍先放示范，再轮到你拉/.test(ready),'说明 '+ready);
    await p.click('.transport [data-action="mic-practice"]');await p.locator('.drill-listen').waitFor({timeout:8000});await wait(700);ok(await status()==='true,true','放示范时 '+await status());await shot(p,'listen-first');
    await p.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;});await wait(600);const left=await text('.note-review h4');ok(left==='离开应用时已自动停下'&&await status()==='false,false','离开应用后 '+left+' '+await status());
    const rule=await p.evaluate(async()=>(await fetch('legal/permissions.html')).text());ok(/放示范时听到的声音不算/.test(rule),'权限说明没有写放示范');await p.click('[data-action="choose-all"]');await wait(500);return {ready,left};
  });
  await step('听听自己刚才拉的：麦克风关掉以后才放；没有上传；权限说明和隐私政策写明只临时留着',async()=>{
    const status=()=>p.evaluate(()=>{const s=window.SVAudioEngine.status();return [s.playing===true,s.tuning===true].join();}),sent=[],listen=r=>{if(r.method()!=='GET')sent.push(r.method()+' '+r.url());};p.on('request',listen);
    await p.click('.transport [data-action="mic-practice"]');await p.locator('.note-card.current').first().waitFor({timeout:15000});await wait(2600);await p.click('.transport [data-action="stop"]');await p.locator('.replay [data-id="mine"]').waitFor({timeout:8000});await p.locator('.note-review').scrollIntoViewIfNeeded();
    await p.click('.replay [data-id="mine"]');await wait(500);const own=await status();ok(own==='true,false','放刚才拉的 '+own);await shot(p,'listen-again');const says=(await p.locator('.note-review > .help-text').innerText()).trim();ok(/只在这台设备上临时留着这一遍/.test(says),'说明 '+says);await p.click('.replay [data-id="mine"]');await wait(200);ok(await status()==='false,false','没有停下 '+await status());
    p.off('request',listen);ok(!sent.length,'有上传 '+sent.join());for(const [file,rule] of [['permissions',/临时留在内存里，供你和示范对比着听.*不存成文件，也不上传/],['privacy',/最近一遍的声音只临时留在内存里供你回听/]])ok(rule.test(await p.evaluate(async f=>(await fetch('legal/'+f+'.html')).text(),file)),file+' 没有写明');
    await p.click('[data-action="review-clear"]');await wait(300);ok(await p.locator('[data-action="hear"]').count()===0,'清除以后还在');return {says};
  });
  await step('拍子准不准：早了、晚了都标出来；只在本机比较，没有上传；权限说明、隐私政策和麦克风提示都写明',async()=>{
    const sent=[],listen=r=>{if(r.method()!=='GET')sent.push(r.method()+' '+r.url());};const was=await p.evaluate(()=>JSON.parse(localStorage.getItem('sv12-prefs')).song),tune=async id=>{await go(p,'library');await p.locator(`#main [data-action="choose-song"][data-id="${id}"]`).first().click();await wait(900);};await tune('S001');p.on('request',listen);await p.evaluate(require('./bow-player.cjs'),{4:-.25,7:.25});await p.click('.transport [data-action="mic-practice"]');await p.locator('.note-card.current[data-note="9"]').waitFor({timeout:30000});await p.click('.transport [data-action="stop"]');await p.locator('#note-review-beat').waitFor({timeout:8000});await p.evaluate(()=>window.__microphone());
    const sum=(await p.locator('.beat-review h5').innerText()).trim(),marks=await p.evaluate(()=>['early','late'].map(s=>document.querySelectorAll('.staff-mark.is-'+s).length).join());ok(/个音里，2 个没在拍子上/.test(sum)&&marks==='1,1','结果 '+sum+' '+marks);await p.locator('.beat-review').scrollIntoViewIfNeeded();await wait(400);await shot(p,'on-the-beat');p.off('request',listen);ok(!sent.length,'有上传 '+sent.join());
    for(const [file,rule] of [['legal/permissions.html',/和拍子比较.*不存成文件，也不上传/],['legal/privacy.html',/供你回听，并在本机和拍子比较/],['edition.js',/看拍子准不准，不保存/]])ok(rule.test(await p.evaluate(async f=>(await fetch(f)).text(),file)),file+' 没有写明');
    await p.click('[data-action="review-clear"]');await tune(was);return {sum};
  });
  await step('跟奏时一直有拍子：谱面上方的方块接着走；拍子声默认不响，设置里写明外放时麦克风会听到',async()=>{
    const watch=require('./beat-watch.cjs'),details=p.locator('.practice-settings details'),box=p.locator('[data-pref="beatSound"]');await p.evaluate(watch.start);await p.click('.transport [data-action="mic-practice"]');await p.locator('#count-in i.on:not(.counting)').first().waitFor({timeout:15000});await wait(2600);await p.locator('.score-panel').first().scrollIntoViewIfNeeded();await shot(p,'beat');
    const {beats,clicks}=await p.evaluate(watch.take);await p.click('.transport [data-action="stop"]');await wait(500);const n=beats.filter(b=>b[2]==='count').length,bar=Number((await prefs(p)).meter.split('/')[0]);ok(beats.length>n+2&&beats.every((b,i)=>!i||b[1]===beats[i-1][1]%bar+1)&&clicks.length===n,'拍子 '+JSON.stringify({beats:beats.map(b=>b[1]+b[2][0]).join(' '),clicks:clicks.length}));
    if(!await details.evaluate(d=>d.open))await details.locator('summary').click();const says=(await p.locator('.beat-sound').innerText()).replace(/\s+/g,' ').trim();ok(/^戴着耳机，跟奏时加上拍子声 外放时麦克风会听到，所以默认不响。/.test(says)&&!await box.isChecked(),'设置 '+says);await box.scrollIntoViewIfNeeded();await shot(p,'beat-setting');await details.locator('summary').click();
    if(await p.locator('[data-action="review-clear"]').count())await p.click('[data-action="review-clear"]');return {beats:beats.length,says};
  });
  await step('谱面标指法：每个音上面是手指，下面是哪根弦；设置里能改成只标换弦处，说明里写明以老师教的为准',async()=>{
    const was=(await prefs(p)).song,tune=async id=>{await go(p,'library');await p.locator(`#main [data-action="choose-song"][data-id="${id}"]`).first().click();await wait(900);},seen=()=>p.evaluate(()=>['.staff-finger','.staff-string'].map(s=>[...document.querySelectorAll(s)].map(e=>e.textContent).join('')).join(' ')),details=p.locator('.practice-settings details'),choice=p.locator('[data-pref="fingering"]');await tune('S001');
    const all=await seen();ok(all==='00001103322110 A 弦E 弦E 弦A 弦A 弦','每个音都标 '+all);await p.locator('.score-panel').first().scrollIntoViewIfNeeded();await shot(p,'fingers');if(!await details.evaluate(d=>d.open))await details.locator('summary').click();const says=(await p.locator('.fingering-setting').innerText()).replace(/\s+/g,' ').trim();ok(/0 空弦，1 食指，2 中指，3 无名指，4 小指。.*以老师教的为准。$/.test(says),'说明 '+says);await choice.scrollIntoViewIfNeeded();await shot(p,'fingers-setting');
    await choice.selectOption('change');await wait(300);const change=await seen();ok(change==='003 A 弦E 弦A 弦'&&(await prefs(p)).fingering==='change','只标换弦处 '+change);await choice.selectOption('all');await wait(300);await details.locator('summary').click();await tune(was);return {all,change,says};
  });
  await step('谱架模式：第一次用麦克风的说明盖在大谱面上，这时按返回键不会卡住；架琴后照样数拍、标出结果；退出后别的按钮都能点',async()=>{
    const {where}=require('./stand-watch.cjs');await p.evaluate(()=>localStorage.removeItem('sv-edition-permission-notes'));await p.reload({waitUntil:'networkidle'});await wait(1500);await go(p,'practice');const before=await prefs(p);
    await p.click('.transport [data-action="stand"]');await wait(600);const open=await p.evaluate(where);ok(open.stand&&open.covers&&!open.beside,'打开以后 '+JSON.stringify(open));await shot(p,'stand');await p.locator('#stand-bar [data-pref="standWait"]').selectOption('3');
    await p.click('.stand-actions [data-action="mic-practice"]');const note=p.locator('#sve-permission-microphone');await note.waitFor({timeout:8000});await shot(p,'stand-microphone');await p.goBack().catch(()=>{});await wait(500);ok(await note.isVisible()&&(await p.evaluate(where)).stand,'说明还开着时按返回');
    await note.locator('[data-sve-choice="0"]').click();await p.locator('.stand-left').waitFor({timeout:8000});await p.locator('#stand-beats i.counting').first().waitFor({timeout:8000});await p.locator('#stand-beats i.on:not(.counting)').first().waitFor({timeout:15000});await wait(3200);await p.click('.stand-actions [data-action="stop"]');await p.locator('.stand-says strong').waitFor({timeout:8000});await wait(300);
    const end=await p.evaluate(where);ok(/别的音/.test(end.says)&&end.actions==='review-bar find-notes mic-practice'&&await p.locator('.staff-mark').count()>=2,'停下以后 '+JSON.stringify(end));await shot(p,'stand-result');
    await p.locator('#stand-bar [data-pref="standWait"]').selectOption(String(before.standWait));await p.click('[data-action="stand-exit"]');await wait(500);const back=await p.evaluate(where);ok(!back.stand&&back.beside>5&&await p.locator('[data-behind-stand]').count()===0&&await p.locator('body>[inert]').count()===0,'退出以后 '+JSON.stringify(back));
    await go(p,'home');ok(await p.locator('#daily-plan').count()===1,'退出以后去不了首页');await go(p,'practice');if(await p.locator('[data-action="review-clear"]').count())await p.click('[data-action="review-clear"]');return {scale:open.scale,says:end.says};
  });
  await step('慢慢认：拉对了才走下一个；去别的页面就关掉麦克风，回来能接着找；没有上传；权限说明、隐私政策、信息清单和麦克风提示都写明',async()=>{
    const sent=[],listen=r=>{if(r.method()!=='GET')sent.push(r.method()+' '+r.url());},was=(await prefs(p)).song,tune=async id=>{await go(p,'library');await p.locator(`#main [data-action="choose-song"][data-id="${id}"]`).first().click();await wait(900);},text=async s=>(await p.locator(s).first().innerText()).replace(/\s+/g,' ').trim(),find=(mistakes={},last=99)=>p.evaluate(([m,l])=>window.__find(m,l),[mistakes,last]);
    await tune('S001');await p.click('[data-action="replay-practice"]');await wait(300);await p.click('.transport [data-action="stop"]');await wait(300);p.on('request',listen);await p.evaluate(require('./find-player.cjs'));await p.click('.transport [data-action="find-notes"]');await p.locator('#find-line').waitFor({timeout:8000});ok(await p.locator('#count-in').isHidden(),'不该数拍');
    await find({},3);await p.evaluate(()=>window.__bow('G#5',0,.7));const says=await text('#find-line');ok(/听到的是 G♯5/.test(says)&&/第 5 个音：F♯5/.test(says),'听到别的音 '+says);await p.locator('.score-panel').first().scrollIntoViewIfNeeded();await shot(p,'find-notes');
    await go(p,'home');ok(!await p.evaluate(()=>SVAudioEngine.status().tuning),'去别的页面以后麦克风还开着');await go(p,'practice');const left=await text('#note-review');ok(/找到 4 个音，停在第 2 小节/.test(left),'回来以后 '+left);
    await p.click('#note-review [data-action="find-notes"]');await p.locator('#find-line').waitFor({timeout:8000});await find({5:[-60,200]});await p.locator('#find-line').waitFor({state:'hidden',timeout:8000});await wait(500);const all=await text('#note-review');ok(/从第 2 小节起，10 个音都找到了 试得最多的是第 6 个音 F♯5，3 次/.test(all),'拉完以后 '+all);await p.locator('#note-review').scrollIntoViewIfNeeded();await shot(p,'find-result');p.off('request',listen);ok(!sent.length,'有上传 '+sent.join());
    for(const [file,rule] of [['legal/permissions.html',/用“慢慢认”.*一分半钟没有琴声或满 20 分钟；这时只看音高，声音不留下/],['legal/privacy.html',/用“慢慢认”时只看音高，声音不留下/],['legal/collection.html',/跟奏或慢慢认中哪些小节没拉准/],['edition.js',/跟练和“慢慢认”时听音/]])ok(rule.test(await p.evaluate(async f=>(await fetch(f)).text(),file)),file+' 没有写明');
    await p.evaluate(()=>window.__microphone());await p.click('[data-action="review-clear"]');await tune(was);return {says,all:all.slice(0,60)};
  });
  await step('点谱面选两小节一起重复；听着麦克风时点谱面不会打断；“整首”回到原来的速度',async()=>{
    const before=await prefs(p),text=async s=>(await p.locator(s).first().innerText()).replace(/\s+/g,' '),pick=async n=>{await p.locator(`.bar-pick[data-bar="${n}"]`).click();await wait(500);};
    await pick(2);await pick(3);const some=await prefs(p);ok(some.from===2&&some.to===3&&some.bpm<before.bpm,'选段 '+[some.from,some.to,some.bpm]);ok((await text('.score-range')).includes('第 2–3 小节'),'谱面上方 '+await text('.score-range'));
    ok(/每一小节都拉准算一遍/.test(await text('#note-review')),'说明 '+await text('#note-review'));await p.locator('.score-panel').first().scrollIntoViewIfNeeded();await shot(p,'choose-bars');
    await p.click('.transport [data-action="mic-practice"]');await p.click('[data-action="drill-skip"]');await p.locator('#count-in i.on').first().waitFor({timeout:8000});await pick(1);const same=await prefs(p),said=await p.textContent('#notice');
    ok(same.from===2&&same.to===3&&await p.locator('.bar-drill').count()===1&&said.includes('先点“停止”'),'练的时候点谱面 '+said);await p.click('.transport [data-action="stop"]');await wait(500);
    await p.click('[data-action="choose-all"]');await wait(500);const back=await prefs(p);ok(back.from===1&&back.to===0&&back.bpm===before.bpm,'整首 '+[back.from,back.to,back.bpm]);return {range:[some.from,some.to,some.bpm],said};
  });
  await step('今天练什么：首页按难点本排练习单，点开一项就选好小节、放慢速度，“先跳过”的留着',async()=>{
    const text=async s=>(await p.locator(s).first().innerText()).replace(/\s+/g,' '),before=await prefs(p);await go(p,'home');const card=await text('#daily-plan');ok(/调好四根弦.*《欢乐颂》第 1/.test(card),'练习单 '+card);await shot(p,'daily-plan');
    await p.click('[data-action="plan-open"][data-id="1"]');await wait(900);const now=await prefs(p);ok(now.song===before.song&&now.from===1&&now.to>=1&&now.bpm<before.bpm,'选好的段落 '+[now.song,now.from,now.to,now.bpm]);await shot(p,'daily-step');
    ok(/今天第 2 项.*先跳过/.test(await text('#daily-step')),'练习页 '+await text('#daily-step'));for(let i=0;i<5&&await p.evaluate(()=>location.hash)!=='#home';i++){await p.click('[data-action="plan-next"]');await wait(900);}
    const left=await text('#daily-plan');ok(await p.evaluate(()=>location.hash)==='#home'&&/ 开始$/.test(left)&&!/✓/.test(left),'跳过的要留着 '+left);await go(p,'practice');if(await p.locator('[data-action="choose-all"]').count())await p.click('[data-action="choose-all"]');await wait(500);
    const back=await prefs(p);ok(back.song===before.song&&back.bpm===before.bpm,'回到整首 '+[back.song,back.from,back.to,back.bpm]);return {card,left};
  });
  await step('难点本：记下没拉准的小节，关掉再开还在；能清空；收集清单里写明只存本机',async()=>{
    const text=async s=>(await p.locator(s).first().innerText()).replace(/\s+/g,' ');
    ok(/先练第 1 小节/.test(await text('#practice-log')),'没有记下 '+await text('#practice-log'));await p.reload({waitUntil:'networkidle'});await wait(3500);
    ok(/《欢乐颂》今天先练第 1 小节/.test(await text('#practice-log h4')),'重开后 '+await text('#practice-log h4'));await p.locator('#practice-log').scrollIntoViewIfNeeded();await shot(p,'practice-log');
    await go(p,'profile');const row=await text('#practice-log-overview .saved-row');await p.click('[data-action="log-clear"]');await p.click('[data-action="commit-log-clear"]');await wait(600);
    ok(await p.locator('#practice-log-overview .saved-row').count()===0&&await p.evaluate(()=>localStorage.getItem('smartvio-practice-log-v1'))===null,'没有清空');
    const list=await p.evaluate(async()=>(await fetch('legal/collection.html')).text());ok(/只保存在你的设备上[^<]*难点本[^<]*练习单/.test(list),'收集清单没有写难点本和练习单');
    await go(p,'home');const none=await text('#daily-plan');ok(/第一次练，先走这三步/.test(none)&&(await prefs(p)).dailyPlan==null,'清空后的练习单 '+none);
    return {row};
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
  await step('安卓 / iPhone 应用里已经在原生提示中作出选择，网页不再询问；普通浏览器伪造不了',async()=>{
    const version=JSON.parse(fs.readFileSync(path.join(__dirname,'..','web-source','editions','cn','edition.json'),'utf8')).consent.version;
    const android=await newPage({userAgent:`Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 SilvioShell/cn-android/0.29.9 SilvioConsent/${version}/declined`});
    await android.goto(base,{waitUntil:'domcontentloaded'});
    await android.waitForSelector('#startup-layer',{timeout:10000});
    ok(await android.locator('#sve-consent').count()===0,'应用里又弹了隐私提示');
    const saved=await android.evaluate(()=>JSON.parse(localStorage.getItem('sv-edition-consent')||'null'));
    ok(saved?.decision==='declined'&&saved.source==='android','记录：'+JSON.stringify(saved));
    ok((await prefs(android)).appMode==='offline','没有进入基本功能模式');
    ok(await android.evaluate(()=>window.SVEdition.shell)==='android','没有识别出安卓应用');
    await android.context().close();
    const browserPage=await newPage();
    await browserPage.goto(base+'?sv_consent='+version+'#settings',{waitUntil:'domcontentloaded'});
    await browserPage.waitForSelector('#sve-consent',{timeout:10000});
    const address=await browserPage.evaluate(()=>location.search);ok(address==='','地址里还留着 sv_consent：'+address);
    await browserPage.context().close();
    return {android:'declined, no prompt',browser:'still asked'};
  });
  await step('我的设备：（模拟的）电子琴能连上、能调、断开会说明；不支持蓝牙时说清楚怎么办',async()=>{
    await p.goto(base+'index.html#device',{waitUntil:'domcontentloaded'});await p.locator('#r5-host [data-r5="connect"]').waitFor({timeout:8000});const plain=await p.locator('#r5-host').innerText();ok(/这个浏览器不支持网页蓝牙/.test(plain)&&await p.locator('[data-r5="connect"]:disabled').count()===1,'没有说明 '+plain.slice(0,90));
    const q=await p.context().newPage();q.on('pageerror',x=>errors.push(x.message));await q.addInitScript({path:path.join(__dirname,'r5-sample.js')});await q.addInitScript(()=>{window.SilvioNativeBle=window.sample=SVR5Sample.create({});});
    await q.goto(base+'index.html#device',{waitUntil:'domcontentloaded'});await q.locator('[data-r5="connect"]').click({timeout:10000});await q.locator('[data-r5="disconnect"]').waitFor({timeout:8000});await q.locator('[data-r5-knob="fx"]').fill('64');await wait(250);
    ok(await q.evaluate(()=>window.sample.store.params[2])===64,'滑条没有写进琴里');await shot(q,'violin');await q.evaluate(()=>window.sample.drop());await q.getByText('下面是断开前的数值').waitFor({timeout:4000});await q.close();return {fx:64};
  });
  await step('页面没有报错',async()=>{ok(!errors.length,errors.join(' | '));return {errors:0};});

  serverPartRuns=true;if(!args.includes('--static-only'))await serverPart(browser,newPage,shot,prefs,go,errors);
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
  // WeChat's phone-number check is replaced by a stand-in that knows one code.
  const wechat={configured:true,async phoneNumber(code){if(code!=='wx-code-0001'){const e=Error('微信授权已失效，请重新点击登录。');e.code='code';throw e;}return {phone:'13800138111',countryCode:'86'};}};
  app=await createApp(loadConfig({SV_CN_DEV:'1',SV_CN_STATIC_DIR:dir,SV_CN_DATA_DIR:data,SV_CN_PORT:String(port),SV_CN_ADMIN_PHONES:ADMIN}),{sms:createSms({provider:'mock'}),testHooks:true,wechat});
  const latestCaptcha=()=>[...app.captchaAnswers.values()].at(-1);
  async function signIn(p,phone,age){
    await p.waitForSelector('#captcha-image[src^="data:image/svg+xml"]');
    await p.fill('#phone',phone);await p.fill('#captcha',latestCaptcha());await p.check('#agree');
    await p.click('#send');await p.waitForFunction(()=>/验证码已发送/.test(document.querySelector('#status').textContent));
    await p.fill('#code',app.sms.outbox.at(-1).code);await p.click('#submit');
    if(age==='existing')return;
    await p.waitForSelector('#step-age:not([hidden])');
    if(age){await p.check(`input[name=age][value=${age}]`);if(age==='child')await p.check('#guardian');await p.click('#age-submit');}
  }
  /* A fresh visitor: agree to the privacy policy, pick the violin, sign in with the given phone, back in the app. */
  async function enterAs(phone,age){
    const w=await newPage();
    await w.goto(origin+'/',{waitUntil:'domcontentloaded'});
    await w.waitForSelector('#sve-consent');await w.click('#sve-consent [data-sve-choice="0"]');
    await w.waitForSelector('#startup-layer',{timeout:10000});await w.click('[data-action="skip-startup"]');await wait(900);
    await w.locator('[data-action="choose-instrument"]').first().click();await w.click('[data-action="commit-instrument"]');
    await w.waitForSelector('.sv-account-dialog[open] .sv-account-site',{timeout:10000});
    await w.click('.sv-account-dialog .sv-account-site');await w.waitForURL(/\/login\.html/);
    await signIn(w,phone,age);await w.waitForURL(u=>!u.pathname.endsWith('login.html'),{timeout:10000});
    const skip=w.locator('[data-action="skip-startup"]');if(await skip.isVisible().catch(()=>false)){await skip.click();await wait(900);}
    for(let i=0;i<4&&await w.locator('.tutorial-layer,.sv-account-dialog[open]').count();i++){await w.keyboard.press('Escape');await wait(400);}
    return w;
  }
  const feedText=w=>w.evaluate(()=>document.querySelector('#main').textContent);
  const notice=w=>w.evaluate(()=>[...document.querySelectorAll('dialog[open] [data-svc-dialog-message],.svc-message')].map(e=>e.textContent).join(' '));
  let admin=null;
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
    // The card's button leads to the panel that has sign-out, export and deletion, not to the sign-in sheet.
    const button=p.locator('#account-host [data-account-action="open"]'),label=(await button.textContent()).trim();ok(label==='管理账号','账号卡片按钮：'+label);ok(!card.includes('再登录'),'已登录的卡片仍提示登录');
    await button.click();await wait(1200);
    const jump=await p.evaluate(()=>{const t=document.querySelector('#sve-account-title'),r=t.getBoundingClientRect(),bar=document.querySelector('.app-header').getBoundingClientRect();return {below:Math.round(r.top-bar.bottom),inView:r.bottom<innerHeight,focused:document.activeElement===t,dialogs:document.querySelectorAll('dialog[open]').length};});
    ok(jump.below>=0&&jump.inView&&jump.focused&&!jump.dialogs,'没有跳到“账号与数据”：'+JSON.stringify(jump));
    await shot(p,'server-account-panel');
    return {button:label,jump,panel:text.replace(/\s+/g,' ').trim().slice(0,80)};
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
    // 退出后页面会重新加载；等新页面开始加载，再继续操作。
    await Promise.all([p.waitForEvent('domcontentloaded',{timeout:10000}),p.click('[data-sve-action="account-logout"]')]);await go(p,'profile');
    await p.waitForSelector('[data-sve-account] a[href^="/login.html"]',{timeout:10000});
    const session=await p.evaluate(async()=>(await (await fetch('/api/auth/session')).json()).authenticated);ok(session===false,'退出后仍是登录状态');
    return {authenticated:session};
  });
  await step('后台：未登录跳到登录页；白名单手机号登录后能打开，普通账号不能',async()=>{
    const a=admin=await newPage();
    await a.goto(origin+'/admin');await a.waitForURL(/\/login\.html\?return_to=%2Fadmin/);
    await signIn(a,ADMIN,'adult');await a.waitForURL(u=>u.pathname==='/admin',{timeout:10000});
    await a.waitForLoadState('networkidle');const title=await a.title();ok(title.includes('管理'),'后台标题：'+title);
    await shot(a,'server-admin');
    const anonymous=await p.evaluate(async()=>{const page=await fetch('/admin.html'),script=await fetch('/admin.js');return {page:new URL(page.url).pathname,script:script.status};});
    ok(anonymous.page==='/login.html'&&anonymous.script===401,'未登录访问后台：'+JSON.stringify(anonymous));
    const user=await newPage();await user.goto(origin+'/login.html?return_to=%2Fadmin');await signIn(user,'13800138001','adult');
    await user.waitForURL(u=>u.pathname==='/admin',{timeout:10000});const denied=(await user.textContent('body')).trim();ok(/不是管理员/.test(denied),'普通账号打开后台：'+denied.slice(0,60));
    await user.context().close();
    return {title,anonymous,user:denied};
  });
  let author;
  await step('社区：发帖先过关键词检查，再进入人工审核；视频投稿关闭时没有上传入口',async()=>{
    const w=author=await enterAs('13800138002','adult');
    await go(w,'community');await w.waitForSelector('[data-svc-action="new"]',{timeout:10000});
    ok(await w.locator('[data-svc-action="tab"][data-tab="clips"]').count()===0,'视频关闭时仍有短视频标签');
    await w.click('[data-svc-action="new"]');await w.waitForSelector('dialog[open] [data-svc-field="title"]');
    ok(await w.locator('dialog[open] [data-svc-field="video"]').count()===0,'视频关闭时仍有上传视频入口');
    await w.fill('dialog[open] [data-svc-field="title"]','今天的长弓');await w.fill('dialog[open] [data-svc-field="text"]','想要这首的谱子，请加 微 信 找我。');await w.check('dialog[open] [data-svc-field="rights"]');
    await w.click('dialog[open] [data-svc-action="submit"]');await w.waitForFunction(()=>/不允许发布/.test(document.querySelector('dialog[open] [data-svc-dialog-message]')?.textContent||''),null,{timeout:10000});
    const refused=await notice(w);await shot(w,'server-community-keyword');
    await w.fill('dialog[open] [data-svc-field="text"]','今天练了 D 弦长弓四拍，音色比昨天稳。');await w.check('dialog[open] [data-svc-field="rights"]');
    await w.click('dialog[open] [data-svc-action="submit"]');
    let status='';for(let i=0;i<20&&status!=='pending';i++){await wait(500);status=await w.evaluate(async()=>((await (await fetch('/api/community/state')).json()).mine||[]).find(x=>x.title==='今天的长弓')?.status||'');}
    ok(status==='pending','提交后状态：'+status);
    return {refused:refused.trim().slice(0,40),status};
  });
  await step('合规管理页：机审记录、日志按手机号查询、视频开关需要确认许可证',async()=>{
    const a=admin;await a.goto(origin+'/admin-cn.html');await a.waitForSelector('#cn-main[aria-busy="false"]',{timeout:10000});
    ok(/已关闭/.test(await a.textContent('#cn-video-state')),'视频默认不是关闭');
    const rows=await a.textContent('#cn-moderation');ok(rows.includes('今天的长弓'),'机审记录里没有刚提交的帖子：'+rows.slice(0,80));
    await a.fill('#cn-keyword-text','兼职刷单日结');await a.click('#cn-keyword-test');await a.waitForFunction(()=>/命中/.test(document.querySelector('#cn-keyword-result').textContent));
    await a.fill('#cn-logs-form [name=phone]','13800138002');await a.click('#cn-logs-form button[type=submit]');
    await a.waitForFunction(()=>/共 \d+ 条/.test(document.querySelector('#cn-logs-result').textContent),null,{timeout:10000});
    const found=await a.textContent('#cn-logs-result');ok(!/共 0 条/.test(found),'按手机号没有查到日志：'+found);
    await a.click('#cn-video-toggle');ok(/许可证/.test(await a.textContent('#cn-video-result')),'没勾选许可证也能开启');
    await shot(a,'server-admin-cn');await a.screenshot({path:shots?path.join(shots,'server-admin-cn-full.png'):path.join(os.tmpdir(),'cn-admin-full.png'),fullPage:true});
    return {logs:found.trim(),moderation:rows.includes('未检查')?'未检查（未接入内容安全服务）':'有记录'};
  });
  await step('管理员审核通过后公开；其他用户可以屏蔽作者，并在“账号与数据”里解除',async()=>{
    const approved=await admin.evaluate(async()=>{const s=await (await fetch('/api/admin/state')).json();const post=s.posts.find(x=>x.title==='今天的长弓');const r=await fetch('/api/admin/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'moderate',targetType:'post',id:post.id,version:post.version,action:'approve'})});return (await r.json()).result?.status;});
    ok(approved==='published','审核结果：'+approved);
    const r=await enterAs('13800138003','adult');
    await go(r,'community');await r.waitForFunction(()=>document.querySelector('#main').textContent.includes('今天的长弓'),null,{timeout:10000});
    await r.locator('.svc-post',{hasText:'今天的长弓'}).locator('[data-svc-action="menu"]').click();await r.locator('.svc-post',{hasText:'今天的长弓'}).locator('[data-svc-action="block-author"]').click();
    await r.waitForSelector('dialog[open] [data-svc-action="confirm-block"]');ok(/不会收到通知/.test(await r.textContent('dialog[open]')),'屏蔽说明不完整');await shot(r,'server-block-confirm');
    await r.click('dialog[open] [data-svc-action="confirm-block"]');await r.waitForFunction(()=>!document.querySelector('dialog[open]')&&!document.querySelector('#main').textContent.includes('今天的长弓'),null,{timeout:10000});
    const done=await notice(r);ok(/已屏蔽/.test(done),'屏蔽后提示：'+done);await shot(r,'server-blocked-feed');
    await go(r,'profile');await r.waitForSelector('[data-sve-action="account-unblock"]',{timeout:10000});
    await r.locator('.sve-blocks').scrollIntoViewIfNeeded();await shot(r,'server-blocked-list');
    await r.click('[data-sve-action="account-unblock"]');await r.waitForFunction(()=>/已解除屏蔽/.test(document.querySelector('[data-sve-account]').textContent));
    await go(r,'community');await r.click('[data-svc-action="refresh"]');await r.waitForFunction(()=>document.querySelector('#main').textContent.includes('今天的长弓'),null,{timeout:10000});
    await r.context().close();
    return {approved,blocked:done.trim().slice(0,30)};
  });
  await step('社区互动：关注、点赞、评论通过审核后，作者收到通知，点开就是那条评论；返回时还在通知里',async()=>{
    const r=await enterAs('13800138005','adult');await go(r,'community');const card=r.locator('.svc-post',{hasText:'今天的长弓'});await card.waitFor({timeout:10000});
    await card.locator('[data-svc-action="follow"]').click();await card.locator('[data-svc-action="follow"].svc-on').waitFor({timeout:6000});
    await card.locator('[data-svc-action="like"]').click();await card.locator('[data-svc-action="like"][aria-pressed="true"]').waitFor({timeout:6000});
    await card.locator('[data-svc-action="thread"]').click();await card.locator('[data-svc-action="comment"]').click();await r.fill('dialog[open] [data-svc-field="comment"]','长弓听起来很稳。');await r.click('dialog[open] [data-svc-action="send-comment"]');await card.locator('.svc-comment',{hasText:'长弓听起来很稳。'}).waitFor({timeout:8000});
    await r.click('[data-svc-action="tab"][data-tab="following"]');await r.locator('.svc-post',{hasText:'今天的长弓'}).waitFor({timeout:6000});await shot(r,'server-community-following');
    const status=await admin.evaluate(async()=>{const s=await (await fetch('/api/admin/state')).json();const c=s.comments.find(x=>x.text==='长弓听起来很稳。');const done=await fetch('/api/admin/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'moderate',targetType:'comment',id:c.id,version:c.version,action:'approve'})});return (await done.json()).result?.status;});ok(status==='published','评论审核结果：'+status);
    const w=author;await go(w,'community');await w.click('[data-svc-action="refresh"]');await w.locator('.svc-bell .svc-count').waitFor({timeout:8000});const unread=await w.textContent('.svc-bell .svc-count');ok(unread==='3','未读通知数：'+unread);
    await w.click('[data-svc-action="notices"]');await w.locator('.svc-notice',{hasText:'评论了你的投稿'}).click();await w.locator('.svc-comment.is-marked',{hasText:'长弓听起来很稳。'}).waitFor({timeout:8000});await shot(w,'server-community-notice');
    await w.goBack();await w.locator('.svc-notice').first().waitFor({timeout:6000});const left=await w.locator('.svc-notice.is-unread').count();ok(left===2,'返回后未读：'+left);await w.click('[data-svc-action="back"]');await w.waitForSelector('.svc-tabs');
    await r.context().close();return {unread,left};
  });
  await step('未满 14 周岁：社区只能浏览，显示原因，不能提交',async()=>{
    const c=await enterAs('13800138004','child');
    await go(c,'community');await c.waitForFunction(()=>/未满 14 周岁的用户只能浏览社区/.test(document.querySelector('#main').textContent),null,{timeout:10000});
    ok((await feedText(c)).includes('今天的长弓'),'不能浏览已发布的帖子');
    await shot(c,'server-community-child');
    await c.click('[data-svc-action="new"]');await c.waitForSelector('dialog[open] [data-svc-action="submit"]');
    ok(await c.locator('dialog[open] [data-svc-action="submit"]').isDisabled(),'仍可提交');
    const like=await c.locator('.svc-post [data-svc-action="like"]').first().isDisabled();ok(like,'仍可点赞');await c.keyboard.press('Escape');
    ok(await c.locator('.svc-post [data-svc-action="follow"]').first().isDisabled(),'仍可关注');await c.locator('.svc-post [data-svc-action="save"]').first().click();await c.locator('.svc-post [data-svc-action="save"].svc-on').first().waitFor({timeout:6000});
    const api=await c.evaluate(async()=>{const r=await fetch('/api/community/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'profile-save',name:'小琴手'})});return (await r.json()).error?.code;});
    ok(api==='MINOR_READ_ONLY','服务端没有拦住：'+api);
    await c.context().close();
    return {banner:'未满 14 周岁的用户只能浏览社区。',api};
  });
  await step('视频投稿：管理员确认许可证后开启，社区出现上传入口；关闭后又隐藏',async()=>{
    const a=admin;await a.check('#cn-license');await a.click('#cn-video-toggle');await a.waitForFunction(()=>/已开启/.test(document.querySelector('#cn-video-state').textContent));
    const w=author;await go(w,'community');await w.click('[data-svc-action="refresh"]');await w.waitForSelector('[data-svc-action="tab"][data-tab="clips"]',{timeout:10000});
    await w.click('[data-svc-action="new"]');const shown=await w.locator('dialog[open] [data-svc-field="video"]').count();ok(shown===1,'开启后没有上传视频入口');
    await w.keyboard.press('Escape');
    await a.click('#cn-video-toggle');await a.waitForFunction(()=>/已关闭/.test(document.querySelector('#cn-video-state').textContent));
    const closed=await w.evaluate(async()=>(await (await fetch('/api/community/state')).json()).settings.videoUploadsEnabled);ok(closed===false,'关闭后仍开放');
    await w.context().close();await a.context().close();
    return {opened:true,closed:true};
  });
  await step('微信小程序：手机号快速验证换来一次性票据，网页里登录、选年龄段，不再弹隐私提示',async()=>{
    // What the mini program's sign-in page sends with wx.request (no page origin, no cookie).
    const reply=await fetch(origin+'/api/auth/wechat/phone',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:'wx-code-0001',agree:true})}).then(r=>r.json());
    ok(reply.ticket&&reply.needsAge===true,'票据：'+JSON.stringify(reply));
    const w=await newPage({userAgent:'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 MicroMessenger/8.0.50 miniProgram/wx0123456789abcdef'});
    await w.goto(origin+reply.ticketPath+'?t='+reply.ticket+'&return_to=%2F%23account',{waitUntil:'domcontentloaded'});
    await w.waitForSelector('#step-age:not([hidden])',{timeout:10000});
    await shot(w,'wechat-age');
    await w.check('input[name=age][value=adult]');await w.click('#age-submit');
    await w.waitForURL(u=>!u.pathname.endsWith('login.html'),{timeout:10000});await wait(1200);
    ok(await w.locator('#sve-consent').count()===0,'小程序里登录后又弹了隐私提示');
    const saved=await w.evaluate(()=>JSON.parse(localStorage.getItem('sv-edition-consent')||'null'));
    ok(saved?.decision==='accepted'&&saved.source==='wechat','记录：'+JSON.stringify(saved));
    ok(!(await w.evaluate(()=>location.search)).includes('sv_consent'),'地址里还留着 sv_consent');
    const session=await w.evaluate(async()=>(await (await fetch('/api/auth/session')).json()));
    ok(session.authenticated&&session.user.displayName==='138****8111','没有登录：'+JSON.stringify(session.user));
    const again=await w.evaluate(async t=>(await fetch('/auth/ticket?t='+t,{redirect:'manual'})).type,reply.ticket);
    await w.context().close();
    return {account:session.user.displayName,consent:saved.source,ticketReused:again};
  });
  await step('国内服务端部分没有页面报错或安全策略拦截',async()=>{ok(!errors.length,errors.join(' | '));return {errors:0};});
  await new Promise(r=>srv.close(r));app.close();fs.rmSync(data,{recursive:true,force:true});
}
