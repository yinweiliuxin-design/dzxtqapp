/* SMS providers for login codes. Aliyun (Dysms) and Tencent Cloud SMS are called over HTTPS
   with their published request-signing schemes; no vendor SDK is needed.
   "console" prints codes for local development only; "mock" keeps them in memory for tests. */
import { createHmac, createHash, randomUUID } from 'node:crypto';

export class SmsError extends Error{constructor(message,detail=''){super(message);this.detail=detail;}}

// RFC 3986 encoding, as required by Aliyun's RPC signature.
export function percentEncode(value){return encodeURIComponent(String(value)).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());}

export function aliyunSignature(params,secret,method='GET'){
  const query=Object.keys(params).sort().map(key=>percentEncode(key)+'='+percentEncode(params[key])).join('&');
  const toSign=method+'&'+percentEncode('/')+'&'+percentEncode(query);
  return {query,toSign,signature:createHmac('sha1',secret+'&').update(toSign).digest('base64')};
}

const sha256=value=>createHash('sha256').update(value).digest('hex');
const hmac=(key,value)=>createHmac('sha256',key).update(value).digest();

export function tencentAuthorization({secretId,secretKey,host,service,action,payload,timestamp,signAction=true}){
  const date=new Date(timestamp*1000).toISOString().slice(0,10);
  const contentType='application/json; charset=utf-8',signed=signAction?'content-type;host;x-tc-action':'content-type;host';
  const canonical=['POST','/','',`content-type:${contentType}\nhost:${host}\n`+(signAction?`x-tc-action:${action.toLowerCase()}\n`:''),signed,sha256(payload)].join('\n');
  const scope=`${date}/${service}/tc3_request`;
  const toSign=['TC3-HMAC-SHA256',String(timestamp),scope,sha256(canonical)].join('\n');
  const key=hmac(hmac(hmac('TC3'+secretKey,date),service),'tc3_request');
  const signature=createHmac('sha256',key).update(toSign).digest('hex');
  return {canonical,toSign,authorization:`TC3-HMAC-SHA256 Credential=${secretId}/${scope}, SignedHeaders=${signed}, Signature=${signature}`};
}

function required(config,keys){const missing=keys.filter(key=>!config[key]);if(missing.length)throw Error('短信服务缺少配置：'+missing.join(', '));}

export function createSms(config,{fetch=globalThis.fetch,now=()=>Date.now(),log=()=>{}}={}){
  const provider=config.provider||'';
  if(provider==='mock'){
    const outbox=[];
    return {provider,configured:true,outbox,async send(phone,code){outbox.push({phone,code,at:now()});}};
  }
  if(provider==='console'){
    if(!config.allowConsole)throw Error('console 短信只用于本机开发。');
    return {provider,configured:true,async send(phone,code){log(`[短信开发模式] ${phone.slice(0,3)}****${phone.slice(-4)} 验证码 ${code}`);}};
  }
  if(provider==='aliyun'){
    required(config,['accessKeyId','accessKeySecret','signName','templateCode']);
    const endpoint=config.endpoint||'https://dysmsapi.aliyuncs.com/';
    return {provider,configured:true,async send(phone,code){
      const params={AccessKeyId:config.accessKeyId,Action:'SendSms',Format:'JSON',RegionId:config.region||'cn-hangzhou',SignatureMethod:'HMAC-SHA1',SignatureNonce:randomUUID(),SignatureVersion:'1.0',Timestamp:new Date(now()).toISOString().replace(/\.\d{3}Z$/,'Z'),Version:'2017-05-25',PhoneNumbers:phone,SignName:config.signName,TemplateCode:config.templateCode,TemplateParam:JSON.stringify({[config.templateParam||'code']:code})};
      const {query,signature}=aliyunSignature(params,config.accessKeySecret);
      let data;try{const response=await fetch(endpoint+'?Signature='+percentEncode(signature)+'&'+query,{method:'GET',signal:AbortSignal.timeout(8000)});data=await response.json();}
      catch(error){throw new SmsError('短信服务暂时无法连接。',String(error.message||error));}
      if(data?.Code!=='OK')throw new SmsError('短信发送失败。',String(data?.Code||'')+' '+String(data?.Message||''));
    }};
  }
  if(provider==='tencent'){
    required(config,['secretId','secretKey','sdkAppId','signName','templateId']);
    const host=config.host||'sms.tencentcloudapi.com';
    return {provider,configured:true,async send(phone,code){
      const timestamp=Math.floor(now()/1000);
      const params=[code];if(config.minutesParam)params.push('5');
      const payload=JSON.stringify({PhoneNumberSet:['+86'+phone],SmsSdkAppId:config.sdkAppId,SignName:config.signName,TemplateId:config.templateId,TemplateParamSet:params});
      const {authorization}=tencentAuthorization({secretId:config.secretId,secretKey:config.secretKey,host,service:'sms',action:'SendSms',payload,timestamp});
      let data;try{const response=await fetch('https://'+host+'/',{method:'POST',headers:{Authorization:authorization,'Content-Type':'application/json; charset=utf-8',Host:host,'X-TC-Action':'SendSms','X-TC-Version':'2021-01-11','X-TC-Timestamp':String(timestamp),'X-TC-Region':config.region||'ap-guangzhou'},body:payload,signal:AbortSignal.timeout(8000)});data=await response.json();}
      catch(error){throw new SmsError('短信服务暂时无法连接。',String(error.message||error));}
      const status=data?.Response?.SendStatusSet?.[0];
      if(data?.Response?.Error||status?.Code!=='Ok')throw new SmsError('短信发送失败。',String(data?.Response?.Error?.Code||status?.Code||'')+' '+String(data?.Response?.Error?.Message||status?.Message||''));
    }};
  }
  return {provider:'',configured:false,async send(){throw new SmsError('短信服务尚未配置。');}};
}
