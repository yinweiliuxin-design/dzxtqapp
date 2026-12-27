/* Follows, saves, quotes, replies, notices and the block list of the music community. Both editions run
   these rules on their own database. Quotes and replies wait for the same review as every other post and
   comment. An author is shown to other people under a random key, never under the account id. */
const socialViews=['discover','following','clips','saved','notifications','blocks','author','post','comments'];
const socialOwn=['following','saved','notifications','blocks'],socialSorts=['latest','popular','oldest'];
export const SOCIAL_LIMITS=Object.freeze({page:50,blocks:500,quoteText:5000,replyText:1000,excerpt:80});
const socialNow=()=>new Date().toISOString();
const socialNewKey="lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-'||hex(randomblob(2))||'-'||hex(randomblob(2))||'-'||hex(randomblob(6)))";
export async function socialProfile(db,userId){
  await db.prepare('INSERT OR IGNORE INTO community_social_profiles (user_id,public_key,created_at) SELECT id,'+socialNewKey+',? FROM community_users WHERE id=?').bind(socialNow(),userId).run();
  return db.prepare('SELECT public_key FROM community_social_profiles WHERE user_id=?').bind(userId).first('public_key');
}
// A block works both ways: neither person sees the other's posts, comments or notices. `me` is the viewer's id.
export const socialUnblocked=(user,me='me.id')=>`NOT EXISTS (SELECT 1 FROM community_blocks b WHERE (b.blocker_id=${me} AND b.blocked_id=${user}) OR (b.blocker_id=${user} AND b.blocked_id=${me}))`;
export async function socialBlocked(db,a,b){return Boolean(a&&b&&await db.prepare('SELECT 1 AS blocked FROM community_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)').bind(a,b,b,a).first());}

/* The queries below start from `me`, a single row that holds the viewer's id (empty for a guest). */
export const socialPostVisible=`p.status='published' AND u.disabled=0 AND ${socialUnblocked('p.user_id')}`;
// Other people's published comments, and the viewer's own ones with their review status.
export const socialCommentVisible=`(c.status='published' AND cu.disabled=0 OR c.user_id=me.id AND c.status<>'deleted') AND ${socialUnblocked('c.user_id')}`;
const socialPostSelect=`SELECT p.*,u.name AS author_name,s.public_key AS author_key,q.source_post_id AS quote_id,
  (SELECT COUNT(*) FROM community_likes l WHERE l.post_id=p.id) AS like_count,
  EXISTS(SELECT 1 FROM community_likes l WHERE l.post_id=p.id AND l.user_id=me.id) AS liked_by_me,
  EXISTS(SELECT 1 FROM community_bookmarks m WHERE m.post_id=p.id AND m.user_id=me.id) AS saved_by_me,
  EXISTS(SELECT 1 FROM community_follows f WHERE f.followed_id=p.user_id AND f.follower_id=me.id) AS followed_by_me,
  (SELECT COUNT(*) FROM community_comments c JOIN community_users cu ON cu.id=c.user_id WHERE c.post_id=p.id AND ${socialCommentVisible}) AS comment_count
  FROM (SELECT ? AS id) me JOIN community_posts p JOIN community_users u ON u.id=p.user_id
  LEFT JOIN community_social_profiles s ON s.user_id=p.user_id LEFT JOIN community_post_quotes q ON q.post_id=p.id `;
const socialCommentSelect=`SELECT c.*,cu.name AS author_name,s.public_key AS author_key,r.parent_comment_id,
  CASE WHEN parent.status='published' AND pu.disabled=0 AND ${socialUnblocked('parent.user_id')} THEN pu.name END AS parent_name
  FROM (SELECT ? AS id) me JOIN community_comments c JOIN community_users cu ON cu.id=c.user_id
  LEFT JOIN community_social_profiles s ON s.user_id=c.user_id LEFT JOIN community_comment_replies r ON r.comment_id=c.id
  LEFT JOIN community_comments parent ON parent.id=r.parent_comment_id LEFT JOIN community_users pu ON pu.id=parent.user_id `;

// What each quote points at, as far as this person may see it.
export async function socialQuotes(db,me,ids){
  const out=new Map(ids.filter(Boolean).map(id=>[id,{postId:id,available:false}]));
  if(out.size)for(const row of (await db.prepare(`SELECT p.id,p.title,p.text,p.user_id,u.name,s.public_key FROM (SELECT ? AS id) me JOIN community_posts p JOIN community_users u ON u.id=p.user_id LEFT JOIN community_social_profiles s ON s.user_id=p.user_id WHERE p.id IN (SELECT value FROM json_each(?)) AND ${socialPostVisible}`).bind(me,JSON.stringify([...out.keys()])).all()).results)
    out.set(row.id,{postId:row.id,available:true,title:row.title,text:row.text,authorName:row.name,authorKey:row.public_key||await socialProfile(db,row.user_id)});
  return out;
}
async function socialPosts(db,rows,actor,h){
  const viewer=actor||{id:'',isAdmin:false},sources=await socialQuotes(db,viewer.id,rows.map(row=>row.quote_id)),out=[];
  for(const row of rows){
    const {comments,...item}=h.post(row,viewer);
    out.push({...item,moderationReason:item.isOwn?item.moderationReason:'',authorKey:row.author_key||await socialProfile(db,row.user_id),savedByMe:Boolean(row.saved_by_me),followedByMe:Boolean(row.followed_by_me),commentCount:Number(row.comment_count||0),
      quote:sources.get(row.quote_id)||null});
  }
  return out;
}
async function socialComments(db,rows,actor,h){
  const viewer=actor||{id:'',isAdmin:false},out=[];
  for(const row of rows){
    const item=h.comment(row,viewer);
    out.push({...item,moderationReason:item.isOwn?item.moderationReason:'',authorKey:row.author_key||await socialProfile(db,row.user_id),parentName:row.parent_name||null});
  }
  return out;
}
// The same answer whether a post was withdrawn, hidden or belongs to a block, so a block is never revealed.
async function socialReadable(db,id,actor,h){
  const row=await db.prepare(socialPostSelect+'WHERE p.id=? AND '+socialPostVisible).bind(actor?.id||'',h.id(id)).first();
  if(!row)h.fail(404,'POST_UNAVAILABLE','这条投稿现在看不到，可能已经撤回或隐藏。');return row;
}
async function socialPerson(db,key,h){return db.prepare('SELECT s.user_id,u.name,u.disabled FROM community_social_profiles s JOIN community_users u ON u.id=s.user_id WHERE s.public_key=?').bind(h.id(key)).first();}

/* Pages: the cursor names the last row of a page and only fits the list it came from. */
function socialCursor(value){return btoa(JSON.stringify(value)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');}
function socialReadCursor(value,filter,h){
  let cursor;try{if(value.length>1500||!/^[A-Za-z0-9_-]+$/.test(value))throw Error();cursor=JSON.parse(atob(value.replaceAll('-','+').replaceAll('_','/')));if(typeof cursor.at!=='string'||cursor.at.length>40||!Number.isFinite(Date.parse(cursor.at))||!Number.isSafeInteger(cursor.likes??0))throw Error();h.id(cursor.id);}catch{h.fail(422,'INVALID_CURSOR','分页位置无效，请刷新列表。');}
  if(cursor.filter!==filter)h.fail(422,'INVALID_CURSOR','列表条件已变化，请从第一页重新读取。');return cursor;
}
function socialPage(rows,limit,filter){const more=rows.length>limit,page=rows.slice(0,limit),last=page.at(-1);return {page,nextCursor:more?socialCursor({at:last.created_at,id:last.id,likes:Number(last.like_count||0),filter}):null};}

// Lists, single posts, comments, notices and the block list. `actor` is null for a guest.
export async function socialRead(params,db,actor,h){
  const view=params.get('view')||'discover',me=actor?.id||'';
  if(!socialViews.includes(view))h.fail(422,'INVALID_VIEW','列表类型无效。');
  if(socialOwn.includes(view)&&!actor)h.fail(401,'AUTH_REQUIRED','请先登录后查看此列表。');
  const viewerKey=actor?await socialProfile(db,me):null,out={ok:true,view,viewerKey};
  if(view==='blocks'){
    out.blocks=[];
    for(const row of (await db.prepare('SELECT s.public_key,b.blocked_id,b.created_at,u.name FROM community_blocks b JOIN community_users u ON u.id=b.blocked_id LEFT JOIN community_social_profiles s ON s.user_id=b.blocked_id WHERE b.blocker_id=? ORDER BY b.created_at DESC').bind(me).all()).results)out.blocks.push({authorKey:row.public_key||await socialProfile(db,row.blocked_id),name:row.name,createdAt:row.created_at});
    return out;
  }
  if(view==='post'){
    const post=await socialReadable(db,params.get('id')||'',actor,h),wanted=params.get('comment');
    const comment=wanted?await db.prepare(socialCommentSelect+'WHERE c.id=? AND c.post_id=? AND '+socialCommentVisible).bind(me,h.id(wanted),post.id).first():null;
    return {...out,post:(await socialPosts(db,[post],actor,h))[0],comment:comment?(await socialComments(db,[comment],actor,h))[0]:null};
  }
  const size=params.get('limit')||'20',limit=/^\d{1,2}$/.test(size)?Number(size):0;if(limit<1||limit>SOCIAL_LIMITS.page)h.fail(422,'INVALID_INPUT','每页数量须在 1 到 50 之间。');
  const q=h.text(params.get('q')||'',120),topic=params.get('topic')||'',sort=params.get('sort')||'latest',id=params.get('id')||'',authorKey=params.get('author')||'';
  if(topic&&!['practice','help','work'].includes(topic)||!socialSorts.includes(sort))h.fail(422,'INVALID_INPUT','话题或排序无效。');
  const filter=await h.hash({view,q,topic,sort,id,authorKey,viewerKey}),text=params.get('cursor'),cursor=text?socialReadCursor(text,filter,h):null;
  if(view==='comments'){
    const post=await socialReadable(db,id,actor,h),args=[me,post.id];if(cursor)args.push(cursor.at,cursor.at,cursor.id);
    const {page,nextCursor}=socialPage((await db.prepare(socialCommentSelect+'WHERE c.post_id=? AND '+socialCommentVisible+(cursor?' AND (c.created_at>? OR c.created_at=? AND c.id>?)':'')+' ORDER BY c.created_at,c.id LIMIT ?').bind(...args,limit+1).all()).results,limit,filter);
    return {...out,postId:post.id,comments:await socialComments(db,page,actor,h),nextCursor};
  }
  // New notices are collected with the first page of any list, so the number of unread ones is current.
  if(actor&&!cursor)await socialCollectNotices(db,me);
  if(actor)out.unreadCount=Number(await db.prepare('SELECT COUNT(*) AS total '+socialNoticeFrom+'WHERE n.read_at IS NULL AND '+socialNoticeVisible).bind(me).first('total'));
  if(view==='notifications')return {...out,...await socialNotices(db,me,{limit,cursor,filter})};
  const where=[socialPostVisible],args=[me];
  if(view==='author'){
    const person=await socialPerson(db,authorKey,h);if(!person||person.disabled||await socialBlocked(db,me,person.user_id))h.fail(404,'AUTHOR_UNAVAILABLE','这位琴友的投稿现在看不到。');
    out.author={authorKey,name:person.name,isOwn:person.user_id===me,followedByMe:Boolean(actor&&await db.prepare('SELECT 1 AS followed FROM community_follows WHERE follower_id=? AND followed_id=?').bind(me,person.user_id).first())};
    where.push('p.user_id=?');args.push(person.user_id);
  }
  if(view==='following')where.push('EXISTS(SELECT 1 FROM community_follows f WHERE f.follower_id=me.id AND f.followed_id=p.user_id)');
  if(view==='saved')where.push('EXISTS(SELECT 1 FROM community_bookmarks m WHERE m.user_id=me.id AND m.post_id=p.id)');
  if(view==='clips')where.push("EXISTS(SELECT 1 FROM json_each(p.attachments_json) a WHERE json_extract(a.value,'$.kind')='video')");
  if(topic){where.push('p.topic=?');args.push(topic);}
  if(q){where.push('(instr(lower(p.title),lower(?))>0 OR instr(lower(p.text),lower(?))>0 OR instr(lower(u.name),lower(?))>0)');args.push(q,q,q);}
  if(cursor){
    if(sort==='popular'){where.push('(like_count<? OR like_count=? AND (p.created_at<? OR p.created_at=? AND p.id<?))');args.push(cursor.likes,cursor.likes);}
    else where.push(sort==='oldest'?'(p.created_at>? OR p.created_at=? AND p.id>?)':'(p.created_at<? OR p.created_at=? AND p.id<?)');
    args.push(cursor.at,cursor.at,cursor.id);
  }
  const order={latest:'p.created_at DESC,p.id DESC',oldest:'p.created_at,p.id',popular:'like_count DESC,p.created_at DESC,p.id DESC'}[sort];
  const {page,nextCursor}=socialPage((await db.prepare(socialPostSelect+'WHERE '+where.join(' AND ')+' ORDER BY '+order+' LIMIT ?').bind(...args,limit+1).all()).results,limit,filter);
  return {...out,posts:await socialPosts(db,page,actor,h),nextCursor};
}

/* Notices are made from what really happened and is public now: an unlike, a withdrawal, a hidden post or a
   block takes the notice away again. The row in the database only remembers when it was read. */
async function socialCollectNotices(db,me){
  const insert=`INSERT OR IGNORE INTO community_notifications(id,user_id,actor_id,kind,event_key,post_id,comment_id,created_at) SELECT ${socialNewKey},me.id,actor.id,`,from=' FROM (SELECT ? AS id) me ',others=` AND actor.id<>me.id AND actor.disabled=0 AND ${socialUnblocked('actor.id')}`;
  await db.batch([
    db.prepare(insert+"'follow','follow:'||actor.id,NULL,NULL,f.created_at"+from+'JOIN community_follows f ON f.followed_id=me.id JOIN community_users actor ON actor.id=f.follower_id WHERE 1=1'+others).bind(me),
    db.prepare(insert+"'like','like:'||p.id||':'||actor.id,p.id,NULL,l.created_at"+from+"JOIN community_posts p ON p.user_id=me.id JOIN community_likes l ON l.post_id=p.id JOIN community_users actor ON actor.id=l.user_id WHERE p.status='published'"+others).bind(me),
    db.prepare(insert+"'quote','quote:'||p.id,p.id,NULL,p.created_at"+from+"JOIN community_posts source ON source.user_id=me.id JOIN community_post_quotes q ON q.source_post_id=source.id JOIN community_posts p ON p.id=q.post_id JOIN community_users actor ON actor.id=p.user_id WHERE source.status='published' AND p.status='published'"+others).bind(me),
    db.prepare(insert+"CASE WHEN parent.user_id=me.id THEN 'reply' ELSE 'comment' END,'comment:'||c.id,c.post_id,c.id,c.created_at"+from+"JOIN community_comments c ON c.post_id IN (SELECT id FROM community_posts WHERE user_id=me.id) OR c.id IN (SELECT r.comment_id FROM community_comment_replies r JOIN community_comments mine ON mine.id=r.parent_comment_id WHERE mine.user_id=me.id) JOIN community_posts p ON p.id=c.post_id JOIN community_users actor ON actor.id=c.user_id LEFT JOIN community_comment_replies r ON r.comment_id=c.id LEFT JOIN community_comments parent ON parent.id=r.parent_comment_id WHERE p.status='published' AND c.status='published'"+others).bind(me),
  ]);
}
const socialNoticeFrom=`FROM (SELECT ? AS id) me JOIN community_notifications n ON n.user_id=me.id JOIN community_users actor ON actor.id=n.actor_id LEFT JOIN community_social_profiles s ON s.user_id=n.actor_id LEFT JOIN community_posts p ON p.id=n.post_id LEFT JOIN community_users u ON u.id=p.user_id LEFT JOIN community_comments c ON c.id=n.comment_id `;
const socialNoticeVisible=`actor.disabled=0 AND ${socialUnblocked('n.actor_id')}
  AND (n.post_id IS NULL OR ${socialPostVisible}) AND (n.comment_id IS NULL OR c.status='published')
  AND (n.kind<>'follow' OR EXISTS(SELECT 1 FROM community_follows f WHERE f.follower_id=n.actor_id AND f.followed_id=me.id))
  AND (n.kind<>'like' OR EXISTS(SELECT 1 FROM community_likes l WHERE l.post_id=n.post_id AND l.user_id=n.actor_id))
  AND (n.kind<>'quote' OR EXISTS(SELECT 1 FROM community_post_quotes q JOIN community_posts source ON source.id=q.source_post_id WHERE q.post_id=n.post_id AND source.status='published'))`;
async function socialNotices(db,me,{limit,cursor,filter}){
  const args=[me];if(cursor)args.push(cursor.at,cursor.at,cursor.id);
  const {page,nextCursor}=socialPage((await db.prepare('SELECT n.*,actor.name AS actor_name,s.public_key AS actor_key,p.title AS post_title,p.text AS post_text,c.text AS comment_text '+socialNoticeFrom+'WHERE '+socialNoticeVisible+(cursor?' AND (n.created_at<? OR n.created_at=? AND n.id<?)':'')+' ORDER BY n.created_at DESC,n.id DESC LIMIT ?').bind(...args,limit+1).all()).results,limit,filter),notifications=[];
  const short=value=>{const all=Array.from(String(value||'').replace(/\s+/g,' ').trim());return all.length>SOCIAL_LIMITS.excerpt?all.slice(0,SOCIAL_LIMITS.excerpt).join('')+'…':all.join('');};
  for(const row of page)notifications.push({id:row.id,type:row.kind,actorName:row.actor_name,actorKey:row.actor_key||await socialProfile(db,row.actor_id),postId:row.post_id,postTitle:short(row.post_title||row.post_text),commentId:row.comment_id,commentText:short(row.comment_text),read:Boolean(row.read_at),createdAt:row.created_at});
  return {notifications,nextCursor};
}

async function socialRelate(db,actor,h,body){
  const now=socialNow();
  if(body.type==='notification-read'){
    h.keys(body,['type','id','all']);if((body.all===true)===(body.id!==undefined))h.fail(422,'INVALID_INPUT','请选择单条或全部通知。');
    if(body.all===true)await db.prepare('UPDATE community_notifications SET read_at=? WHERE user_id=? AND read_at IS NULL').bind(now,actor.id).run();
    else{const id=h.id(body.id);if(!await db.prepare('SELECT id FROM community_notifications WHERE id=? AND user_id=?').bind(id,actor.id).first())h.fail(404,'NOT_FOUND','通知不存在。');await db.prepare('UPDATE community_notifications SET read_at=? WHERE id=? AND user_id=? AND read_at IS NULL').bind(now,id,actor.id).run();}
    return {read:true};
  }
  if(body.type==='bookmark-set'){
    h.keys(body,['type','postId','saved']);const saved=h.bool(body.saved),postId=h.id(body.postId);
    if(saved){await socialReadable(db,postId,actor,h);await db.prepare('INSERT OR IGNORE INTO community_bookmarks(user_id,post_id,created_at) VALUES(?,?,?)').bind(actor.id,postId,now).run();}
    else await db.prepare('DELETE FROM community_bookmarks WHERE user_id=? AND post_id=?').bind(actor.id,postId).run();
    return {postId,saved};
  }
  if(body.type==='follow-set'){
    h.keys(body,['type','authorKey','followed']);const followed=h.bool(body.followed),person=await socialPerson(db,body.authorKey,h);
    if(!followed){if(person)await db.prepare('DELETE FROM community_follows WHERE follower_id=? AND followed_id=?').bind(actor.id,person.user_id).run();return {authorKey:body.authorKey,followed};}
    if(person?.user_id===actor.id)h.fail(422,'INVALID_INPUT','不能关注自己。');
    if(person&&await db.prepare('SELECT 1 AS blocked FROM community_blocks WHERE blocker_id=? AND blocked_id=?').bind(actor.id,person.user_id).first())h.fail(403,'USER_BLOCKED','先解除屏蔽，才能关注。');
    if(!person||person.disabled||await socialBlocked(db,actor.id,person.user_id))h.fail(404,'AUTHOR_UNAVAILABLE','这位琴友的投稿现在看不到。');
    await db.prepare('INSERT OR IGNORE INTO community_follows(follower_id,followed_id,created_at) VALUES(?,?,?)').bind(actor.id,person.user_id,now).run();return {authorKey:body.authorKey,followed};
  }
  if(body.type==='block-set'){
    h.keys(body,['type','authorKey','blocked']);const blocked=h.bool(body.blocked),person=await socialPerson(db,body.authorKey,h);
    if(!blocked){if(person)await db.prepare('DELETE FROM community_blocks WHERE blocker_id=? AND blocked_id=?').bind(actor.id,person.user_id).run();return {authorKey:body.authorKey,blocked};}
    if(!person)h.fail(404,'AUTHOR_UNAVAILABLE','这位琴友的投稿现在看不到。');if(person.user_id===actor.id)h.fail(422,'CANNOT_BLOCK_SELF','不能屏蔽自己。');
    const others=await db.prepare('SELECT COUNT(*) AS total FROM community_blocks WHERE blocker_id=? AND blocked_id<>?').bind(actor.id,person.user_id).first('total');
    if(others>=SOCIAL_LIMITS.blocks)h.fail(409,'BLOCK_LIMIT',`最多屏蔽 ${SOCIAL_LIMITS.blocks} 位用户，请先解除一些。`);
    await db.batch([db.prepare('INSERT OR IGNORE INTO community_blocks(blocker_id,blocked_id,created_at) VALUES(?,?,?)').bind(actor.id,person.user_id,now),db.prepare('DELETE FROM community_follows WHERE (follower_id=? AND followed_id=?) OR (follower_id=? AND followed_id=?)').bind(actor.id,person.user_id,person.user_id,actor.id)]);
    return {authorKey:body.authorKey,blocked};
  }
  return null;
}
/* A quote is a new post that points at another one; a reply is a comment that points at another one. */
async function socialWrite(db,actor,h,body){
  const quote=body.type==='quote-create';if(!quote&&body.type!=='reply-create')h.fail(422,'INVALID_ACTION','不支持的社区操作。');
  h.keys(body,['type','postId','text','clientRequestId',quote?'rightsConfirmed':'parentCommentId']);
  const text=h.text(body.text,quote?SOCIAL_LIMITS.quoteText:SOCIAL_LIMITS.replyText,1),requestId=h.id(body.clientRequestId),postId=h.id(body.postId),target=quote?postId:h.id(body.parentCommentId),table=quote?'community_posts':'community_comments';
  if(quote&&body.rightsConfirmed!==true)h.fail(422,'RIGHTS_REQUIRED','请确认你有权分享这些文字。');
  if(!(await h.settings(db))[quote?'postingEnabled':'commentsEnabled'])h.fail(403,'FEATURE_DISABLED','管理员暂时关闭了此功能。');
  const hash=await h.hash({kind:body.type,postId,target,text}),sent=()=>db.prepare(`SELECT id,status,version,request_hash FROM ${table} WHERE user_id=? AND client_request_id=?`).bind(actor.id,requestId).first();
  const answer=async row=>quote?{kind:'post',id:row.id,status:row.status,version:row.version}:{kind:'comment',...(await socialComments(db,[await db.prepare(socialCommentSelect+'WHERE c.id=?').bind(actor.id,row.id).first()],actor,h))[0]};
  const before=await sent();if(before){if(before.request_hash!==hash)h.fail(409,'IDEMPOTENCY_CONFLICT','同一提交编号已用于不同内容。');return answer(before);}
  const post=await socialReadable(db,postId,actor,h),id=crypto.randomUUID(),token=crypto.randomUUID(),now=socialNow();
  const open=`EXISTS(SELECT 1 FROM community_users WHERE id=? AND disabled=0) AND EXISTS(SELECT 1 FROM community_posts WHERE id=? AND status='published')`;
  let row;
  if(quote)row=db.prepare(`INSERT OR IGNORE INTO community_posts(id,user_id,client_request_id,request_hash,title,text,topic,attachments_json,rights_confirmed,status,version,moderation_reason,created_at,updated_at,mutation_token) SELECT ?,?,?,?,'',?,?,'[]',1,'pending',1,'',?,?,? WHERE ${open} AND COALESCE((SELECT posting_enabled FROM community_settings WHERE id='global'),1)=1`).bind(id,actor.id,requestId,hash,text,post.topic,now,now,token,actor.id,postId);
  else{
    const parent=await db.prepare('SELECT c.user_id FROM community_comments c JOIN community_users u ON u.id=c.user_id WHERE c.id=? AND c.post_id=? AND c.status=\'published\' AND u.disabled=0').bind(target,postId).first();
    if(!parent||await socialBlocked(db,actor.id,parent.user_id))h.fail(404,'COMMENT_UNAVAILABLE','这条评论现在看不到，不能回复。');
    row=db.prepare(`INSERT OR IGNORE INTO community_comments(id,post_id,user_id,client_request_id,request_hash,text,status,version,moderation_reason,created_at,updated_at,mutation_token) SELECT ?,?,?,?,?,?,'pending',1,'',?,?,? WHERE ${open} AND EXISTS(SELECT 1 FROM community_comments WHERE id=? AND status='published') AND COALESCE((SELECT comments_enabled FROM community_settings WHERE id='global'),1)=1`).bind(id,postId,actor.id,requestId,hash,text,now,now,token,actor.id,postId,target);
  }
  const link=db.prepare(`INSERT INTO ${quote?'community_post_quotes(post_id,source_post_id)':'community_comment_replies(comment_id,parent_comment_id)'} SELECT id,? FROM ${table} WHERE id=? AND mutation_token=?`).bind(target,id,token);
  try{await h.mutate(db,[row,link],actor,quote?'post':'comment',id,token,body.type,{status:'pending',target});}
  catch(error){const again=await sent();if(error.code==='CONFLICT'&&again?.request_hash===hash)return answer(again);throw error;}
  return answer({id,status:'pending',version:1});
}
export async function socialAct(db,actor,h,body){return {ok:true,result:await socialRelate(db,actor,h,body)||await socialWrite(db,actor,h,body)};}
