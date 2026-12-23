/* WeChat mini program sign-in.
   The mini program's phone-number button (手机号快速验证) gives a one-time code. The server swaps it with
   WeChat for the phone number, then signs the account in the same way an SMS code does. wx.request and the
   mini program's web-view keep separate cookies, so the result is a one-time ticket: the web-view opens
   /auth/ticket?t=… and that request sets the session cookie (see auth.mjs). */

const API='https://api.weixin.qq.com';

export class WechatError extends Error{constructor(code,message,detail=''){super(message);this.code=code;this.detail=detail;}}

export function createWechat(config={},{fetch=globalThis.fetch,now=()=>Date.now()}={}){
  const appId=String(config.appId||''),appSecret=String(config.appSecret||'');
  const configured=Boolean(appId&&appSecret);
  let token=null;

  async function call(url,body){
    let response;
    try{response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});}
    catch(error){throw new WechatError('network','微信服务暂时连不上，请稍后再试。',error.message);}
    let data;try{data=await response.json();}catch{throw new WechatError('format','微信服务返回的内容无法识别。','HTTP '+response.status);}
    return data||{};
  }
  // stable_token: the same token is returned to every caller until it expires, so several servers can share an app.
  async function accessToken(force=false){
    if(!force&&token&&token.expiresAt>now())return token.value;
    const data=await call(API+'/cgi-bin/stable_token',{grant_type:'client_credential',appid:appId,secret:appSecret,force_refresh:false});
    if(!data.access_token)throw new WechatError('token','微信登录暂时不可用，请稍后再试。',`errcode ${data.errcode} ${data.errmsg||''}`.trim());
    const life=Math.max(60,Number(data.expires_in)||7200);
    token={value:data.access_token,expiresAt:now()+(life-300)*1000};
    return token.value;
  }
  async function phoneNumber(code){
    if(!configured)throw new WechatError('unconfigured','微信登录尚未开通。');
    let data;
    for(let attempt=0;attempt<2;attempt++){
      const access=await accessToken(attempt>0);
      data=await call(`${API}/wxa/business/getuserphonenumber?access_token=${encodeURIComponent(access)}`,{code});
      // 40001 / 42001 / 40014: the cached token was replaced or has expired; fetch a fresh one once.
      if([40001,42001,40014].includes(data.errcode)&&attempt===0){token=null;continue;}
      break;
    }
    if(data.errcode===40029||data.errcode===40163)throw new WechatError('code','微信授权已失效，请重新点击登录。',`errcode ${data.errcode}`);
    if(data.errcode!==0||!data.phone_info)throw new WechatError('failed','微信登录没有完成，请稍后再试。',`errcode ${data.errcode} ${data.errmsg||''}`.trim());
    const info=data.phone_info;
    if(info.watermark?.appid!==appId)throw new WechatError('failed','微信登录没有完成，请稍后再试。','watermark appid mismatch');
    return {phone:String(info.purePhoneNumber||''),countryCode:String(info.countryCode||'')};
  }
  return {configured,appId,phoneNumber,accessToken};
}
