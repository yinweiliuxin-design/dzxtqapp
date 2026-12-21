/* Reads the server settings from environment variables (see README.md in this folder). */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));

export function readEdition(staticDir){
  const file=path.join(staticDir,'edition-config.js');
  if(!fs.existsSync(file))throw Error('找不到 '+file+'：请先运行 node scripts/build-edition.cjs cn');
  const box={window:{}};vm.runInNewContext(fs.readFileSync(file,'utf8'),box,{timeout:1000});
  const edition=box.window.SVEditionConfig;if(!edition?.id)throw Error('edition-config.js 内容无效');
  return edition;
}

function int(value,fallback,min,max,name){
  if(value===undefined||value==='')return fallback;
  const n=Number(value);if(!Number.isInteger(n)||n<min||n>max)throw Error(`${name} 必须是 ${min}–${max} 之间的整数`);return n;
}

/* "name.txt:content" — the name and content WeChat gives for the business-domain check. */
function verifyFile(value){
  if(!value)return null;
  const i=value.indexOf(':'),name=value.slice(0,i),content=value.slice(i+1);
  if(i<1||!/^[A-Za-z0-9_-]{1,64}\.txt$/.test(name)||!/^[A-Za-z0-9_-]{1,128}$/.test(content))throw Error('SV_CN_WECHAT_VERIFY_FILE 格式应为 文件名.txt:文件内容');
  return {name,content};
}

export function loadConfig(env=process.env){
  const dev=env.SV_CN_DEV==='1';
  const staticDir=path.resolve(env.SV_CN_STATIC_DIR||path.join(here,'..','..','build','cn'));
  const dataDir=path.resolve(env.SV_CN_DATA_DIR||path.join(here,'data'));
  const port=int(env.SV_CN_PORT,8787,1,65535,'SV_CN_PORT');
  const publicOrigin=(env.SV_CN_PUBLIC_ORIGIN||(dev?`http://127.0.0.1:${port}`:'')).replace(/\/$/,'');
  let origin;try{origin=new URL(publicOrigin);}catch{throw Error('请设置 SV_CN_PUBLIC_ORIGIN，例如 https://app.example.cn');}
  if(origin.origin!==publicOrigin)throw Error('SV_CN_PUBLIC_ORIGIN 只填协议和域名，例如 https://app.example.cn');
  if(!dev&&origin.protocol!=='https:')throw Error('正式环境的 SV_CN_PUBLIC_ORIGIN 必须使用 https');
  const secret=env.SV_CN_SECRET||(dev?'development-only-secret-do-not-use-in-production':'');
  if(secret.length<32)throw Error('请设置至少 32 个字符的随机 SV_CN_SECRET（例如 openssl rand -base64 48）');
  const edition=readEdition(staticDir);
  const provider=env.SV_CN_SMS_PROVIDER||(dev?'console':'');
  if(provider&&!['aliyun','tencent','console'].includes(provider))throw Error('SV_CN_SMS_PROVIDER 只能是 aliyun、tencent 或 console');
  if(provider==='console'&&!dev)throw Error('console 短信只能在 SV_CN_DEV=1 时使用');
  const storage=env.SV_CN_STORAGE||'file';
  const safety=env.SV_CN_SAFETY_PROVIDER||'';
  if(safety&&!['tencent','aliyun'].includes(safety))throw Error('SV_CN_SAFETY_PROVIDER 只能是 tencent 或 aliyun');
  if(!['file','s3'].includes(storage))throw Error('SV_CN_STORAGE 只能是 file 或 s3');
  if(Boolean(env.SV_CN_WECHAT_APPID)!==Boolean(env.SV_CN_WECHAT_SECRET))throw Error('SV_CN_WECHAT_APPID 和 SV_CN_WECHAT_SECRET 需要同时设置');
  return {
    dev,staticDir,dataDir,port,host:env.SV_CN_HOST||'127.0.0.1',publicOrigin,secret,
    trustProxy:env.SV_CN_TRUST_PROXY==='1',
    appName:edition.name,consentVersion:edition.consent?.version||'',edition,
    adminPhones:(env.SV_CN_ADMIN_PHONES||'').split(',').map(s=>s.trim()).filter(Boolean),
    sessionDays:int(env.SV_CN_SESSION_DAYS,30,1,90,'SV_CN_SESSION_DAYS'),
    coolingDays:15,
    logRetentionDays:int(env.SV_CN_LOG_RETENTION_DAYS,183,180,3650,'SV_CN_LOG_RETENTION_DAYS'),
    smsDailyLimit:int(env.SV_CN_SMS_DAILY_LIMIT,2000,1,1000000,'SV_CN_SMS_DAILY_LIMIT'),
    sms:{
      provider,allowConsole:dev,
      accessKeyId:env.SV_CN_SMS_ACCESS_KEY_ID,accessKeySecret:env.SV_CN_SMS_ACCESS_KEY_SECRET,
      secretId:env.SV_CN_SMS_SECRET_ID,secretKey:env.SV_CN_SMS_SECRET_KEY,sdkAppId:env.SV_CN_SMS_SDK_APP_ID,
      signName:env.SV_CN_SMS_SIGN_NAME,templateCode:env.SV_CN_SMS_TEMPLATE_CODE,templateId:env.SV_CN_SMS_TEMPLATE_ID,
      templateParam:env.SV_CN_SMS_TEMPLATE_PARAM,minutesParam:env.SV_CN_SMS_MINUTES_PARAM==='1',region:env.SV_CN_SMS_REGION,
    },
    wechat:{appId:env.SV_CN_WECHAT_APPID||'',appSecret:env.SV_CN_WECHAT_SECRET||''},
    wechatDailyLimit:int(env.SV_CN_WECHAT_DAILY_LIMIT,5000,1,1000000,'SV_CN_WECHAT_DAILY_LIMIT'),
    // The business-domain check file from the mini program console (业务域名校验文件), served at the site root.
    wechatVerifyFile:verifyFile(env.SV_CN_WECHAT_VERIFY_FILE),
    keywordsFile:path.resolve(env.SV_CN_KEYWORDS_FILE||path.join(here,'keywords.txt')),
    safety:{
      provider:safety,
      secretId:env.SV_CN_SAFETY_SECRET_ID,secretKey:env.SV_CN_SAFETY_SECRET_KEY,
      accessKeyId:env.SV_CN_SAFETY_ACCESS_KEY_ID,accessKeySecret:env.SV_CN_SAFETY_ACCESS_KEY_SECRET,
      region:env.SV_CN_SAFETY_REGION,bizType:env.SV_CN_SAFETY_BIZ_TYPE,service:env.SV_CN_SAFETY_SERVICE,endpoint:env.SV_CN_SAFETY_ENDPOINT,
    },
    storage:{
      kind:storage,dir:path.join(dataDir,'media'),
      endpoint:env.SV_CN_S3_ENDPOINT,bucket:env.SV_CN_S3_BUCKET,region:env.SV_CN_S3_REGION,
      accessKeyId:env.SV_CN_S3_ACCESS_KEY_ID,secretAccessKey:env.SV_CN_S3_SECRET_ACCESS_KEY,pathStyle:env.SV_CN_S3_PATH_STYLE==='1',
    },
  };
}
