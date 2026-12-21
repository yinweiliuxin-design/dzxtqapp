/* Mainland community rules, applied around the shared community API (worker/community.mjs):
   - Under-14s and accounts that have not declared an age can only read the community.
   - Keyword list on drafts, posts, comments and nicknames; cloud content-safety check when content is
     submitted for review. Every post and comment still waits for a person to approve it.
   - Video uploads stay off until an administrator turns them on (they need a 视听节目 licence).
   - People can block an author: that author's posts and comments disappear from their feed.
   - Compliance tools for administrators: the video switch, machine-check results, keyword test
     and the network log search that the law requires to be kept for six months. */
import { randomUUID } from 'node:crypto';
import { AuthError, normalisePhone, maskPhone } from './auth.mjs';
import { worst } from './moderation.mjs';

const fail=(status,code,message)=>{throw new AuthError(status,code,message);};
const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const READ_ONLY_TYPES=new Set(['post-save','post-submit','comment-create','like-set','profile-save']);
const MAX_BLOCKS=500;
export const CHECKS_PER_HOUR=60; // paid content-safety calls per account
export const COPY=Object.freeze({
  child:'未满 14 周岁的用户只能浏览社区。',
  noAge:'请先确认年龄段，确认后才能发帖、评论和点赞。',
  blocked:'内容包含不允许发布的信息，请修改后再提交。',
  blockedName:'昵称包含不允许使用的内容，请换一个。',
  blockedImage:'图片未通过内容安全检查，请更换后再提交。',
  video:'视频投稿暂未开放。请移除视频后再保存或提交。',
  videoUpload:'视频投稿暂未开放。',
});

async function readAll(body){
  if(!body)return Buffer.alloc(0);
  if(Buffer.isBuffer(body)||body instanceof Uint8Array)return Buffer.from(body);
  if(typeof body.getReader==='function'){const parts=[];const reader=body.getReader();for(;;){const {done,value}=await reader.read();if(done)break;parts.push(Buffer.from(value));}return Buffer.concat(parts);}
  if(typeof body[Symbol.asyncIterator]==='function'){const parts=[];for await(const part of body)parts.push(Buffer.from(part));return Buffer.concat(parts);}
  return Buffer.from(await new Response(body).arrayBuffer());
}

function postText(row){
  let attachments=[];try{attachments=JSON.parse(row.attachments_json||'[]');}catch{}
  return [row.title,row.text,...attachments.flatMap(a=>a?.kind==='url'?[a.title,a.url]:a?.kind==='local'?[a.name]:[])].filter(Boolean).join('\n');
}
function draftText(body){
  const attachments=Array.isArray(body.attachments)?body.attachments:[];
  return [body.title,body.text,...attachments.flatMap(a=>a&&typeof a==='object'?(a.kind==='url'?[a.title,a.url]:a.kind==='local'?[a.name]:[]):[])].filter(v=>typeof v==='string').join('\n');
}
const hasVideo=list=>Array.isArray(list)&&list.some(a=>a&&a.kind==='video');

export function createCommunityGuard({db,config,auth,bucket,keywords,safety,now=()=>Date.now()}){
  const iso=ms=>new Date(ms).toISOString();

  function settings(){
    const row=db.get("SELECT video_uploads_enabled,updated_at FROM cn_settings WHERE id='global'");
    return {videoUploadsEnabled:Boolean(row?.video_uploads_enabled),updatedAt:row?.updated_at||null};
  }
  function readOnlyReason(account){
    if(!account||account.canPublish)return '';
    if(!account.ageGroup)return COPY.noAge;
    if(account.ageGroup==='child')return COPY.child;
    return '账号正在注销冷静期，撤销注销后才能发布内容。';
  }
  function refuse(account,ip,code,message,detail,status=422){
    auth.log({kind:'content-blocked',accountId:account?.id,ip,detail});
    fail(status,code,message);
  }

  async function machineCheck(text,images,dataId,accountId){
    const hits=keywords.match(text);
    if(hits.length)return {suggestion:'block',labels:['keyword'],source:'keywords',keywords:hits};
    if(safety.configured){
      const bucket='safety:'+accountId,at=now();
      if(db.get('SELECT COUNT(*) AS n FROM cn_rate_events WHERE bucket=? AND at>?',bucket,at-3600000).n>=CHECKS_PER_HOUR)fail(429,'RATE_LIMITED','提交太频繁，请过一会儿再试。');
      db.run('INSERT INTO cn_rate_events (bucket,at) VALUES (?,?)',bucket,at);
    }
    const results=[{...(await safety.text(text,dataId)),part:'text'}];
    for(const image of images)results.push({...(await image()),part:'image'});
    const result=worst(...results);
    return {suggestion:result.suggestion,labels:[...new Set(results.flatMap(r=>r.labels||[]))],source:safety.provider||'none',part:result.part,keywords:[]};
  }
  function record(targetType,targetId,result){
    db.run('INSERT INTO cn_moderation (target_type,target_id,source,suggestion,labels,created_at) VALUES (?,?,?,?,?,?)',targetType,String(targetId).slice(0,80),result.source,result.suggestion,result.labels.join(',').slice(0,300),iso(now()));
  }

  /* Runs before the shared API handles POST /api/community/action. Throws to refuse;
     returns a function that records the machine check once the API has accepted the action. */
  async function beforeAction(account,body,ip){
    if(!account||!body||typeof body.type!=='string')return null;
    const type=body.type,video=settings().videoUploadsEnabled;
    if(READ_ONLY_TYPES.has(type)&&!account.canPublish)fail(403,account.ageGroup==='child'?'MINOR_READ_ONLY':'AGE_REQUIRED',readOnlyReason(account));
    if(type==='profile-save'&&typeof body.name==='string'){
      const result=await machineCheck(body.name,[],'profile-'+account.id,account.id);
      if(result.suggestion==='block')refuse(account,ip,'CONTENT_BLOCKED',COPY.blockedName,`profile ${result.source} ${result.labels.join(',')}`);
      return ()=>record('profile',account.id,result);
    }
    if(type==='post-save'){
      if(!video&&hasVideo(body.attachments))fail(403,'VIDEO_DISABLED',COPY.video);
      // Drafts stay private, so only the keyword list runs here; the full check runs on submit.
      if(keywords.match(draftText(body)).length)refuse(account,ip,'CONTENT_BLOCKED',COPY.blocked,'post-save keywords');
      return null;
    }
    if(type==='post-submit'&&typeof body.id==='string'&&ID.test(body.id)){
      const row=db.get('SELECT id,user_id,title,text,attachments_json,status FROM community_posts WHERE id=?',body.id.toLowerCase());
      if(!row||row.user_id!==account.id||row.status!=='draft')return null;
      let attachments=[];try{attachments=JSON.parse(row.attachments_json||'[]');}catch{}
      if(!video&&hasVideo(attachments))fail(403,'VIDEO_DISABLED',COPY.video);
      const images=attachments.filter(a=>a?.kind==='media'&&ID.test(String(a.mediaId))).map(a=>async()=>{
        if(!safety.images)return {suggestion:'unchecked',labels:[]};
        const media=db.get('SELECT object_key FROM community_media WHERE id=? AND user_id=?',a.mediaId,account.id);if(!media)return {suggestion:'unchecked',labels:[]};
        try{const object=await bucket.get(media.object_key);if(!object)return {suggestion:'unchecked',labels:[]};return await safety.image(await readAll(object.body),'image-'+a.mediaId);}
        catch{return {suggestion:'error',labels:['storage-error']};}
      });
      const result=await machineCheck(postText(row),images,'post-'+row.id,account.id);
      if(hasVideo(attachments)&&result.suggestion==='pass'){result.suggestion='unchecked';result.labels.push('video-human-review');}
      if(result.suggestion==='block')refuse(account,ip,'CONTENT_BLOCKED',result.part==='image'?COPY.blockedImage:COPY.blocked,`post ${row.id} ${result.source} ${result.labels.join(',')}`);
      return ()=>record('post',row.id,result);
    }
    if(type==='comment-create'&&typeof body.text==='string'){
      const result=await machineCheck(body.text,[],'comment-'+account.id,account.id);
      if(result.suggestion==='block')refuse(account,ip,'CONTENT_BLOCKED',COPY.blocked,`comment ${result.source} ${result.labels.join(',')}`);
      return data=>{if(data?.result?.id)record('comment',data.result.id,result);};
    }
    return null;
  }

  function blockedContent(accountId){
    return {
      posts:new Set(db.all('SELECT p.id FROM community_posts p JOIN cn_blocks b ON b.blocked_id=p.user_id WHERE b.user_id=?',accountId).map(r=>r.id)),
      comments:new Set(db.all('SELECT c.id FROM community_comments c JOIN cn_blocks b ON b.blocked_id=c.user_id WHERE b.user_id=?',accountId).map(r=>r.id)),
    };
  }

  /* Adjusts a community state object from the shared API. scope: 'user' | 'public' | 'admin'. */
  function rewriteState(account,state,scope){
    if(!state||typeof state!=='object'||!state.settings||typeof state.settings!=='object')return state;
    const cn=settings();
    state.settings={...state.settings,videoUploadsEnabled:cn.videoUploadsEnabled,blockingEnabled:scope==='user'};
    if(scope==='admin')return state;
    const reason=scope==='user'?readOnlyReason(account):'';
    if(reason)Object.assign(state.settings,{postingEnabled:false,commentsEnabled:false,likesEnabled:false,readOnlyReason:reason});
    const hidden=scope==='user'&&account?blockedContent(account.id):{posts:new Set(),comments:new Set()};
    const clean=post=>{
      if(!cn.videoUploadsEnabled&&Array.isArray(post.attachments))post.attachments=post.attachments.filter(a=>a?.kind!=='video');
      if(Array.isArray(post.comments))post.comments=post.comments.filter(c=>!hidden.comments.has(c.id));
      return post;
    };
    if(Array.isArray(state.posts))state.posts=state.posts.filter(p=>!hidden.posts.has(p.id)).map(clean);
    if(Array.isArray(state.mine))state.mine=state.mine.map(clean);
    return state;
  }

  /* Video and image upload gates, checked before the request reaches the shared API. */
  function gate(method,pathname,account){
    const cn=settings(),write=!['GET','HEAD'].includes(method);
    if(pathname==='/api/community/videos'&&write&&!cn.videoUploadsEnabled)fail(403,'VIDEO_DISABLED',COPY.videoUpload);
    if(/^\/api\/community\/videos\/[^/]+$/.test(pathname)&&!write&&!cn.videoUploadsEnabled&&!account?.isAdmin)fail(403,'VIDEO_DISABLED',COPY.videoUpload);
    if((pathname==='/api/community/media'||pathname==='/api/community/videos')&&write&&account&&!account.canPublish)fail(403,account.ageGroup==='child'?'MINOR_READ_ONLY':'AGE_REQUIRED',readOnlyReason(account));
  }

  function blockList(accountId){
    return db.all('SELECT b.id,b.created_at,u.name FROM cn_blocks b LEFT JOIN community_users u ON u.id=b.blocked_id WHERE b.user_id=? ORDER BY b.created_at DESC',accountId)
      .map(r=>({id:r.id,name:r.name||'琴友',createdAt:r.created_at}));
  }

  async function blocksRoute(ctx){
    const account=ctx.account;if(!account)fail(401,'AUTH_REQUIRED','请先登录。');
    if(ctx.method==='GET')return {body:{ok:true,blocks:blockList(account.id)}};
    if(ctx.method!=='POST')fail(405,'METHOD_NOT_ALLOWED','请求方法不支持。');
    const body=await ctx.readJson();
    if(body.action==='block'){
      if(!['post','comment'].includes(body.targetType)||typeof body.targetId!=='string'||!ID.test(body.targetId))fail(422,'INVALID_INPUT','屏蔽对象无效。');
      const table=body.targetType==='post'?'community_posts':'community_comments';
      const target=db.get(`SELECT user_id FROM ${table} WHERE id=? AND status='published'`,body.targetId.toLowerCase());
      if(!target)fail(404,'NOT_FOUND','内容不存在或已不再公开。');
      if(target.user_id===account.id)fail(422,'CANNOT_BLOCK_SELF','不能屏蔽自己。');
      if(db.get('SELECT COUNT(*) AS n FROM cn_blocks WHERE user_id=?',account.id).n>=MAX_BLOCKS&&!db.get('SELECT 1 AS x FROM cn_blocks WHERE user_id=? AND blocked_id=?',account.id,target.user_id))fail(409,'BLOCK_LIMIT',`最多屏蔽 ${MAX_BLOCKS} 位用户，请先解除一些。`);
      db.run('INSERT OR IGNORE INTO cn_blocks (id,user_id,blocked_id,created_at) VALUES (?,?,?,?)',randomUUID(),account.id,target.user_id,iso(now()));
      auth.log({kind:'block',accountId:account.id,ip:ctx.ip,detail:body.targetType+' '+body.targetId});
    }else if(body.action==='unblock'){
      if(typeof body.id!=='string'||!ID.test(body.id))fail(422,'INVALID_INPUT','记录编号无效。');
      if(db.run('DELETE FROM cn_blocks WHERE id=? AND user_id=?',body.id.toLowerCase(),account.id).changes)auth.log({kind:'unblock',accountId:account.id,ip:ctx.ip});
    }else fail(422,'INVALID_INPUT','不支持的操作。');
    return {body:{ok:true,blocks:blockList(account.id)}};
  }

  /* ---- Administrator compliance tools ---- */
  function moderationRows(){
    return db.all(`SELECT m.*,
        COALESCE(p.title,'') AS post_title,COALESCE(p.status,'') AS post_status,
        COALESCE(c.text,'') AS comment_text,COALESCE(c.status,'') AS comment_status
      FROM cn_moderation m
      LEFT JOIN community_posts p ON m.target_type='post' AND p.id=m.target_id
      LEFT JOIN community_comments c ON m.target_type='comment' AND c.id=m.target_id
      ORDER BY m.id DESC LIMIT 100`).map(r=>({
        id:r.id,targetType:r.target_type,targetId:r.target_type==='profile'?'':r.target_id,source:r.source,suggestion:r.suggestion,labels:r.labels?r.labels.split(','):[],createdAt:r.created_at,
        summary:(r.target_type==='post'?r.post_title:r.target_type==='comment'?r.comment_text:'昵称').slice(0,80),
        status:r.target_type==='post'?r.post_status:r.target_type==='comment'?r.comment_status:'',
      }));
  }
  function adminState(){
    const counts=db.get(`SELECT
      (SELECT COUNT(*) FROM community_posts WHERE status='pending') AS postsPending,
      (SELECT COUNT(*) FROM community_comments WHERE status='pending') AS commentsPending,
      (SELECT COUNT(*) FROM community_reports WHERE status='open') AS reportsOpen,
      (SELECT COUNT(*) FROM cn_moderation WHERE suggestion IN ('review','error','unchecked') AND created_at>=?) AS needsAttention,
      (SELECT COUNT(*) FROM cn_logs WHERE kind='content-blocked' AND at>=?) AS blockedThisWeek,
      (SELECT COUNT(*) FROM cn_blocks) AS blocks,
      (SELECT COUNT(*) FROM cn_accounts WHERE age_group='child') AS childAccounts`,iso(now()-7*86400000),iso(now()-7*86400000));
    return {ok:true,settings:settings(),safety:{provider:safety.provider||'',configured:Boolean(safety.configured),images:Boolean(safety.images)},keywords:keywords.info(),counts,moderation:moderationRows(),logRetentionDays:config.logRetentionDays};
  }
  const beijing=at=>{const ms=Date.parse(at);return Number.isNaN(ms)?'':new Date(ms+8*3600000).toISOString().replace('T',' ').slice(0,19);};
  function logQuery(params,ip,account){
    const where=[],args=[];let label='';
    const phone=params.get('phone')?.trim();
    if(phone){
      const normal=normalisePhone(phone);if(!normal)fail(422,'PHONE_INVALID','手机号格式不正确。');
      const hash=auth.phoneHash(normal),ids=new Set(db.all('SELECT id FROM cn_accounts WHERE phone_hash=?',hash).map(r=>r.id));
      for(const r of db.all("SELECT account_id FROM cn_logs WHERE kind='account-purged' AND detail LIKE ?",'%phone:'+hash+'%'))ids.add(r.account_id);
      if(!ids.size)return {rows:[],label:'手机号 '+maskPhone(normal)+' 没有找到账号'};
      where.push(`account_id IN (${[...ids].map(()=>'?').join(',')})`);args.push(...ids);label+='手机号 '+maskPhone(normal)+' ';
    }
    const id=params.get('account')?.trim();if(id){where.push('account_id=?');args.push(id.slice(0,80));label+='账号 '+id.slice(0,8)+' ';}
    const kind=params.get('kind')?.trim();if(kind){if(!/^[a-z-]{2,40}$/.test(kind))fail(422,'INVALID_INPUT','日志类型无效。');where.push('kind=?');args.push(kind);}
    const ipFilter=params.get('ip')?.trim();if(ipFilter){where.push('ip=?');args.push(ipFilter.slice(0,64));}
    const day=value=>{if(!value)return null;const at=Date.parse(value+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(at)||new Date(at).toISOString().slice(0,10)!==value)fail(422,'INVALID_INPUT','日期格式应为 YYYY-MM-DD。');return value;};
    const from=day(params.get('from')),to=day(params.get('to'));
    // Dates are Beijing time (UTC+8); the log stores UTC.
    if(from){where.push('at>=?');args.push(new Date(Date.parse(from+'T00:00:00+08:00')).toISOString());}
    if(to){where.push('at<?');args.push(new Date(Date.parse(to+'T00:00:00+08:00')+86400000).toISOString());}
    if(!where.length)fail(422,'FILTER_REQUIRED','请至少填写一个查询条件（手机号、账号、IP、类型或日期）。');
    const rows=db.all(`SELECT at,kind,account_id,ip,method,path,status,detail FROM cn_logs WHERE ${where.join(' AND ')} ORDER BY at DESC,id DESC LIMIT 2000`,...args)
      .map(r=>({at:r.at,beijingTime:beijing(r.at),kind:r.kind,accountId:r.account_id,ip:r.ip,method:r.method,path:r.path,status:r.status,detail:r.detail}));
    auth.log({kind:'log-query',accountId:account.id,ip,detail:(label+[kind,from,to].filter(Boolean).join(' ')).trim().slice(0,200)});
    return {rows,label:label.trim()};
  }
  // Spreadsheet-safe CSV: quote when needed, and neutralise cells that a spreadsheet would run as a formula.
  const csvCell=value=>{const text=String(value??''),safe=/^[=+\-@\t\r]/.test(text)?"'"+text:text;return /[",\n\r]/.test(safe)||safe!==text?'"'+safe.replace(/"/g,'""')+'"':safe;};

  async function adminRoute(ctx){
    const account=ctx.account;if(!account)fail(401,'AUTH_REQUIRED','请先登录管理员账号。');if(!account.isAdmin)fail(403,'ADMIN_REQUIRED','需要管理员权限。');
    const {method,pathname}=ctx;
    if(pathname==='/api/cn-admin/state'&&method==='GET')return {body:adminState()};
    if(pathname==='/api/cn-admin/settings'&&method==='POST'){
      const body=await ctx.readJson();
      if(typeof body.videoUploadsEnabled!=='boolean')fail(422,'INVALID_INPUT','开关必须为 true 或 false。');
      if(body.videoUploadsEnabled&&body.licenseConfirmed!==true)fail(422,'LICENSE_CONFIRM_REQUIRED','开启前请确认已取得《信息网络传播视听节目许可证》或已有合规的替代方案。');
      db.run("UPDATE cn_settings SET video_uploads_enabled=?,updated_at=?,updated_by=? WHERE id='global'",Number(body.videoUploadsEnabled),iso(now()),account.id);
      auth.log({kind:'cn-setting',accountId:account.id,ip:ctx.ip,detail:'videoUploadsEnabled='+body.videoUploadsEnabled});
      return {body:adminState()};
    }
    if(pathname==='/api/cn-admin/keyword-test'&&method==='POST'){
      const body=await ctx.readJson();if(typeof body.text!=='string'||body.text.length>5000)fail(422,'INVALID_INPUT','请输入 5000 字以内的文字。');
      return {body:{ok:true,matches:keywords.match(body.text),keywords:keywords.info()}};
    }
    if(pathname==='/api/cn-admin/logs'&&method==='GET'){
      const params=new URL(ctx.url).searchParams,{rows,label}=logQuery(params,ctx.ip,account);
      if(params.get('format')==='csv'){
        const columns=['beijingTime','at','kind','accountId','ip','method','path','status','detail'];
        const text='\ufeff'+[columns.join(','),...rows.map(r=>columns.map(c=>csvCell(r[c])).join(','))].join('\r\n')+'\r\n';
        return {raw:text,headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="silvio-logs-${new Date(now()).toISOString().slice(0,10).replace(/-/g,'')}.csv"`}};
      }
      return {body:{ok:true,label,count:rows.length,truncated:rows.length>=2000,rows:rows.slice(0,500)}};
    }
    fail(404,'NOT_FOUND','合规管理路由不存在。');
  }

  async function route(ctx){
    if(ctx.method==='POST'&&(ctx.headers.origin!==config.publicOrigin||ctx.headers['sec-fetch-site']==='cross-site'))fail(403,'FORBIDDEN_ORIGIN','请从当前站点提交操作。');
    if(ctx.pathname==='/api/community/blocks')return blocksRoute(ctx);
    return adminRoute(ctx);
  }

  return {settings,readOnlyReason,beforeAction,rewriteState,gate,route,blockList};
}
