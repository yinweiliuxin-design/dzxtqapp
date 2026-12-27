// 一键预览功能验收：用 Chromium 模拟手机，配合生成的 440 Hz 麦克风信号和虚拟摄像头，
// 逐项操作客户端、服务端接口与后台。需要 Playwright：npm i -D playwright && npx playwright install chromium
// 用法：node tools/acceptance.cjs            自动启动独立预览实例（数据在 web-source/.preview/acceptance），结束后关闭
//      node tools/acceptance.cjs <地址>     对已运行的预览执行（会在其中写入测试投稿和作品）
const {chromium}=require('playwright');
const fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process');
const sineWav=require('./sine-wav.cjs');
const out=fs.mkdtempSync(path.join(os.tmpdir(),'silvio-acceptance-'));
const results=[];
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function step(name,fn){
  try{const detail=await fn();results.push({name,pass:true,detail:detail??''});console.log('PASS',name,detail?JSON.stringify(detail):'');}
  catch(e){results.push({name,pass:false,detail:e.message.split('\n')[0]});console.log('FAIL',name,e.message.split('\n')[0]);}
}
const ok=(v,m)=>{if(!v)throw Error(m);};

function launchPreview(){
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,[path.join(__dirname,'..','start-preview.mjs'),'--no-open','--port','18960','--instance','acceptance','--reset'],{stdio:['ignore','pipe','inherit']});
    let text='';child.stdout.setEncoding('utf8');
    child.stdout.on('data',c=>{text+=c;const m=text.match(/App\s+(http:\/\/127\.0\.0\.1:\d+\/)/);if(m)resolve({child,url:m[1]});});
    child.on('exit',code=>reject(Error('预览未能启动，退出码 '+code)));
  });
}

(async()=>{
  sineWav(path.join(out,'a4.wav'));
  let preview=null,base=process.argv[2];
  if(!base){preview=await launchPreview();base=preview.url;}
  const b=await chromium.launch({args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+path.join(out,'a4.wav')]});
  const ctx=await b.newContext({viewport:{width:390,height:844},locale:'zh-CN',hasTouch:true,isMobile:true,permissions:['microphone','camera'],acceptDownloads:true});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  const reveal=async sel=>{
    // A user taps a collapsed section's summary before its controls; do the same.
    const closed=await p.evaluate(s=>{const el=document.querySelector(s);let d=el&&el.closest('details:not([open])'),n=0;while(d){const sm=d.querySelector(':scope>summary');if(sm){sm.setAttribute('data-acc-open',String(n++));}d=d.parentElement&&d.parentElement.closest('details:not([open])');}return n;},sel).catch(()=>0);
    for(let i=closed-1;i>=0;i--){await p.locator('[data-acc-open="'+i+'"]').click({timeout:5000});await wait(300);}
    if(closed)await p.evaluate(()=>document.querySelectorAll('[data-acc-open]').forEach(e=>e.removeAttribute('data-acc-open')));};
  const click=async(sel,opts)=>{await reveal(sel);
    try{await p.locator(sel).filter({visible:true}).first().click({timeout:5000,...opts});}catch(e0){
    const pt=await p.evaluate(s=>{const el=[...document.querySelectorAll(s)].find(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden');if(!el||el.disabled)return null;document.documentElement.style.scrollBehavior='auto';el.scrollIntoView({block:'center',behavior:'instant'});const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,h=document.elementFromPoint(x,y);return (h===el||el.contains(h))?{x,y}:null;},sel).catch(()=>null);
    if(pt){await p.mouse.click(pt.x,pt.y);return;}
    const d=await p.evaluate(s=>{const el=document.querySelector(s);if(!el)return {exists:false,hash:location.hash};el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();const h=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {exists:true,disabled:el.disabled,hidden:el.hidden||getComputedStyle(el).display==='none'||getComputedStyle(el).visibility,rect:[r.x|0,r.y|0,r.width|0,r.height|0],hit:h===el||el.contains(h),cover:h&&!(h===el||el.contains(h))?h.outerHTML.slice(0,160):null,hash:location.hash};},sel).catch(x=>({evalErr:x.message}));
    await p.screenshot({path:path.join(out,'fail-'+sel.replace(/[^a-z0-9]+/gi,'_').slice(0,40)+'.png')}).catch(()=>{});
    throw Error('click '+sel+' '+JSON.stringify(d));}};
  await ctx.addInitScript(()=>{window.__media=[];const play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){if(!window.__media.includes(this))window.__media.push(this);return play.apply(this,arguments);};});
  const mediaPlaying=async()=>{const a=await p.evaluate(()=>window.__media.map(m=>m.currentTime));await wait(1200);const b2=await p.evaluate(()=>window.__media.map(m=>({t:m.currentTime,paused:m.paused,muted:m.muted,vol:m.volume})));return b2.map((m,i)=>({...m,advanced:+(m.t-(a[i]||0)).toFixed(2)})).filter(m=>!m.paused);};
  const go=async h=>{await p.evaluate(x=>{location.hash=x},h);await wait(1200);};
  const notice=()=>p.evaluate(()=>document.querySelector('#notice')?.textContent||'');
  const audio=async(ms=1500)=>{let max=0,t0,t1,state;for(let i=0;i<6;i++){const s=await p.evaluate(()=>window.SVAudioEngine.status());if(i===0)t0=s.contextTime;t1=s.contextTime;state=s.state;max=Math.max(max,s.outputRms||0);await wait(ms/6);}return {state,advanced:+(t1-t0).toFixed(2),peakRms:+max.toFixed(4)};};
  const download=async sel=>{const [d]=await Promise.all([p.waitForEvent('download',{timeout:20000}),click(sel)]);const f=path.join(out,'dl-'+d.suggestedFilename());await d.saveAs(f);return {file:d.suggestedFilename(),bytes:fs.statSync(f).size,path:f};};
  const mediaCount=()=>p.evaluate(async()=>{const s=window.SVMediaStore;for(const k of ['list','listMedia','all','getAll']){if(typeof s?.[k]==='function'){const r=await s[k]();return Array.isArray(r)?r.length:(r?.length??-1);}}return 'api:'+Object.keys(s||{}).join(',');});

  await step('开机动画与国家语言选择',async()=>{
    await p.goto(base,{waitUntil:'networkidle'});
    ok(await p.locator('[data-action="skip-startup"]').isVisible(),'没有跳过动画按钮');
    await click('[data-action="skip-startup"]');await wait(600);
    ok(await p.locator('[data-action="choose-country"]').count()===6,'国家选项不是 6 个');
    await click('[data-action="commit-country"]');await wait(800);
    return {countries:6};
  });
  await step('选择乐器（电子/原声）',async()=>{
    ok(await p.locator('[data-action="choose-instrument"]').count()===2,'乐器选项不是 2 个');
    await click('[data-action="choose-instrument"]');await click('[data-action="commit-instrument"]');await wait(1000);
    return {instrument:'electric'};
  });
  await step('账号：使用已验证账号登录',async()=>{
    await click('[data-account-action="verified"]');await wait(1800);
    const s=await p.evaluate(async()=>(await (await fetch('/api/auth/session',{credentials:'same-origin'})).json()));
    ok(s.authenticated&&s.user.id==='preview-owner','会话未登录');
    return {user:s.user.id};
  });

  await step('首页',async()=>{await go('home');ok(await p.locator('#main [data-go="tuner"]').count(),'无调音器入口');ok(await p.locator('#main [data-action="choose-song"]').count()>=6,'曲目卡片缺失');return {title:await p.textContent('#page-title')};});

  await step('曲库：搜索、分类、收藏',async()=>{
    await go('library');
    await p.fill('#song-search','卡农');await wait(700);
    const found=await p.locator('#main [data-action="choose-song"][data-id="S006"]').count();ok(found,'搜索“卡农”没有找到 D大调卡农');
    await p.fill('#song-search','');await wait(500);
    await click('[data-action="category"][data-id="beginner"]');await wait(600);
    const beginner=await p.$$eval('#main [data-action="favorite"]',e=>e.length);
    await click('[data-action="favorite"][data-id="S001"]');await wait(400);
    await click('[data-action="category"][data-id="favorites"]');await wait(600);
    const fav=await p.$$eval('#main [data-action="favorite"]',e=>e.map(x=>x.dataset.id));
    ok(fav.includes('S001'),'收藏后不在“我的收藏”');
    await click('[data-action="category"][data-id="all"]');await wait(400);
    return {search:'卡农→S006',beginner,favorites:fav};
  });

  await step('练习：播放时谱面和音名自动跟随',async()=>{
    // 《第24号随想曲》的十六分音符很密，几秒就会走出第一屏。谱面框和音名条要跟着走，页面本身不动。它是 2/4 拍，后面的步骤从下一步选的 4/4 拍曲目开始。
    await click('[data-action="choose-song"][data-id="S012"]');await wait(1000);
    await click('#main [data-action="play"]');const before=await p.evaluate(()=>scrollY),seen={samples:0,rests:0,staff:0,finger:0,string:0,card:0,contrast:99};
    for(let i=0;i<40;i++){
      const s=await p.evaluate(()=>{
        const card=document.querySelector('.note-card.current'),strip=document.querySelector('.note-strip'),staff=document.querySelector('.score-scroll'),head=staff.querySelector('.staff-note.current');if(!card||!head)return null;
        const inside=(el,box)=>{const r=el.getBoundingClientRect(),b=box.getBoundingClientRect();return r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1;};
        const light=color=>{const [r,g,b]=color.match(/[\d.]+/g).slice(0,3).map(v=>v/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b;};
        const style=getComputedStyle(card),[x,y]=[light(style.color),light(style.backgroundColor)].sort((a,b)=>b-a);
        const oval=head.querySelector('ellipse'),dot=(oval||head).getBoundingClientRect(),finger=[...staff.querySelectorAll('.staff-finger')].find(e=>{const r=e.getBoundingClientRect();return Math.abs(r.left+r.right-dot.left-dot.right)<6&&r.top<dot.top&&dot.top-r.top<70;}),middle=(dot.left+dot.right)/2,line=[...staff.querySelectorAll('.staff-string')].find(e=>{const r=e.querySelector('path').getBoundingClientRect();return r.left<=middle&&r.right>=middle&&r.top>dot.top&&r.top-dot.top<80;}),named=line&&[...line.querySelectorAll('text')].some(e=>e.getClientRects().length&&inside(e,staff));
        return {staff:inside(head,staff),rest:!oval,finger:Boolean(finger)&&inside(finger,staff),string:Boolean(oval&&named),card:inside(card,strip),contrast:(x+.05)/(y+.05),moved:[staff.scrollLeft,strip.scrollLeft],note:Number(card.dataset.note)};
      });
      if(s){seen.samples++;seen.rests+=s.rest;seen.staff+=s.staff;seen.finger+=s.finger;seen.string+=s.string;seen.card+=s.card;seen.contrast=Math.min(seen.contrast,s.contrast);seen.note=s.note;seen.scrolled=Math.max(seen.scrolled||0,s.moved[1]);}
      await wait(150);
    }
    const after=await p.evaluate(()=>scrollY);await click('#main [data-action="stop"]');await go('library');
    const share=k=>seen[k]/(seen.samples-(['finger','string'].includes(k)?seen.rests:0)); // 休止符没有手指，也不在哪根弦上
    ok(seen.samples>20&&seen.note>12,'没有播放到第一屏之外 '+JSON.stringify(seen));
    // 换行时平滑滚动约 0.2 秒，这期间的取样允许不在框内。
    ok(share('staff')>=.85&&share('finger')>=.85&&share('string')>=.85&&share('card')>=.85&&seen.scrolled>0,'正在播放的音不在可见范围 '+JSON.stringify(seen));ok(before===after,'页面被带着滚动');ok(seen.contrast>=4.5,'高亮音名对比度 '+seen.contrast.toFixed(2));
    return {lastNote:seen.note,staffVisible:Math.round(100*share('staff'))+'%',fingerVisible:Math.round(100*share('finger'))+'%',stringVisible:Math.round(100*share('string'))+'%',cardVisible:Math.round(100*share('card'))+'%',contrast:+seen.contrast.toFixed(1)};
  });
  await step('练习：示范聆听出声',async()=>{
    await click('[data-action="choose-song"][data-id="S004"]');await wait(1200);
    ok((await p.textContent('#page-title')).includes('练习'),'未进入练习页');
    await click('#main [data-action="play"]');const a=await audio();
    await click('#main [data-action="stop"]');
    ok(a.state==='running'&&a.advanced>0.5&&a.peakRms>0,'音频没有输出 '+JSON.stringify(a));return a;
  });
  await step('练习：先数一小节再跟奏，逐音标出结果，只练一小节再回来',async()=>{
    // 模拟麦克风一直是 440 Hz：谱面上的 A4 应标“拉准了”，其他音应标“别的音”。欢乐颂开头是 F♯4 F♯4 G4 A4 A4。
    await click('#main [data-action="mic-practice"]');await p.locator('#count-in i.on').first().waitFor({timeout:8000});
    const count=await p.evaluate(()=>({beats:document.querySelectorAll('#count-in i').length,text:document.querySelector('#practice-live').textContent}));
    ok(count.beats===4&&/^先数 4 拍，再从第 \d 小节开始。$/.test(count.text),'数拍 '+JSON.stringify(count));
    await p.locator('#count-in i:not(.counting)').first().waitFor({timeout:8000});await wait(4600);const n=await notice();
    await click('#main [data-action="stop"]');await wait(500);
    const live=await p.evaluate(()=>document.querySelector('#practice-live')?.textContent?.replace(/\s+/g,' ').slice(0,80)||'');
    ok(!/失败|错误|无法/.test(n),'提示：'+n);
    // 从上一步示范停下的那一小节开头接着跟奏，所以前面的小节可能没有结果；有结果的每个音都要对。
    const judged=await p.$$eval('.note-card[data-action="review-note"]',e=>e.map(x=>({i:x.dataset.id,name:x.querySelector('strong').textContent,verdict:x.querySelector('small').textContent})));
    const wrong=judged.filter(n=>n.verdict!=='没听清'&&n.verdict!==(n.name==='A4'?'拉准了':'别的音')),a4=judged.find(n=>n.name==='A4'&&n.verdict==='拉准了');
    const first=judged.map(n=>n.name+' '+n.verdict);ok(a4&&!wrong.length&&judged.some(n=>n.verdict==='别的音'),'逐音结果 '+first.join('|'));
    ok(await p.locator('.staff-mark').count()===judged.length,'谱面标记数量不对');
    const detail=async()=>(await p.textContent('#note-review-detail')).replace(/\s+/g,' ');ok(/听到的是 A4，谱面上是 /.test(await detail()),'没有打开第一个要改的音');
    // 点谱面：手指比音符宽，点在 A4 旁边也要选中它。
    const at=await p.evaluate(i=>{const el=document.querySelector(`.staff-pick[data-pick="${i}"]`);el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return {x:r.right+3,y:r.top+r.height/2};},a4.i);
    await p.touchscreen.tap(at.x,at.y);await wait(200);ok(/A4.*拉准了/.test(await detail()),'点谱面没有选中 A4');
    await click('[data-action="review-next"]');const bar=Number(await p.getAttribute('[data-action="review-bar"]','data-bar'));await click('[data-action="review-bar"]');await wait(600);
    const range=()=>p.evaluate(()=>{const q=JSON.parse(localStorage.getItem('sv12-prefs'));return [q.from,q.to,q.bpm];});
    const only=await range();ok(bar>=1&&only[0]===bar&&only[1]===bar&&only[2]===60,'只练一小节 '+only);
    await click('[data-action="review-back"]');await wait(600);const back=await range();ok(back[0]===1&&back[1]===0&&back[2]===80,'没有回到原来的段落 '+back);
    return {count:count.text,live,first,only,back};
  });
  await step('难点本：记住没拉准的小节，设置页能看到并一键回来',async()=>{
    const head=await p.textContent('#practice-log summary, #practice-log h4'),bar=Number(/先练第 (\d+) 小节/.exec(await p.textContent('#practice-log'))?.[1]),kept=await p.evaluate(()=>JSON.parse(localStorage.getItem('smartvio-practice-log-v1')));
    ok(bar>=1&&kept.tunes.length===1&&kept.tunes[0].song==='S004'&&/o/.test(kept.tunes[0].bars[bar].at(-1)),'没有记下 '+head+' '+JSON.stringify(kept));
    ok((await p.textContent('#log-hint')).includes('先练第 '+bar+' 小节'),'谱面上方没有提示');await click('[data-action="log-show"]');await wait(700);
    ok(await p.evaluate(()=>{const r=document.querySelector('#practice-log').getBoundingClientRect();return r.top>=0&&r.top<innerHeight;}),'点提示没有到难点本');
    await go('library');await click('[data-action="choose-song"][data-id="S006"]');await wait(900);ok(!(await p.textContent('#practice-log')).trim(),'别的曲子不该有记录');
    await go('profile');const row=(await p.textContent('#practice-log-overview .saved-row')).replace(/\s+/g,' ');ok(row.includes('欢乐颂')&&row.includes('先练第 '+bar+' 小节'),'设置页 '+row);
    await click('#practice-log-overview [data-action="log-open"]');await wait(900);ok((await p.textContent('.score-top h3')).includes('欢乐颂')&&/今天先练第/.test(await p.textContent('#practice-log h4')),'没有回到那首曲子');
    return {bar,row,says:(await p.textContent('#practice-log .log-says')).trim()};
  });
  await step('拉准就加速：一小节自动重复，连续拉准两遍升一档，到原速后提示回到整首',async()=>{
    // 模拟麦克风一直是 440 Hz，S003《轻轻划船》第 8 小节只有一个 A4，所以这一小节每遍都拉准。
    const set=(key,v)=>p.evaluate(([key,v])=>{const el=document.querySelector(`[data-pref="${key}"]`);el.value=v;for(const type of ['input','change'])el.dispatchEvent(new Event(type,{bubbles:true}));},[key,v]),speed=v=>set('bpm',v),stored=()=>p.evaluate(()=>{const q=JSON.parse(localStorage.getItem('sv12-prefs'));return [q.from,q.to,q.bpm];});
    await go('library');await click('[data-action="choose-song"][data-id="S003"]');await wait(900);await speed(200);await wait(400);await set('from',8);await wait(400);
    await click('#main [data-action="mic-practice"]');await p.locator('#count-in i.on').first().waitFor({timeout:8000});await p.locator('#count-in i:not(.counting)').first().waitFor({timeout:8000});await wait(3000);await click('#main [data-action="stop"]');await wait(500);
    await click('.note-card.is-ok');await wait(200);await click('[data-action="review-bar"][data-bar="8"]');await wait(600);await speed(195);await wait(500);
    const ready=(await p.textContent('#note-review')).replace(/\s+/g,' ');ok(/从 195 BPM 开始.*直到 200 BPM/.test(ready),'开始前的说明 '+ready);
    await p.evaluate(()=>{window.__drill=[];let last='';window.__watch=setInterval(()=>{const q=s=>document.querySelector(s)?.textContent.trim()||'',now=[document.querySelector('.transport-bpm strong').textContent,q('#log-hint .drill-chip'),q('[data-drill=says]')].join(' · ');if(now!==last){last=now;window.__drill.push(now);}},40);});
    await click('#main [data-action="mic-practice"]');await p.locator('.bar-drill').waitFor({timeout:8000});await p.locator('.note-review h4',{hasText:'练好了'}).waitFor({timeout:45000});
    const seen=await p.evaluate(()=>{clearInterval(window.__watch);return window.__drill;}),says=s=>seen.some(x=>x.includes(s));
    ok(says('✓ 再来一遍')&&says('↑ 200 BPM')&&says('升到 200 BPM')&&says('再来一遍就练好了'),'过程 '+seen.join(' / '));
    const title=(await p.textContent('.note-review h4')).trim(),done=await stored(),kept=await p.evaluate(()=>JSON.parse(localStorage.getItem('smartvio-practice-log-v1')).tunes.find(t=>t.song==='S003').bars[8]);
    ok(done.join()==='8,8,200'&&kept.length===3&&kept.every(m=>m===''),'练好后 '+done+' '+JSON.stringify(kept));ok(await p.locator('.button.primary[data-action="review-back"]').count()===1,'没有突出“回到原来的段落”');
    await click('[data-action="review-back"]');await wait(600);const back=await stored();ok(back.join()==='8,0,200','没有回到原来的段落 '+back);await speed(80);await wait(400);await set('from',1);await wait(400);return {title,rounds:seen.length,back};
  });

  await step('听一遍，拉一遍：每遍先放示范，再数拍，再轮到你拉；能跳过，也能改成没拉准才放或不放',async()=>{
    // 模拟麦克风一直是 440 Hz：放示范时也有这个声音，但不能算进结果。第 8 小节拉准，第 6 小节拉不准。
    const turns='.drill-turns [aria-current]',turn=name=>p.locator(turns,{hasText:name}).waitFor({timeout:20000}),status=()=>p.evaluate(()=>{const s=window.SVAudioEngine.status();return {playing:s.playing===true,tuning:s.tuning===true,rms:s.outputRms};}),stop=async()=>{await click('#main [data-action="stop"]');await wait(500);};
    const choose=async v=>{await reveal('[data-pref="hearFirst"]');await p.locator('[data-pref="hearFirst"]').selectOption(v);await wait(300);},bar=async n=>{await p.locator(`.bar-pick[data-bar="${n}"]`).click();await wait(500);},start=()=>click('#main [data-action="mic-practice"]');
    const watch=()=>p.evaluate(()=>{window.__turns=[];let last='';window.__watch=setInterval(()=>{const now=document.querySelector('.drill-turns [aria-current]')?.textContent||'';if(now&&now!==last)window.__turns.push(now);last=now;},30);}),seen=()=>p.evaluate(()=>{clearInterval(window.__watch);return window.__turns.join();});
    await bar(8);ok(/每遍先放示范，再轮到你拉/.test(await p.textContent('#note-review')),'说明 '+await p.textContent('#note-review'));await watch();await start();await turn('示范');let loud=0;for(let i=0;i<8;i++){loud=Math.max(loud,(await status()).rms);await wait(80);}const first=await status();
    ok(first.playing&&first.tuning&&loud>.005&&await p.locator('.note-card.current').count()===1&&/这时不用拉/.test(await p.textContent('#practice-live')),'放示范时 '+JSON.stringify({...first,loud}));
    await turn('数拍');ok(!(await status()).playing,'数拍时示范还在响');await turn('结果');await turn('示范');await click('[data-action="drill-skip"]');await wait(150);const skipped=await p.textContent(turns);ok(skipped==='数拍'&&!(await status()).playing,'点“直接拉”以后 '+skipped);await stop();const order=await seen();ok(order==='示范,数拍,你拉,结果,示范,数拍','顺序 '+order);
    await choose('miss');await click('[data-action="choose-all"]');await wait(500);await bar(6);ok(await p.locator('.bar-pick[aria-pressed="true"]').count()===1,'只该选中第 6 小节');await watch();await start();await turn('结果');await turn('示范');await stop();const missed=await seen();ok(missed==='数拍,你拉,结果,示范','没拉准才放 '+missed);
    await choose('off');await start();await p.locator('#count-in i.on').first().waitFor({timeout:8000});ok(await p.locator('.drill-turns').count()===0&&!(await status()).playing,'选了不放还在放');await stop();
    ok(await p.evaluate(()=>JSON.parse(localStorage.getItem('sv12-prefs')).hearFirst)==='off','没有记住');await choose('every');await click('[data-action="choose-all"]');await wait(500);return {order,missed,loud};
  });

  await step('点谱面选段：点一小节、再点一小节连成一段；示范只放这一段，太长就不自动重复，“整首”回到原速',async()=>{
    const stored=()=>p.evaluate(()=>{const q=JSON.parse(localStorage.getItem('sv12-prefs'));return [q.from,q.to,q.bpm].join();}),pick=async n=>{const at=()=>p.evaluate(()=>[document.querySelector('.score-scroll').scrollTop,Math.round(document.querySelector('.score-scroll').getBoundingClientRect().top)]);const el=p.locator(`.bar-pick[data-bar="${n}"]`);await el.scrollIntoViewIfNeeded();const box=await el.boundingBox(),before=await at();await p.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);await wait(600);const after=await at();ok(Math.abs(before[0]-after[0])<2&&Math.abs(before[1]-after[1])<2,`点第 ${n} 小节后谱面移动了 ${before} → ${after}`);};
    const text=async s=>(await p.locator(s).first().innerText()).replace(/\s+/g,' '),bars=()=>p.$$eval('.bar-pick[aria-pressed="true"]',e=>e.map(x=>x.dataset.bar).join());
    const start=await stored();ok(start==='1,0,80','开始时 '+start);await pick(6);const one=await stored(),tip=await text('.score-range');ok(one==='6,6,60'&&tip.includes('第 6 小节')&&tip.includes('再点一个小节'),'点一小节后 '+one+' '+tip);
    await pick(8);const some=await stored();ok(some==='6,8,60'&&await bars()==='6,7,8','点第二个小节后 '+some+' '+await bars());ok(/现在只练第 6–8 小节，从 60 BPM 开始.*直到 80 BPM/.test(await text('#note-review')),'说明 '+await text('#note-review'));
    await click('#main [data-action="play"]');await wait(900);const live=await text('#practice-live');ok(/6–8 小节/.test(live),'示范 '+live);await pick(2);ok(await stored()==='2,2,60'&&await p.evaluate(()=>window.SVAudioEngine.status().playing!==true),'重新选以后 '+await stored());
    await p.locator('.bar-pick[data-bar="2"]').focus();for(const key of ['ArrowRight','ArrowRight','ArrowRight','ArrowRight','ArrowRight','Enter'])await p.keyboard.press(key);await wait(600);
    ok(await stored()==='2,7,80'&&/选四小节以内/.test(await text('#note-review')),'六小节 '+await stored()+' '+await text('#note-review'));await click('[data-action="choose-all"]');await wait(600);const back=await stored();ok(back==='1,0,80'&&await p.locator('[data-action="choose-all"]').count()===0,'整首 '+back);return {one,some,live,back};
  });

  await step('听听自己刚才拉的：出结果后可以放示范和刚才拉的，点一个音先后对比；重复练习时也能停下来听；离开就删掉，不保存',async()=>{
    const status=()=>p.evaluate(()=>{const s=window.SVAudioEngine.status();return {playing:s.playing===true,tuning:s.tuning===true,rms:s.outputRms};}),idle=async()=>{for(let i=0;i<60&&(await status()).playing;i++)await wait(100);},replay=id=>`.replay [data-id="${id}"]`,files=()=>p.evaluate(async()=>{const s=window.SVMediaStore;return (await (s.listMedia||s.list).call(s)).length+' '+Object.keys(localStorage).sort().join();});
    // The last piece of sound at the rate of the device is what the player hears of themselves; the demonstration has its own recordings.
    await p.evaluate(()=>{const make=BaseAudioContext.prototype.createBuffer;BaseAudioContext.prototype.createBuffer=function(c,n,r){const b=make.call(this,c,n,r);if(c===1&&r===this.sampleRate&&n>4096)window.__own=b;return b;};window.__ownPitch=()=>{const d=window.__own.getChannelData(0),from=Math.floor(d.length*.6);return Math.round(SVPitch.estimatePitch(d.subarray(from,from+4096),window.__own.sampleRate)?.frequency||0);};});
    const before=await files();await click('#main [data-action="mic-practice"]');await p.locator('.note-card.current').first().waitFor({timeout:15000});await wait(3200);await click('#main [data-action="stop"]');await p.locator(replay('mine')).waitFor({timeout:8000});await wait(400);const quiet=await status();ok(!quiet.playing&&!quiet.tuning,'出结果时不该自己发声 '+JSON.stringify(quiet));
    await click(replay('mine'));let loud=0;for(let i=0;i<10;i++){loud=Math.max(loud,(await status()).rms);await wait(80);}const mine=await status(),hz=await p.evaluate(()=>window.__ownPitch());ok(mine.playing&&!mine.tuning&&loud>.005&&Math.abs(hz-440)<=4,'放刚才拉的 '+JSON.stringify({...mine,loud,hz}));
    const contrast=await p.evaluate(s=>{const lum=c=>c.match(/[\d.]+/g).slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0),c=getComputedStyle(document.querySelector(s)),[x,y]=[lum(c.color),lum(c.backgroundColor)].sort((m,n)=>n-m);return +((x+.05)/(y+.05)).toFixed(1);},replay('mine'));ok(contrast>=4.5&&await p.locator(replay('mine')).getAttribute('aria-pressed')==='true','播放中的按钮看不清 '+contrast);
    await click(replay('mine'));await wait(200);ok(!(await status()).playing,'再点一下没有停');await click(replay('demo'));await wait(400);ok((await status()).playing&&await p.locator('.note-card.current').count()===1,'示范没有响');
    await p.evaluate(()=>{window.__parts=[];window.__tops=new Set();window.__watch=setInterval(()=>{window.__tops.add(Math.round(document.querySelector('.score-scroll').getBoundingClientRect().top+scrollY));const label=document.querySelector('.note-review-detail .replay-button[aria-pressed="true"]')?.textContent.trim()||'',chip=document.querySelector('#log-hint .drill-chip')?.textContent.replace('♪','').trim()||'',now=label===chip?label:'';if(now&&now!==window.__parts.at(-1))window.__parts.push(now);},25);});await p.locator('[data-action="review-note"]').nth(1).click();await wait(500);await idle();await wait(400);await idle();const parts=await p.evaluate(()=>{clearInterval(window.__watch);return window.__parts.join()+' '+window.__tops.size;});ok(parts==='示范,我刚才拉的 1','点一个音（谱面上方也要写明放的是哪个，谱面不能跳动） '+parts);
    ok(await files()===before,'留下了文件 '+before+' → '+await files());await go('home');await go('practice');ok(await p.locator('.note-review').count()===1&&await p.locator('[data-action="hear"]').count()===0,'离开以后还能听');await click('[data-action="review-clear"]');
    await p.locator('.bar-pick[data-bar="6"]').click();await wait(500);await click('#main [data-action="mic-practice"]');await click('[data-action="drill-skip"]');await p.locator('.bar-drill [data-action="hear"]').waitFor({timeout:20000});await click('.bar-drill [data-action="hear"]');await wait(500);const drill=await status();
    ok(drill.playing&&!drill.tuning&&await p.locator('.bar-drill').count()===0&&await p.evaluate(()=>document.activeElement?.dataset.id)==='mine','重复练习时停下来听 '+JSON.stringify(drill));await click('[data-action="choose-all"]');await wait(500);ok(!(await status()).playing&&await p.locator('[data-action="hear"]').count()===0,'换了段落还在');return {hz,contrast,parts,loud};
  });

  await step('今天练什么：首页按难点本排出练习单，点“开始”一项接一项，选好段落和速度；做到哪里关掉再开还在',async()=>{
    const text=async s=>(await p.locator(s).first().innerText()).replace(/\s+/g,' '),stored=()=>p.evaluate(()=>{const q=JSON.parse(localStorage.getItem('sv12-prefs'));return {at:[q.song,q.from,q.to,q.bpm].join(),plan:q.dailyPlan};});
    await go('home');const card=await text('#daily-plan');ok(/今天练 (\d+) 分钟/.test(card)&&Number(RegExp.$1)<=10&&/调好四根弦/.test(card)&&/《欢乐颂》第 \d+(–\d+)? 小节/.test(card)&&/整首拉一遍/.test(card),'练习单 '+card);ok(!(await stored()).plan,'还没开始就存下来了');
    await click('[data-action="plan-start"]');await wait(800);ok(await p.evaluate(()=>location.hash)==='#tuner'&&/今天第 1 项/.test(await text('#daily-step')),'第一项不是调音');await click('[data-action="plan-next"]');await wait(900);
    const {plan}=await stored(),item=plan.items[1],usual=80,slow=60;ok(plan.items[0].done&&plan.at===1&&item.kind==='spot'&&(await stored()).at===[item.song,item.from,item.to,slow].join(),'第二项 '+JSON.stringify(await stored()));
    ok(await p.evaluate(()=>{const r=document.querySelector('.transport [data-action="mic-practice"]').getBoundingClientRect();return r.top>0&&r.bottom<innerHeight;}),'跟奏按钮不在眼前');
    await click('#main [data-action="mic-practice"]');await p.locator('.bar-drill').waitFor({timeout:8000});await p.locator('#log-hint .drill-chip.bad').waitFor({timeout:30000});await click('#main [data-action="stop"]');await wait(600);
    const spent=(await stored()).plan.items[1].spent;ok(spent>=3,'没有记下练的时间 '+spent);await click('[data-action="plan-next"]');await wait(900);
    const next=await stored(),third=next.plan.items[next.plan.at];ok(next.plan.at===2&&next.at===(third.kind==='spot'?[third.song,third.from,third.to,slow]:[third.song,1,0,usual]).join(),'第三项 '+JSON.stringify(next));
    await p.reload({waitUntil:'networkidle'});await wait(2500);await go('home');const again=await text('#daily-plan');ok(/✓ 调好四根弦/.test(again)&&/继续 还剩 \d+ 分钟/.test(again),'重开后 '+again);
    await p.locator('[data-pref="planMinutes"]').selectOption('5');await wait(600);const five=await text('#daily-plan');ok(/✓ 调好四根弦/.test(five)&&/今天练 [1-5] 分钟/.test(five)&&(await stored()).plan.minutes===5,'改成 5 分钟 '+five);
    await go('library');await click('[data-action="choose-song"][data-id="S003"]');await wait(800);ok(!(await p.locator('#daily-step').innerText()).trim()&&(await stored()).at==='S003,1,0,80','别的曲子不该显示练习单，速度也要回到平时 '+(await stored()).at);
    return {card,item:[item.song,item.from,item.to,item.minutes],spent,five};
  });
  await step('拍子准不准：早了、晚了的音标出箭头，画出和谱面差多少；只有一个长音时不乱说；回放可以带拍子声，也能关掉',async()=>{
    const marks=()=>p.evaluate(()=>['early','late'].map(s=>document.querySelectorAll('.staff-mark.is-'+s).length).join()),text=async s=>(await p.locator(s).innerText()).replace(/\s+/g,' ').trim(),until=n=>p.locator(`.note-card.current[data-note="${n}"]`).waitFor({timeout:30000}),was=await p.evaluate(()=>JSON.parse(localStorage.getItem('sv12-prefs')).song),tune=async id=>{await go('library');await click(`[data-action="choose-song"][data-id="${id}"]`);await wait(900);};await tune('S001');
    await click('#main [data-action="mic-practice"]');await until(4);await click('#main [data-action="stop"]');await p.locator('.beat-review').waitFor({timeout:8000});const none=await text('.beat-review');ok(/没有判断拍子/.test(none)&&await marks()==='0,0','一直是一个长音 '+none+' '+await marks());
    // 再拉会从停下的地方接着来，先回到开头。
    await click('[data-action="replay-practice"]');await wait(300);await click('#main [data-action="stop"]');await wait(300);await p.evaluate(require('./bow-player.cjs'),{4:-.25,7:.25});await click('#main [data-action="mic-practice"]');await until(9);await click('#main [data-action="stop"]');await p.locator('#note-review-beat').waitFor({timeout:8000});await p.evaluate(()=>window.__microphone());
    const sum=await text('.beat-review h5'),told=Number(/^(\d+) 个音里，2 个没在拍子上$/.exec(sum)?.[1]);ok(told>=6&&await marks()==='1,1','结果 '+sum+' '+await marks());
    const seen=await p.evaluate(()=>{const x=e=>e.getBoundingClientRect(),row=s=>[...document.querySelectorAll('.beat-line '+s+' b')].map(e=>x(e).left),arrow=x(document.querySelector('.staff-mark.is-early')),note=x(document.querySelector('.staff-note[data-note="4"]')),grid=[...document.querySelectorAll('.beat-grid i')].map(e=>x(e).left+x(e).width/2),beat=grid[1]-grid[0];return {arrow:Math.abs(arrow.left+arrow.width/2-note.left-note.width/2)<14,early:+((row('.beat-score')[0]-row('.beat-mine')[0])/beat).toFixed(2),bar:document.querySelector('.beat-bar').textContent,card:document.querySelector('.note-card[data-note="7"]').textContent,wide:document.documentElement.scrollWidth-innerWidth};});
    ok(seen.arrow&&seen.early>.12&&seen.early<.4&&seen.bar==='第 2 小节'&&/晚了/.test(seen.card)&&seen.wide<=0,'画出来的位置 '+JSON.stringify(seen));const first=await text('#note-review-detail');ok(/^F♯5 第 2 小节 ✓ 拉准了 ← 早了 .*早了大约.*拍。前一个音要拉满一整拍再换。/.test(first),'说明 '+first);
    await p.evaluate(()=>{const v=document.querySelector('[data-audio-volume]');if(v){v.value=0;v.dispatchEvent(new Event('input',{bubbles:true}));}});await click('[data-action="review-next"]');const second=await text('#note-review-detail');ok(/^D5 第 3 小节 ✓ 拉准了 → 晚了/.test(second)&&/第 3 小节/.test(await text('#note-review-beat')),'下一处 '+second);await p.evaluate(()=>{const v=document.querySelector('[data-audio-volume]');if(v){v.value=75;v.dispatchEvent(new Event('input',{bubbles:true}));}});
    await p.evaluate(()=>{window.__clicks=[];const make=BaseAudioContext.prototype.createOscillator;BaseAudioContext.prototype.createOscillator=function(){const o=make.call(this),start=o.start;o.start=function(t){if([900,1400].includes(o.frequency.value))window.__clicks.push([t,o.frequency.value]);return start.call(this,t);};return o;};});
    const beat=60/Number(await p.locator('.transport-bpm strong').innerText()),clicks=()=>p.evaluate(()=>window.__clicks.splice(0));await click('.replay [data-id="mine"]');await wait(beat*4500);await click('.replay [data-id="mine"]');const on=await clicks();ok(on.length>=4&&on.slice(1).every((c,i)=>Math.abs(c[0]-on[i][0]-beat)<.002)&&on.filter(c=>c[1]===1400).length>=1,'拍子声 '+JSON.stringify(on));
    await p.locator('[data-pref="replayBeat"]').click();await click('.replay [data-id="mine"]');await wait(900);const offNow=await clicks(),kept=await p.evaluate(()=>JSON.parse(localStorage.getItem('sv12-prefs')).replayBeat);ok(!offNow.length&&kept===false&&await p.locator('.replay [data-id="mine"]').getAttribute('aria-pressed')==='true','关掉以后 '+offNow.length+' '+kept);
    await click('.replay [data-id="mine"]');await p.locator('[data-pref="replayBeat"]').click();await click('[data-action="review-clear"]');ok(await marks()==='0,0','清除以后箭头还在');await tune(was);return {none,sum,seen,first,second,clicks:on.length};
  });
  await step('跟奏时一直有拍子：数完拍以后方块接着走，和音符同时亮，页面不动；拍子声默认不响，打开后接着数拍响，拉的时候也能关',async()=>{
    const watch=require('./beat-watch.cjs'),stored=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('sv12-prefs'))),was=(await stored()).song,tune=async id=>{await go('library');await click(`[data-action="choose-song"][data-id="${id}"]`);await wait(900);},until=n=>p.locator(`.note-card.current[data-note="${n}"]`).waitFor({timeout:30000}),stop=async()=>{await click('#main [data-action="stop"]');await wait(300);},again=async()=>{await click('[data-action="replay-practice"]');await wait(300);await stop();};
    await tune('S001');await again();await p.evaluate(watch.start);const top=()=>p.evaluate(()=>Math.round(document.querySelector('.score-scroll').getBoundingClientRect().top+scrollY)),before=await top(),line=async()=>(await p.locator('.score-range').innerText()).replace(/\s+/g,' ').trim();ok(/^第 1–4 小节/.test(await line()),'谱面上方 '+await line());
    await click('#main [data-action="mic-practice"]');await until(9);const moved=await top()-before,quiet=await p.evaluate(watch.take);await stop();ok(await p.locator('#count-in').isHidden()&&/^第 1–4 小节/.test(await line())&&moved===0,'停下以后 '+await line()+' 移动 '+moved);
    const play=quiet.beats.filter(b=>b[2]==='play'),beat=60000/(await stored()).bpm,order=quiet.beats.map(b=>b[1]).join('');ok(/^1234(1234){2}/.test(order)&&quiet.beats.slice(0,4).every(b=>b[2]==='count')&&play.every((b,i)=>Math.abs(b[0]-play[0][0]-i*beat)<70),'拍子 '+order+' '+play.map(b=>Math.round(b[0]-play[0][0])).join());
    const apart=quiet.notes.filter(([at])=>at>play[0][0]-200).map(([at])=>Math.round(Math.min(...play.map(b=>Math.abs(b[0]-at)))));ok(apart.length>=9&&Math.max(...apart)<40,'音符和拍子不同时 '+apart);ok(quiet.clicks.length===4,'默认只有数拍有声音，听到 '+quiet.clicks.length);
    await again();await p.evaluate(watch.take);await click('[data-pref="beatSound"]');ok((await stored()).beatSound===true,'没有存下来');await click('#main [data-action="mic-practice"]');await until(4);await click('[data-pref="beatSound"]');await wait(400);const loud=await p.evaluate(watch.take);await wait(1800);const after=await p.evaluate(watch.take);await stop();
    ok(loud.clicks.length>=8&&loud.clicks.slice(1).every((c,i)=>Math.abs(c[0]-loud.clicks[i][0]-beat)<25)&&loud.clicks.map(c=>c[1]===1400?1:0).join('').startsWith('10001000'),'拍子声 '+JSON.stringify(loud.clicks));const late=loud.beats.map(b=>Math.round(Math.min(...loud.clicks.map(c=>Math.abs(c[0]-b[0])).concat(1e4)))).slice(0,8);ok(Math.max(...late)<80,'亮灯和声音差太多 '+late);
    ok(!after.clicks.length&&after.beats.length>=2&&(await stored()).beatSound===false,'拉的时候关掉以后 '+after.clicks.length+' '+after.beats.length);if(await p.locator('[data-action="review-clear"]').count())await click('[data-action="review-clear"]');await tune(was);return {order,apart:Math.max(...apart),clicks:loud.clicks.length,late:Math.max(...late)};
  });
  await step('谱面标指法：音符上面是手指，下面是哪根弦；放示范时改成只标换弦处也不会停；移调后跟着变；可以不标',async()=>{
    const stored=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('sv12-prefs'))),was=(await stored()).song,tune=async id=>{await go('library');await click(`[data-action="choose-song"][data-id="${id}"]`);await wait(900);},seen=()=>p.evaluate(()=>['.staff-finger','.staff-string'].map(s=>[...document.querySelectorAll(s)].map(e=>e.textContent).join('')).join(' ')),set=async(key,value)=>{await reveal(`[data-pref="${key}"]`);await p.locator(`[data-pref="${key}"]`).selectOption(value);await wait(500);};
    await tune('S001');const all=await seen(),card=await p.locator('.note-card').nth(4).textContent();ok(all==='00001103322110 A 弦E 弦E 弦A 弦A 弦','每个音都标 '+all);ok(card.includes('E 弦 1 指'),'读屏软件读到的卡片 '+card);
    const look=await p.evaluate(()=>{const light=color=>{const [r,g,b]=color.match(/[\d.]+/g).slice(0,3).map(v=>v/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b;},paper=light(getComputedStyle(document.querySelector('.score-scroll')).backgroundColor),scale=document.querySelector('.score-svg').getScreenCTM().a;return ['.staff-finger','.staff-string text'].map(s=>{const c=getComputedStyle(document.querySelector(s)),[x,y]=[light(c.fill),paper].sort((a,b)=>b-a);return {size:parseFloat(c.fontSize)*scale,contrast:(x+.05)/(y+.05)};});});ok(look.every(l=>l.size>=10.9&&l.contrast>=4.5),'看不清 '+JSON.stringify(look));
    await click('[data-action="replay-practice"]');await p.locator('.note-card.current[data-note="2"]').waitFor({timeout:15000});await set('fingering','change');const change=await seen(),playing=await p.evaluate(()=>SVAudioEngine.status().playing);await click('#main [data-action="stop"]');ok(change==='003 A 弦E 弦A 弦'&&playing&&(await stored()).fingering==='change','只标换弦处 '+change+' '+playing);
    await set('fingering','all');await set('semitone','-2');const lower=await seen();ok(lower==='33330032211003 D 弦A 弦E 弦A 弦A 弦A 弦D 弦','降两个半音 '+lower);await set('semitone','0');await set('fingering','none');const none=await seen();ok(none===' ','不标 '+none);await set('fingering','all');ok(await seen()===all,'改回来');await tune(was);return {all,change,lower,size:+look[0].size.toFixed(1),contrast:+look[0].contrast.toFixed(1)};
  });

  await step('谱架模式：大谱面占满整屏，先留几秒架琴再数拍，拉到哪里翻到哪里，停下后标出没拉准的音；返回键退出，回到原来的地方',async()=>{
    const {where,follow}=require('./stand-watch.cjs'),stored=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('sv12-prefs'))),before=await stored(),tune=async id=>{await go('library');await click(`[data-action="choose-song"][data-id="${id}"]`);await wait(900);},beat=n=>p.locator(`.note-card.current[data-note="${n}"]`).waitFor({state:'attached',timeout:30000});
    await tune('S003');await click('[data-action="replay-practice"]');await wait(300);await click('#main [data-action="stop"]');await wait(300);await p.locator('.transport [data-action="stand"]').scrollIntoViewIfNeeded();await wait(200);const page=await p.evaluate(where);
    await click('[data-action="stand"]');await wait(700);const open=await p.evaluate(where);ok(open.stand&&open.full&&open.covers&&!open.beside&&open.focus==='mic-practice'&&open.scale>=page.scale*1.45,'打开以后 '+JSON.stringify([page,open]));
    await p.locator('#stand-bar [data-pref="standWait"]').selectOption('3');await wait(200);ok((await stored()).standWait===3,'没有存下几秒');await p.evaluate(require('./bow-player.cjs'),{1:.35});
    await click('.stand-actions [data-action="mic-practice"]');await p.locator('.stand-left').waitFor({timeout:8000});const at=Date.now(),left=(await p.locator('.stand-left').innerText()).replace(/\s+/g,' ');ok(left==='架琴 3'&&(await p.evaluate(where)).actions==='stop','架琴 '+left);
    await p.locator('#stand-beats i.counting').first().waitFor({timeout:8000});const seconds=(Date.now()-at)/1000;ok(seconds>2.3&&seconds<4.5&&await p.locator('#stand-beats i').count()===4,'留的时间 '+seconds);await p.evaluate(follow);
    await beat(17);const turn=await p.evaluate(()=>window.__follow());ok(turn.seen>20&&!turn.hidden&&!turn.cut&&turn.turns>=1,'翻到哪里 '+JSON.stringify(turn));await click('.stand-actions [data-action="stop"]');await p.locator('.stand-says strong').waitFor({timeout:8000});
    const end=await p.evaluate(where);ok(/1 个没在拍子上/.test(end.says)&&/晚了/.test(end.says)&&/^从第 \d+ 小节起/.test(end.passage)&&end.actions==='review-bar find-notes mic-practice'&&await p.locator('.staff-mark.is-late').count()===1,'停下以后 '+JSON.stringify(end));
    await p.goBack();await wait(600);const back=await p.evaluate(where);ok(!back.stand&&!back.full&&back.focus==='stand'&&Math.abs(back.y-page.y)<3&&back.scale===page.scale&&await p.locator('#note-review').isVisible(),'返回以后 '+JSON.stringify([page,back]));
    // Stopped while there is still time to pick up the violin; and left by its own button.
    await click('[data-action="stand"]');await wait(400);await click('.stand-actions [data-action="mic-practice"]');await p.locator('.stand-left').waitFor({timeout:8000});await click('.stand-actions [data-action="stop"]');await wait(1500);ok(await p.locator('#stand-beats').isHidden()&&(await p.evaluate(where)).actions.endsWith('mic-practice')&&!await p.evaluate(()=>SVAudioEngine.status().tuning),'架琴时停止');
    await p.locator('#stand-bar [data-pref="standWait"]').selectOption(String(before.standWait||5));await click('[data-action="stand-exit"]');await wait(500);ok(!(await p.evaluate(where)).stand,'点退出');await p.evaluate(()=>window.__microphone());await tune(before.song);return {scale:[page.scale,open.scale],seconds:+seconds.toFixed(1),turns:turn.turns,says:end.says};
  });

  await step('慢慢认：谱面停在当前的音上等，拉对了才往下走；说出低了一点，还是听到别的音；放示范时不判断；停下后从那一小节接着找；拉完列出试了几次的音，不给分数；谱架上也能用',async()=>{
    const {where}=require('./stand-watch.cjs'),stored=key=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'{}'),key),was=(await stored('sv12-prefs')).song,tune=async id=>{await go('library');await click(`[data-action="choose-song"][data-id="${id}"]`);await wait(900);},text=async s=>(await p.locator(s).first().innerText()).replace(/\s+/g,' ').trim(),
      at=()=>p.evaluate(()=>Number(document.querySelector('.note-card.current')?.dataset.note??-1)),bow=(...stroke)=>p.evaluate(s=>window.__bow(...s),stroke),find=(mistakes={},last=99)=>p.evaluate(([m,l])=>window.__find(m,l),[mistakes,last]),listening=()=>p.evaluate(()=>SVAudioEngine.status().tuning);
    await tune('S001');await click('[data-action="replay-practice"]');await wait(300);await click('#main [data-action="stop"]');await wait(300);await p.evaluate(require('./find-player.cjs'));
    await click('.transport [data-action="find-notes"]');await p.locator('#find-line').waitFor({timeout:8000});await wait(3000);const first=await text('#find-line');ok(await at()===0&&/^等你拉 第 1 个音：A4，\s?A 弦空弦/.test(first)&&await p.locator('#count-in').isHidden()&&await p.locator('.score-range').isHidden(),'三秒没有拉 '+first);
    await find({},3);await bow('F#5',-60,.7);const low=await text('.find-says');await bow('G#5',0,.7);const other=await text('.find-says');ok(/^▼ 低了一点 手指往琴马方向挪一点$/.test(low)&&/^✕ 听到的是 G♯5 高了，再找找$/.test(other)&&await at()===4,'没拉准 '+[low,other,await at()]);
    // While the app plays the note, the player's own sound does not count; afterwards it does.
    await click('[data-action="find-hear"]');const [a]=await Promise.all([audio(300),bow('F#5')]),deaf=await at();ok(a.peakRms>0&&deaf===4,'听一听 '+JSON.stringify([a,deaf]));await wait(1500);await bow('F#5');ok(await at()===5,'听完再拉 '+await at());
    await find({},8);await click('.transport [data-action="stop"]');await wait(500);const stopped=await text('#note-review');ok(/找到 9 个音，停在第 3 小节/.test(stopped)&&/第 5 个音：F♯5，E 弦 1 指 ✕ 别的音 · 3 次/.test(stopped)&&!await listening(),'停下以后 '+stopped);
    await click('#note-review [data-action="find-notes"]');await p.locator('#find-line').waitFor({timeout:8000});const again=await at();await find();await p.locator('#find-line').waitFor({state:'hidden',timeout:8000});await wait(500);const rest=await text('#note-review');ok(again===7&&/从第 3 小节起，7 个音都找到了/.test(rest)&&!await listening(),'接着找 '+again+' '+rest);
    await click('[data-action="find-again"]');await p.locator('#find-line').waitFor({timeout:8000});ok(await at()===0,'再来一遍不是从头开始');await find({12:[-60,200]});await p.locator('#find-line').waitFor({state:'hidden',timeout:8000});await wait(500);const all=await text('#note-review');ok(/14 个音都找到了 试得最多的是第 13 个音 B4，3 次，记进难点本。/.test(all)&&await p.locator('.staff-mark.is-ok').count()===13&&await p.locator('.staff-mark.is-other').count()===1,'拉完以后 '+all);
    const kept=(await stored('smartvio-practice-log-v1')).tunes.find(t=>t.song==='S001');ok(/B4/.test((kept?.bars[4]||[]).at(-1)),'难点本 '+JSON.stringify(kept));await go('profile');const row=await p.evaluate(()=>[...document.querySelectorAll('#main *')].map(e=>e.children.length?'':e.textContent.trim()).filter(t=>/慢慢认/.test(t)).length);ok(row>=3,'练习记录里 '+row);await go('practice');
    // On the stand it starts at once: no seconds to pick up the violin, because nothing runs away.
    await click('.transport [data-action="stand"]');await wait(700);await click('.stand-actions [data-action="find-notes"]');await p.locator('.stand-find').waitFor({timeout:8000});ok(await p.locator('.stand-left').count()===0,'不该留架琴的时间');const waits=await p.evaluate(where);await find({},1);await bow('E5',60,.7);const says=await text('.stand-find'),now=await p.evaluate(where);await click('.stand-actions [data-action="stop"]');await p.locator('.stand-says strong').waitFor({timeout:8000});const end=await p.evaluate(where);
    ok(waits.passage==='A4 1/14'&&now.passage==='E5 3/14'&&now.actions==='find-hear find-skip stop'&&/^▲ 高了一点/.test(says)&&/找到 2 个音，停在第 1 小节/.test(end.says),'谱架上 '+JSON.stringify([waits.passage,now,says,end]));await click('[data-action="stand-exit"]');await wait(500);
    await p.evaluate(()=>window.__microphone());if(await p.locator('[data-action="review-clear"]').count())await click('[data-action="review-clear"]');await tune(was);return {low,other,all:all.slice(0,60)};
  });

  await step('伴奏与弦乐：播放伴奏',async()=>{
    await go('performance');await click('[data-perf-track="warm"]');await wait(400);
    await click('[data-perf-action="play"]');await wait(500);const m=await mediaPlaying();await click('[data-perf-action="pause"]');
    ok(m.some(x=>x.advanced>0.5&&!x.muted&&x.vol>0),'伴奏未播放 '+JSON.stringify(m));return m[0];
  });
  await step('伴奏与弦乐：弦乐按键与音阶',async()=>{
    await click('[data-perf-note="A4"]');await click('[data-perf-chord="G"]');await click('[data-perf-action="scale"]');const a=await audio(1200);await click('[data-perf-action="off"]');
    ok(a.peakRms>0,'无声音输出');return a;
  });

  await step('动作跟练：课程列表来自服务端并可播放',async()=>{
    await go('lessons');const n=await p.locator('[data-lesson-select]').count();ok(n===6,'课程数 '+n);
    await click('[data-lesson-select="open-strings"]');await wait(1200);
    const signs=await p.locator('.sl-score-accidental').count();ok(signs===0,'空弦谱面不该有升号或还原号：'+signs);
    await click('[data-lesson-action="play"]');const a=await audio(1800);
    const seek=await p.$eval('[data-lesson-input="seek"]',e=>Number(e.value));
    await click('[data-lesson-action="replay"]').catch(()=>{});
    ok(a.state==='running'&&a.advanced>0.5,'课程示范未播放 '+JSON.stringify(a));return {lessons:n,...a,seek};
  });
  await step('动作跟练：账号云进度读写',async()=>{
    await click('[data-lesson-action="cloud-read"]');await wait(1800);const n2=await notice();
    await click('[data-lesson-action="cloud-merge"]');await wait(2000);const n1=await notice();
    const r=await p.evaluate(async()=>{const x=await fetch('/api/me/lesson-progress',{credentials:'same-origin'});return {status:x.status,body:(await x.text()).slice(0,160)};});
    ok(r.status===200&&/settle|open-strings|lessons/.test(r.body),'云进度接口 '+r.status+' '+r.body);return {merge:n1.slice(0,40),read:n2.slice(0,40),api:r.status};
  });

  await step('学习：六步主线与八阶段',async()=>{
    await go('learn');const stages=await p.locator('[data-cu-select]').count();await click('[data-lj-action="watch-next"]');await wait(600);
    const tab=await p.$eval('#lj-tab-try',e=>e.getAttribute('aria-selected')||e.className);
    await click('[data-cu-select="open-tone"]');await wait(800);
    const detail=await p.evaluate(()=>document.querySelector('#main').textContent.includes('让一根弦唱四拍'));
    ok(stages===8&&detail,'阶段数 '+stages+' 详情 '+detail);return {tryTab:tab,stages,detail};
  });

  let before;
  await step('创作：麦克风录音并保存',async()=>{
    await go('studio');before=await mediaCount();
    await click('[data-action="recorder-mode"][data-mode="audio"]');
    await click('[data-action="record-audio"]');await wait(3000);await click('[data-action="stop-record"]');await wait(2500);
    const after=await mediaCount();ok(typeof after==='number'&&after>before,'录音未保存 '+before+'→'+after);return {media:before+'→'+after};
  });
  await step('创作：摄像头视频录制并保存',async()=>{
    const m0=await mediaCount();
    await click('[data-action="recorder-mode"][data-mode="video"]');await wait(800);
    await click('[data-action="record-video"]');await wait(3000);await click('[data-action="stop-record"]');await wait(3000);
    const m1=await mediaCount();ok(m1>m0,'视频未保存 '+m0+'→'+m1);
    await click('[data-action="recorder-mode"][data-mode="audio"]');return {media:m0+'→'+m1};
  });
  await step('创作：四轨录制与播放',async()=>{
    const l0=await mediaCount();await reveal('[data-pref="barCount"]');await p.locator('[data-pref="barCount"]').selectOption({index:0});await wait(400);const t0=Date.now();await click('[data-action="record-loop"][data-track="0"]');await wait(800);const status=await p.textContent('#record-status');let l1=l0;for(let i=0;i<40&&l1<=l0;i++){await wait(250);l1=await mediaCount();}const stoppedAfter=(Date.now()-t0)/1000;
    ok(/自动停止/.test(status)&&stoppedAfter>2.5&&stoppedAfter<6,'1 小节（80 BPM 4/4，约 3 秒）未自动停止：'+stoppedAfter+'s '+status);
    await click('[data-action="play-loops"]');const a=await audio(1200);await click('[data-action="stop-loops"]');
    ok(a.state==='running'&&l1>l0,'四轨 '+l0+'→'+l1+' '+JSON.stringify(a));return {tracks:l0+'→'+l1,autoStopSeconds:+stoppedAfter.toFixed(1),...a};
  });

  await step('声音工作台：切换音色、试听、保存与导出预设',async()=>{
    await go('tones');await click('[data-action="preset"][data-id="Warm"]');await wait(400);
    const preset=await p.evaluate(()=>window.SVAudioEngine.status().preset);
    await click('[data-action="audition"]');const a=await audio(1200);await click('[data-action="stop-audio"]');
    await click('[data-action="save-preset"]');await wait(500);await p.fill('#preset-name','验收 · 暖木色');await click('[data-action="commit-preset"]');await wait(800);
    const saved=await p.evaluate(()=>document.querySelector('#main').textContent.includes('验收 · 暖木色'));ok(saved,'预设未保存');
    const d=await download('[data-action="export-presets"]');
    ok(/warm/i.test(String(preset))&&a.peakRms>0&&d.bytes>20,'预设 '+preset+' '+JSON.stringify(a));return {preset,peakRms:a.peakRms,export:d.file};
  });
  await step('声音工作台：预设云备份',async()=>{
    await click('[data-preset-cloud="refresh"]');await wait(1500);await click('[data-preset-cloud="save"]');await wait(1800);await click('[data-preset-cloud="refresh"]');await wait(1200);
    const r=await p.evaluate(async()=>{const x=await fetch('/api/presets',{credentials:'same-origin'});return {status:x.status,body:await x.json()};});
    ok(r.status===200&&r.body.ok&&JSON.stringify(r.body).includes('验收'),'云备份读取 '+r.status+' '+JSON.stringify(r.body).slice(0,200));return {status:r.status,hasBackup:!!(r.body.backup||r.body.presets)};
  });
  await step('MIDI：添加音符、导出 .mid、再导入、试听',async()=>{
    await click('[data-action="sound-tab"][data-id="midi"]');await wait(600);
    await click('[data-midi-action="add"]');await click('[data-midi-action="add"]');await wait(300);
    const d=await download('[data-midi-action="export"]');ok(d.bytes>20,'导出为空');
    const chooser=p.waitForEvent('filechooser',{timeout:6000});await click('[data-midi-action="import"]');const fc=await chooser;await fc.setFiles(d.path);await wait(1200);
    await click('[data-midi-action="play"]');const a=await audio(1200);
    return {export:d.file+' '+d.bytes+'B',notice:(await notice()).slice(0,40),playing:a.state};
  });

  await step('调音器：A 弦 440 Hz 输入判准',async()=>{
    await go('tuner');await click('[data-action="tuner-string"][data-id="A4"]');await click('[data-action="start-tuner"]');
    let s={};for(let i=0;i<30;i++){await wait(300);s=await p.evaluate(()=>({note:document.querySelector('#tuner-note')?.textContent?.trim(),hz:document.querySelector('#tuner-hz')?.textContent?.trim(),feedback:document.querySelector('#tuner-feedback')?.textContent?.trim().slice(0,40),state:document.querySelector('[data-tuner-state]')?.dataset.tunerState}));if(/in-tune|tuned/.test(s.state||''))break;}
    ok(/A4|A/.test(s.note||'')&&/4[34]\d/.test(s.hz||''),'读数 '+JSON.stringify(s));return s;
  });
  await step('调音器：参考音',async()=>{await click('[data-action="reference"]');const a=await audio(1200);ok(a.peakRms>0,'参考音无输出');return a;});

  await step('节拍器：启动、调速、停止',async()=>{
    await go('metronome');await click('[data-action="tempo-up"]');await wait(200);
    const bpm=await p.evaluate(()=>document.querySelector('#main')?.textContent.match(/\b(\d{2,3})\s*BPM/)?.[1]);
    await click('[data-action="start-metro"]');const a=await audio(1500);await click('[data-action="stop-metro"]');
    ok(a.state==='running'&&a.peakRms>0&&bpm==='85','节拍器 '+bpm+' '+JSON.stringify(a));return {bpm,...a};
  });

  await step('设备：MIDI 端口检测与蓝牙入口（真实琴需实机）',async()=>{
    await go('device');await click('[data-action="detect-midi"]');await wait(1200);const n1=await notice();
    await click('[data-action="connect-ble-midi"]');await wait(1200);const n2=await notice();
    ok(n1&&n2&&/[\u4e00-\u9fff]/.test(n1)&&!/Permission|not granted|Requested device/i.test(n1+n2),'设备提示缺失或含浏览器英文原文：'+n1+' / '+n2);return {midi:n1.slice(0,50),ble:n2.slice(0,50)};
  });

  await step('我的设备：没连上时没有数字；连上（模拟的）电子琴后读数、滑条、旋钮和“应用到琴”都对得上，断开会说明',async()=>{
    const q=await ctx.newPage();q.on('pageerror',e=>errs.push('violin: '+e.message));
    await q.addInitScript({path:path.join(__dirname,'r5-sample.js')});await q.addInitScript(()=>{window.SilvioNativeBle=window.sample=SVR5Sample.create({});});
    await q.goto(p.url().split('#')[0]+'#device',{waitUntil:'networkidle'});const host=q.locator('#r5-host'),value=k=>host.locator(`[data-r5-value="${k}"]`).innerText(),stored=()=>q.evaluate(()=>window.sample.store.params.join());
    await host.locator('[data-r5="connect"]').waitFor({timeout:8000});ok(!/\d\s*%/.test(await host.innerText())&&!await host.locator('output').count(),'没连上就有数字');
    await host.locator('[data-r5="connect"]').click();await host.locator('[data-r5="disconnect"]').waitFor({timeout:8000});ok(/87%/.test(await host.innerText())&&await value('vol')==='70','读数不对');
    await host.locator('[data-r5-knob="vol"]').fill('40');await wait(200);ok(await stored()==='40,50,30,50','滑条没有写进琴里 '+await stored());
    await q.evaluate(()=>window.sample.knob({tone:66}));await wait(100);ok(await value('tone')==='66','旋钮没有传到页面');
    await host.locator('[data-r5="output"][data-code="2"]').click();await wait(150);ok(await host.locator('[data-r5-delay]').isVisible(),'蓝牙耳机没有提示延迟');
    await host.locator('[data-r5="apply"]').click();await host.getByText('琴已确认').waitFor({timeout:4000});const after=await stored();ok(/^\d+,66,\d+,50$/.test(after),'应用后 '+after);
    await q.evaluate(()=>window.sample.drop());await host.locator('[data-r5="again"]').waitFor({timeout:4000});ok(await host.locator('input:disabled').count()===4,'断开后还能改');
    await host.locator('[data-r5="again"]').click();await host.locator('[data-r5="disconnect"]').waitFor({timeout:8000});await host.locator('[data-r5="disconnect"]').click();await wait(200);ok(!await host.locator('output').count(),'主动断开后还有数字');
    const page=await ctx.newPage();await page.addInitScript({path:path.join(__dirname,'r5-sample.js')});await page.addInitScript(()=>{window.SilvioNativeBle=SVR5Sample.create({});});
    await page.goto(new URL('/r5-device.html',p.url()).href);await page.click('#connect');await page.locator('#run:enabled').click();await page.locator('#copy:enabled').waitFor({timeout:20000});const bench=[await page.locator('#results .ok').count(),await page.locator('#results .no').count()];ok(bench.join()==='19,0','联调页 '+bench);
    await page.close();await q.close();return {after,bench:'19/19'};
  });

  await step('社区：发布投稿并在“我的投稿”中出现',async()=>{
    await go('community');await click('[data-svc-action="new"]');await wait(600);
    await p.fill('[data-svc-field="title"]','一键预览验收');await p.fill('[data-svc-field="text"]','今天练了 D 弦长弓四拍，音色比昨天稳。');
    await p.check('[data-svc-field="rights"]').catch(()=>{});
    await click('[data-svc-action="submit"]');await wait(2500);const n=await notice();
    await click('[data-svc-action="tab"][data-tab="mine"]');await wait(1500);
    const mine=await p.evaluate(()=>document.querySelector('#main').textContent.includes('一键预览验收'));
    ok(mine,'我的投稿里没有 '+n);return {notice:n.slice(0,40)};
  });
  await step('社区：上传短视频并加入投稿',async()=>{
    const b64=await p.evaluate(async()=>{const c=document.createElement('canvas');c.width=320;c.height=240;const g=c.getContext('2d',{alpha:false});const st=c.captureStream(30);const ac=new AudioContext();const osc=ac.createOscillator();osc.frequency.value=293.66;const dst=ac.createMediaStreamDestination();osc.connect(dst);osc.start();st.addTrack(dst.stream.getAudioTracks()[0]);const rec=new MediaRecorder(st,{mimeType:'video/webm;codecs=vp8,opus'});const chunks=[];rec.ondataavailable=e=>e.data.size&&chunks.push(e.data);let f=0;const t=setInterval(()=>{g.fillStyle='hsl('+(f*9%360)+',55%,45%)';g.fillRect(0,0,320,240);g.fillStyle='#fff';g.font='36px sans-serif';g.fillText('D 弦 '+f,90,130);f++;},33);rec.start(250);await new Promise(r=>setTimeout(r,3000));rec.stop();await new Promise(r=>rec.onstop=r);clearInterval(t);osc.stop();ac.close();const ab=new Uint8Array(await new Blob(chunks).arrayBuffer());let s='';for(let i=0;i<ab.length;i+=32768)s+=String.fromCharCode(...ab.subarray(i,i+32768));return btoa(s);});
    const f=path.join(out,'clip.webm');fs.writeFileSync(f,Buffer.from(b64,'base64'));
    await click('[data-svc-action="new"]');await wait(600);
    await p.fill('[data-svc-field="title"]','空弦短视频');await p.fill('[data-svc-field="text"]','D 弦空弦，四拍一弓。');
    await p.locator('dialog[open] [data-svc-field="rights"]').check();
    const up=p.waitForResponse(r=>r.url().includes('/api/community/videos')&&r.request().method()==='POST',{timeout:20000});
    await p.setInputFiles('dialog[open] [data-svc-field="video"]',f);const ur=await up;ok(ur.status()<300,'视频上传 '+ur.status());await wait(1500);
    const marked=await p.evaluate(()=>{const label=document.querySelector('dialog[open] [data-svc-field="rights"]')?.closest('label');return {needed:!!label?.classList.contains('svc-check-needed'),hint:label?.querySelector('.svc-check-hint')?.textContent||'',list:document.querySelector('dialog[open] .svc-video-operations')?.textContent||'',attachButton:!!document.querySelector('dialog[open] [data-svc-action="attach-video"]')};});
    ok(marked.needed&&marked.hint&&!marked.attachButton&&/已加入草稿/.test(marked.list),'权属确认未标记或仍提供加入按钮 '+JSON.stringify(marked));
    await p.locator('dialog[open] [data-svc-field="rights"]').check();await click('dialog[open] [data-svc-action="submit"]');
    let st;for(let i=0;i<20;i++){await wait(800);st=await p.evaluate(async()=>{const r=await fetch('/api/community/state',{credentials:'same-origin'});const j=await r.json();return (j.mine||[]).map(x=>({title:x.title,status:x.status,attachments:(x.attachments||[]).map(a=>a.type||a.kind)}));});if(st.some(x=>x.title==='空弦短视频'))break;}
    const v=st.find(x=>x.title==='空弦短视频');ok(v&&v.attachments.length,'服务端投稿缺少视频 '+JSON.stringify(st));return {webmBytes:fs.statSync(f).size,rightsHint:marked.hint,...v};
  });
  await step('后台：管理员审核并发布投稿',async()=>{
    const a=await ctx.newPage();await a.goto(base+'admin',{waitUntil:'networkidle'});await wait(1500);
    const id=await a.evaluate(()=>document.querySelector('#admin-identity')?.textContent||'');
    await a.locator('[data-view="moderation"]').first().click();await wait(1500);
    const queue=await a.evaluate(()=>document.querySelector('main')?.textContent.includes('一键预览验收'));
    let approved=0;for(let i=0;i<8;i++){const btn=a.locator('[data-act="review"][data-decision="approve"]').first();if(!await btn.count())break;await btn.click();await wait(800);const conf=a.locator('dialog[open] button.primary, dialog[open] [data-act="confirm"], dialog[open] button[type="submit"]').first();if(await conf.count()){await conf.click();}await wait(1500);approved++;}
    await a.locator('[data-view="courses"]').first().click();await wait(1200);
    const courses=await a.evaluate(()=>document.querySelector('main')?.textContent.includes('先放松'));
    await a.close();
    ok(/管理权限已确认|confirmed/.test(id)&&queue,'后台 '+id.slice(0,40)+' queue='+queue);return {identity:'admin',queue,approved,courses};
  });
  await step('社区：审核通过后公开可见',async()=>{
    const r=await p.evaluate(async()=>{const x=await fetch('/api/community/public');const j=await x.json();return (j.posts||[]).map(p=>p.title);});
    await go('community');await click('[data-svc-action="refresh"]');await wait(1200);
    ok(r.includes('一键预览验收'),'公开列表 '+JSON.stringify(r));
    const v=await p.evaluate(async()=>{const j=await (await fetch('/api/community/public')).json();const post=(j.posts||[]).find(x=>x.title==='空弦短视频');const att=(post?.attachments||[]).find(a=>/video/.test(a.type||a.kind||a.mime||'')||a.url);if(!att)return {att:post?.attachments};const url=att.url||att.src;const x=await fetch(url,{headers:{Range:'bytes=0-15'}});const el=document.createElement('video');el.muted=true;el.src=url;const ready=await new Promise(r=>{el.onloadeddata=()=>r(true);el.onerror=()=>r(false);setTimeout(()=>r(false),8000);});return {url,status:x.status,type:x.headers.get('content-type'),decoded:ready,size:[el.videoWidth,el.videoHeight]};});
    ok((v.status===206||v.status===200)&&v.decoded,'公开视频不可播放 '+JSON.stringify(v));return {publicPosts:r,video:v};
  });

  await step('社区：点赞、收藏、评论和引用',async()=>{
    await click('[data-svc-action="tab"][data-tab="feed"]');await wait(1200);
    const like=p.locator('#main [data-svc-action="like"]').first();const before=await like.textContent();await like.click();await wait(1500);
    const after=await p.locator('#main [data-svc-action="like"]').first().textContent();
    await click('#main [data-svc-action="save"]');await wait(900);const kept=await p.locator('#main [data-svc-action="save"]').first().textContent();ok(kept.trim()==='已收藏','收藏后的按钮：'+kept);
    await click('#main [data-svc-action="thread"]');await wait(900);await click('#main [data-svc-action="comment"]');await wait(800);
    await p.fill('dialog[open] [data-svc-field="comment"]','长弓很稳，加油！');await click('dialog[open] [data-svc-action="send-comment"]');await wait(2000);
    const mine=await p.evaluate(async()=>(await (await fetch('/api/community/state',{credentials:'same-origin'})).json()).myComments?.length||0);
    await p.keyboard.press('Escape');
    await click('#main [data-svc-action="quote"]');await wait(600);await p.fill('dialog[open] [data-svc-field="comment"]','换一根弦再试。');await p.locator('dialog[open] [data-svc-field="rights"]').check();await click('dialog[open] [data-svc-action="send-comment"]');await wait(2000);
    const quoted=await p.evaluate(async()=>((await (await fetch('/api/community/state',{credentials:'same-origin'})).json()).mine||[]).find(x=>x.text==='换一根弦再试。'));ok(quoted?.quotePostId&&quoted.status==='pending','引用没有进入审核 '+JSON.stringify(quoted||null).slice(0,160));
    ok(before!==after&&mine>0,'点赞 '+before+'→'+after+' 评论 '+mine);return {like:before+'→'+after,comments:mine,quote:quoted.status};
  });
  await step('后台：九个管理页面',async()=>{
    const a=await ctx.newPage();const errors=[];a.on('pageerror',e=>errors.push(e.message));
    await a.goto(base+'admin',{waitUntil:'networkidle'});await wait(1000);const views={};
    for(const v of ['overview','courses','moderation','reports','users','settings','catalog','audit','plans']){await a.locator('[data-view="'+v+'"]').first().click();await wait(800);views[v]=(await a.evaluate(()=>document.querySelector('main')?.innerText.trim().split('\n')[0]||''));}
    await a.close();ok(!errors.length&&Object.values(views).every(Boolean),'后台 '+JSON.stringify({views,errors}));return views;
  });

  await step('设置：导出练习记录与 CSV',async()=>{
    await go('profile');const d1=await download('[data-action="export-data"]');const d2=await download('[data-action="export-csv"]');
    ok(d1.bytes>50&&d2.bytes>10,'导出为空');return {json:d1.file,csv:d2.file};
  });
  let pkg,exported;
  await step('设置：导出完整作品包（含录音录像）',async()=>{
    exported=await mediaCount();pkg=await download('[data-action="backup-export"]');ok(pkg.bytes>1000,'作品包太小 '+pkg.bytes);return {file:pkg.file,bytes:pkg.bytes,media:exported};
  });
  await step('设置：准备离线资源',async()=>{
    await click('[data-action="prepare-offline"]');let s='';for(let i=0;i<40;i++){await wait(500);s=await p.evaluate(()=>document.querySelector('#offline-status')?.textContent||'');if(/就绪|ready/i.test(s))break;}
    ok(/就绪/.test(s),'离线状态 '+s);return {status:s};
  });
  await step('离线：断网后重新打开仍可用',async()=>{
    await ctx.setOffline(true);await p.reload({waitUntil:'load'});await wait(2500);await go('tuner');
    const t=await p.textContent('#page-title');await ctx.setOffline(false);ok(/调音/.test(t),'断网打开失败 '+t);
    // 断网时无法确认账号，联网后应自动恢复，不用再登录一次。
    const label=()=>p.evaluate(()=>document.querySelector('.sv-account-nav').textContent);const offline=await label();
    await p.waitForFunction(()=>document.querySelector('.sv-account-nav').textContent==='已登录',null,{timeout:8000}).catch(()=>{});
    const online=await label();ok(online==='已登录','联网后账号没有恢复：'+online);return {title:t,offline,online};
  });
  await step('设置：切换语言与深色主题',async()=>{
    await go('profile');await p.selectOption('[data-pref="lang"]','en');await wait(1000);const t=await p.textContent('#page-title');
    await p.selectOption('[data-pref="theme"]',{index:1});await wait(600);
    const dark=await p.evaluate(()=>document.documentElement.dataset.theme||document.body.className);
    await p.selectOption('[data-pref="lang"]','zh');await p.selectOption('[data-pref="theme"]',{index:0});await wait(600);
    ok(/Settings/.test(t)&&/dark/.test(dark),'语言/主题 '+t+' '+dark);return {en:t,theme:dark};
  });
  await step('深色主题：一打开就是深色，谱线和教程按钮看得清',async()=>{
    // 另开一页，用同一份本机设置，主题存为深色。第一帧画面里界面还没生成，这时页面和浏览器顶栏就应该是深色。
    const q=await ctx.newPage();q.on('pageerror',e=>errs.push(e.message));
    await q.addInitScript(()=>{
      const prefs=JSON.parse(localStorage.getItem('sv12-prefs')||'{}');prefs.theme='dark';localStorage.setItem('sv12-prefs',JSON.stringify(prefs));
      const look=()=>{if(!document.body)return requestAnimationFrame(look);window.firstFrame={page:getComputedStyle(document.body).backgroundColor,bar:document.querySelector('meta[name="theme-color"]').content,ready:!!document.querySelector('#bottom-nav button')};};requestAnimationFrame(look);
    });
    try{
      await q.goto(base+'#learn',{waitUntil:'load'});await q.waitForSelector('#bottom-nav button',{state:'attached'});
      const first=await q.evaluate(()=>window.firstFrame);
      ok(first&&!first.ready&&first.page==='rgb(19, 23, 29)'&&first.bar==='#13171d','第一帧不是深色 '+JSON.stringify(first));
      await q.waitForSelector('[data-action="legacy-tutorial-restart"],[data-action="legacy-tutorial"]',{state:'attached'});
      const contrast=(selector,property)=>q.evaluate(([selector,property])=>{
        const parse=color=>color.match(/[\d.]+/g).map(Number),light=rgb=>{const [r,g,b]=rgb.slice(0,3).map(v=>v/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b;};
        const el=document.querySelector(selector);let box=property==='stroke'?el.closest('svg'):el;while(box&&(parse(getComputedStyle(box).backgroundColor)[3]??1)<1)box=box.parentElement;
        const [x,y]=[light(parse(getComputedStyle(el)[property])),light(parse(getComputedStyle(box).backgroundColor))].sort((a,b)=>b-a);return +((x+.05)/(y+.05)).toFixed(1);
      },[selector,property]);
      await q.evaluate(()=>document.querySelector('[data-action="legacy-tutorial-restart"],[data-action="legacy-tutorial"]').click());await q.waitForSelector('[data-svt-action="next"]');await wait(300);
      const next=await contrast('[data-svt-action="next"]','color');ok(next>=4.5,'教程按钮对比度 '+next);
      await q.keyboard.press('Escape');await q.evaluate(()=>{location.hash='practice';});
      // 前面的步骤最后停在“动作跟练”，五线谱在“曲库练习”里。
      await q.waitForSelector('[data-action="practice-source"][data-id="catalog"]',{state:'attached'});await q.evaluate(()=>document.querySelector('[data-action="practice-source"][data-id="catalog"]').click());await q.waitForSelector('.score-svg .staff-line',{state:'attached'});await wait(300);
      const staff=await contrast('.score-svg .staff-line','stroke');ok(staff>=3,'谱线对比度 '+staff);
      return {firstFrame:first.page,staff,tutorialButton:next};
    }finally{await q.evaluate(()=>{const prefs=JSON.parse(localStorage.getItem('sv12-prefs'));prefs.theme='light';localStorage.setItem('sv12-prefs',JSON.stringify(prefs));});await q.close();}
  });
  await step('设置：切换为原声小提琴',async()=>{
    await click('[data-action="instrument-settings"]');await wait(800);
    await p.locator('[data-action="choose-instrument"]').nth(1).click();await click('[data-action="commit-instrument"]');await wait(1200);
    await go('home');const mic=await p.locator('header [data-go="tuner"], header button[aria-label*="麦克风"], header .device-status').first().getAttribute('aria-label').catch(()=>null);
    return {header:mic};
  });
  await step('产品探索',async()=>{await go('shop');await click('[data-action="product-info"][data-id="air"]');await wait(600);const open=await p.evaluate(()=>document.querySelector('#modal')?.open);ok(open,'详情未打开');await p.keyboard.press('Escape');return {modal:open};});

  await step('作品包：在全新浏览器中恢复',async()=>{
    ok(pkg,'没有作品包');
    const c2=await b.newContext({viewport:{width:390,height:844},locale:'zh-CN',hasTouch:true,isMobile:true});const q=await c2.newPage();
    await q.goto(base,{waitUntil:'networkidle'});await wait(3800);await q.click('[data-action="commit-country"]');await wait(600);
    await q.locator('[data-action="choose-instrument"]').first().click();await q.click('[data-action="commit-instrument"]');await wait(800);
    const g=q.locator('[data-account-action="guest"]');if(await g.count())await g.click();await wait(600);
    await q.evaluate(()=>{location.hash='profile'});await wait(1200);
    const ch=q.waitForEvent('filechooser',{timeout:6000});await q.locator('[data-action="backup-import"]').first().click();(await ch).setFiles(pkg.path);await wait(2500);
    const confirm=q.locator('[data-action="backup-restore"]').first();if(await confirm.count()){await confirm.click();await wait(4000);}
    await q.waitForLoadState('load');await wait(1500);const m=await q.evaluate(async()=>{const s=window.SVMediaStore;for(const k of ['list','listMedia','all','getAll'])if(typeof s?.[k]==='function'){const r=await s[k]();return r.length;}return 'api:'+Object.keys(s||{}).join(',');});
    const n=await q.evaluate(()=>document.querySelector('#notice')?.textContent||''),log=await q.evaluate(()=>JSON.parse(localStorage.getItem('smartvio-practice-log-v1')||'{}').tunes?.length);await c2.close();
    ok(log===3,'难点本没有跟着恢复 '+log);ok(m===exported,'恢复后媒体数 '+m+'，导出时 '+exported+' '+n);return {exported,restored:m,practiceLog:log};
  });

  await step('账号：切回访客',async()=>{
    await go('profile');const label=(await p.textContent('#account-host [data-account-action="open"]')).trim();ok(label==='管理账号','登录后的按钮：'+label);
    await click('[data-account-action="open"]');await wait(800);await click('dialog[open] [data-account-action="guest"]');await wait(1200);
    await go('community');const signIn=await p.locator('[data-svc-action="sign-in"]').count();ok(signIn,'访客模式仍可发帖');return {guestReadOnly:true};
  });

  fs.writeFileSync(path.join(out,'acceptance.json'),JSON.stringify({base,at:new Date().toISOString(),passed:results.filter(r=>r.pass).length,total:results.length,results,pageErrors:errs},null,2));
  console.log(`\n${results.filter(r=>r.pass).length}/${results.length} passed; page errors: ${errs.length}`,errs.slice(0,5));
  await b.close();
  if(preview)preview.child.kill('SIGTERM');
  console.log('结果：'+path.join(out,'acceptance.json'));
  process.exitCode=results.every(r=>r.pass)&&!errs.length?0:1;
})();
