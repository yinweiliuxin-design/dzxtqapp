/* Object storage for community images and videos, with the same small interface the
   shared API uses (put / head / get with range / delete).
   - fileBucket: a local folder (single server, or a mounted disk).
   - s3Bucket: Aliyun OSS or Tencent COS through their S3-compatible API (AWS Signature V4). */
import fs from 'node:fs';
import path from 'node:path';
import { createHash, createHmac } from 'node:crypto';

const KEY=/^[a-zA-Z0-9/_\-.]+$/;
function checkKey(key){if(typeof key!=='string'||!KEY.test(key)||key.includes('..')||key.startsWith('/'))throw Error('Invalid object key');return key;}

export function fileBucket(dir){
  fs.mkdirSync(dir,{recursive:true});const base=path.resolve(dir);
  function objectPath(key){const file=path.resolve(base,checkKey(key));if(!file.startsWith(base+path.sep))throw Error('Invalid object key');return file;}
  function stat(file){try{const s=fs.statSync(file);return s.isFile()?s:null;}catch(error){if(error.code==='ENOENT')return null;throw error;}}
  return {
    kind:'file',
    async put(key,value){const file=objectPath(key),bytes=new Uint8Array(value instanceof ArrayBuffer?value:value.buffer?value.buffer.slice(value.byteOffset,value.byteOffset+value.byteLength):value);fs.mkdirSync(path.dirname(file),{recursive:true});const temp=file+'.part-'+process.pid;fs.writeFileSync(temp,bytes);fs.renameSync(temp,file);return {key,size:bytes.byteLength};},
    async head(key){const s=stat(objectPath(key));return s?{size:s.size}:null;},
    async get(key,options){
      const file=objectPath(key),s=stat(file);if(!s)return null;
      if(options?.range){
        const {offset,length}=options.range;if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(length)||length<1)throw Error('Invalid object range');
        const actual=Math.min(length,Math.max(0,s.size-offset)),body=Buffer.alloc(actual),fd=fs.openSync(file,'r');
        try{fs.readSync(fd,body,0,actual,offset);}finally{fs.closeSync(fd);}
        return {body,size:s.size,range:{offset,length:actual}};
      }
      return {body:fs.readFileSync(file),size:s.size};
    },
    async delete(key){const file=objectPath(key);try{fs.unlinkSync(file);}catch(error){if(error.code!=='ENOENT')throw error;}},
  };
}

const sha256=value=>createHash('sha256').update(value).digest('hex');
const hmac=(key,value)=>createHmac('sha256',key).update(value).digest();
const encodePath=value=>value.split('/').map(part=>encodeURIComponent(part).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase())).join('/');

// AWS Signature Version 4. `headers` must include host and x-amz-date; every header given is signed.
export function signV4({method,pathname,query='',headers,payloadHash,region,service,accessKeyId,secretAccessKey}){
  const amzDate=headers['x-amz-date'],date=amzDate.slice(0,8);
  const names=Object.keys(headers).map(n=>n.toLowerCase()).sort();
  const lower=Object.fromEntries(Object.entries(headers).map(([k,v])=>[k.toLowerCase(),String(v).trim().replace(/\s+/g,' ')]));
  const canonical=[method,pathname,query,names.map(n=>n+':'+lower[n]+'\n').join(''),names.join(';'),payloadHash].join('\n');
  const scope=`${date}/${region}/${service}/aws4_request`;
  const toSign=['AWS4-HMAC-SHA256',amzDate,scope,sha256(canonical)].join('\n');
  const key=hmac(hmac(hmac(hmac('AWS4'+secretAccessKey,date),region),service),'aws4_request');
  const signature=createHmac('sha256',key).update(toSign).digest('hex');
  return {canonical,toSign,authorization:`AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`};
}

export function s3Bucket(config,{fetch=globalThis.fetch,now=()=>Date.now()}={}){
  for(const key of ['endpoint','bucket','region','accessKeyId','secretAccessKey'])if(!config[key])throw Error('对象存储缺少配置：'+key);
  const endpoint=new URL(config.endpoint);if(endpoint.protocol!=='https:')throw Error('对象存储地址必须使用 https。');
  const host=config.pathStyle?endpoint.host:config.bucket+'.'+endpoint.host;
  const prefix=config.pathStyle?'/'+config.bucket:'';
  async function call(method,key,{body,headers={},expect=[200]}={}){
    const pathname=prefix+'/'+encodePath(checkKey(key)),payload=body?Buffer.from(body.buffer?body.buffer.slice(body.byteOffset,body.byteOffset+body.byteLength):body):Buffer.alloc(0);
    const payloadHash=sha256(payload),amzDate=new Date(now()).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
    const signed={host,'x-amz-content-sha256':payloadHash,'x-amz-date':amzDate,...headers};
    const {authorization}=signV4({method,pathname,headers:signed,payloadHash,region:config.region,service:'s3',accessKeyId:config.accessKeyId,secretAccessKey:config.secretAccessKey});
    const requestHeaders={...signed,Authorization:authorization};delete requestHeaders.host;
    const response=await fetch('https://'+host+pathname,{method,headers:requestHeaders,body:method==='PUT'?payload:undefined,signal:AbortSignal.timeout(method==='PUT'?60000:20000)});
    if(response.status===404&&method!=='PUT'){await response.body?.cancel?.();return null;}
    if(!expect.includes(response.status)){const text=await response.text().catch(()=>'');throw Error(`对象存储返回 ${response.status}：${text.slice(0,200)}`);}
    return response;
  }
  return {
    kind:'s3',
    async put(key,value,options={}){const bytes=new Uint8Array(value instanceof ArrayBuffer?value:value.buffer?value.buffer.slice(value.byteOffset,value.byteOffset+value.byteLength):value);await call('PUT',key,{body:bytes,headers:{'content-type':options.httpMetadata?.contentType||'application/octet-stream'}});return {key,size:bytes.byteLength};},
    async head(key){const response=await call('HEAD',key);if(!response)return null;return {size:Number(response.headers.get('content-length')||0)};},
    async get(key,options){
      const range=options?.range,response=await call('GET',key,range?{headers:{range:`bytes=${range.offset}-${range.offset+range.length-1}`},expect:[200,206]}:{});
      if(!response)return null;
      if(range){
        const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range')||'');
        if(response.status!==206||!match){await response.body?.cancel?.();return {body:null,size:0,range:null};}
        return {body:response.body,size:Number(match[3]),range:{offset:Number(match[1]),length:Number(match[2])-Number(match[1])+1}};
      }
      return {body:response.body,size:Number(response.headers.get('content-length')||0)};
    },
    async delete(key){await call('DELETE',key,{expect:[200,204]});},
  };
}
