/* Compliance tools for administrators of the mainland edition (served only to whitelisted admin phones). */
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const E=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const KIND={api:'接口访问',register:'注册',login:'登录',logout:'退出','age-declared':'确认年龄段','content-blocked':'内容被拦截',block:'屏蔽用户',unblock:'解除屏蔽',export:'导出数据','deletion-requested':'申请注销','deletion-cancelled':'撤销注销','account-purged':'账号已删除','cn-setting':'合规设置','log-query':'日志查询','safety-error':'内容安全服务出错','purge-object-failed':'文件待清理'};
  const SUGGESTION={pass:'通过',review:'建议复核',block:'拦截',error:'服务出错',unchecked:'未检查'};
  const STATUS={draft:'草稿',pending:'待审',published:'已发布',rejected:'未通过',hidden:'已隐藏',deleted:'已删除','':'—'};
  const TARGET={post:'帖子',comment:'评论',profile:'昵称'};
  const PROVIDER={tencent:'腾讯云内容安全',aliyun:'阿里云内容安全'};
  let state=null;

  async function request(path,body){
    const options=body===undefined?{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}}:{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)};
    const response=await fetch(path,options);
    if(response.status===401){location.href='/login.html?return_to='+encodeURIComponent('/admin-cn.html');throw Error('请先登录管理员账号。');}
    const data=await response.json().catch(()=>null);
    if(!response.ok||!data?.ok)throw Error(data?.error?.message||'操作没有完成，请重试。');
    return data;
  }
  const time=value=>{const ms=Date.parse(value);return Number.isNaN(ms)?'':new Date(ms+8*3600000).toISOString().replace('T',' ').slice(0,16);};

  function paint(){
    const c=state.counts||{};
    $('cn-counts').innerHTML=[['待审帖子',c.postsPending],['待审评论',c.commentsPending],['待处理举报',c.reportsOpen],['近 7 天需留意的机审',c.needsAttention],['近 7 天拦截',c.blockedThisWeek],['屏蔽关系',c.blocks],['未满 14 周岁账号',c.childAccounts]]
      .map(([k,v])=>`<div><dt>${E(k)}</dt><dd>${E(v??0)}</dd></div>`).join('');
    const s=state.safety||{},k=state.keywords||{};
    $('cn-safety').innerHTML=[
      ['内容安全服务',s.configured?`${E(PROVIDER[s.provider]||s.provider)}（文字${s.images?'、图片':''}）`:'<span class="cn-warn">未接入</span>：现在只用关键词和人工审核'],
      ['图片检查',s.images?'提交审核时检查':'由人工审核'],
      ['视频检查','由人工审核'],
      ['关键词',k.error?`<span class="cn-warn">${E(k.error)}</span>`:`${E(k.count)} 个 · ${E(k.file)}${k.loadedAt?' · 读取于 '+E(time(k.loadedAt)):''}`],
    ].map(([a,b])=>`<div><dt>${E(a)}</dt><dd>${b}</dd></div>`).join('');
    const on=state.settings?.videoUploadsEnabled;
    $('cn-video-state').innerHTML=on?'<span class="cn-on">已开启</span>':'<span class="cn-off">已关闭</span>';
    $('cn-video-toggle').textContent=on?'关闭视频投稿':'开启视频投稿';
    $('cn-license').closest('label').hidden=Boolean(on);
    const rows=state.moderation||[];
    $('cn-moderation').innerHTML=rows.length?rows.map(r=>`<tr class="cn-${E(r.suggestion)}"><td>${E(time(r.createdAt))}</td><td>${E(TARGET[r.targetType]||r.targetType)}</td><td>${E(r.summary)}</td><td>${E(SUGGESTION[r.suggestion]||r.suggestion)}<small>${E(r.source==='none'?'':r.source)}</small></td><td>${E(r.labels.join('、'))}</td><td>${E(STATUS[r.status]??r.status)}</td></tr>`).join(''):'<tr><td colspan="6" class="cn-empty">还没有记录。</td></tr>';
    $('cn-logs-help').textContent=`日志保存 ${state.logRetentionDays} 天（不少于 6 个月），账号注销后也保存到期满。日期按北京时间；每次查询都会被记录。最多显示 500 条，导出 CSV 最多 2000 条。`;
  }

  async function load(){
    try{state=await request('/api/cn-admin/state');paint();$('cn-status').textContent='';$('cn-status').hidden=true;}
    catch(error){$('cn-status').hidden=false;$('cn-status').textContent=error.message;}
    finally{$('cn-main').setAttribute('aria-busy','false');}
  }

  $('cn-keyword-test').addEventListener('click',async()=>{
    const text=$('cn-keyword-text').value,out=$('cn-keyword-result');if(!text.trim()){out.textContent='请先输入文字。';return;}
    try{const r=await request('/api/cn-admin/keyword-test',{text});out.textContent=r.matches.length?'会被拦下，命中：'+r.matches.join('、'):'不会被关键词拦下。';out.className='cn-result '+(r.matches.length?'cn-warn':'cn-ok');}
    catch(error){out.textContent=error.message;out.className='cn-result cn-warn';}
  });

  $('cn-video-toggle').addEventListener('click',async()=>{
    const out=$('cn-video-result'),enable=!state.settings.videoUploadsEnabled;
    if(enable&&!$('cn-license').checked){out.textContent='开启前请先勾选许可证确认。';out.className='cn-result cn-warn';$('cn-license').focus();return;}
    $('cn-video-toggle').disabled=true;
    try{state=await request('/api/cn-admin/settings',{videoUploadsEnabled:enable,licenseConfirmed:enable?true:undefined});$('cn-license').checked=false;paint();out.textContent=enable?'已开启。':'已关闭。';out.className='cn-result cn-ok';}
    catch(error){out.textContent=error.message;out.className='cn-result cn-warn';}
    finally{$('cn-video-toggle').disabled=false;}
  });

  function query(){const params=new URLSearchParams();for(const [k,v] of new FormData($('cn-logs-form')))if(String(v).trim())params.set(k,String(v).trim());return params;}
  $('cn-logs-form').addEventListener('submit',async event=>{
    event.preventDefault();const out=$('cn-logs-result'),params=query();
    if(![...params.keys()].length){out.textContent='请至少填写一个条件。';out.className='cn-result cn-warn';return;}
    out.textContent='正在查询…';out.className='cn-result';
    try{
      const r=await request('/api/cn-admin/logs?'+params);
      out.textContent=(r.label?r.label+'：':'')+`共 ${r.count} 条${r.truncated?'（只取最新 2000 条）':''}${r.count>500?'，下面显示最新 500 条':''}。`;
      $('cn-logs').innerHTML=r.rows.length?r.rows.map(x=>`<tr><td>${E(x.beijingTime)}</td><td>${E(KIND[x.kind]||x.kind)}</td><td class="cn-mono">${E(String(x.accountId||'').slice(0,8))}</td><td class="cn-mono">${E(x.ip)}</td><td class="cn-mono">${E([x.method,x.path].filter(Boolean).join(' '))}</td><td>${E(x.status||'')}</td><td>${E(x.detail)}</td></tr>`).join(''):'<tr><td colspan="7" class="cn-empty">没有找到记录。</td></tr>';
    }catch(error){out.textContent=error.message;out.className='cn-result cn-warn';}
  });
  $('cn-logs-csv').addEventListener('click',async()=>{
    const out=$('cn-logs-result'),params=query();if(![...params.keys()].length){out.textContent='请至少填写一个条件。';out.className='cn-result cn-warn';return;}
    params.set('format','csv');
    try{
      const response=await fetch('/api/cn-admin/logs?'+params,{credentials:'same-origin',cache:'no-store'});
      if(!response.ok){const data=await response.json().catch(()=>null);throw Error(data?.error?.message||'导出没有完成。');}
      const name=/filename="([^"]+)"/.exec(response.headers.get('Content-Disposition')||'')?.[1]||'silvio-logs.csv';
      const url=URL.createObjectURL(await response.blob()),link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
      out.textContent='已导出 '+name+'。';out.className='cn-result cn-ok';
    }catch(error){out.textContent=error.message;out.className='cn-result cn-warn';}
  });

  load();
})();
