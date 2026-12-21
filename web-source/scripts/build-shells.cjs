/* Builds the app shells of a regional edition: the Android project, the WeChat mini program and the
   iPhone project, filled in from editions/<id>/edition.json and release.json.
   Usage: node scripts/build-shells.cjs cn [--host app.example.cn] [--out <dir>] [--only android,wechat,ios]
   Sources: android-source/, miniprogram-source/, ios-source/ (shared, edition-neutral).
   Output (default build/<id>-shells/): android/ (run build.ps1 there), wechat/ (open in WeChat DevTools),
   ios/ (run xcodegen there). The site domain must be the ICP-filed one the server runs on. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),os=require('node:os');
const web=path.resolve(__dirname,'..'),repo=path.resolve(web,'..');
const args=process.argv.slice(2);
const option=name=>{const i=args.indexOf('--'+name);return i>=0?args[i+1]:undefined;};
const id=args.find((a,i)=>!a.startsWith('--')&&!(i>0&&args[i-1].startsWith('--')))||'cn';
if(!/^[a-z]{2,8}$/.test(id))throw Error('Edition id must be 2–8 lowercase letters');
const config=JSON.parse(fs.readFileSync(path.join(web,'editions',id,'edition.json'),'utf8'));
const release=JSON.parse(fs.readFileSync(path.join(web,'release.json'),'utf8'));
const shells=config.shells||{};
const host=String(option('host')||shells.host||'').toLowerCase();
if(!host)throw Error(`请在 editions/${id}/edition.json 的 shells.host 填写已备案的网站域名（例如 app.example.cn），或用 --host 指定`);
if(!/^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host))throw Error('域名格式不正确：'+host);
const only=new Set((option('only')||'android,wechat,ios').split(',').map(s=>s.trim()).filter(Boolean));
for(const part of only)if(!['android','wechat','ios'].includes(part))throw Error('--only 只能是 android、wechat、ios');
const out=path.resolve(option('out')||path.join(repo,'build',id+'-shells'));

const version=release.version;
if(!/^\d{1,2}\.\d{1,2}\.\d{1,2}$/.test(version))throw Error('release.json version must look like 0.29.9');
const [major,minor,patch]=version.split('.').map(Number);
const versionCode=major*10000+minor*100+patch;   // 0.29.9 -> 2909, like 0.27.1 -> 2701 before
const origin='https://'+host;
const legal=(config.legal||[]).map(({id:pageId,title,file})=>{
  if(!/^legal\/[a-z0-9-]+\.html$/.test(file))throw Error('Legal page path must be legal/<name>.html: '+file);
  return {id:pageId,title,file:path.basename(file)};
});
const points=config.consent?.points||[];
if(!config.consent?.version||!points.length)throw Error('edition.json needs consent.version and consent.points');
const filings=config.filings||{},operator=config.operator||{};
const missing=[];
if(!operator.name)missing.push('operator.name');
if(!filings.app)missing.push('filings.app');
const aboutText=[
  `${config.name} ${version}`,
  operator.name?'运营者：'+operator.name:'运营者：【待填写】',
  filings.app?'App 备案号：'+filings.app:'App 备案号：【待填写】',
  operator.email?'联系邮箱：'+operator.email:'',
  '',
  '调音、练习和录音在本机处理。麦克风和摄像头只在使用相关功能时申请。登录、云同步和社区需要同意隐私政策后才能使用。',
  '协议、隐私政策和个人信息清单见菜单“协议与隐私”，也可在应用内“设置 → 关于与协议”查看，并在那里撤回同意、导出数据或注销账号。',
].filter((line,i,all)=>line||all[i-1]).join('\n');

function copyLegal(target){
  fs.mkdirSync(target,{recursive:true});
  for(const page of legal)fs.copyFileSync(path.join(legalDir,'site','legal',page.file),path.join(target,page.file));
}
function noControl(value){if(/[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029]/.test(value))throw Error('Unexpected control character in '+JSON.stringify(value));return value;}
const javaString=value=>'"'+noControl(String(value)).replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\n/g,'\\n')+'"';
const swiftString=javaString;   // Same escapes are valid in Swift string literals.
function fill(text,values,quote){
  return text.replace(/\{\{([a-zA-Z]+)\}\}/g,(match,key)=>{if(!(key in values))throw Error('No value for '+match);return quote(values[key]);});
}

function android(){
  const source=path.join(repo,'android-source'),target=path.join(out,'android');
  const appId=shells.android?.applicationId;
  if(!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/.test(appId||''))throw Error('shells.android.applicationId is not a valid package name');
  fs.cpSync(source,target,{recursive:true});
  // Java package = application id, so the manifest's ".MainActivity" resolves inside the app's own package.
  const from=path.join(target,'src','com','smartvio','studio','test'),to=path.join(target,'src',...appId.split('.'));
  const move=(file,dir)=>{const text=fs.readFileSync(file,'utf8');if(!text.includes('package com.smartvio.studio.test;'))throw Error('Unexpected package in '+file);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,path.basename(file)),text.replace('package com.smartvio.studio.test;',`package ${appId};`));if(path.dirname(file)!==dir)fs.rmSync(file);};
  for(const file of fs.readdirSync(from))move(path.join(from,file),to);
  if(path.resolve(from)!==path.resolve(to))fs.rmSync(path.join(target,'src','com','smartvio','studio','test'),{recursive:true,force:true});
  for(const file of fs.readdirSync(path.join(target,'tests')).filter(f=>f.endsWith('.java')))move(path.join(target,'tests',file),path.join(target,'tests'));
  const legalRows=legal.map(p=>`{${javaString(p.id)}, ${javaString(p.title)}, ${javaString(p.file)}}`).join(', ');
  fs.writeFileSync(path.join(to,'Edition.java'),`package ${appId};

/** Generated by web-source/scripts/build-shells.cjs from editions/${id}/edition.json. Do not edit; edit the source and rebuild. */
final class Edition {
    private Edition() {}
    static final String ID = ${javaString(id)};
    static final String NAME = ${javaString(config.name)};
    static final String VERSION = ${javaString(version)};
    static final String HOST = ${javaString(host)};
    static final String START_PATH = "/";
    static final String TITLE = ${javaString(config.name)};
    static final boolean PRIVACY_GATE = true;
    static final String CONSENT_VERSION = ${javaString(config.consent.version)};
    static final String[] CONSENT_POINTS = {${points.map(javaString).join(', ')}};
    static final String[][] LEGAL = {${legalRows}};
    static final String ABOUT_TITLE = ${javaString('关于 '+config.name)};
    static final String ABOUT_TEXT = ${javaString(aboutText)};
}
`);
  const manifestFile=path.join(target,'AndroidManifest.xml');
  let manifest=fs.readFileSync(manifestFile,'utf8');
  const before=manifest;
  manifest=manifest.replace(/package="com\.smartvio\.studio\.test" android:versionCode="\d+" android:versionName="[^"]*"/,`package="${appId}" android:versionCode="${versionCode}" android:versionName="${version}"`);
  if(manifest===before)throw Error('AndroidManifest.xml package line not found');
  fs.writeFileSync(manifestFile,manifest);
  const xml=value=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'\\"',"'":"\\'"})[c]);
  fs.writeFileSync(path.join(target,'res','values','strings.xml'),`<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <string name="app_name">${xml(config.name)}</string>\n</resources>\n`);
  copyLegal(path.join(target,'assets','legal'));
  // Read by build.ps1: what the finished APK must say about itself, and where its signing key lives.
  fs.writeFileSync(path.join(target,'shell.json'),JSON.stringify({
    edition:id,packageName:appId,javaPackage:appId,versionName:version,versionCode,
    apkName:`Silvio-${id}-${version}.apk`,outputFolder:`android-${id}-${version}`,
    signingFolder:`smartvio-android-${id}-signing`,signingAlias:`silvio-${id}`,keystoreFile:`silvio-${id}.p12`,
    signingName:'CN=Silvio, O=SmartVio, C=CN',buildType:`${config.name} Android build (${id})`,intendedDevice:'Android 8.0 or later',
    // Where the repository is from here: build.ps1 keeps outputs in <repo>/artifacts and the key in <repo>/../.private.
    repositoryRoot:path.relative(target,repo).split(path.sep).join('\\')||'.',host,
  },null,2)+'\n');
}

function wechat(){
  const source=path.join(repo,'miniprogram-source'),target=path.join(out,'wechat');
  const appId=shells.wechat?.appId||'';
  if(appId&&!/^wx[0-9a-f]{16}$/.test(appId))throw Error('shells.wechat.appId 应为 wx 开头的 18 位 AppID');
  fs.cpSync(source,target,{recursive:true,filter:src=>!src.endsWith('.template')});
  const project=JSON.parse(fs.readFileSync(path.join(source,'project.config.json.template'),'utf8'));
  project.appid=appId||'touristappid';project.projectname=config.name;
  fs.writeFileSync(path.join(target,'project.config.json'),JSON.stringify(project,null,2)+'\n');
  fs.writeFileSync(path.join(target,'config.js'),`/* Generated by web-source/scripts/build-shells.cjs from editions/${id}/edition.json. */
module.exports = ${JSON.stringify({name:config.name,origin,consentVersion:config.consent.version,legal:legal.map(p=>({id:p.id,title:p.title,path:'/legal/'+p.file}))},null,2)};
`);
  const app=JSON.parse(fs.readFileSync(path.join(source,'app.json'),'utf8'));
  app.window.navigationBarTitleText=config.name;
  fs.writeFileSync(path.join(target,'app.json'),JSON.stringify(app,null,2)+'\n');
}

function ios(){
  const source=path.join(repo,'ios-source'),target=path.join(out,'ios');
  const bundleId=shells.ios?.bundleId,teamId=shells.ios?.teamId||'';
  if(!/^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+){2,}$/.test(bundleId||''))throw Error('shells.ios.bundleId is not valid');
  if(teamId&&!/^[A-Z0-9]{10}$/.test(teamId))throw Error('shells.ios.teamId 应为 10 位开发者团队 ID');
  fs.cpSync(source,target,{recursive:true,filter:src=>!src.endsWith('.template')});
  const yaml=JSON.stringify;   // JSON strings are valid YAML double-quoted scalars.
  fs.writeFileSync(path.join(target,'project.yml'),fill(fs.readFileSync(path.join(source,'project.yml.template'),'utf8'),{name:config.name,bundleId,teamId,version,build:String(versionCode),host},yaml));
  fs.writeFileSync(path.join(target,'Sources','ShellConfig.swift'),`/* Generated by web-source/scripts/build-shells.cjs from editions/${id}/edition.json. Do not edit; edit the source and rebuild. */
import Foundation

enum ShellConfig {
    static let edition = ${swiftString(id)}
    static let name = ${swiftString(config.name)}
    static let version = ${swiftString(version)}
    static let host = ${swiftString(host)}
    static let startPath = "/"
    static let consentVersion = ${swiftString(config.consent.version)}
    static let consentPoints: [String] = [${points.map(swiftString).join(', ')}]
    /// Legal pages packed in the app (Resources/legal).
    static let legal: [LegalPage] = [${legal.map(p=>`LegalPage(id: ${swiftString(p.id)}, title: ${swiftString(p.title)}, file: ${swiftString(p.file)})`).join(',\n        ')}]
    static let aboutText = ${swiftString(aboutText)}
}
`);
  copyLegal(path.join(target,'Resources','legal'));
}

/* Legal pages: the copies with the operator details filled in, from the web build of this edition. */
const legalDir=fs.mkdtempSync(path.join(os.tmpdir(),'silvio-shell-legal-'));
try{
  execFileSync(process.execPath,[path.join(web,'scripts','build-edition.cjs'),id,'--out',path.join(legalDir,'site')],{cwd:web,stdio:'pipe'});
  fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
  if(only.has('android'))android();
  if(only.has('wechat'))wechat();
  if(only.has('ios'))ios();
}finally{fs.rmSync(legalDir,{recursive:true,force:true});}
const summary={edition:id,host,version,versionCode,out:path.relative(repo,out)||'.',built:[...only],stillToFill:missing};
fs.writeFileSync(path.join(out,'shells.json'),JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify(summary));
if(missing.length)console.error('上架前还需要在 editions/'+id+'/edition.json 填写：'+missing.join('、'));
