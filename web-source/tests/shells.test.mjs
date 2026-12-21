// App shells of the mainland China edition: the generator (scripts/build-shells.cjs) and the parts of the
// Android, WeChat mini program and iPhone shells that can be checked without a phone or the vendor tools.
// (The Java policy tests run in android-source/build.ps1; the Swift ones in Xcode.)
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';

const web=fileURLToPath(new URL('..',import.meta.url)),repo=join(web,'..');
const config=JSON.parse(readFileSync(join(web,'editions/cn/edition.json'),'utf8'));
const release=JSON.parse(readFileSync(join(web,'release.json'),'utf8'));
const HOST='app.example.invalid';

let out;
function shells(){
  if(out)return out;
  out=mkdtempSync(join(tmpdir(),'silvio-shells-'));
  execFileSync(process.execPath,['scripts/build-shells.cjs','cn','--host',HOST,'--out',out],{cwd:web,stdio:'pipe'});
  process.on('exit',()=>rmSync(out,{recursive:true,force:true}));
  return out;
}
const read=(...parts)=>readFileSync(join(shells(),...parts),'utf8');

test('the generator needs the filed domain and refuses a malformed one',()=>{
  const run=(...args)=>spawnSync(process.execPath,['scripts/build-shells.cjs','cn',...args,'--out',join(tmpdir(),'silvio-shells-refused')],{cwd:web,encoding:'utf8'});
  if(!config.shells.host)assert.match(run().stderr,/shells\.host/);
  assert.match(run('--host','https://app.example.cn').stderr,/域名格式不正确/);
  assert.match(run('--host','app.example.cn','--only','harmony').stderr,/--only/);
});

test('Android: own package and version, privacy dialog on, the edition\'s legal pages packed in',()=>{
  const shell=JSON.parse(read('android','shell.json'));
  const [major,minor,patch]=release.version.split('.').map(Number);
  assert.equal(shell.packageName,config.shells.android.applicationId);
  assert.equal(shell.javaPackage,shell.packageName);
  assert.equal(shell.versionName,release.version);
  assert.equal(shell.versionCode,major*10000+minor*100+patch);
  assert.equal(shell.host,HOST);
  assert.notEqual(shell.signingFolder,'smartvio-android-test-signing','the store build does not reuse the test signing key');
  const manifest=read('android','AndroidManifest.xml');
  assert.match(manifest,new RegExp(`package="${shell.packageName.replace(/\./g,'\\.')}" android:versionCode="${shell.versionCode}" android:versionName="${release.version}"`));
  assert.match(manifest,/android:name="\.MainActivity"/);
  assert.match(read('android','res','values','strings.xml'),new RegExp(`<string name="app_name">${config.name}</string>`));
  const dir=['android','src',...shell.javaPackage.split('.')];
  assert.ok(!existsSync(join(shells(),'android','src','com','smartvio','studio','test')),'no test-package sources left');
  for(const file of ['MainActivity.java','NativePolicy.java','Edition.java'])assert.match(read(...dir,file),new RegExp(`^package ${shell.javaPackage.replace(/\./g,'\\.')};`,'m'),file);
  assert.match(read('android','tests','NativePolicyTest.java'),new RegExp(`^package ${shell.javaPackage.replace(/\./g,'\\.')};`,'m'));
  const edition=read(...dir,'Edition.java');
  assert.match(edition,/static final boolean PRIVACY_GATE = true;/);
  assert.match(edition,new RegExp(`static final String HOST = "${HOST.replace(/\./g,'\\.')}";`));
  assert.match(edition,new RegExp(`static final String CONSENT_VERSION = "${config.consent.version}";`));
  for(const point of config.consent.points)assert.ok(edition.includes(JSON.stringify(point)),point);
  for(const page of config.legal){
    assert.ok(edition.includes(`{"${page.id}", "${page.title}", "${page.file.replace('legal/','')}"}`),page.id);
    const packed=read('android','assets',page.file);assert.match(packed,new RegExp('<h1>'+page.title+'</h1>'));assert.doesNotMatch(packed,/\{\{/);
  }
  // The overseas test build in android-source/ is unchanged by the edition build.
  const own=readFileSync(join(repo,'android-source','src','com','smartvio','studio','test','Edition.java'),'utf8');
  assert.match(own,/PRIVACY_GATE = false;/);assert.match(own,/HOST = "smartvio-studio-mobile\.politecalf5\.chatgpt\.site";/);
  assert.match(readFileSync(join(repo,'android-source','AndroidManifest.xml'),'utf8'),/package="com\.smartvio\.studio\.test" android:versionCode="2701" android:versionName="0\.27\.1"/);
});

test('Android shell: the page learns the answer from the user agent, legal pages open with scripts and network off',()=>{
  const main=readFileSync(join(repo,'android-source','src','com','smartvio','studio','test','MainActivity.java'),'utf8');
  const onCreate=main.slice(main.indexOf('public void onCreate('),main.indexOf('private boolean consentNeeded()'));
  assert.match(onCreate,/if \(consentNeeded\(\)\) showPrivacyGate\(next\); else startWeb\(next\);/);
  assert.doesNotMatch(onCreate,/loadUrl/,'nothing loads before the answer');
  assert.match(main,/setUserAgentString\(NativePolicy\.userAgent\(/);
  const legal=main.slice(main.indexOf('private void showLegal('),main.indexOf('private void showLegalList('));
  for(const rule of ['setJavaScriptEnabled(false)','setBlockNetworkLoads(true)','setAllowFileAccess(false)','NativePolicy.isBundledLegal(url)'])assert.ok(legal.includes(rule),rule);
  assert.match(main,/setNegativeButton\("仅使用基本功能"/);
  const policy=readFileSync(join(repo,'android-source','src','com','smartvio','studio','test','NativePolicy.java'),'utf8');
  assert.match(policy,/" SilvioShell\/" \+ edition \+ "-android\/" \+ version/);
  assert.match(readFileSync(join(web,'editions','cn','edition.js'),'utf8'),/SilvioShell\\\/\(\[a-z\]\+\)-\(android\|ios\)/,'edition.js reads the same marker');
});

// Objects made inside the vm context have that context's prototypes; compare plain copies.
const plain=value=>JSON.parse(JSON.stringify(value));
function miniProgram(file,{responses=[],options}={}){
  const calls={request:[],navigateTo:[],redirectTo:[],toast:[],modal:[],title:[]};
  let page;
  const wx={
    request:init=>{calls.request.push(init);const r=responses.shift()||{statusCode:500,data:{}};if(r.fail)init.fail?.({});else init.success?.(r);init.complete?.();},
    navigateTo:x=>calls.navigateTo.push(x.url),redirectTo:x=>calls.redirectTo.push(x.url),
    showToast:x=>calls.toast.push(x.title),showModal:x=>calls.modal.push(x),setNavigationBarTitle:x=>calls.title.push(x.title),
  };
  const configModule={name:config.name,origin:'https://'+HOST,consentVersion:config.consent.version,legal:config.legal.map(p=>({id:p.id,title:p.title,path:'/'+p.file}))};
  runInNewContext(read('wechat',...file.split('/')),{wx,Page:definition=>{page=definition;},require:()=>configModule,module:{},encodeURIComponent,decodeURIComponent});
  page.data={...page.data};page.setData=function(patch){Object.assign(this.data,patch);};
  if(page.onLoad)page.onLoad(options||{});
  return {page,calls};
}

test('mini program sign-in: agreement first, then the phone-number code is swapped for a one-time web-view ticket',()=>{
  const ticket='T'.repeat(43);
  let {page,calls}=miniProgram('pages/index/index.js',{responses:[{statusCode:200,data:{ok:true,ticket,ticketPath:'/auth/ticket',expiresInSeconds:60}}]});
  assert.deepEqual(plain(page.data.legal.map(p=>p.id)),['terms','privacy','children']);
  page.onPhone({detail:{code:'code-0001'}});assert.equal(calls.request.length,0,'nothing is sent before the agreement is ticked');
  page.needAgree();assert.match(calls.toast[0],/同意/);
  page.toggleAgree();assert.equal(page.data.agreed,true);
  page.onPhone({detail:{errMsg:'getPhoneNumber:fail user deny'}});assert.equal(calls.request.length,0);assert.match(calls.toast[1],/短信验证码/);
  page.onPhone({detail:{code:'code-0001'}});
  assert.equal(calls.request[0].url,`https://${HOST}/api/auth/wechat/phone`);assert.equal(calls.request[0].method,'POST');
  assert.deepEqual(plain(calls.request[0].data),{code:'code-0001',agree:true});
  assert.deepEqual(calls.redirectTo,['/pages/web/web?path='+encodeURIComponent(`/auth/ticket?t=${ticket}&return_to=${encodeURIComponent('/#account')}`)]);
  assert.equal(page.data.busy,false);
  ({page,calls}=miniProgram('pages/index/index.js',{responses:[{statusCode:503,data:{ok:false,error:{code:'WECHAT_UNCONFIGURED',message:'微信登录尚未开通，请使用短信验证码登录。'}}},{fail:true}]}));
  page.toggleAgree();page.onPhone({detail:{code:'code-0002'}});page.onPhone({detail:{code:'code-0003'}});
  assert.deepEqual(calls.modal.map(m=>m.content),['微信登录尚未开通，请使用短信验证码登录。','请检查网络后重试。']);assert.equal(calls.redirectTo.length,0);
  page.smsLogin();page.browse();
  assert.deepEqual(calls.navigateTo,['/pages/web/web?path='+encodeURIComponent('/login.html?return_to=%2F%23account'),'/pages/web/web?path=%2F']);
  page.openLegal({currentTarget:{dataset:{id:'privacy'}}});assert.equal(calls.navigateTo[2],'/pages/legal/legal?id=privacy');
  assert.deepEqual(plain(page.onShareAppMessage()),{title:config.name,path:'/pages/index/index'});
});

test('mini program web-view opens only paths on the site, and never shares a ticket address',()=>{
  const open=path=>miniProgram('pages/web/web.js',{options:{path}}).page;
  assert.equal(open(encodeURIComponent('/auth/ticket?t=abc&return_to=%2F%23account')).data.src,`https://${HOST}/auth/ticket?t=abc&return_to=%2F%23account`);
  for(const bad of ['//evil.example/x','/\\evil.example','https://evil.example/','javascript:alert(1)','%E0%A4%A','/a b'])assert.equal(open(encodeURIComponent(bad)).data.src,`https://${HOST}/`,bad);
  assert.equal(open(undefined).data.src,`https://${HOST}/`);
  assert.deepEqual(plain(open('%2F').onShareAppMessage()),{title:config.name,path:'/pages/index/index'});
  const legal=miniProgram('pages/legal/legal.js',{options:{id:'children'}});
  assert.equal(legal.page.data.src,`https://${HOST}/legal/children.html`);assert.deepEqual(legal.calls.title,['儿童个人信息保护规则']);
  assert.equal(miniProgram('pages/legal/legal.js',{options:{id:'../admin'}}).page.data.src,`https://${HOST}/legal/terms.html`);
  const app=JSON.parse(read('wechat','app.json'));
  assert.equal(app.window.navigationBarTitleText,config.name);
  for(const pagePath of app.pages)for(const ext of ['js','json','wxml'])assert.ok(existsSync(join(shells(),'wechat',pagePath+'.'+ext)),pagePath+'.'+ext);
  const project=JSON.parse(read('wechat','project.config.json'));
  assert.equal(project.appid,config.shells.wechat.appId||'touristappid');assert.equal(project.setting.urlCheck,true);
});

test('iPhone: XcodeGen project with the site as its only app-bound domain, privacy manifest, legal pages packed in',()=>{
  const project=read('ios','project.yml');
  assert.match(project,new RegExp(`WKAppBoundDomains:\\n\\s+- "${HOST.replace(/\./g,'\\.')}"`));
  assert.match(project,new RegExp(`PRODUCT_BUNDLE_IDENTIFIER: "${config.shells.ios.bundleId.replace(/\./g,'\\.')}"`));
  assert.match(project,new RegExp(`MARKETING_VERSION: "${release.version.replace(/\./g,'\\.')}"`));
  assert.match(project,/NSMicrophoneUsageDescription: "[^"]+"/);assert.match(project,/NSCameraUsageDescription: "[^"]+"/);
  assert.doesNotMatch(project,/\{\{/);
  const shellConfig=read('ios','Sources','ShellConfig.swift');
  assert.match(shellConfig,new RegExp(`static let host = "${HOST.replace(/\./g,'\\.')}"`));
  assert.match(shellConfig,new RegExp(`static let consentVersion = "${config.consent.version}"`));
  for(const page of config.legal){assert.ok(shellConfig.includes(`LegalPage(id: "${page.id}", title: "${page.title}"`),page.id);assert.ok(existsSync(join(shells(),'ios','Resources',page.file)),page.file);}
  const privacy=read('ios','Resources','PrivacyInfo.xcprivacy');
  assert.match(privacy,/<key>NSPrivacyTracking<\/key>\s*<false\/>/);assert.match(privacy,/NSPrivacyAccessedAPICategoryUserDefaults[\s\S]*CA92\.1/);
  assert.match(privacy,/NSPrivacyCollectedDataTypePhoneNumber/);
  const icon=readFileSync(join(shells(),'ios','Resources','Assets.xcassets','AppIcon.appiconset','icon-1024.png'));
  assert.equal(icon.readUInt32BE(16),1024);assert.equal(icon.readUInt32BE(20),1024);assert.equal(icon[25],2,'the App Store icon has no transparency');
  const swift=readdirSync(join(shells(),'ios','Sources')).filter(f=>f.endsWith('.swift')).map(f=>read('ios','Sources',f)).join('\n');
  assert.match(swift,/limitsNavigationsToAppBoundDomains = true/);
  assert.match(swift,/allowsContentJavaScript = false/);
  assert.match(swift,/ShellPolicy\.consentNeeded\(/);
  assert.match(swift,/"SilvioShell\/\\\(edition\)-ios\/\\\(version\)"/);
  assert.doesNotMatch(swift,/\bexit\(/,'an iOS app does not quit itself');
});
