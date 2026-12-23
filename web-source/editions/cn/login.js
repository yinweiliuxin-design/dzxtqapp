/* Phone sign-in: graphic captcha -> SMS code -> session, then the age declaration
   for new accounts, then back to the page the person came from. */
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const CHOICE_KEY='sv-account-choice-v1';
  function safeReturn(value){
    const path=String(value||'/');let decoded;try{decoded=decodeURIComponent(path);}catch{return '/';}
    return path.startsWith('/')&&!path.startsWith('//')&&!decoded.startsWith('//')&&!/[\\\u0000-\u001f\u007f]/.test(decoded)?path:'/';
  }
  const returnTo=safeReturn(new URLSearchParams(location.search).get('return_to')||'/#account');
  $('back').href=returnTo;
  let captchaId='',cooldown=0,timer=0,busy=false;

  function status(el,text,error=false){el.textContent=text||'';el.classList.toggle('error',Boolean(error));}
  async function request(path,body){
    const init=body===undefined?{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}}:{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)};
    let response;try{response=await fetch(path,init);}catch{throw Object.assign(Error('网络连接失败，请检查网络后重试。'),{status:0});}
    const data=await response.json().catch(()=>null);
    if(!response.ok)throw Object.assign(Error(data?.error?.message||'操作没有完成，请重试。'),{status:response.status,code:data?.error?.code,retry:Number(response.headers.get('Retry-After'))||0});
    return data;
  }
  const phoneValue=()=>$('phone').value.replace(/[\s-]/g,'');
  const validPhone=value=>/^1[3-9]\d{9}$/.test(value);

  async function loadCaptcha(){
    $('captcha').value='';
    try{const data=await request('/api/auth/captcha');captchaId=data.id;$('captcha-image').src=data.image;}
    catch(error){captchaId='';status($('status'),error.message,true);}
  }
  function tick(){
    const button=$('send');
    if(cooldown<=0){clearInterval(timer);timer=0;button.disabled=false;button.textContent='重新获取';return;}
    button.disabled=true;button.textContent=cooldown+' 秒后重试';cooldown--;
  }
  function startCooldown(seconds){cooldown=seconds;clearInterval(timer);tick();timer=setInterval(tick,1000);}

  async function sendCode(){
    const phone=phoneValue(),captcha=$('captcha').value.trim();
    if(!validPhone(phone)){status($('status'),'请输入正确的 11 位手机号。',true);$('phone').focus();return;}
    if(captcha.length<5){status($('status'),'请输入图形验证码中的 5 个字符。',true);$('captcha').focus();return;}
    if(!$('agree').checked){status($('status'),'请先阅读并勾选同意用户协议、隐私政策和儿童个人信息保护规则。',true);$('agree').focus();return;}
    $('send').disabled=true;
    try{
      const data=await request('/api/auth/sms',{phone,captchaId,captcha,agree:true});
      status($('status'),`验证码已发送到 ${phone.slice(0,3)}****${phone.slice(-4)}，${Math.round(data.expiresInSeconds/60)} 分钟内有效。`);
      startCooldown(data.cooldownSeconds||60);$('code').focus();
    }catch(error){
      status($('status'),error.message,true);
      if(error.retry)startCooldown(Math.min(error.retry,3600));else $('send').disabled=false;
    }finally{loadCaptcha();}
  }

  async function verify(event){
    event.preventDefault();if(busy)return;
    const phone=phoneValue(),code=$('code').value.trim();
    if(!validPhone(phone)){status($('status'),'请输入正确的 11 位手机号。',true);$('phone').focus();return;}
    if(!/^\d{6}$/.test(code)){status($('status'),'请输入 6 位短信验证码。',true);$('code').focus();return;}
    if(!$('agree').checked){status($('status'),'请先阅读并勾选同意用户协议、隐私政策和儿童个人信息保护规则。',true);$('agree').focus();return;}
    busy=true;$('submit').disabled=true;
    try{
      const data=await request('/api/auth/verify',{phone,code});
      try{localStorage.setItem(CHOICE_KEY,'account');}catch{}
      if(data.needsAge)showAge();else done();
    }catch(error){status($('status'),error.message,true);}
    finally{busy=false;$('submit').disabled=false;}
  }

  function showAge(){$('step-phone').hidden=true;$('step-age').hidden=false;document.title='确认年龄段 · '+document.title.split(' · ').pop();$('title-age').setAttribute('tabindex','-1');$('title-age').focus();}
  function selectedAge(){return document.querySelector('input[name=age]:checked')?.value||'';}
  document.querySelectorAll('input[name=age]').forEach(input=>input.addEventListener('change',()=>{$('child-note').hidden=selectedAge()!=='child';status($('age-status'),'');}));
  async function declareAge(event){
    event.preventDefault();if(busy)return;
    const ageGroup=selectedAge();
    if(!ageGroup){status($('age-status'),'请选择你的年龄段。',true);return;}
    if(ageGroup==='child'&&!$('guardian').checked){status($('age-status'),'未满 14 周岁需要监护人同意后才能继续。',true);$('guardian').focus();return;}
    busy=true;$('age-submit').disabled=true;
    try{await request('/api/auth/age',{ageGroup});done();}
    catch(error){if(error.code==='AGE_ALREADY_SET')done();else status($('age-status'),error.message,true);}
    finally{busy=false;$('age-submit').disabled=false;}
  }
  function done(){location.replace(returnTo);}

  $('captcha-refresh').addEventListener('click',loadCaptcha);
  $('send').addEventListener('click',sendCode);
  $('phone-form').addEventListener('submit',verify);
  $('age-form').addEventListener('submit',declareAge);

  (async()=>{
    try{
      const [config,session]=await Promise.all([request('/api/auth/config'),request('/api/auth/session')]);
      if(session.authenticated){if(!session.account?.ageGroup)return showAge();return done();}
      if(!config.providers?.some(p=>p.id==='phone'&&p.available)){status($('status'),'短信登录暂未开通，请稍后再试。',true);$('send').disabled=true;$('submit').disabled=true;return;}
      loadCaptcha();
    }catch(error){status($('status'),error.message,true);}
  })();
})();
