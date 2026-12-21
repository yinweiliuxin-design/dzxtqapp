/* Content checks for the mainland edition, run before a post or comment goes to the human review queue.
   1. Keyword list kept by the operator: a plain text file, one word or phrase per line.
   2. Optional cloud content-safety service:
      - tencent: Tencent Cloud text moderation (TMS) and image moderation (IMS);
      - aliyun:  Alibaba Cloud content moderation 2.0, text only (its image check needs a public URL or OSS object).
   Results are advice for the reviewers. Content only becomes public after a person approves it. */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { aliyunSignature, percentEncode, tencentAuthorization } from './sms.mjs';

/* Matching ignores case, full-width forms, spaces, punctuation and symbols, so "加 微·信" matches "加微信". */
export function normaliseText(text){
  return String(text||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}\u200b-\u200f\u2060\ufeff]/gu,'');
}

export function createKeywordList(file,{now=()=>Date.now()}={}){
  let cache={mtimeMs:-1,words:[],loadedAt:null,error:''};
  function load(){
    if(!file)return cache;
    let stat;try{stat=fs.statSync(file);}catch{cache={mtimeMs:-1,words:[],loadedAt:null,error:'找不到关键词文件'};return cache;}
    if(stat.mtimeMs===cache.mtimeMs)return cache;
    const words=new Set();
    for(const line of fs.readFileSync(file,'utf8').split(/\r?\n/)){
      if(line.trim().startsWith('#'))continue;
      const word=normaliseText(line);if(word.length>=2)words.add(word);
    }
    cache={mtimeMs:stat.mtimeMs,words:[...words].sort((a,b)=>b.length-a.length),loadedAt:new Date(now()).toISOString(),error:''};
    return cache;
  }
  return {
    match(text){const clean=normaliseText(text);if(!clean)return [];return load().words.filter(word=>clean.includes(word)).slice(0,20);},
    info(){const c=load();return {file:file?path.basename(file):'',count:c.words.length,loadedAt:c.loadedAt,error:c.error};},
  };
}

const RANK={pass:0,unchecked:1,error:2,review:3,block:4};
export const worst=(...results)=>results.filter(Boolean).reduce((a,b)=>RANK[b.suggestion]>RANK[a.suggestion]?b:a,{suggestion:'pass',labels:[]});

/* Split text into pieces no larger than the given number of characters or UTF-8 bytes. */
export function chunks(text,{chars=Infinity,bytes=Infinity}={}){
  const out=[];let current='',size=0;
  for(const ch of String(text)){
    const n=Buffer.byteLength(ch);
    if(current&&(current.length+ch.length>chars||size+n>bytes)){out.push(current);current='';size=0;}
    current+=ch;size+=n;
  }
  if(current)out.push(current);
  return out;
}

function required(config,keys){const missing=keys.filter(key=>!config[key]);if(missing.length)throw Error('内容安全服务缺少配置：'+missing.join(', '));}

export function createSafety(config={},{fetch=globalThis.fetch,now=()=>Date.now(),log=()=>{}}={}){
  const provider=config.provider||'';
  const none={provider:'',configured:false,images:false,
    async text(){return {suggestion:'unchecked',labels:[]};},
    async image(){return {suggestion:'unchecked',labels:[]};}};
  if(!provider)return none;
  const failed=(kind,error)=>{log({kind:'safety-error',detail:`${provider} ${kind}: ${String(error?.message||error).slice(0,300)}`});return {suggestion:'error',labels:['service-error']};};

  if(provider==='tencent'){
    required(config,['secretId','secretKey']);
    const region=config.region||'ap-guangzhou';
    async function call(service,action,body){
      const host=`${service}.tencentcloudapi.com`,timestamp=Math.floor(now()/1000),payload=JSON.stringify(body);
      const {authorization}=tencentAuthorization({secretId:config.secretId,secretKey:config.secretKey,host,service,action,payload,timestamp});
      const response=await fetch('https://'+host+'/',{method:'POST',headers:{Authorization:authorization,'Content-Type':'application/json; charset=utf-8',Host:host,'X-TC-Action':action,'X-TC-Version':'2020-12-29','X-TC-Timestamp':String(timestamp),'X-TC-Region':region},body:payload,signal:AbortSignal.timeout(10000)});
      const data=await response.json();
      if(data?.Response?.Error)throw Error(`${data.Response.Error.Code} ${data.Response.Error.Message||''}`);
      const r=data?.Response||{},suggestion=String(r.Suggestion||'').toLowerCase();
      if(!['pass','review','block'].includes(suggestion))throw Error('无法识别的结果');
      return {suggestion,labels:[r.Label,r.SubLabel].filter(label=>label&&label!=='Normal')};
    }
    return {provider,configured:true,images:true,
      async text(content,dataId){
        try{
          // TMS accepts up to 15000 bytes of text per request.
          const results=[];for(const part of chunks(content,{bytes:14000}))results.push(await call('tms','TextModeration',{Content:Buffer.from(part).toString('base64'),DataId:dataId,...(config.bizType?{BizType:config.bizType}:{})}));
          return worst(...results);
        }catch(error){return failed('text',error);}
      },
      async image(bytes,dataId){
        try{return await call('ims','ImageModeration',{FileContent:Buffer.from(bytes).toString('base64'),DataId:dataId,...(config.bizType?{BizType:config.bizType}:{})});}
        catch(error){return failed('image',error);}
      }};
  }

  if(provider==='aliyun'){
    required(config,['accessKeyId','accessKeySecret']);
    const endpoint=config.endpoint||'https://green-cip.cn-shanghai.aliyuncs.com/',service=config.service||'comment_detection';
    async function call(content,dataId){
      const params={AccessKeyId:config.accessKeyId,Action:'TextModeration',Format:'JSON',RegionId:config.region||'cn-shanghai',SignatureMethod:'HMAC-SHA1',SignatureNonce:randomUUID(),SignatureVersion:'1.0',Timestamp:new Date(now()).toISOString().replace(/\.\d{3}Z$/,'Z'),Version:'2022-03-02',Service:service,ServiceParameters:JSON.stringify({content,dataId})};
      const {query,signature}=aliyunSignature(params,config.accessKeySecret,'POST');
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'Signature='+percentEncode(signature)+'&'+query,signal:AbortSignal.timeout(10000)});
      const data=await response.json();
      if(Number(data?.Code)!==200)throw Error(`${data?.Code} ${data?.Message||''}`);
      const labels=String(data?.Data?.labels||'').split(',').map(s=>s.trim()).filter(Boolean);
      return {suggestion:labels.length?'block':'pass',labels};
    }
    return {provider,configured:true,images:false,
      async text(content,dataId){
        try{
          // Text moderation 2.0 takes at most 600 characters per request.
          const results=[];for(const part of chunks(content,{chars:600}))results.push(await call(part,dataId));
          return worst(...results);
        }catch(error){return failed('text',error);}
      },
      async image(){return {suggestion:'unchecked',labels:['aliyun-image-not-connected']};}};
  }
  throw Error('SV_CN_SAFETY_PROVIDER 只能是 tencent 或 aliyun');
}
