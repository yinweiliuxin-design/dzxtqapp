/* A few labelled example posts for the online preview, so that following, saving, quoting, replying and notices
 * have something to show. Written through the real API into an empty database and handed over as rows. */
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {createD1,applyMigrations} from '../../web-source/tests/d1-sqlite.mjs';
import {handleAPI} from '../../web-source/worker/community.mjs';
const tables=['community_users','community_social_profiles','community_posts','community_post_quotes','community_comments','community_comment_replies','community_likes','community_follows','community_notifications'];
export async function sampleCommunity(viewers){
  const DB=createD1();applyMigrations(DB,fileURLToPath(new URL('../../web-source/drizzle/',import.meta.url)));
  const env={DB,BUCKET:{},ADMIN_USER_IDS:'["sample-admin"]',CATALOG_SOURCE:[],LESSON_SOURCE:[],LESSON_MEDIA_PATHS:[]},origin='https://sample.invalid';
  const call=async(user,path,body)=>{const r=await handleAPI(new Request(origin+path,{method:body?'POST':'GET',headers:{'oai-authenticated-user-id':user,...(body?{'Content-Type':'application/json',Origin:origin}:{})},...(body?{body:JSON.stringify(body)}:{})}),env),data=await r.json();if(r.status!==200)throw Error(path+' '+r.status+' '+JSON.stringify(data));return data.result||data;};
  const act=(user,body)=>call(user,'/api/community/action',body),social=(user,body)=>call(user,'/api/community/social',body),id=()=>({clientRequestId:randomUUID()});
  const approve=(targetType,row)=>call('sample-admin','/api/admin/action',{type:'moderate',targetType,id:row.id,version:row.version,action:'approve'});
  const show=async(type,row,wait)=>{if(!wait)await approve(type,row);return row.id;};
  const post=async(user,topic,title,text)=>{const s=await act(user,{type:'post-save',...id(),title,text,topic}),sent=await act(user,{type:'post-submit',id:s.id,version:s.version});return show('post',{id:s.id,version:sent.version??s.version+1});};
  const comment=async(user,postId,text)=>show('comment',await act(user,{type:'comment-create',postId,text,...id()}));
  const reply=async(user,postId,parentCommentId,text)=>show('comment',await social(user,{type:'reply-create',postId,parentCommentId,text,...id()}));
  const quote=async(user,postId,text,wait)=>show('post',await social(user,{type:'quote-create',postId,text,rightsConfirmed:true,...id()}),wait);
  const [cheng,he,man,mira]=['sample-1','sample-2','sample-3','sample-4'];
  for(const [user,name] of [[cheng,'阿澄（示例）'],[he,'小禾（示例）'],[man,'慢慢拉（示例）'],[mira,'Mira（示例）']])await act(user,{type:'profile-save',name});
  const shift=await post(man,'help','换把总是滑过头，怎么练？','从第一把位换到第三把位，十次里有四五次会滑过头。先慢慢滑一遍再拉，会不会养成拖音的习惯？');
  const minuet=await post(cheng,'practice','《G大调小步舞曲》练到原速了','用“拉准就加速”练了一周。最难的是第五小节，手指要提前放到位，弓不要停。\n我的顺序：先只拉空弦的节奏，再加左手，最后连起来。');
  const vibrato=await post(he,'practice','先别急着揉弦','先把第一把位的音拉准，再学揉弦。我练了两个月，音准稳了很多。');
  await post(mira,'work','第一次把《茉莉花》完整拉下来','录下来听，第二句还是偏低。明天从第二句开始。');
  await quote(he,minuet,'第五小节我也卡了很久。换弦之前先把右手肘的高度调好，会轻松很多。');
  const slow=await comment(cheng,shift,'可以先只练左手，不拉弓，听滑到位的那一下。'),thumb=await comment(mira,shift,'大拇指别夹太紧，跟着手一起走。');
  await reply(man,shift,slow,'这个方法有用，谢谢！');await reply(he,shift,thumb,'我也是大拇指没跟上，改了以后好多了。');
  const elbow=await comment(man,minuet,'第五小节用几弓拉？');await reply(cheng,minuet,elbow,'一弓两个音，慢练的时候一弓一个音。');
  for(const [user,to] of [[he,shift],[mira,shift],[he,minuet],[man,minuet],[mira,minuet],[cheng,vibrato]])await act(user,{type:'like-set',postId:to,liked:true});
  await quote(mira,vibrato,'两个月就能稳下来吗？我练了半年还是会偏。',true);
  for(const viewer of viewers){const {viewerKey}=await call(viewer,'/api/community/social?view=discover');for(const user of [cheng,mira])await social(user,{type:'follow-set',authorKey:viewerKey,followed:true});}
  // The newest example is an hour old, the others follow at uneven distances.
  const now=Date.now();let back=60;for(const table of ['community_comments','community_posts'])for(const row of DB.sqlite.prepare(`SELECT id FROM ${table} ORDER BY rowid DESC`).all()){DB.sqlite.prepare(`UPDATE ${table} SET created_at=?,updated_at=? WHERE id=?`).run(...Array(2).fill(new Date(now-back*60000).toISOString()),row.id);back=Math.round(back*1.35+17);}
  DB.sqlite.prepare("DELETE FROM community_users WHERE id='sample-admin'").run();
  const rows=tables.map(name=>({name,rows:DB.sqlite.prepare(`SELECT * FROM ${name}`).all().map(row=>({...row}))}));DB.close();return {at:now,tables:rows};
}
