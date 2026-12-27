/* Follows, saves, quotes, replies, notices and the block list (worker/social.mjs), on the real migrations. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {handleAPI} from '../worker/community.mjs';
import {createD1,applyMigrations} from './d1-sqlite.mjs';

const origin='https://social.test',root=fileURLToPath(new URL('../',import.meta.url));
function env(t){const DB=createD1();applyMigrations(DB,join(root,'drizzle'));t.after(()=>DB.close());return {DB,ADMIN_USER_IDS:'["owner"]',BUCKET:{}};}
async function call(e,user,path,body,extra={}){
  const headers={...(user?{'oai-authenticated-user-id':user}:{}),...(body?{'Content-Type':'application/json',Origin:origin}:{}),...extra.headers};
  const response=await handleAPI(new Request(origin+path,{method:body?'POST':'GET',headers,...(body?{body:JSON.stringify(body)}:{})}),e);return {status:response.status,data:await response.json()};
}
const list=(e,user,query='')=>call(e,user,'/api/community/social'+query);
const act=(e,user,body,extra)=>call(e,user,'/api/community/social',body,extra);
const old=(e,user,body)=>call(e,user,'/api/community/action',body);
const state=async(e,user)=>(await call(e,user,'/api/community/state')).data;
const ids=rows=>rows.map(row=>row.id);
const count=(e,sql)=>e.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM '+sql).get().n;
async function done(promise){const r=await promise;assert.equal(r.status,200,JSON.stringify(r.data));return r.data.result;}
async function moderate(e,type,id,action='approve',reason){
  const row=e.DB.sqlite.prepare('SELECT version FROM '+(type==='post'?'community_posts':'community_comments')+' WHERE id=?').get(id);
  return done(call(e,'owner','/api/admin/action',{type:'moderate',targetType:type,id,version:row.version,action,...(reason?{reason}:{})}));
}
async function post(e,user='alice',extra={}){
  const saved=await done(old(e,user,{type:'post-save',clientRequestId:randomUUID(),title:'练琴记录',text:'公开短句练习',topic:'practice',...extra}));
  await done(old(e,user,{type:'post-submit',id:saved.id,version:saved.version}));return moderate(e,'post',saved.id);
}
async function comment(e,user,postId,text='公开问题'){return moderate(e,'comment',(await done(old(e,user,{type:'comment-create',postId,text,clientRequestId:randomUUID()}))).id);}
const reply=(e,user,postId,parentCommentId,text='我的回复')=>act(e,user,{type:'reply-create',postId,parentCommentId,text,clientRequestId:randomUUID()});
const quote=(e,user,postId,text='我的看法')=>act(e,user,{type:'quote-create',postId,text,clientRequestId:randomUUID(),rightsConfirmed:true});
const name=(e,user,value)=>done(old(e,user,{type:'profile-save',name:value}));
const keyOf=async(e,postId)=>(await list(e,null,'?view=post&id='+postId)).data.post.authorKey;

test('an author has a random public key; account ids never leave the server',async t=>{
  const e=env(t),p=await post(e,'PRIVATE-alice@example.test');await comment(e,'PRIVATE-bob@example.test',p.id);
  const guest=await list(e,null);assert.equal(guest.status,200);const row=guest.data.posts[0];
  assert.equal(row.id,p.id);assert.match(row.authorKey,/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);assert.equal(row.isOwn,false);assert.equal(row.savedByMe,false);assert.equal(row.followedByMe,false);
  assert.equal(row.clientRequestId,undefined);assert.equal(row.comments,undefined);assert.equal(row.commentCount,1);assert.equal(guest.data.viewerKey,null);assert.equal(guest.data.unreadCount,undefined);
  const again=await list(e,'PRIVATE-carol@example.test');assert.equal(again.data.posts[0].authorKey,row.authorKey);assert.notEqual(again.data.viewerKey,row.authorKey);assert.equal(again.data.unreadCount,0);
  await done(act(e,'PRIVATE-carol@example.test',{type:'follow-set',authorKey:row.authorKey,followed:true}));
  for(const query of ['','?view=comments&id='+p.id,'?view=post&id='+p.id,'?view=author&author='+row.authorKey,'?view=notifications','?view=blocks'])assert.ok(!JSON.stringify((await list(e,'PRIVATE-alice@example.test',query)).data).includes('PRIVATE-'),query||'discover');
  assert.equal(e.DB.sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
});

test('the guest address ignores a signed-in visitor and refuses personal lists and changes',async t=>{
  const e=env(t);await post(e);const before=count(e,'community_users');
  const guest=await list(e,'new-visitor','?guest=1');assert.equal(guest.status,200);assert.equal(guest.data.viewerKey,null);assert.equal(guest.data.posts[0].isOwn,false);assert.equal(count(e,'community_users'),before);
  for(const view of ['following','saved','notifications','blocks']){assert.equal((await list(e,'alice','?guest=1&view='+view)).status,401);const r=await list(e,null,'?view='+view);assert.equal(r.status,401);assert.equal(r.data.error.code,'AUTH_REQUIRED');}
  assert.equal((await act(e,null,{type:'notification-read',all:true})).status,401);
});

test('pages keep their order in all three sorts, without repeats',async t=>{
  const e=env(t),rows=[];for(let i=0;i<5;i++){const p=await post(e,'alice',{title:'短句 '+i,topic:i%2?'work':'practice'});rows.push(p.id);e.DB.sqlite.prepare('UPDATE community_posts SET created_at=? WHERE id=?').run('2026-11-23T10:00:0'+i+'.000Z',p.id);}
  for(const [i,fans] of [[1,['bob','carol']],[4,['bob']],[2,['carol']]])for(const user of fans)await done(old(e,user,{type:'like-set',postId:rows[i],liked:true}));
  async function all(query){const out=[];let cursor='';do{const r=await list(e,null,'?limit=2'+query+(cursor?'&cursor='+cursor:''));assert.equal(r.status,200,JSON.stringify(r.data));assert.ok(r.data.posts.length<=2);out.push(...ids(r.data.posts));cursor=r.data.nextCursor;}while(cursor);return out.map(id=>rows.indexOf(id));}
  assert.deepEqual(await all(''),[4,3,2,1,0]);assert.deepEqual(await all('&sort=oldest'),[0,1,2,3,4]);assert.deepEqual(await all('&sort=popular'),[1,4,2,3,0]);assert.deepEqual(await all('&topic=work'),[3,1]);
  const first=(await list(e,null,'?limit=2')).data.nextCursor;
  for(const query of ['?cursor=bad','?limit=0','?limit=51','?limit=x','?view=private','?topic=admin','?sort=best','?topic=work&limit=2&cursor='+first,'?sort=popular&limit=2&cursor='+first,'?view=post&id=nope'])assert.equal((await list(e,null,query)).status,422,query);
});

test('search looks at the title, the text and the author name',async t=>{
  const e=env(t);await name(e,'alice','琴友小安');const a=await post(e,'alice',{title:'Bow at the FROG',text:'一'}),b=await post(e,'bob',{title:'二',text:'三指 100% 准'});
  const find=async q=>ids((await list(e,null,'?q='+encodeURIComponent(q))).data.posts);
  assert.deepEqual(await find('bow at'),[a.id]);assert.deepEqual(await find('100%'),[b.id]);assert.deepEqual(await find('小安'),[a.id]);assert.deepEqual(await find("' OR 1=1 --"),[]);assert.deepEqual(await find('%'),[b.id],'a wildcard is an ordinary character');
});

test('the short-video list holds posts with a video only',async t=>{
  const e=env(t),plain=await post(e),clip=await post(e);
  e.DB.sqlite.prepare('UPDATE community_posts SET attachments_json=? WHERE id=?').run(JSON.stringify([{kind:'url',url:'https://a.example/'},{kind:'video',mediaId:'x'}]),clip.id);
  e.DB.sqlite.prepare('UPDATE community_posts SET attachments_json=? WHERE id=?').run(JSON.stringify([{kind:'url',url:'https://a.example/video'}]),plain.id);
  assert.deepEqual(ids((await list(e,null,'?view=clips')).data.posts),[clip.id]);
});

test('follows and saves belong to one account, may be sent twice, and never bring back a hidden post',async t=>{
  const e=env(t),p=await post(e),key=await keyOf(e,p.id),follow={type:'follow-set',authorKey:key,followed:true},save={type:'bookmark-set',postId:p.id,saved:true};
  for(const body of [follow,follow,save,save])await done(act(e,'bob',body));
  assert.equal(count(e,'community_follows'),1);assert.equal(count(e,'community_bookmarks'),1);
  for(const view of ['following','saved']){const row=(await list(e,'bob','?view='+view)).data.posts[0];assert.equal(row.id,p.id);assert.equal(row.savedByMe,true);assert.equal(row.followedByMe,true);assert.equal((await list(e,'carol','?view='+view)).data.posts.length,0);}
  await moderate(e,'post',p.id,'hide','测试撤回');
  for(const view of ['following','saved'])assert.equal((await list(e,'bob','?view='+view)).data.posts.length,0);
  assert.equal((await act(e,'bob',save)).status,404);await done(act(e,'bob',{...save,saved:false}));await done(act(e,'bob',{...follow,followed:false}));assert.equal(count(e,'community_follows'),0);assert.equal(count(e,'community_bookmarks'),0);
  assert.equal((await act(e,'alice',follow)).status,422,'nobody follows themselves');assert.equal((await act(e,'bob',{...follow,authorKey:randomUUID()})).status,404);
});

test('a block hides both people from each other everywhere, and an unblock restores it',async t=>{
  const e=env(t),mine=await post(e,'bob',{title:'乙的投稿'}),theirs=await post(e,'alice',{title:'甲的投稿'}),third=await post(e,'carol',{title:'丙的投稿'});await name(e,'alice','甲');
  const said=await comment(e,'alice',third.id,'甲的评论'),bobs=await comment(e,'bob',third.id,'乙的评论'),key=await keyOf(e,theirs.id),bobKey=await keyOf(e,mine.id),quoted=await done(quote(e,'carol',theirs.id));await moderate(e,'post',quoted.id);
  await done(act(e,'bob',{type:'follow-set',authorKey:key,followed:true}));await done(act(e,'alice',{type:'follow-set',authorKey:bobKey,followed:true}));await done(old(e,'bob',{type:'like-set',postId:theirs.id,liked:true}));
  assert.equal((await list(e,'alice','?view=notifications')).data.notifications.length,3,'two from the other person, one quote by a third');
  assert.equal((await act(e,'bob',{type:'block-set',authorKey:bobKey,blocked:true})).data.error.code,'CANNOT_BLOCK_SELF');
  await done(act(e,'bob',{type:'block-set',authorKey:key,blocked:true}));await done(act(e,'bob',{type:'block-set',authorKey:key,blocked:true}));
  assert.equal(count(e,'community_blocks'),1);assert.equal(count(e,'community_follows'),0,'both follows end');
  const blocks=(await list(e,'bob','?view=blocks')).data.blocks;assert.deepEqual(blocks.map(b=>[b.name,b.authorKey]),[['甲',key]]);assert.ok(Date.parse(blocks[0].createdAt));assert.deepEqual((await list(e,'alice','?view=blocks')).data.blocks,[],'the other person is not told');
  for(const [me,other,hiddenComment,authorKey] of [['bob',theirs,said,key],['alice',mine,bobs,bobKey]]){
    const feed=(await list(e,me)).data.posts,all=await state(e,me);
    assert.ok(!ids(feed).includes(other.id)&&ids(feed).includes(third.id),me);assert.ok(!ids(all.posts).includes(other.id)&&ids(all.posts).includes(third.id),me+' state');
    assert.equal(feed.find(p=>p.id===third.id).commentCount,1);assert.ok(!ids(all.posts.find(p=>p.id===third.id).comments).includes(hiddenComment.id));
    assert.ok(!ids((await list(e,me,'?view=comments&id='+third.id)).data.comments).includes(hiddenComment.id));
    assert.equal((await list(e,me,'?view=post&id='+third.id+'&comment='+hiddenComment.id)).data.comment,null);
    for(const query of ['?view=post&id='+other.id,'?view=comments&id='+other.id,'?view=author&author='+authorKey])assert.equal((await list(e,me,query)).status,404,query);
    for(const body of [{type:'like-set',postId:other.id,liked:true},{type:'comment-create',postId:other.id,text:'x',clientRequestId:randomUUID()}])assert.equal((await old(e,me,body)).status,404,body.type);
    for(const r of [await quote(e,me,other.id),await act(e,me,{type:'bookmark-set',postId:other.id,saved:true}),await reply(e,me,third.id,hiddenComment.id)])assert.equal(r.status,404,JSON.stringify(r.data));
  }
  assert.deepEqual((await list(e,'bob')).data.posts.find(p=>p.id===quoted.id).quote,{postId:theirs.id,available:false},'a quote by a third person does not show the blocked source');
  assert.deepEqual((await list(e,'alice','?view=notifications')).data.notifications.map(n=>n.type),['quote']);
  assert.equal((await act(e,'bob',{type:'follow-set',authorKey:key,followed:true})).data.error.code,'USER_BLOCKED','who blocked is told to unblock first');
  const refused=await act(e,'alice',{type:'follow-set',authorKey:bobKey,followed:true}),gone=await act(e,'alice',{type:'follow-set',authorKey:randomUUID(),followed:true});assert.equal(refused.status,404);assert.deepEqual(refused.data.error,gone.data.error,'a block looks like an account that is gone');
  assert.ok(ids((await list(e,null)).data.posts).includes(theirs.id),'everybody else still sees both');
  await done(act(e,'bob',{type:'block-set',authorKey:key,blocked:false}));assert.ok(ids((await list(e,'bob')).data.posts).includes(theirs.id));assert.ok(ids((await list(e,'alice')).data.posts).includes(mine.id));assert.deepEqual((await list(e,'bob','?view=blocks')).data.blocks,[]);
});

test('the block list ends at 500 people',async t=>{
  const e=env(t),p=await post(e),key=await keyOf(e,p.id),at=new Date().toISOString();await state(e,'bob');
  const user=e.DB.sqlite.prepare("INSERT INTO community_users(id,created_at,updated_at) VALUES(?,?,?)"),block=e.DB.sqlite.prepare("INSERT INTO community_blocks VALUES('bob',?,?)");for(let i=0;i<500;i++){user.run('u'+i,at,at);block.run('u'+i,at);}
  const r=await act(e,'bob',{type:'block-set',authorKey:key,blocked:true});assert.equal(r.status,409);assert.equal(r.data.error.code,'BLOCK_LIMIT');
  const blocks=(await list(e,'bob','?view=blocks')).data.blocks;assert.equal(blocks.length,500);assert.ok(blocks.every(row=>/^[a-f0-9-]{36}$/.test(row.authorKey)),'every entry can be unblocked');
});

test('a quote waits for review, shows its source, and stops showing it when the source is hidden',async t=>{
  const e=env(t),source=await post(e,'alice',{title:'原文标题',text:'原文内容',topic:'help'}),requestId=randomUUID(),body={type:'quote-create',postId:source.id,text:'我的看法',clientRequestId:requestId,rightsConfirmed:true};
  assert.equal((await act(e,'bob',{...body,rightsConfirmed:false})).data.error.code,'RIGHTS_REQUIRED');
  const sent=await done(act(e,'bob',body));assert.equal(sent.kind,'post');assert.equal(sent.status,'pending');assert.equal((await done(act(e,'bob',body))).id,sent.id,'sending twice makes one post');assert.equal((await act(e,'bob',{...body,text:'别的'})).status,409);
  assert.equal((await list(e,null)).data.posts.length,1);const own=(await state(e,'bob')).mine[0];assert.equal(own.status,'pending');assert.equal(own.quote.title,'原文标题');assert.equal(own.topic,'help','it stays in the topic of its source');
  const queue=(await call(e,'owner','/api/admin/state')).data.posts.find(p=>p.id===sent.id);assert.deepEqual(queue.quote,{title:'原文标题',text:'原文内容',authorName:'琴友',status:'published'});
  await moderate(e,'post',sent.id);let row=(await list(e,null)).data.posts.find(p=>p.id===sent.id);assert.equal(row.quote.available,true);assert.equal(row.quote.text,'原文内容');assert.match(row.quote.authorKey,/^[a-f0-9-]{36}$/);
  await moderate(e,'post',source.id,'hide','来源撤回');row=(await list(e,null)).data.posts[0];assert.deepEqual(row.quote,{postId:source.id,available:false});assert.deepEqual((await state(e,'bob')).mine[0].quote,{postId:source.id,available:false});assert.ok(!JSON.stringify((await call(e,null,'/api/community/public')).data).includes('原文内容'));
  assert.equal((await quote(e,'carol',source.id)).status,404);
});

test('replies: own ones are visible while they wait, others after review; a hidden parent is not named',async t=>{
  const e=env(t),p=await post(e);await name(e,'bob','小鲍');const parent=await comment(e,'bob',p.id,'父评论正文'),body={type:'reply-create',postId:p.id,parentCommentId:parent.id,text:'我的回复',clientRequestId:randomUUID()};
  const sent=await done(act(e,'carol',body));assert.equal(sent.kind,'comment');assert.equal(sent.status,'pending');assert.equal(sent.parentName,'小鲍');assert.equal((await done(act(e,'carol',body))).id,sent.id);
  const read=async user=>(await list(e,user,'?view=comments&id='+p.id)).data.comments;
  assert.deepEqual(ids(await read(null)),[parent.id]);assert.deepEqual((await read('carol')).map(c=>[c.id,c.status,c.isOwn]),[[parent.id,'published',false],[sent.id,'pending',true]]);assert.equal((await list(e,'carol')).data.posts[0].commentCount,2);
  const queue=(await call(e,'owner','/api/admin/state')).data.comments.find(c=>c.id===sent.id);assert.deepEqual(queue.parent,{text:'父评论正文',authorName:'小鲍',status:'published'});
  await moderate(e,'comment',sent.id);let row=(await read(null))[1];assert.equal(row.parentCommentId,parent.id);assert.equal(row.parentName,'小鲍');
  const other=await post(e,'bob');assert.equal((await act(e,'carol',{...body,postId:other.id,clientRequestId:randomUUID()})).status,404,'a reply stays under its own post');
  await moderate(e,'comment',parent.id,'hide','父评论撤回');const left=await read(null);assert.deepEqual(ids(left),[sent.id]);assert.equal(left[0].parentName,null);assert.equal(left[0].parentCommentId,parent.id);
  assert.equal((await reply(e,'bob',p.id,parent.id)).status,404);
});

test('comments load in pages, oldest first',async t=>{
  const e=env(t),p=await post(e),made=[];for(let i=0;i<5;i++){const c=await comment(e,'bob',p.id,'第 '+i+' 条');made.push(c.id);e.DB.sqlite.prepare('UPDATE community_comments SET created_at=? WHERE id=?').run('2026-11-23T10:00:0'+i+'.000Z',c.id);}
  const seen=[];let cursor='';do{const r=await list(e,null,'?view=comments&limit=2&id='+p.id+(cursor?'&cursor='+cursor:''));assert.equal(r.data.postId,p.id);seen.push(...ids(r.data.comments));cursor=r.data.nextCursor;}while(cursor);
  assert.deepEqual(seen,made);
});

test('notices say who did what, open the right place, and disappear with the thing they are about',async t=>{
  const e=env(t),p=await post(e,'alice',{title:'长弓练习'});await name(e,'bob','小鲍');const key=await keyOf(e,p.id),inbox=async(user='alice')=>(await list(e,user,'?view=notifications')).data,types=data=>data.notifications.map(n=>n.type).sort();
  await done(act(e,'bob',{type:'follow-set',authorKey:key,followed:true}));await done(old(e,'bob',{type:'like-set',postId:p.id,liked:true}));const c=await comment(e,'bob',p.id,'这一弓\n很稳'),mine=await comment(e,'alice',p.id,'谢谢');
  const r=await done(reply(e,'bob',p.id,mine.id,'不客气'));assert.equal((await inbox()).unreadCount,3,'a reply that waits for review is not announced');await moderate(e,'comment',r.id);const q=await done(quote(e,'bob',p.id));await moderate(e,'post',q.id);
  let data=await inbox();assert.deepEqual(types(data),['comment','follow','like','quote','reply']);assert.equal(data.unreadCount,5);assert.equal((await list(e,'alice')).data.unreadCount,5,'every list carries the number');assert.equal((await inbox('bob')).unreadCount,0,'own actions are not announced');
  const by=type=>data.notifications.find(n=>n.type===type);assert.ok(data.notifications.every(n=>n.actorName==='小鲍'&&n.actorKey&&!n.read));
  assert.equal(by('comment').commentId,c.id);assert.equal(by('comment').commentText,'这一弓 很稳');assert.equal(by('comment').postTitle,'长弓练习');assert.equal(by('reply').commentText,'不客气');assert.equal(by('quote').postId,q.id);assert.equal(by('follow').postId,null);
  const focus=(await list(e,'alice','?view=post&id='+p.id+'&comment='+r.id)).data;assert.equal(focus.post.id,p.id);assert.equal(focus.comment.text,'不客气');assert.equal(focus.comment.parentCommentId,mine.id);
  assert.equal((await act(e,'bob',{type:'notification-read',id:by('like').id})).status,404,'only the owner marks it');await done(act(e,'alice',{type:'notification-read',id:by('like').id}));assert.equal((await inbox()).unreadCount,4);
  for(const body of [{type:'notification-read'},{type:'notification-read',id:by('like').id,all:true}])assert.equal((await act(e,'alice',body)).status,422);
  await done(old(e,'bob',{type:'like-set',postId:p.id,liked:false}));data=await inbox();assert.ok(!types(data).includes('like'));assert.equal(data.unreadCount,4,'the number and the list agree');
  await done(act(e,'alice',{type:'notification-read',all:true}));assert.equal((await inbox()).unreadCount,0);
  await moderate(e,'comment',c.id,'hide','撤回');assert.deepEqual(types(await inbox()),['follow','quote','reply']);
  await done(act(e,'bob',{type:'follow-set',authorKey:key,followed:false}));await moderate(e,'post',p.id,'hide','撤回');assert.deepEqual(types(await inbox()),[],'nothing is left once the post is hidden');
});

test('notices load in pages without repeats',async t=>{
  const e=env(t),p=await post(e);for(let i=0;i<5;i++)await comment(e,'bob',p.id,'第 '+i+' 条');
  const seen=[];let cursor='';do{const r=(await list(e,'alice','?view=notifications&limit=2'+(cursor?'&cursor='+cursor:''))).data;assert.equal(r.unreadCount,5);seen.push(...ids(r.notifications));cursor=r.nextCursor;}while(cursor);assert.equal(new Set(seen).size,5);
});

test('an author page shows that person only',async t=>{
  const e=env(t),p=await post(e);await post(e,'bob');await name(e,'alice','小安');const key=await keyOf(e,p.id);
  let r=(await list(e,'bob','?view=author&author='+key)).data;assert.deepEqual(r.author,{authorKey:key,name:'小安',isOwn:false,followedByMe:false});assert.deepEqual(ids(r.posts),[p.id]);
  await done(act(e,'bob',{type:'follow-set',authorKey:key,followed:true}));assert.equal((await list(e,'bob','?view=author&author='+key)).data.author.followedByMe,true);assert.equal((await list(e,'alice','?view=author&author='+key)).data.author.isOwn,true);
  assert.equal((await list(e,null,'?view=author&author='+randomUUID())).status,404);
});

test('a suspended author disappears from every list and cannot act',async t=>{
  const e=env(t),p=await post(e),third=await post(e,'carol'),c=await comment(e,'alice',third.id),key=await keyOf(e,p.id);await done(old(e,'alice',{type:'like-set',postId:third.id,liked:true}));assert.equal((await list(e,'carol')).data.unreadCount,2);
  e.DB.sqlite.prepare("UPDATE community_users SET disabled=1 WHERE id='alice'").run();
  for(const user of [null,'bob']){assert.deepEqual(ids((await list(e,user)).data.posts),[third.id]);assert.deepEqual(ids((await state(e,user)).posts),[third.id]);assert.deepEqual((await list(e,user,'?view=comments&id='+third.id)).data.comments,[]);assert.equal((await list(e,user,'?view=author&author='+key)).status,404);}
  assert.equal((await list(e,'carol')).data.unreadCount,0);assert.equal((await reply(e,'bob',third.id,c.id)).status,404);assert.equal((await act(e,'alice',{type:'bookmark-set',postId:third.id,saved:true})).status,403);
});

test('changes need the same site, JSON, the current account, known fields and open switches',async t=>{
  const e=env(t),p=await post(e),key=await keyOf(e,p.id),body={type:'follow-set',authorKey:key,followed:true};
  assert.equal((await act(e,'bob',body,{headers:{Origin:'https://attacker.test'}})).status,403);assert.equal((await act(e,'bob',body,{headers:{'Content-Type':'text/plain'}})).status,415);assert.equal((await act(e,'bob',body,{headers:{'X-Account-Id':'alice'}})).data.error.code,'STALE_USER');
  assert.equal((await act(e,'bob',{...body,role:'admin'})).status,422);assert.equal((await act(e,'bob',{type:'post-delete',id:p.id})).status,422);assert.equal((await act(e,'bob',{...body,followed:1})).status,422);
  const c=await comment(e,'bob',p.id),s=(await call(e,'owner','/api/admin/state')).data.settings;await done(call(e,'owner','/api/admin/action',{type:'settings-save',...Object.fromEntries(Object.entries(s).filter(([k])=>!['updatedAt','catalogHiddenIds'].includes(k))),postingEnabled:false,commentsEnabled:false}));
  assert.equal((await quote(e,'carol',p.id)).data.error.code,'FEATURE_DISABLED');assert.equal((await reply(e,'carol',p.id,c.id)).data.error.code,'FEATURE_DISABLED');await done(act(e,'carol',body));
});

test('two deployments never share people, follows or keys',async t=>{
  const a=env(t),b=env(t),pa=await post(a),pb=await post(b),ka=await keyOf(a,pa.id),kb=await keyOf(b,pb.id);assert.notEqual(ka,kb);
  await done(act(a,'bob',{type:'follow-set',authorKey:ka,followed:true}));assert.equal((await list(a,'bob','?view=following')).data.posts.length,1);assert.equal((await list(b,'bob','?view=following')).data.posts.length,0);assert.equal((await act(b,'bob',{type:'follow-set',authorKey:ka,followed:true})).status,404);
});
