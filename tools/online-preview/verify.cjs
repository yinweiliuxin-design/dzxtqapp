// Verifies the online preview build the way an Artifact serves it: static files only (no /api server),
// a strict CSP without eval or WebAssembly, and microphone/camera blocked by Permissions-Policy.
// The downloads capability is stubbed so saves can be counted. Needs Playwright.
// Usage: node tools/online-preview/verify.cjs [buildDir]
'use strict';
const {chromium}=require('playwright');
const fs=require('fs'),http=require('http'),os=require('os'),path=require('path');
const root=path.resolve(process.argv[2]||path.join(__dirname,'..','..','build','online-preview'));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.wav':'audio/wav','.txt':'text/plain; charset=utf-8','.webmanifest':'application/manifest+json'};
const csp="default-src 'self'; script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' blob: data:; worker-src 'self' blob:; frame-src 'none'; object-src 'none'";
const apiHits=[];
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://x');let p=decodeURIComponent(url.pathname);
  if(p.startsWith('/api/')){apiHits.push(req.method+' '+p);res.writeHead(404);res.end();return;}
  if(p==='/')p='/index.html';
  const file=path.join(root,p);if(!file.startsWith(root)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Content-Security-Policy':csp,'Permissions-Policy':'camera=(), microphone=(), bluetooth=(), midi=()'});
  fs.createReadStream(file).pipe(res);
});
const results=[];const wait=ms=>new Promise(r=>setTimeout(r,ms));const ok=(v,m)=>{if(!v)throw Error(m);};
async function step(name,fn){try{const d=await fn();results.push({name,pass:true,detail:d??''});console.log('PASS',name,d?JSON.stringify(d):'');}catch(e){results.push({name,pass:false,detail:e.message.split('\n')[0]});console.log('FAIL',name,e.message.split('\n')[0]);}}

server.listen(0,'127.0.0.1',async()=>{
  const base=`http://127.0.0.1:${server.address().port}/`;
  const b=await chromium.launch();
  const ctx=await b.newContext({viewport:{width:390,height:844},locale:'zh-CN',hasTouch:true,isMobile:true});
  await ctx.addInitScript(()=>{window.__saved=[];window.claude={use:async name=>name==='downloads'?{save:async({filename,data})=>{window.__saved.push({filename,bytes:data.size??data.byteLength});return {status:'saved'};}}:null};
    window.__media=[];const play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){if(!window.__media.includes(this))window.__media.push(this);return play.apply(this,arguments);};});
  const p=await ctx.newPage();const errs=[],csps=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(/Content Security Policy|Refused to/.test(m.text()))csps.push(m.text().slice(0,160));});
  const reveal=async sel=>{const n=await p.evaluate(s=>{const el=document.querySelector(s);let d=el&&el.closest('details:not([open])'),i=0;while(d){d.querySelector(':scope>summary')?.setAttribute('data-v-open',String(i++));d=d.parentElement?.closest('details:not([open])');}return i;},sel).catch(()=>0);for(let i=n-1;i>=0;i--){await p.locator('[data-v-open="'+i+'"]').click();await wait(250);}};
  const click=async sel=>{await reveal(sel);await p.locator(sel).filter({visible:true}).first().click({timeout:6000});};
  const go=async h=>{await p.evaluate(x=>{location.hash=x},h);await wait(1200);};
  const notice=()=>p.evaluate(()=>document.querySelector('#notice')?.textContent||'');
  const audio=async(ms=1500)=>{let max=0,t0,t1,state;for(let i=0;i<6;i++){const s=await p.evaluate(()=>window.SVAudioEngine.status());if(!i)t0=s.contextTime;t1=s.contextTime;state=s.state;max=Math.max(max,s.outputRms||0);await wait(ms/6);}return {state,advanced:+(t1-t0).toFixed(2),peakRms:+max.toFixed(4)};};
  const saved=()=>p.evaluate(()=>window.__saved.slice());
  const session=()=>p.evaluate(async()=>(await (await fetch('/api/auth/session')).json()));

  await step('启动、国家、乐器、账号',async()=>{
    await p.goto(base,{waitUntil:'networkidle'});await wait(4000);
    await click('[data-action="commit-country"]');await wait(800);await click('[data-action="choose-instrument"]');await click('[data-action="commit-instrument"]');await wait(1000);
    await click('[data-account-action="verified"]');await wait(1500);const s=await session();ok(s.authenticated&&s.user.id==='preview-owner','会话 '+JSON.stringify(s));return {user:s.user.id};
  });
  await step('曲库搜索与收藏',async()=>{await go('library');await p.fill('#song-search','卡农');await wait(600);ok(await p.locator('#main [data-action="choose-song"][data-id="S006"]').count(),'搜索失败');await p.fill('#song-search','');await click('[data-action="favorite"][data-id="S001"]');await click('[data-action="category"][data-id="favorites"]');await wait(500);ok((await p.$$eval('#main [data-action="favorite"]',e=>e.map(x=>x.dataset.id))).includes('S001'),'收藏失败');await click('[data-action="category"][data-id="all"]');});
  await step('练习示范出声',async()=>{await click('[data-action="choose-song"][data-id="S004"]');await wait(1000);await click('#main [data-action="play"]');const a=await audio();await click('#main [data-action="stop"]');ok(a.state==='running'&&a.peakRms>0,JSON.stringify(a));return a;});
  await step('跟奏：不能用麦克风时，先说明再用录音演示；先数一小节，故意拉错的音都标对',async()=>{
    await click('#main [data-action="mic-practice"]');await p.locator('#svp-violin[open]').waitFor({timeout:4000});await click('[data-violin=no]');await wait(600);const n=await notice();ok(/[\u4e00-\u9fff]/.test(n),'取消后没有提示');
    await click('#main [data-action="mic-practice"]');await click('[data-violin=yes]');await p.locator('#count-in i.on').first().waitFor({timeout:8000});await p.locator('.note-review h4').waitFor({timeout:30000});
    const states=await p.$$eval('.note-card',e=>e.map(x=>/is-(\w+)/.exec(x.className)?.[1]));
    // 上一步示范停在哪一小节，跟奏就从那一小节开头接着；音高故意拉错的是从那里数起的第 3、6、9、12 个音，第 5 个早、第 8 个晚。
    const start=states.findIndex(Boolean),planned={2:'low',4:'early',5:'high',7:'late',8:'unclear',11:'other'},bad=states.slice(start).filter((s,i)=>s!==(planned[i]||'ok'));
    ok(start>=0&&states.length-start>=12&&!bad.length,'逐音结果 '+states);
    await click('[data-action="review-bar"]');await wait(500);await click('[data-action="review-back"]');await wait(500);return {notice:n.slice(0,30),states:states.join(' ')};
  });
  await step('难点本：记下没拉准的小节，换曲后从设置页回来',async()=>{
    const said=/先练第 (\d+) 小节/.exec(await p.textContent('#practice-log'));ok(said,'没有记下 '+await p.textContent('#practice-log'));
    await go('library');await click('[data-action="choose-song"][data-id="S006"]');await wait(800);ok(!(await p.textContent('#practice-log')).trim(),'别的曲子不该有记录');
    await go('profile');await click('#practice-log-overview [data-action="log-open"]');await wait(900);const h=await p.textContent('#practice-log h4');ok(h.includes('欢乐颂')&&h.includes(said[0]),'回来后 '+h);return {heading:h};
  });
  await step('拉准就加速：演示录音第一遍拉低一个音，速度不变；之后连续拉准两遍，自动升一档',async()=>{
    await p.evaluate(()=>{const el=document.querySelector('[data-pref="bpm"]');el.value=160;for(const type of ['input','change'])el.dispatchEvent(new Event(type,{bubbles:true}));});await wait(500);
    await click('#practice-log [data-action="review-bar"]');await wait(600);await click('#main [data-action="mic-practice"]');await click('[data-violin=yes]');
    const chip=kind=>p.locator('#log-hint .drill-chip.'+kind),speed=()=>p.textContent('.transport-bpm strong');
    await chip('bad').waitFor({timeout:20000});const miss=(await chip('bad').textContent()).trim(),first=await speed();ok(/▼ .+ 偏低/.test(miss)&&first==='120','第一遍 '+miss+' '+first);
    await p.locator('#log-hint .drill-chip.good',{hasText:'↑'}).waitFor({timeout:30000});const up=(await chip('good').textContent()).trim(),second=await speed();ok(up==='↑ '+second+' BPM'&&Number(second)>120,'升速 '+up+' '+second);
    await click('#main [data-action="stop"]');await wait(500);const h=(await p.textContent('.note-review h4')).trim();ok(h.includes('练到 '+second+' BPM'),'停下后 '+h);await click('[data-action="review-back"]');await wait(500);return {miss,up,stopped:h};
  });
  await step('听一遍，拉一遍：放示范时演示琴声先等着；选“没拉准以后才放”，拉准后就不放了',async()=>{
    const start=await p.evaluate(()=>{const q=JSON.parse(localStorage.getItem('sv12-prefs'));return [q.from,q.to,q.bpm].join();}),turn=name=>p.locator('.drill-turns [aria-current]',{hasText:name}).waitFor({timeout:30000});
    await p.evaluate(()=>{window.__turns=[];let last='';window.__watch=setInterval(()=>{const now=document.querySelector('.drill-turns [aria-current]')?.textContent||'';if(now&&now!==last)window.__turns.push(now);last=now;},30);});
    await click('.bar-pick[data-bar="2"]');await wait(500);await reveal('[data-pref="hearFirst"]');await p.locator('[data-pref="hearFirst"]').selectOption('miss');await wait(300);await click('#main [data-action="mic-practice"]');await click('[data-violin=yes]');
    await turn('结果');const miss=(await p.locator('#log-hint .drill-chip.bad').textContent()).trim();await turn('示范');const a=await audio(900);ok(a.peakRms>0,'示范没有声音 '+JSON.stringify(a));await turn('你拉');await turn('结果');const good=(await p.locator('#log-hint .drill-chip.good').textContent()).trim();await turn('数拍');
    await click('#main [data-action="stop"]');await wait(500);const order=await p.evaluate(()=>{clearInterval(window.__watch);return window.__turns.join();});ok(order==='数拍,你拉,结果,示范,数拍,你拉,结果,数拍','顺序 '+order);
    await reveal('[data-pref="hearFirst"]');await p.locator('[data-pref="hearFirst"]').selectOption('every');await wait(300);await click('[data-action="choose-all"]');await wait(500);const back=await p.evaluate(()=>{const q=JSON.parse(localStorage.getItem('sv12-prefs'));return [q.from,q.to,q.bpm].join();});ok(back===start,'整首 '+start+' → '+back);return {miss,good,order};
  });
  await step('听听自己刚才拉的：演示录音里拉低的那个音，先放准的示范，再放刚才拉的，回放出来也是低的',async()=>{
    await p.evaluate(()=>{const make=BaseAudioContext.prototype.createBuffer;BaseAudioContext.prototype.createBuffer=function(c,n,r){const b=make.call(this,c,n,r);if(c===1&&r===this.sampleRate&&n>4096)window.__own=b;return b;};});
    await click('#main [data-action="mic-practice"]');await click('[data-violin=yes]');await p.locator('.note-card.current').first().waitFor({timeout:15000});await wait(2600);await click('#main [data-action="stop"]');await p.locator('.note-review-detail [data-id="note"]').waitFor({timeout:8000});
    const title=(await p.locator('.note-review-title').innerText()).replace(/\s+/g,' '),label=()=>p.locator('.note-review-detail .replay-button').innerText();ok(/偏低/.test(title),'第一处 '+title);await click('.note-review-detail [data-id="note"]');const first=(await label()).trim(),a=await audio(300);await p.locator('.note-review-detail .replay-button',{hasText:'我刚才拉的'}).waitFor({timeout:6000});const b=await audio(300);
    const off=await p.evaluate(name=>{const d=window.__own.getChannelData(0),from=Math.floor(d.length*.4),hz=SVPitch.estimatePitch(d.subarray(from,from+4096),window.__own.sampleRate)?.frequency||0;return Math.round(1200*Math.log2(hz/SVScoreModel.frequency(name)));},title.split(' ')[0].replace('♯','#').replace('♭','b'));
    ok(first==='示范'&&a.peakRms>0&&b.peakRms>0&&off<-35&&off>-70,'对比 '+JSON.stringify({first,a,b,off}));await wait(900);await click('[data-action="review-clear"]');ok(await p.locator('[data-action="hear"]').count()===0,'清除以后还在');return {title,cents:off};});
  await step('拍子准不准：演示录音里早了的那个音标出向左的箭头，图上画在拍子前面；重复练习时也会提醒晚了的音',async()=>{
    const was=await p.evaluate(()=>JSON.parse(localStorage.getItem('sv12-prefs')).song),tune=async id=>{await go('library');await click(`[data-action="choose-song"][data-id="${id}"]`);await wait(900);};await tune('S001');await click('#main [data-action="mic-practice"]');await click('[data-violin=yes]');await p.locator('.note-card.current[data-note="6"]').waitFor({timeout:30000});await wait(300);await click('#main [data-action="stop"]');await p.locator('#note-review-beat').waitFor({timeout:8000});
    const sum=(await p.locator('.beat-review h5').innerText()).trim(),early=await p.locator('.staff-mark.is-early').count(),late=await p.locator('.staff-mark.is-late').count();ok(/个音里，1 个没在拍子上/.test(sum)&&early===1&&late===0,'结果 '+JSON.stringify({sum,early,late}));
    await p.locator('.note-card[data-note="4"]').click();const says=(await p.locator('#note-review-detail').innerText()).replace(/\s+/g,' ');ok(/F♯5 第 2 小节 ✓ 拉准了 ← 早了/.test(says)&&/前一个音要拉满一整拍/.test(says),'说明 '+says);ok(await p.locator('[data-pref="replayBeat"]').isChecked(),'拍子声应当默认打开');await p.locator('.replay [data-id="mine"]').click();const a=await audio(500);ok(a.peakRms>0,'回放没有声音');await click('.replay [data-id="mine"]');await click('[data-action="review-clear"]');
    for(const bar of [2,3]){await p.locator(`.bar-pick[data-bar="${bar}"]`).click();await wait(500);}await click('#main [data-action="mic-practice"]');await click('[data-violin=yes]');const drill=p.locator('[data-drill="beat"]',{hasText:'拍子'});await drill.waitFor({timeout:40000});const told=(await drill.innerText()).trim();ok(/^拍子：E5 晚了。/.test(told),'重复练习时 '+told);await click('#main [data-action="stop"]');await wait(500);await click('[data-action="choose-all"]');await tune(was);return {sum,says,told};});
  await step('跟奏时一直有拍子：演示录音跟着拉时方块接着走；重复练习时轮到你拉才有；打开拍子声以后听得到',async()=>{
    const watch=require('../beat-watch.cjs'),pref=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('sv12-prefs'))),was=(await pref()).song,tune=async id=>{await go('library');await click(`[data-action="choose-song"][data-id="${id}"]`);await wait(900);};await tune('S001');await p.evaluate(watch.start);await click('[data-pref="beatSound"]');
    await click('#main [data-action="mic-practice"]');await click('[data-violin=yes]');await p.locator('.note-card.current[data-note="4"]').waitFor({timeout:30000});const {beats,clicks}=await p.evaluate(watch.take),order=beats.map(b=>b[1]+b[2][0]).join(' ');await click('#main [data-action="stop"]');await wait(400);
    ok(order.startsWith('1c 2c 3c 4c 1p 2p 3p 4p')&&clicks.length>=beats.length&&await p.locator('#count-in').isHidden(),'拍子 '+order+' 声音 '+clicks.length);await click('[data-pref="beatSound"]');ok((await pref()).beatSound===false,'没有关掉');
    await p.locator('.bar-pick[data-bar="2"]').click();await wait(500);await click('#main [data-action="mic-practice"]');await click('[data-violin=yes]');await p.locator('.drill-listen').waitFor({timeout:8000});ok(await p.locator('#count-in').isHidden(),'放示范时不该有');await p.locator('#count-in i.on:not(.counting)').first().waitFor({timeout:20000});ok(await p.locator('.drill-turns [aria-current]').innerText()==='你拉','轮到谁');
    await p.locator('#log-hint .drill-chip.bad').waitFor({timeout:20000});ok(await p.locator('#count-in').isHidden(),'看结果时不该挡着');await click('#main [data-action="stop"]');await wait(500);await click('[data-action="choose-all"]');await tune(was);return {order,clicks:clicks.length};});
  await step('谱面标指法：打开就有手指和弦名；选一段时那一段从头标起；改成不标马上没有',async()=>{
    const pref=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('sv12-prefs'))),was=(await pref()).song,tune=async id=>{await go('library');await click(`[data-action="choose-song"][data-id="${id}"]`);await wait(900);},seen=()=>p.evaluate(()=>['.staff-finger','.staff-string'].map(s=>[...document.querySelectorAll(s)].filter(e=>!e.hasAttribute('opacity')).map(e=>e.textContent).join('')).join(' ')),set=async value=>{await p.evaluate(()=>{document.querySelector('.practice-settings details').open=true;});await p.locator('[data-pref="fingering"]').selectOption(value);await wait(400);};
    await tune('S001');const all=await seen();ok(all==='00001103322110 A 弦E 弦E 弦A 弦A 弦','每个音都标 '+all);await set('change');await p.locator('.bar-pick[data-bar="4"]').click();await wait(500);const part=await seen();ok(part==='1 A 弦','只选第 4 小节 '+part);await click('[data-action="choose-all"]');await set('none');const none=await seen();ok(none===' ','不标 '+none);await set('all');await tune(was);ok((await pref()).fingering==='all','没有改回来');return {all,part};});
  await step('谱架模式：不能全屏时占满窗口，并提示把手机横过来；横过来以后总能看到下一行；演示录音照样先留几秒、再数拍、最后标出结果',async()=>{
    const {where,follow}=require('../stand-watch.cjs'),pref=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('sv12-prefs'))),before=await pref();await go('practice');await p.evaluate(()=>{window.__full=Element.prototype.requestFullscreen;Element.prototype.requestFullscreen=undefined;});
    await click('.transport [data-action="stand"]');await wait(500);const open=await p.evaluate(where);ok(open.stand&&!open.full&&open.covers&&!open.beside&&/把手机横过来/.test(await p.locator('.stand-tools').innerText()),'打开以后 '+JSON.stringify(open));await p.locator('#stand-bar [data-pref="standWait"]').selectOption('3');
    // The steps before may have stopped in a later bar; the stand goes on from there unless it is told not to.
    if(await p.locator('[data-action="stand-restart"]').count()){await click('[data-action="stand-restart"]');await wait(200);}ok(!/从第/.test((await p.evaluate(where)).passage),'没有从头开始');
    // As low as Safari leaves it with its address bar.
    await p.setViewportSize({width:844,height:342});await wait(400);const side=await p.evaluate(where);ok(side.covers&&side.scale>open.scale*1.15&&!/把手机横过来/.test(await p.locator('.stand-tools').innerText()),'横过来 '+JSON.stringify(side));
    await click('.stand-actions [data-action="mic-practice"]');await click('[data-violin=yes]');await p.locator('.stand-left').waitFor({timeout:8000});await p.locator('#stand-beats i.counting').first().waitFor({timeout:8000});await p.evaluate(follow);await p.locator('.note-card.current[data-note="6"]').waitFor({state:'attached',timeout:30000});const turn=await p.evaluate(()=>window.__follow());ok(turn.seen>20&&!turn.hidden&&!turn.cut,'看不看得到 '+JSON.stringify(turn));await click('.stand-actions [data-action="stop"]');await p.locator('.stand-says strong').waitFor({timeout:8000});await wait(300);
    const end=await p.evaluate(where);ok(/个音/.test(end.says)&&end.actions==='review-bar find-notes mic-practice'&&await p.locator('.staff-mark').count()>=3,'停下以后 '+JSON.stringify(end));await p.setViewportSize({width:390,height:844});await wait(300);await p.locator('#stand-bar [data-pref="standWait"]').selectOption(String(before.standWait));
    await click('[data-action="stand-exit"]');await wait(500);await p.evaluate(()=>{Element.prototype.requestFullscreen=window.__full;});ok(!(await p.evaluate(where)).stand,'退出');await click('[data-action="review-clear"]');return {scale:[open.scale,side.scale],says:end.says};});
  await step('慢慢认：演示录音拉错时谱面停着等，拉对了才往下走；拉完说出试得最多的音；谱架上也能用',async()=>{
    const {where}=require('../stand-watch.cjs'),was=await p.evaluate(()=>JSON.parse(localStorage.getItem('sv12-prefs')).song),tune=async id=>{await go('library');await click(`[data-action="choose-song"][data-id="${id}"]`);await wait(900);};await tune('S001');await click('[data-action="replay-practice"]');await wait(300);await click('#main [data-action="stop"]');await wait(300);
    await p.evaluate(()=>{const said=window.__said=[];new MutationObserver(()=>{const text=document.querySelector('.find-says')?.innerText.replace(/\s+/g,' ').trim();if(text&&text!==said.at(-1))said.push(text);}).observe(document.querySelector('#find-line'),{subtree:true,childList:true,characterData:true});});
    const from=Date.now();await click('.transport [data-action="find-notes"]');await click('[data-violin=yes]');await p.locator('#find-line').waitFor({timeout:8000});await p.locator('#note-review',{hasText:'个音都找到了'}).waitFor({timeout:40000});const seconds=Math.round((Date.now()-from)/1000),said=await p.evaluate(()=>window.__said),end=(await p.locator('#note-review').innerText()).replace(/\s+/g,' ');
    ok(/14 个音都找到了 试得最多的是第 5 个音 F♯5，3 次，记进难点本。/.test(end)&&['▼ 低了一点','✕ 听到的是 G♯5','▲ 高了一点'].every(t=>said.some(s=>s.startsWith(t)))&&await p.locator('#find-line').isHidden(),'拉完以后 '+end+' '+said.join('；'));
    await click('.transport [data-action="stand"]');await wait(600);await click('.stand-actions [data-action="find-notes"]');await click('[data-violin=yes]');await p.locator('.stand-where strong',{hasText:'E5'}).waitFor({timeout:20000});const now=await p.evaluate(where);await click('.stand-actions [data-action="stop"]');await p.locator('.stand-says strong').waitFor({timeout:8000});const stop=await p.evaluate(where);
    ok(now.stand&&/^E5 [34]\/14$/.test(now.passage)&&now.actions==='find-hear find-skip stop'&&/找到 [23] 个音，停在第 1 小节/.test(stop.says),'谱架上 '+JSON.stringify([now,stop.says]));await click('[data-action="stand-exit"]');await wait(500);await click('[data-action="review-clear"]');await tune(was);return {seconds,said:said.length,says:stop.says};});
  await step('点谱面选两小节：一起重复，说明里写明哪一小节的哪个音；点“整首”回来',async()=>{
    const stored=()=>p.evaluate(()=>{const q=JSON.parse(localStorage.getItem('sv12-prefs'));return [q.from,q.to,q.bpm].join();}),start=await stored();
    for(const n of [2,3]){const el=p.locator(`.bar-pick[data-bar="${n}"]`);await el.scrollIntoViewIfNeeded();const box=await el.boundingBox();await p.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);await wait(500);}
    const some=await stored();ok(some==='2,3,120','选段 '+start+' → '+some);await click('#main [data-action="mic-practice"]');await click('[data-violin=yes]');await p.locator('#log-hint .drill-chip.bad').waitFor({timeout:20000});
    const says=(await p.textContent('[data-drill=says]')).trim();ok(/^第 [23] 小节的 .+ 偏低.*留在 120 BPM 再来一遍/.test(says),'第一遍 '+says);await click('#main [data-action="stop"]');await wait(500);
    const h=(await p.textContent('.note-review h4')).trim();ok(h.includes('第 2–3 小节练到 120 BPM'),'停下后 '+h);await click('[data-action="choose-all"]');await wait(500);const back=await stored();ok(back===start,'整首 '+back);return {some,says,back};
  });
  await step('今天练什么：首页的练习单带到下一项，选好小节和速度，练过的时间记在单子上',async()=>{
    const text=async s=>(await p.locator(s).first().innerText()).replace(/\s+/g,' '),q=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('sv12-prefs')));await go('home');const card=await text('#daily-plan');ok(/调好四根弦.*《.+》第 \d+(–\d+)? 小节.*整首拉一遍/.test(card),'练习单 '+card);
    await click('[data-action="plan-start"]');await wait(700);await click('[data-action="plan-next"]');await wait(900);const now=await q(),item=now.dailyPlan.items[1];ok(now.from===item.from&&now.to===item.to&&now.bpm===Math.round(now.barFocus.back.bpm*.75/5)*5,'第二项 '+[now.from,now.to,now.bpm,now.barFocus?.back.bpm]);
    await click('#main [data-action="mic-practice"]');await click('[data-violin=yes]');await p.locator('#log-hint .drill-chip.bad,#log-hint .drill-chip.good').first().waitFor({timeout:20000});await click('#main [data-action="stop"]');await wait(500);
    const spent=(await q()).dailyPlan.items[1].spent;ok(spent>=2,'没有记下时间 '+spent);await go('home');const again=await text('#daily-plan');ok(/✓ 调好四根弦/.test(again)&&/继续/.test(again),'回到首页 '+again);await go('practice');await click('[data-action="choose-all"]');await wait(500);return {card,spent};
  });
  await step('伴奏播放',async()=>{await go('performance');await click('[data-perf-track="warm"]');await click('[data-perf-action="play"]');await wait(1500);const m=await p.evaluate(()=>window.__media.filter(x=>!x.paused).map(x=>x.currentTime));await click('[data-perf-action="pause"]');ok(m.some(t=>t>0.5),'未播放 '+JSON.stringify(m));return {t:m[0]};});
  await step('动作跟练：课程与播放',async()=>{await go('lessons');const n=await p.locator('[data-lesson-select]').count();ok(n===6,'课程 '+n);await click('[data-lesson-select="open-strings"]');await wait(1000);await click('[data-lesson-action="play"]');const a=await audio(1500);ok(a.state==='running'&&a.advanced>0.5,JSON.stringify(a));return {lessons:n,...a};});
  await step('课程云进度',async()=>{await click('[data-lesson-action="cloud-read"]');await wait(1500);await click('[data-lesson-action="cloud-merge"]');await wait(1500);const r=await p.evaluate(async()=>{const x=await fetch('/api/me/lesson-progress');return {status:x.status,body:(await x.text()).slice(0,120)};});ok(r.status===200&&/open-strings/.test(r.body),JSON.stringify(r));return {status:r.status};});
  await step('学习路径',async()=>{await go('learn');const n=await p.locator('[data-cu-select]').count();await click('[data-lj-action="watch-next"]');ok(n===8,'阶段 '+n);return {stages:n};});
  await step('音色、预设、云备份、导出',async()=>{await go('tones');await click('[data-action="preset"][data-id="Warm"]');await click('[data-action="audition"]');const a=await audio(1000);await click('[data-action="stop-audio"]');
    await click('[data-action="save-preset"]');await p.fill('#preset-name','在线预览 · 暖木色');await click('[data-action="commit-preset"]');await wait(600);
    await click('[data-preset-cloud="refresh"]');await wait(1000);await click('[data-preset-cloud="save"]');await wait(1500);
    const cloud=await p.evaluate(async()=>JSON.stringify(await (await fetch('/api/presets')).json()));
    const before=(await saved()).length;await click('[data-action="export-presets"]');await wait(1500);const s=(await saved()).slice(before);
    ok(a.peakRms>0&&cloud.includes('在线预览')&&s.length===1,'音色 '+JSON.stringify({a,cloud:cloud.slice(0,80),s}));return {peakRms:a.peakRms,saved:s[0]};});
  await step('MIDI 导出（打包为 zip）与试听',async()=>{await click('[data-action="sound-tab"][data-id="midi"]');await click('[data-midi-action="add"]');await click('[data-midi-action="add"]');const before=(await saved()).length;await click('[data-midi-action="export"]');await wait(1500);const s=(await saved()).slice(before);
    await click('[data-midi-action="play"]');const a=await audio(1000);ok(s.length===1&&/\.zip$/.test(s[0].filename)&&a.state==='running','MIDI '+JSON.stringify({s,a}));return s[0];});
  await step('调音器：参考音可用，麦克风受限时给出提示',async()=>{await go('tuner');await click('[data-action="reference"]');const a=await audio(1000);await click('[data-action="start-tuner"]');await wait(1500);const n=await notice();ok(a.peakRms>0&&/[\u4e00-\u9fff]/.test(n)&&!/[A-Za-z]{3,} [A-Za-z]{3,} [A-Za-z]{3,}/.test(n),'调音器提示缺失或含英文原文 '+JSON.stringify({a,n}));return {reference:a.peakRms,notice:n.slice(0,40)};});
  await step('录音：麦克风受限时给出提示',async()=>{await go('studio');await click('[data-action="record-audio"]');await wait(1500);const n=await notice();ok(n,'无提示');return {notice:n.slice(0,40)};});
  await step('节拍器',async()=>{await go('metronome');await click('[data-action="start-metro"]');const a=await audio(1200);await click('[data-action="stop-metro"]');ok(a.peakRms>0,JSON.stringify(a));return a;});
  await step('社区发帖',async()=>{await go('community');await click('[data-svc-action="new"]');await p.fill('[data-svc-field="title"]','在线预览投稿');await p.fill('[data-svc-field="text"]','手机上也能发帖。');await p.locator('dialog[open] [data-svc-field="rights"]').check();await click('dialog[open] [data-svc-action="submit"]');await wait(2000);
    const mine=await p.evaluate(async()=>(await (await fetch('/api/community/state')).json()).mine.map(x=>x.title));ok(mine.includes('在线预览投稿'),JSON.stringify(mine));return {mine};});
  await step('社区短视频上传',async()=>{
    const b64=await p.evaluate(async()=>{const c=document.createElement('canvas');c.width=320;c.height=240;const g=c.getContext('2d',{alpha:false});const st=c.captureStream(30);const ac=new AudioContext();const o=ac.createOscillator();const d=ac.createMediaStreamDestination();o.connect(d);o.start();st.addTrack(d.stream.getAudioTracks()[0]);const rec=new MediaRecorder(st,{mimeType:'video/webm;codecs=vp8,opus'});const ch=[];rec.ondataavailable=e=>e.data.size&&ch.push(e.data);let f=0;const t=setInterval(()=>{g.fillStyle='hsl('+(f*9%360)+',55%,45%)';g.fillRect(0,0,320,240);f++;},33);rec.start(250);await new Promise(r=>setTimeout(r,2500));rec.stop();await new Promise(r=>rec.onstop=r);clearInterval(t);o.stop();ac.close();const a=new Uint8Array(await new Blob(ch).arrayBuffer());let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return btoa(s);});
    const f=path.join(os.tmpdir(),'svp-clip.webm');fs.writeFileSync(f,Buffer.from(b64,'base64'));
    await click('[data-svc-action="new"]');await p.fill('[data-svc-field="title"]','在线预览短视频');await p.fill('[data-svc-field="text"]','空弦长弓。');await p.locator('dialog[open] [data-svc-field="rights"]').check();
    await p.setInputFiles('dialog[open] [data-svc-field="video"]',f);await wait(2500);await p.locator('dialog[open] [data-svc-field="rights"]').check();await click('dialog[open] [data-svc-action="submit"]');await wait(2000);
    const v=await p.evaluate(async()=>(await (await fetch('/api/community/state')).json()).mine.find(x=>x.title==='在线预览短视频'));ok(v&&v.attachments.length,'视频投稿 '+JSON.stringify(v));return {attachments:v.attachments.length};});
  await step('后台：身份、审核、九个页面',async()=>{
    const a=await ctx.newPage();const aerr=[];a.on('pageerror',e=>aerr.push(e.message));await a.goto(base+'admin.html',{waitUntil:'networkidle'});await wait(1500);
    const id=await a.evaluate(()=>document.querySelector('#admin-identity')?.textContent||'');
    await a.locator('[data-view="moderation"]').first().click();await wait(1200);let approved=0;
    for(let i=0;i<6;i++){const btn=a.locator('[data-act="review"][data-decision="approve"]').first();if(!await btn.count())break;await btn.click();await wait(700);const c=a.locator('dialog[open] button.primary').first();if(await c.count())await c.click();await wait(1200);approved++;}
    const views={};for(const v of ['overview','courses','moderation','reports','users','settings','catalog','audit','plans']){await a.locator('[data-view="'+v+'"]').first().click();await wait(600);views[v]=await a.evaluate(()=>document.querySelector('main')?.innerText.trim().split('\n')[0]||'');}
    await a.locator('a[href="developer.html"]').first().click();await a.waitForSelector('.admin-status .admin-panel',{timeout:8000});const state=(await a.innerText('#status-main')).split('\n').filter(Boolean).slice(0,4).join(' ');
    await a.close();ok(/管理权限已确认/.test(id)&&approved>=3&&!aerr.length&&Object.values(views).every(Boolean)&&/V\d/.test(state),JSON.stringify({id:id.slice(0,30),approved,aerr,views,state}));return {approved,views:Object.keys(views).length};});
  await step('公开动态与视频播放',async()=>{await go('community');await click('[data-svc-action="tab"][data-tab="feed"]');await click('[data-svc-action="refresh"]');await wait(2500);
    const r=await p.evaluate(async()=>{const vids=[...document.querySelectorAll('#main video')];const v=vids[0];if(!v)return {videos:0};v.muted=true;await v.play().catch(()=>{});await new Promise(r=>setTimeout(r,1500));return {videos:vids.length,src:v.src.slice(0,5),time:v.currentTime,w:v.videoWidth};});
    ok(r.videos&&r.src==='blob:'&&r.time>0.3,JSON.stringify(r));return r;});
  await step('点赞与评论',async()=>{const like=p.locator('#main [data-svc-action="like"]').first();const b1=await like.textContent();await like.click();await wait(1200);const b2=await p.locator('#main [data-svc-action="like"]').first().textContent();await click('#main [data-svc-action="thread"]');await wait(700);await click('#main [data-svc-action="comment"]');await p.fill('dialog[open] [data-svc-field="comment"]','好听！');await click('dialog[open] [data-svc-action="send-comment"]');await wait(1500);
    const c=await p.evaluate(async()=>(await (await fetch('/api/community/state')).json()).myComments.length);await p.keyboard.press('Escape');ok(b1!==b2&&c>0,JSON.stringify({b1,b2,c}));return {like:b1+'→'+b2,comments:c};});
  await step('我的设备：能连上示例琴，名字写明不是真琴，滑条和断开都管用；联调页 19 项通过',async()=>{
    await go('device');await click('[data-r5="connect"]');await p.locator('#r5-host [data-r5="disconnect"]').waitFor({timeout:8000});const text=await p.locator('#r5-host').innerText();ok(/示例琴（不是真琴）/.test(text)&&/87%/.test(text),'没有写明是示例 '+text.slice(0,80));
    await p.locator('[data-r5-knob="vol"]').fill('35');await wait(300);ok(await p.evaluate(()=>window.SilvioNativeBle.store.params[0])===35,'滑条没有写进去');await click('[data-r5="disconnect"]');await wait(300);ok(!await p.locator('#r5-host output').count(),'断开后还有数字');
    const q=await ctx.newPage();q.on('pageerror',e=>errs.push(e.message));await q.goto(base+'r5-device.html');await q.click('#connect');await q.locator('#run:enabled').click();await q.locator('#copy:enabled').waitFor({timeout:20000});const bench=await q.locator('#results .ok').count();await q.close();ok(bench===19,'联调页 '+bench);return {bench};
  });
  await step('社区互动：示例投稿可以关注、收藏、引用、回复、屏蔽，通知能打开再返回',async()=>{
    const act=(a,scope='#main')=>p.locator(scope+' [data-svc-action="'+a+'"]').filter({visible:true}),text=s=>p.locator(s).first().innerText();
    const card=p.locator('.svc-post',{hasText:'先别急着揉弦'}).filter({hasNot:p.locator('.svc-quote')}).first();await card.locator('[data-svc-action="follow"]').click();await wait(700);await card.locator('[data-svc-action="save"]').click();await wait(700);
    await card.locator('[data-svc-action="quote"]').click();await p.fill('dialog[open] [data-svc-field="comment"]','我也先练音准。');await act('send-comment','dialog[open]').click();await wait(500);ok(await p.locator('dialog[open]').count(),'没有勾选权属也能引用');await p.locator('dialog[open] [data-svc-field="rights"]').check();await act('send-comment','dialog[open]').click();await wait(1500);ok(!await p.locator('dialog[open]').count(),'引用没有提交');
    const tabs={};for(const [tab,words] of [['following','先别急着揉弦'],['saved','先别急着揉弦'],['mine','我也先练音准。']]){await click('[data-tab="'+tab+'"]');await wait(900);tabs[tab]=await p.locator('.svc-post').count();ok((await p.innerText('.sv-community')).includes(words),tab+' 里没有 '+words);}
    await click('[data-tab="feed"]');await wait(700);const asked=p.locator('.svc-post',{hasText:'换把总是滑过头'}).first();await asked.locator('[data-svc-action="thread"]').click();await wait(800);const before=await asked.locator('.svc-comment').count();await asked.locator('[data-svc-action="reply"]').first().click();await p.fill('dialog[open] [data-svc-field="comment"]','我今天试试。');await act('send-comment','dialog[open]').click();await wait(1500);const after=await asked.locator('.svc-comment').count();ok(before===4&&after===5,'回复前后 '+before+' → '+after);
    await click('[data-svc-action="notices"]');await wait(900);const notices=await p.locator('.svc-notice').count();ok(notices===2&&/关注了你/.test(await text('.svc-notice')),'通知 '+notices);await p.locator('.svc-notice').first().click();await wait(900);const who=await text('.svc-sub-head h2');ok(/示例/.test(who)&&await p.locator('.svc-post').count(),'作者页 '+who);
    await act('block-author').first().click();await act('confirm-block','dialog[open]').click();await wait(1500);ok(!(await p.innerText('.sv-community')).includes(who),'屏蔽后还看得到 '+who);while(await act('back').count()){await act('back').first().click();await wait(700);}
    await click('[data-svc-action="blocks"]');await wait(900);ok((await text('.svc-blocked')).includes(who),'屏蔽名单');await act('unblock').first().click();await wait(900);ok(!await p.locator('.svc-blocked').count(),'没有解除屏蔽');await act('back').first().click();await wait(700);return {tabs,replies:after,notices,blocked:who};
  });
  await step('导出记录、CSV、作品包',async()=>{await go('profile');const before=(await saved()).length;await click('[data-action="export-data"]');await wait(1200);await click('[data-action="export-csv"]');await wait(1200);await click('[data-action="backup-export"]');await wait(4000);const s=(await saved()).slice(before);ok(s.length===3,JSON.stringify(s));return s.map(x=>x.filename);});
  await step('语言、主题、乐器、产品',async()=>{await p.selectOption('[data-pref="lang"]','en');await wait(800);const t=await p.textContent('#page-title');await p.selectOption('[data-pref="lang"]','zh');await wait(500);await go('shop');await click('[data-action="product-info"][data-id="air"]');await wait(400);const m=await p.evaluate(()=>document.querySelector('#modal')?.open);await p.keyboard.press('Escape');ok(/Settings/.test(t)&&m,JSON.stringify({t,m}));return {en:t};});
  await step('重新打开后数据仍在',async()=>{await p.reload({waitUntil:'networkidle'});await wait(3000);const r=await p.evaluate(async()=>(await (await fetch('/api/community/public')).json()).posts.map(x=>x.title));ok(await p.evaluate(()=>JSON.parse(localStorage.getItem('smartvio-practice-log-v1')||'{}').tunes?.length===2),'难点本没有保留');ok(r.includes('在线预览投稿')&&r.includes('在线预览短视频'),JSON.stringify(r));return {publicPosts:r};});
  await step('在线预览面板与身份切换',async()=>{await click('#svp-chip');ok(await p.locator('#svp-sheet').evaluate(d=>d.open),'面板未打开');
    // The sheet has its own buttons outside the app's stylesheets: their labels must be readable in both themes.
    await click('#svp-reset');const labels={};
    for(const theme of ['dark','light']){await p.evaluate(t=>{document.documentElement.dataset.theme=t},theme);await wait(400);
      labels[theme]=await p.evaluate(()=>{const lum=c=>c.match(/[\d.]+/g).slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
        return Math.min(...[...document.querySelectorAll('#svp-sheet .svp-primary')].map(e=>{const s=getComputedStyle(e),[x,y]=[lum(s.color),lum(s.backgroundColor)].sort((m,n)=>n-m);return +((x+.05)/(y+.05)).toFixed(2);}));});}
    ok(labels.dark>=4.5&&labels.light>=4.5,'按钮文字看不清 '+JSON.stringify(labels));
    await p.selectOption('#svp-role','anonymous');await p.waitForLoadState('load');await wait(2500);const s=await session();ok(!s.authenticated,'仍为登录 '+JSON.stringify(s));await p.evaluate(()=>window.SVPreview.setRole('admin'));await wait(2500);return {anonymous:true,labels};});

  const summary={passed:results.filter(r=>r.pass).length,total:results.length,pageErrors:errs,cspViolations:csps,apiRequestsReachingServer:apiHits};
  fs.writeFileSync(path.join(os.tmpdir(),'svp-verify.json'),JSON.stringify({summary,results},null,2));
  console.log('\n'+JSON.stringify(summary));
  await b.close();server.close();process.exitCode=summary.passed===summary.total&&!errs.length&&!apiHits.length&&!csps.length?0:1;
});
