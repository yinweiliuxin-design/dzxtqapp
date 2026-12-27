/* The community page in a small stand-in for the browser: what it reads, what it sends, and what it shows after
 * each tap. The server's own rules are covered by social-community.test.mjs. */
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const source=readFileSync(new URL('../dist/community.js',import.meta.url),'utf8'),origin='https://community-ui.test',WORDS='smartvio-community-social-compose-v1';
const plain=s=>String(s).replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&'),later=()=>new Promise(done=>setTimeout(done,0));
const answer=(data,status=200)=>new Response(JSON.stringify(status<400?{ok:true,...data}:{ok:false,error:data}),{status,headers:{'Content-Type':'application/json'}});
const person=(key,name)=>({authorKey:key,authorName:name});
const A=person('key-a','Ada'),B=person('key-b','Ben');
function post(id,more={}){return {id,...A,title:'Post '+id,text:'Text '+id,topic:'practice',status:'published',createdAt:'2026-12-20T10:00:00.000Z',version:1,likeCount:0,likedByMe:false,savedByMe:false,followedByMe:false,commentCount:0,attachments:[],isOwn:false,...more};}
function comment(id,postId,more={}){return {id,postId,...B,text:'Comment '+id,status:'published',createdAt:'2026-12-21T10:00:00.000Z',version:1,isOwn:false,parentCommentId:null,...more};}

class El{
  constructor(doc,tag='div'){this.doc=doc;this.tag=tag;this.on=new Map();this.dataset={};this.isConnected=true;this.style={};this.classList={add(){}};this._html='';this.fields=new Map();}
  addEventListener(type,fn){this.on.set(type,[...(this.on.get(type)||[]),fn]);}
  setAttribute(){}
  remove(){this.isConnected=false;if(this.doc.dialog===this)this.doc.dialog=null;}
  appendChild(el){this.doc.dialog=el;}
  showModal(){}
  focus(){this.doc.activeElement=this;}
  contains(el){return el===this||el?.scope===this;}
  closest(){return null;}
  getClientRects(){return [{}];}
  set innerHTML(html){this._html=html;this.fields=new Map();for(const m of html.matchAll(/<(textarea|input)\b([^>]*data-svc-field="([^"]+)"[^>]*)>([^<]*)/g)){const f=new El(this.doc,m[1]);f.scope=this;f.dataset.svcField=m[3];f.value=m[1]==='textarea'?plain(m[4]):'';f.checked=/\schecked/.test(m[2]);f.disabled=/\sdisabled/.test(m[2]);this.fields.set(m[3],f);}}
  get innerHTML(){return this._html;}
  get buttons(){return [...this._html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/g)].map(m=>{const data={};for(const [,k,v] of m[1].matchAll(/data-([a-z-]+)="([^"]*)"/g))data[k.replace(/-(.)/g,(_,c)=>c.toUpperCase())]=plain(v);return {scope:this,dataset:data,disabled:/\sdisabled/.test(m[1]),text:plain(m[2].replace(/<[^>]+>/g,'')),focus(){this.scope.doc.activeElement=this;},closest(){return null;}};});}
  querySelector(selector){if(selector==='[data-svc-dialog-message]')return this.note??=new El(this.doc);const field=/data-svc-field="([^"]+)"/.exec(selector);if(field)return this.fields.get(field[1])||null;if(selector==='[data-svc-field]:not([disabled])')return [...this.fields.values()].find(f=>!f.disabled)||null;if(selector.startsWith('[data-svc-action')){const want=Object.fromEntries([...selector.matchAll(/\[data-([a-z-]+)="([^"]*)"\]/g)].map(([,k,v])=>[k.replace(/-(.)/g,(_,c)=>c.toUpperCase()),v]));return this.buttons.find(b=>Object.entries(want).every(([k,v])=>b.dataset[k]===v))||null;}return null;}
  querySelectorAll(){return [];}
}
function page({server,viewer={id:'me',name:'Me'},settings={},storage={},lang='en'}={}){
  const doc={listeners:new Map(),hidden:false,documentElement:{lang},dialog:null,createElement:tag=>new El(doc,tag),addEventListener(){},removeEventListener(){},querySelector:s=>s==='[data-sv-community]'?doc.community:null,querySelectorAll:()=>[]};
  doc.body=new El(doc,'body');doc.community=new El(doc);doc.activeElement=doc.body;
  const calls=[],toasts=[],values=new Map(Object.entries(storage)),events=new Map(),state={viewer,prompts:0};let scrolled=null;
  const history={stack:[],state:null,pushState(s){this.stack.push(this.state);this.state=s;},back(){this.state=this.stack.pop()??null;events.get('popstate')?.({state:this.state});}};
  const fetch=async(path,options={})=>{
    const [where,query='']=path.split('?'),call={path:where,query:Object.fromEntries([...query.matchAll(/([^&=]+)=([^&]*)/g)].map(([,k,v])=>[k,decodeURIComponent(v)])),method:options.method||'GET',headers:options.headers||{},body:options.body?JSON.parse(options.body):null};calls.push(call);
    if(where==='/api/community/public'||where==='/api/community/state')return answer({viewer:where.endsWith('public')?null:state.viewer,settings:{postingEnabled:true,commentsEnabled:true,likesEnabled:true,...settings},posts:state.first||[],mine:state.mine||[],myComments:[]});
    return server(call,state);
  };
  const root={document:doc,location:{origin,href:origin+'/#community'},crypto:{randomUUID},localStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)},fetch,history,scrollY:0,scrollTo:o=>{scrolled=o.top;},addEventListener:(type,fn)=>events.set(type,fn)};
  vm.runInContext(source,vm.createContext({window:root,document:doc,location:root.location,localStorage:root.localStorage,fetch,URL,AbortController,Response,Blob,console,setTimeout,clearTimeout}));
  const api=root.SVCommunity,context={lang,mode:'full',accountMode:viewer?'signed-in':'guest',requestSignIn:()=>state.prompts++,onNotice:text=>toasts.push(text)};
  const h={root,doc,calls,toasts,values,history,state,context,get html(){return doc.community.innerHTML;},get text(){return plain(h.html.replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ');},get dialog(){return doc.dialog;},get said(){return (doc.dialog?.note?.textContent||doc.dialog?.innerHTML||'')+' '+(toasts.at(-1)||'');},get scrolled(){return scrolled;},
    social:()=>calls.filter(c=>c.path==='/api/community/social'),sent:()=>calls.filter(c=>c.method==='POST'),
    async open(){doc.community.innerHTML=api.render(context);api.activate();await api.connect(context);await later();await later();return h;},
    find(action,match={},scope=doc.dialog||doc.community){return scope.buttons.filter(b=>b.dataset.svcAction===action&&Object.entries(match).every(([k,v])=>b.dataset[k]===v));},
    async tap(action,match={},scope=doc.dialog||doc.community){const el=h.find(action,match,scope)[0];assert.ok(el,'no button '+action+' '+JSON.stringify(match));assert.equal(el.disabled,false,action+' is disabled');doc.activeElement=el;for(const fn of scope.on.get('click')||[])await fn({target:{closest:()=>el},preventDefault(){},stopPropagation(){}});await later();await later();},
    write(field,value){const f=doc.dialog.fields.get(field);assert.equal(f.disabled,false);if(typeof value==='boolean')f.checked=value;else f.value=value;for(const type of ['input','change'])for(const fn of doc.dialog.on.get(type)||[])fn({target:f});}};
  return h;
}
const lists=rows=>call=>call.query.view==='comments'?answer({postId:call.query.id,comments:rows.comments||[],nextCursor:null}):answer({posts:rows.posts||[],nextCursor:null,viewerKey:'key-me',unreadCount:rows.unread||0});

test('the list is read once the community page is open, not when the app starts',async()=>{
  const h=page({server:lists({posts:[post('p1')],unread:3})});h.doc.community.isConnected=false;await h.root.SVCommunity.connect(h.context);assert.deepEqual(h.calls.map(c=>c.path),['/api/community/state']);
  h.doc.community.isConnected=true;await h.open();assert.equal(h.social().length,1);assert.deepEqual(h.social()[0].query,{view:'discover',sort:'latest'});
  assert.match(h.html,/Post p1/);assert.equal(h.find('notices')[0].text,'Notifications 3');
});
test('new notices are counted on "my submissions" as well',async()=>{
  let unread=0;const h=page({server:call=>call.query.view==='notifications'?answer({notifications:[],nextCursor:null,viewerKey:'k',unreadCount:unread}):lists({posts:[post('p1')]})(call)});h.state.mine=[post('m1',{isOwn:true,status:'pending'})];await h.open();await h.tap('tab',{tab:'mine'});assert.match(h.text,/Post m1/);assert.equal(h.find('notices')[0].text,'Notifications');
  unread=3;await h.tap('refresh');assert.equal(h.find('notices')[0].text,'Notifications 3');assert.deepEqual(h.social().at(-1).query,{view:'notifications',limit:'1'});assert.match(h.text,/Post m1/);
});
test('a guest reads as a guest and is asked to sign in before anything is sent',async()=>{
  const h=page({viewer:null,server:lists({posts:[post('p1')]})});await h.open();assert.deepEqual(h.calls.map(c=>c.path),['/api/community/public','/api/community/social']);assert.equal(h.social()[0].query.guest,'1');
  assert.equal(h.find('notices').length,0);let asked=0;for(const a of ['like','save','quote','follow']){await h.tap(a);assert.equal(h.state.prompts,++asked,a);}
  await h.tap('tab',{tab:'following'});assert.equal(h.social().length,1,'nothing to ask the server for');assert.match(h.text,/Please sign in/);assert.equal(h.sent().length,0);
});
test('further rows join the list once; an expired place in the list starts it again',async()=>{
  let expired=false;const h=page({server:call=>{if(expired&&call.query.cursor)return answer({code:'INVALID_CURSOR'},422);if(call.query.cursor)return answer({posts:[post('p2'),post('p3')],nextCursor:'c2',viewerKey:'k',unreadCount:0});return answer({posts:expired?[post('p9')]:[post('p1'),post('p2')],nextCursor:'c1',viewerKey:'k',unreadCount:0});}});await h.open();
  await h.tap('load-more');assert.equal(h.social()[1].query.cursor,'c1');assert.deepEqual([...h.html.matchAll(/<h3>Post (p\d)<\/h3>/g)].map(m=>m[1]),['p1','p2','p3']);
  expired=true;await h.tap('load-more');assert.deepEqual([...h.html.matchAll(/<h3>Post (p\d)<\/h3>/g)].map(m=>m[1]),['p9']);assert.doesNotMatch(h.text,/failed|not completed/i);
});
test('follow and save change every copy of a post in place, for the account that is signed in',async()=>{
  const h=page({server:call=>call.method==='POST'?answer({result:{}}):lists({posts:[post('p1'),post('p2'),post('p3',B)]})(call)});await h.open();const before=h.calls.length;
  await h.tap('follow',{key:'key-a'});assert.deepEqual(h.find('follow').map(b=>b.text),['Following','Following','Follow']);await h.tap('save',{id:'p2'});assert.deepEqual(h.find('save').map(b=>b.text),['Save','Saved','Save']);
  assert.equal(h.calls.length,before+2,'no list is read again');assert.deepEqual(h.sent().map(c=>c.body),[{type:'follow-set',authorKey:'key-a',followed:true},{type:'bookmark-set',postId:'p2',saved:true}]);for(const c of h.sent())assert.equal(c.headers['X-Account-Id'],'me');
});
test('comments open below the post, oldest first, and the next ones join them',async()=>{
  const c1=comment('c1','p1',{createdAt:'2026-12-21T08:00:00.000Z'}),c2=comment('c2','p1',{createdAt:'2026-12-21T09:00:00.000Z',parentCommentId:'c1',parentName:'Ben'}),c3=comment('c3','p1',{createdAt:'2026-12-21T10:00:00.000Z',parentCommentId:'gone',parentName:null});
  const h=page({server:call=>call.query.view==='comments'?answer({postId:'p1',comments:call.query.cursor?[c2,c3]:[c1,c2],nextCursor:call.query.cursor?null:'more'}):lists({posts:[post('p1',{commentCount:3})]})(call)});await h.open();
  await h.tap('thread',{id:'p1'});assert.match(h.text,/Comment c1.*Reply to Ben.*Comment c2/);await h.tap('more-comments');assert.deepEqual([...h.html.matchAll(/<p>Comment (c\d)<\/p>/g)].map(m=>m[1]),['c1','c2','c3']);assert.equal(h.find('more-comments').length,0);
  await h.tap('thread',{id:'p1'});assert.doesNotMatch(h.text,/Comment c1/);const reads=h.calls.length;await h.tap('thread',{id:'p1'});assert.match(h.text,/Comment c3/);assert.equal(h.calls.length,reads,'opened again without asking the server');
});
test('a notice opens its post with the comment marked; "back" and the phone\'s own back return to the same place',async()=>{
  const c=comment('c7','p1'),notice={id:'n1',type:'comment',actorName:'Ben',actorKey:'key-b',postId:'p1',postTitle:'Post p1',commentId:'c7',commentText:'Comment c7',read:false,createdAt:c.createdAt},follow={...notice,id:'n2',type:'follow',postId:null,commentId:null};
  const h=page({server:call=>{const v=call.query.view;if(call.method==='POST')return answer({result:{read:true}});if(v==='notifications')return answer({notifications:[notice,follow],nextCursor:null,viewerKey:'k',unreadCount:2});if(v==='post')return answer({post:post('p1',{commentCount:1}),comment:c});if(v==='author')return answer({author:{authorKey:'key-b',name:'Ben',isOwn:false,followedByMe:false},posts:[post('p5',B)],nextCursor:null});return lists({posts:[post('p1')],comments:[c],unread:2})(call);}});await h.open();
  h.root.scrollY=640;await h.tap('notices');assert.equal(h.scrolled,0);assert.match(h.text,/Ben commented on your post/);h.root.scrollY=120;await h.tap('notice',{id:'n1'});
  assert.match(h.html,/svc-comment is-marked"[\s\S]*?Comment c7/);assert.equal((h.html.match(/<p>Comment c7<\/p>/g)||[]).length,1,'the marked comment is not listed twice');assert.deepEqual(h.sent().map(x=>x.body),[{type:'notification-read',id:'n1'}]);assert.deepEqual(h.social().find(x=>x.query.view==='post').query,{view:'post',id:'p1',comment:'c7'});
  h.history.back();await later();assert.match(h.text,/Ben followed you/);assert.equal(h.scrolled,120);assert.equal(h.doc.activeElement.dataset.id,'n1','the keyboard is back on the notice');
  await h.tap('notice',{id:'n2'});assert.match(h.text,/Post p5/);await h.tap('back');assert.match(h.text,/Ben followed you/);await new Promise(done=>setTimeout(done,420));await h.tap('back');assert.equal(h.scrolled,640);assert.equal(h.find('tab').length,6);assert.equal(h.history.stack.length,0);assert.equal(h.find('notices')[0].text,'Notifications');
});
test('a reply that got no answer keeps its text and is sent again under the same request number',async()=>{
  let up=false;const c=comment('c1','p1'),h=page({server:call=>{if(call.method!=='POST')return lists({posts:[post('p1',{commentCount:1})],comments:[c]})(call);if(!up)throw TypeError('offline');return answer({result:{...comment('c2','p1',{...person('key-me','Me'),isOwn:true,status:'pending',parentCommentId:'c1',text:call.body.text})}});}});await h.open();await h.tap('thread',{id:'p1'});
  await h.tap('reply',{id:'c1'});assert.match(h.dialog.innerHTML,/Comment c1/,'shows what is answered');h.write('comment','Slower helps.');await h.tap('send-comment');
  const first=h.sent()[0].body;assert.deepEqual({...first,clientRequestId:''},{type:'reply-create',postId:'p1',parentCommentId:'c1',text:'Slower helps.',clientRequestId:''});assert.equal(h.dialog.fields.get('comment').disabled,true);const kept=JSON.parse(h.values.get(WORDS));assert.equal(kept[0].text,'Slower helps.');assert.equal(kept[0].pending.clientRequestId,first.clientRequestId);
  up=true;await h.tap('send-comment');assert.deepEqual(h.sent()[1].body,first);assert.equal(h.dialog,null);assert.match(h.text,/Slower helps\./);assert.equal(h.find('thread')[0].text,'Comments 2');assert.equal(JSON.parse(h.values.get(WORDS)).length,0);
});
test('a quote needs the confirmation; the message says what is missing and nothing is sent',async()=>{
  const h=page({server:call=>call.method==='POST'?answer({result:post('q1',{status:'pending',isOwn:true})}):lists({posts:[post('p1')]})(call)});await h.open();await h.tap('quote',{id:'p1'});h.write('comment','This helped me.');await h.tap('send-comment');
  assert.equal(h.sent().length,0);assert.match(h.said,/confirm/i);assert.doesNotMatch(h.said,/could not complete/i);
  h.write('rights',true);await h.tap('send-comment');const sent=h.sent()[0].body;assert.equal(sent.type,'quote-create');assert.equal(sent.rightsConfirmed,true);assert.equal(sent.text,'This helped me.');
});
test('blocking takes everything of that person off the page at once; the block list undoes it',async()=>{
  let blocked=false;const h=page({server:call=>{if(call.method==='POST'){blocked=call.body.blocked;return answer({result:{}});}if(call.query.view==='blocks')return answer({blocks:blocked?[{authorKey:'key-b',name:'Ben',createdAt:'2026-12-22T08:00:00.000Z'}]:[]});return lists({posts:[post('p1'),...blocked?[]:[post('p2',B)]]})(call);}});await h.open();
  await h.tap('menu',{id:'p2'});await h.tap('block-author',{key:'key-b'});assert.match(h.dialog.innerHTML,/Ben/);await h.tap('confirm-block');assert.deepEqual(h.sent()[0].body,{type:'block-set',authorKey:'key-b',blocked:true});assert.doesNotMatch(h.text,/Post p2/);assert.match(h.text,/Post p1/);assert.equal(h.dialog,null);
  await h.tap('blocks');assert.match(h.text,/Ben/);await h.tap('unblock',{key:'key-b'});assert.deepEqual(h.sent()[1].body,{type:'block-set',authorKey:'key-b',blocked:false});assert.equal(h.find('unblock').length,0);await h.tap('back');assert.match(h.text,/Post p2/);
});
test('an answer meant for the account before never reaches the next one',async()=>{
  let release;const h=page({server:call=>call.query.view==='saved'?new Promise(done=>{release=()=>done(answer({posts:[post('secret')],nextCursor:null,viewerKey:'k',unreadCount:9}));}):lists({posts:[post('p1')]})(call)});await h.open();const tap=h.tap('tab',{tab:'saved'});await later();
  h.state.viewer=null;await h.root.SVCommunity.connect({accountMode:'guest'});release();await tap;assert.doesNotMatch(h.text,/secret/);assert.equal(h.find('notices').length,0);assert.equal(h.social().at(-1).query.guest,'1');
});
test('younger players in the mainland edition read, save, report and block, and see why the rest is closed',async()=>{
  const why='未满 14 周岁的用户只能浏览社区，不能发帖、评论、点赞和关注。',h=page({lang:'zh',settings:{postingEnabled:false,commentsEnabled:false,likesEnabled:false,videoUploadsEnabled:false,readOnlyReason:why},server:lists({posts:[post('p1'),post('p2',{...B,followedByMe:true})],comments:[comment('c1','p1')]})});await h.open();
  assert.ok(h.text.includes(why));assert.equal(h.find('tab',{tab:'clips'}).length,0);assert.deepEqual(h.find('follow').map(b=>b.disabled),[true,false],'may still stop following');for(const a of ['like','quote'])assert.equal(h.find(a)[0].disabled,true,a);assert.equal(h.find('save')[0].disabled,false);
  await h.tap('menu',{id:'p1'});assert.equal(h.find('report-post')[0].disabled,false);assert.equal(h.find('block-author')[0].disabled,false);await h.tap('thread',{id:'p1'});for(const a of ['comment','reply'])assert.equal(h.find(a)[0].disabled,true,a);
});
test('a list that cannot be read says so and offers to try again',async()=>{
  let up=false;const h=page({server:call=>{if(!up)throw TypeError('offline');return lists({posts:[post('p1')]})(call);}});h.state.first=[post('early')];await h.open();assert.match(h.text,/Post early/,'the newest posts that came with the account stay on the screen');assert.equal(h.find('retry-page').length,1);assert.doesNotMatch(h.text,/do not create it again/i);
  up=true;await h.tap('retry-page');assert.match(h.text,/Post p1/);assert.equal(h.find('retry-page').length,0);
});
test('what people write is shown as text, never as part of the page',async()=>{
  const nasty='<img src=x onerror=alert(1)>',h=page({server:lists({posts:[post('p1',{authorName:nasty,title:nasty,text:nasty,quotePostId:'p2',quote:{postId:'p2',available:true,title:nasty,text:nasty,...person('key-b',nasty)}})],comments:[comment('c1','p1',{text:nasty,authorName:nasty,parentCommentId:'c0',parentName:nasty})]})});await h.open();await h.tap('thread',{id:'p1'});await h.tap('menu',{id:'p1'});
  assert.doesNotMatch(h.html,/<img src=x/);assert.ok((h.html.match(/&lt;img src=x/g)||[]).length>=8);
});
test('the review shows what a quote or a reply belongs to, also when that is no longer public',()=>{
  const doc={documentElement:{lang:'zh'},querySelector:s=>s.startsWith('#admin-modal')?new El(doc):null,querySelectorAll:()=>[],addEventListener(){}},root={document:doc,location:{origin,href:origin+'/admin'},localStorage:{getItem:()=>null},addEventListener(){}};
  vm.runInContext(readFileSync(new URL('../dist/admin.js',import.meta.url),'utf8').replace('render();void load();','global.__card=contentCard;'),vm.createContext({window:root,document:doc,location:root.location,localStorage:root.localStorage,URL,Intl,console,setTimeout,clearTimeout}));
  const row=more=>({id:'r1',title:'',text:'My view',status:'pending',version:1,authorName:'Ben',createdAt:'2026-12-21T10:00:00.000Z',attachments:[],...more});
  const quote=root.__card(row({quotePostId:'p1',quote:{authorName:'<b>Ada',title:'Slow <i>practice',text:'Half speed.',status:'published'}}),'post'),reply=root.__card(row({postId:'p1',parentCommentId:'c1',parent:{authorName:'Ada',text:'Try it with a metronome.',status:'hidden'}}),'comment');
  assert.match(quote,/<h3>引用投稿<\/h3>/);assert.match(quote,/&lt;b&gt;Ada[\s\S]*Slow &lt;i&gt;practice\nHalf speed\./);assert.doesNotMatch(quote,/<b>Ada|<i>practice/);assert.match(reply,/<blockquote[\s\S]*回复 Ada[\s\S]*已隐藏[\s\S]*Try it with a metronome\./);assert.doesNotMatch(root.__card(row({title:'Plain post'}),'post'),/<blockquote/);
});
test('every text of the page is there in four languages',()=>{
  const cut=source.slice(source.indexOf('const copy='),source.indexOf('const SOCIAL_KEY'));assert.ok(cut.length>1000);
  const used=new Set([...source.matchAll(/\bT\('([A-Za-z]+)'/g)].map(m=>m[1])),copy=vm.runInNewContext('(()=>{'+cut.slice(0,cut.lastIndexOf(';')+1)+'return copy;})()',{});assert.ok(Object.keys(copy).length>200);
  for(const [k,v] of Object.entries(copy)){assert.equal(v.length,4,k);for(const text of v)assert.ok(typeof text==='string'&&text.trim(),k);const marks=v.map(t=>(t.match(/\{[a-z]+\}/g)||[]).sort().join());assert.equal(new Set(marks).size,1,k+' has the same places in every language');}
  for(const k of used)assert.ok(copy[k],'no text for '+k);
});
