/* Mainland China edition runtime. Only builds made by scripts/build-edition.cjs load this file;
   the global build never does. It owns the privacy consent, the purpose notes shown before the
   browser asks for the microphone or camera, and the "about" panel with legal pages and filings. */
'use strict';
(() => {
  const config=window.SVEditionConfig;
  if(!config||typeof config!=='object'||window.SVEdition)return;
  const CONSENT_KEY='sv-edition-consent',NOTES_KEY='sv-edition-permission-notes';
  const read=key=>{try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}};
  const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}};
  const E=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const legalHref=id=>{const page=(config.legal||[]).find(item=>item.id===id);return page?page.file:'#';};
  const legalLink=id=>{const page=(config.legal||[]).find(item=>item.id===id);return page?`<a href="${E(page.file)}">《${E(page.title)}》</a>`:'';};

  /* Dialogs: queued so only one shows at a time; modal, everything else inert while open. */
  let open=null,queue=Promise.resolve();
  function dialog(options){const run=queue.then(()=>show(options));queue=run.catch(()=>{});return run;}
  function show({id,title,body,buttons,dismiss}){
    return new Promise(resolve=>{
      const layer=document.createElement('div');
      layer.className='sve-layer';layer.id=id;layer.setAttribute('role','dialog');layer.setAttribute('aria-modal','true');layer.setAttribute('aria-labelledby',id+'-title');
      layer.innerHTML=`<section class="sve-card"><h2 id="${id}-title">${E(title)}</h2><div class="sve-body">${body}</div><div class="sve-actions">${buttons.map((b,i)=>`<button type="button" class="sve-button ${b.primary?'primary':'secondary'}${b.danger?' danger':''}" data-sve-choice="${i}">${E(b.label)}</button>`).join('')}</div></section>`;
      const others=[...document.body.children].filter(el=>el!==layer),previous=others.map(el=>el.inert);
      const returnFocus=document.activeElement;
      function close(value){
        if(open!==handle)return;open=null;
        layer.remove();document.removeEventListener('keydown',onKey,true);
        others.forEach((el,i)=>{if(el.isConnected)el.inert=previous[i];});
        if(returnFocus&&returnFocus.isConnected&&typeof returnFocus.focus==='function')returnFocus.focus({preventScroll:true});
        resolve(value);
      }
      function onKey(event){
        if(event.key==='Escape'&&dismiss!==undefined){event.preventDefault();close(dismiss);return;}
        if(event.key!=='Tab')return;
        const focusables=[...layer.querySelectorAll('a[href],button')].filter(el=>el.getClientRects().length>0);if(!focusables.length)return;
        const first=focusables[0],last=focusables.at(-1);
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
        else if(!layer.contains(document.activeElement)){event.preventDefault();first.focus();}
      }
      layer.addEventListener('click',event=>{const button=event.target.closest('[data-sve-choice]');if(button)close(buttons[Number(button.dataset.sveChoice)].value);});
      const handle={close};open=handle;
      document.body.append(layer);others.forEach(el=>{el.inert=true;});
      document.addEventListener('keydown',onKey,true);
      layer.querySelector('.sve-button.primary,.sve-button')?.focus({preventScroll:true});
    });
  }

  /* Privacy consent (PIPL): asked once per policy version before the app starts any network work. */
  function consentState(){const value=read(CONSENT_KEY);return value&&value.version===config.consent.version&&['accepted','declined'].includes(value.decision)?value.decision:null;}
  function record(decision,source='page'){write(CONSENT_KEY,{version:config.consent.version,decision,at:new Date().toISOString(),source});window.dispatchEvent(new CustomEvent('sv-edition-consent',{detail:{decision}}));return decision;}

  /* App shells ask before the page loads, so the page must not ask again.
     - Android and iPhone apps put their answer in the user agent: "SilvioShell/cn-android/0.29.9 SilvioConsent/<version>/<accepted|declined>".
       A page cannot change its own user agent, so only the app can send it.
     - The WeChat mini program's sign-in page sends people back with ?sv_consent=<version>; that is honoured only inside its web-view.
     Either is used once, and only while this browser has no answer of its own for the current version. */
  const agent=String(navigator.userAgent||'');
  const app=/\bSilvioShell\/([a-z]+)-(android|ios)\/[0-9.]+/.exec(agent);
  const shell=app&&app[1]===config.id?app[2]:/\bminiProgram\b/i.test(agent)?'wechat':'';
  function shellDecision(){
    if(shell==='android'||shell==='ios'){
      const answer=/\bSilvioConsent\/([0-9A-Za-z.-]{1,32})\/(accepted|declined)\b/.exec(agent);
      return answer&&answer[1]===config.consent.version?{decision:answer[2],source:shell}:null;
    }
    let handed=null;
    try{
      const url=new URL(location.href),value=url.searchParams.get('sv_consent');
      if(value!==null){
        url.searchParams.delete('sv_consent');history.replaceState(history.state,'',url.pathname+url.search+url.hash);
        if(shell==='wechat'&&value===config.consent.version)handed={decision:'accepted',source:'wechat'};
      }
    }catch{}
    return handed;
  }
  {const handed=shellDecision();if(handed&&!consentState())record(handed.decision,handed.source);}
  const consentBody=()=>`<p>欢迎使用 ${E(config.name)}。使用前请阅读${legalLink('terms')}和${legalLink('privacy')}，未满 14 周岁的用户还请和监护人一起阅读${legalLink('children')}。</p>
<ul>${(config.consent.points||[]).map(point=>`<li>${E(point)}</li>`).join('')}</ul>
<p>你可以随时在“设置 → 关于与协议”中查看这些文件或撤回同意。</p>`;
  async function askConsent(){
    const first=await dialog({id:'sve-consent',title:'个人信息保护提示',body:consentBody(),buttons:[{label:'同意',value:'accepted',primary:true},{label:'不同意',value:'declined'}]});
    if(first==='accepted')return record('accepted');
    const second=await dialog({id:'sve-consent-basic',title:'不同意也可以使用基本功能',body:`<p>你仍然可以使用调音、练习、曲库、学习和录音等本机功能，这些功能不需要上传个人信息。</p><p>登录、云同步和社区需要你同意${legalLink('privacy')}后才能使用。之后可以在“设置 → 使用模式”中重新选择。</p>`,buttons:[{label:'同意并使用全部功能',value:'accepted',primary:true},{label:'仅使用基本功能',value:'declined'}]});
    return record(second==='accepted'?'accepted':'declined');
  }
  const consent=Object.freeze({
    state:consentState,
    /* Resolves once a decision exists; shows the dialog only when none is stored for this version. */
    async ready(){return consentState()||askConsent();},
    /* Asked again when someone in basic mode turns on a feature that needs the policy. */
    async request(){if(consentState()==='accepted')return true;return (await askConsent())==='accepted';},
    async withdraw(){
      const choice=await dialog({id:'sve-withdraw',title:'撤回隐私授权',body:'<p>撤回后将切换到基本功能模式：登录、云同步和社区会停止使用，本机的练习和录音不受影响。已经上传的内容可以在登录后删除，或注销账号后一并删除。</p>',buttons:[{label:'撤回授权',value:true,primary:true},{label:'取消',value:false}],dismiss:false});
      if(choice){record('declined');signOutQuietly();}
      return Boolean(choice);
    }
  });

  /* Purpose notes before the browser's own microphone / camera prompt. */
  const notes={
    microphone:{title:'使用麦克风',body:'<p>麦克风用于调音、跟练和“慢慢认”时听音，还有录音。声音只在本机处理，不会上传；只有你主动把录音发布到社区时才会上传。</p><p>跟练时最近一遍的声音会临时留着，供你回听对比、看拍子准不准，不保存。</p><p>接下来系统会询问是否允许使用麦克风。</p>'},
    camera:{title:'使用摄像头',body:'<p>摄像头用于录制演奏视频，以及学习时对照持琴和运弓姿势。画面只在本机处理，不会上传；只有你主动把视频发布到社区时才会上传。</p><p>接下来系统会询问是否允许使用摄像头。</p>'}
  };
  async function explain(kind){
    const seen=read(NOTES_KEY)||{};if(seen[kind])return true;
    const note=notes[kind];
    const ok=await dialog({id:'sve-permission-'+kind,title:note.title,body:note.body,buttons:[{label:'继续',value:true,primary:true},{label:'暂不使用',value:false}],dismiss:false});
    if(ok)write(NOTES_KEY,{...seen,[kind]:true});
    return Boolean(ok);
  }
  const media=navigator.mediaDevices;
  if(media&&typeof media.getUserMedia==='function'){
    const original=media.getUserMedia.bind(media);
    media.getUserMedia=async function(constraints){
      const kinds=[];if(constraints?.audio)kinds.push('microphone');if(constraints?.video)kinds.push('camera');
      for(const kind of kinds)if(!(await explain(kind)))throw new DOMException('已取消：需要先允许使用'+(kind==='camera'?'摄像头':'麦克风')+'。','NotAllowedError');
      return original(constraints);
    };
  }

  /* Settings panel: legal pages, filings, contact, consent withdrawal. */
  const filingRows=()=>{
    const f=config.filings||{},rows=[];
    rows.push(['ICP 备案号',f.icp?`<a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener">${E(f.icp)}</a>`:'待填写']);
    rows.push(['APP 备案号',f.app?E(f.app):'待填写']);
    if(f.miniProgram)rows.push(['小程序备案号',E(f.miniProgram)]);
    rows.push(['公安备案号',f.psb?(f.psbCode?`<a href="https://beian.mps.gov.cn/#/query/webSearch?code=${encodeURIComponent(f.psbCode)}" target="_blank" rel="noopener">${E(f.psb)}</a>`:E(f.psb)):'待填写']);
    return rows;
  };
  function aboutPanel(options={}){
    const operator=config.operator||{};
    return accountPanel(options.appMode)+`<section class="panel sve-about" aria-labelledby="sve-about-title"><div class="panel-header"><h3 id="sve-about-title">关于与协议</h3></div><div class="sve-legal-links">${(config.legal||[]).map(page=>`<a class="button secondary small" href="${E(page.file)}">${E(page.title)}</a>`).join('')}</div><dl class="sve-filings">${filingRows().map(([k,v])=>`<div><dt>${E(k)}</dt><dd>${v}</dd></div>`).join('')}</dl><p class="help-text">运营者：${E(operator.name||'待填写')}${operator.email?' · 联系邮箱：'+E(operator.email):''}。个人信息相关的请求（查阅、复制、更正、删除、注销）可以通过联系邮箱提出，我们会在 15 个工作日内答复。</p><div class="button-row">${consentState()==='accepted'?'<button type="button" class="button secondary small" data-sve-action="withdraw">撤回隐私授权</button>':'<button type="button" class="button secondary small" data-sve-action="consent">查看并同意隐私政策</button>'}</div></section>`;
  }
  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-sve-action]');if(!button)return;
    const action=button.dataset.sveAction;
    if(action==='withdraw')await consent.withdraw();
    else if(action==='consent')await consent.request();
    else if(action.startsWith('account-'))await accountAction(action,button);
  });

  /* Account and data: phone account on the mainland server (sign-out, export, deletion). */
  const AGE_LABELS={adult:'已满 18 周岁',teen:'14 至 17 周岁',child:'未满 14 周岁'};
  const CHOICE_KEY='sv-account-choice-v1';
  let account={status:'idle',data:null,message:''},accountLoad=null;
  const here=()=>encodeURIComponent(location.pathname+location.search+(location.hash||'#profile'));
  const day=value=>{const d=new Date(value);return Number.isNaN(d.getTime())?'':d.toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric'});};
  function accountBody(appMode){
    if(consentState()!=='accepted'||appMode==='offline')return '<p class="help-text">当前是基本功能模式：不登录，也不连接云服务。</p>';
    if(account.status==='idle'||account.status==='loading')return '<p class="help-text" role="status">正在确认登录状态…</p>';
    if(account.status==='error')return '<p class="help-text" role="status">暂时无法连接账号服务。</p><div class="button-row"><button type="button" class="button secondary small" data-sve-action="account-refresh">重试</button></div>';
    const s=account.data,message=account.message?`<p class="help-text sve-account-message" role="status">${E(account.message)}</p>`:'';
    if(!s?.authenticated)return `<p class="help-text">未登录。登录后可以在社区发帖、评论，并在多台设备之间同步预设和课程进度。</p>${message}<div class="button-row"><a class="button primary small" href="/login.html?return_to=${here()}">手机号登录 / 注册</a></div>`;
    const a=s.account||{},d=a.deletion;
    const rows=[['手机号',E(s.user.displayName)],['年龄段',a.ageGroup?E(AGE_LABELS[a.ageGroup]||a.ageGroup):`未确认 · <a href="/login.html?return_to=${here()}">去确认</a>`]];
    const note=d?`<p class="sve-account-warning" role="status">账号将在 ${E(day(d.purgeAfter))} 注销。到期前可以撤销；到期后账号、社区内容、预设和课程进度会被永久删除。</p>`:a.ageGroup==='child'?'<p class="help-text">未满 14 周岁的用户在社区可以浏览、收藏、举报和屏蔽，不能发帖、评论、点赞和关注。</p>':'';
    const blocks=Array.isArray(account.blocks)?`<div class="sve-blocks"><h4>已屏蔽的用户</h4>${account.blocks.length?`<ul>${account.blocks.map(b=>`<li><span>${E(b.name)}</span><small>${E(day(b.createdAt))}</small><button type="button" class="button secondary small" data-sve-action="account-unblock" data-key="${E(b.authorKey)}">解除屏蔽</button></li>`).join('')}</ul>`:'<p class="help-text">没有屏蔽任何人。在社区帖子或评论的“更多”里可以点“屏蔽”。</p>'}</div>`:'';
    const admin=a.isAdmin?'<div class="button-row sve-admin-links"><a class="button secondary small" href="/admin">社区审核</a><a class="button secondary small" href="/admin-cn.html">合规管理</a></div>':'';
    return `<dl class="sve-filings">${rows.map(([k,v])=>`<div><dt>${E(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>${note}${message}${blocks}${admin}<div class="button-row"><button type="button" class="button secondary small" data-sve-action="account-export">导出我的数据</button><button type="button" class="button secondary small" data-sve-action="account-logout">退出登录</button>${d?'<button type="button" class="button primary small" data-sve-action="account-cancel-deletion">撤销注销</button>':'<button type="button" class="button secondary small sve-danger" data-sve-action="account-delete">注销账号</button>'}</div>`;
  }
  function accountPanel(appMode){
    if(account.status==='idle'&&consentState()==='accepted'&&appMode!=='offline')loadAccount();
    return `<section class="panel sve-account" data-sve-account data-sve-mode="${E(appMode||'')}" aria-labelledby="sve-account-title"><div class="panel-header"><h3 id="sve-account-title" tabindex="-1">账号与数据</h3></div><div data-sve-account-body>${accountBody(appMode)}</div></section>`;
  }
  // "管理账号" on the account card at the top of the settings page leads here.
  function manageAccount(){
    const title=document.querySelector('#sve-account-title');if(!title)return false;
    if(account.status==='error')loadAccount(); // the page was opened without a network
    title.closest('.sve-account').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});title.focus({preventScroll:true});return true;
  }
  function paintAccount(){document.querySelectorAll('[data-sve-account]').forEach(el=>{const body=el.querySelector('[data-sve-account-body]');if(body)body.innerHTML=accountBody(el.dataset.sveMode);});}
  function loadAccount(){
    if(accountLoad)return accountLoad;
    account={...account,status:'loading'};
    accountLoad=(async()=>{
      try{
        const r=await fetch('/api/auth/session',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(!r.ok)throw Error(String(r.status));
        const data=await r.json();let blocks=null;
        if(data.authenticated)try{const b=await fetch('/api/community/social?view=blocks',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(b.ok)blocks=(await b.json()).blocks;}catch{}
        account={status:'ready',data,blocks,message:''};
      }
      catch{account={status:'error',data:null,message:''};}
      finally{accountLoad=null;paintAccount();}
    })();
    return accountLoad;
  }
  async function post(path,body){
    const r=await fetch(path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body||{})});
    const data=await r.json().catch(()=>null);if(!r.ok)throw Error(data?.error?.message||'操作没有完成，请重试。');return data;
  }
  function signOutQuietly(){try{localStorage.setItem(CHOICE_KEY,'guest');}catch{}fetch('/api/auth/logout',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'}).catch(()=>{});account={status:'idle',data:null,message:''};}
  async function accountAction(action,button){
    if(button.disabled)return;button.disabled=true;
    try{
      if(action==='account-refresh'){account={status:'idle',data:null,message:''};await loadAccount();return;}
      if(action==='account-logout'){await post('/api/auth/logout');try{localStorage.setItem(CHOICE_KEY,'guest');}catch{}location.reload();return;}
      if(action==='account-export'){
        const r=await fetch('/api/auth/export',{credentials:'same-origin',cache:'no-store'});
        if(!r.ok){const data=await r.json().catch(()=>null);throw Error(data?.error?.message||'导出没有完成，请重试。');}
        const name=/filename="([^"]+)"/.exec(r.headers.get('Content-Disposition')||'')?.[1]||'silvio-data.json';
        const url=URL.createObjectURL(await r.blob()),link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
        account={...account,message:'已导出 '+name+'，文件在浏览器的下载目录里。'};paintAccount();return;
      }
      if(action==='account-delete'){
        const ok=await dialog({id:'sve-delete-account',title:'注销账号',body:`<p>提交后进入 15 天冷静期。冷静期内账号不能发帖、评论或同步，可以随时撤销。</p><p>冷静期结束后，账号、手机号、社区发帖和评论、上传的图片和视频、云端预设和课程进度会被永久删除，无法恢复。本机的练习和录音不受影响。</p><p>注销前可以先“导出我的数据”。</p>`,buttons:[{label:'确认注销',value:true,primary:true,danger:true},{label:'取消',value:false}],dismiss:false});
        if(!ok)return;
        account={...account,status:'ready',data:await post('/api/auth/deletion',{action:'request'}),message:'已提交注销申请。'};paintAccount();return;
      }
      if(action==='account-unblock'){const key=button.dataset.key;await post('/api/community/social',{type:'block-set',authorKey:key,blocked:false});account={...account,blocks:account.blocks.filter(b=>b.authorKey!==key),message:'已解除屏蔽。刷新社区后可以再看到对方的内容。'};paintAccount();return;}
      if(action==='account-cancel-deletion'){account={...account,status:'ready',data:await post('/api/auth/deletion',{action:'cancel'}),message:'已撤销注销，账号恢复正常。'};paintAccount();return;}
    }catch(error){account={...account,message:error.message||'操作没有完成，请重试。'};paintAccount();}
    finally{button.disabled=false;}
  }
  const accountCopy=Object.freeze({
    intro:'调音、练习、曲库、伴奏和录音都不用登录。只有在社区发帖、评论，或同步预设和课程进度时才需要登录。',
    signedLead:'社区发布和云同步使用你的手机号账号。',
    siteAccount:'手机号登录 / 注册',
    useVerified:'使用已登录的手机号账号',
    hosted:'用手机号和短信验证码登录，新号码验证后自动注册。',
    benefit:'不登录也能浏览社区；发帖、评论时再登录。',
    failed:'暂时无法确认登录状态，请重试，或先不登录继续使用。',
    verified:'当前已登录的账号',
    unknown:'尚未确认登录状态',
    notSignedIn:'尚未登录',
    local:'登录或退出不会删除本机的练习和录音，也不会自动上传它们。',
    siteName:'手机号账号',
    verifiedUnavailable:'登录状态已变化，请重新登录。',
  });

  /* Footer filing line on the web home page (required for websites hosted in mainland China). */
  function footerFiling(){
    const footer=document.querySelector('.app-footer');if(!footer||footer.querySelector('.sve-icp'))return;
    const f=config.filings||{};if(!f.icp)return;
    const link=document.createElement('a');link.className='sve-icp';link.href='https://beian.miit.gov.cn/';link.target='_blank';link.rel='noopener';link.textContent=f.icp;footer.append(link);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',footerFiling,{once:true});else footerFiling();

  window.SVEdition=Object.freeze({
    id:config.id,label:config.label,name:config.name,
    locale:Object.freeze({...config.locale}),
    library:config.library,
    features:Object.freeze({...config.features}),
    consent,aboutPanel,legalHref,accountCopy,manageAccount,
    /* '' in a browser; 'android', 'ios' or 'wechat' inside an app shell. */
    shell
  });
})();
