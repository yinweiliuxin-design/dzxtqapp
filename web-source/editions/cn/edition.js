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
      layer.innerHTML=`<section class="sve-card"><h2 id="${id}-title">${E(title)}</h2><div class="sve-body">${body}</div><div class="sve-actions">${buttons.map((b,i)=>`<button type="button" class="sve-button ${b.primary?'primary':'secondary'}" data-sve-choice="${i}">${E(b.label)}</button>`).join('')}</div></section>`;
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
  function record(decision){write(CONSENT_KEY,{version:config.consent.version,decision,at:new Date().toISOString()});window.dispatchEvent(new CustomEvent('sv-edition-consent',{detail:{decision}}));return decision;}
  const consentBody=()=>`<p>欢迎使用 ${E(config.name)}。使用前请阅读${legalLink('terms')}和${legalLink('privacy')}，未满 14 周岁的用户还请和监护人一起阅读${legalLink('children')}。</p>
<ul>
<li>调音、练习和录音都在本机处理，声音和画面不会上传；只有你主动发布到社区时才会上传。</li>
<li>登录需要手机号，用于验证身份，这也是发布内容的实名要求。</li>
<li>使用社区和云同步时，我们会保存你发布的内容、同步的设置和必要的安全日志，日志保存 6 个月。</li>
<li>麦克风和摄像头只在你使用相关功能时才申请。</li>
</ul>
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
      if(choice)record('declined');
      return Boolean(choice);
    }
  });

  /* Purpose notes before the browser's own microphone / camera prompt. */
  const notes={
    microphone:{title:'使用麦克风',body:'<p>麦克风用于调音、跟练时听音和录音。声音只在本机处理，不会上传；只有你主动把录音发布到社区时才会上传。</p><p>接下来系统会询问是否允许使用麦克风。</p>'},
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
  function aboutPanel(){
    const operator=config.operator||{};
    return `<section class="panel sve-about" aria-labelledby="sve-about-title"><div class="panel-header"><h3 id="sve-about-title">关于与协议</h3></div><div class="sve-legal-links">${(config.legal||[]).map(page=>`<a class="button secondary small" href="${E(page.file)}">${E(page.title)}</a>`).join('')}</div><dl class="sve-filings">${filingRows().map(([k,v])=>`<div><dt>${E(k)}</dt><dd>${v}</dd></div>`).join('')}</dl><p class="help-text">运营者：${E(operator.name||'待填写')}${operator.email?' · 联系邮箱：'+E(operator.email):''}。个人信息相关的请求（查阅、复制、更正、删除、注销）可以通过联系邮箱提出，我们会在 15 个工作日内答复。</p><div class="button-row">${consentState()==='accepted'?'<button type="button" class="button secondary small" data-sve-action="withdraw">撤回隐私授权</button>':'<button type="button" class="button secondary small" data-sve-action="consent">查看并同意隐私政策</button>'}</div></section>`;
  }
  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-sve-action]');if(!button)return;
    if(button.dataset.sveAction==='withdraw')await consent.withdraw();
    else if(button.dataset.sveAction==='consent')await consent.request();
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
    consent,aboutPanel,legalHref
  });
})();
