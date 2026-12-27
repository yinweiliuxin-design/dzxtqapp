'use strict';
/* Today's practice list ("今天练什么"): tuning, the spots of the practice log that need work most, then a whole tune. This file works out the list, keeps
   track of what is done and makes its words and HTML; no DOM, storage, microphone or network. client.js keeps the list with the settings. */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.SVDailyPlan=api;
})(globalThis,function(root){
  const MINUTES=[5,10,15,20],SPOTS=4,WHOLES=3,SPAN=2,LONGEST=5,AGO=3;
  const COPY={
    zh:{title:'今天练什么',head:n=>`今天练 ${n} 分钟`,left:n=>`还剩 ${n} 分钟`,start:'开始',go:'继续',limit:'每天最多',minutes:n=>`${n} 分钟`,ticked:'已完成',progress:(a,b)=>`${b} 项里完成了 ${a} 项`,
      done:'今天的练完了',doneText:'明天会按难点本重新排。',again:'再来一组',none:'第一次练，先走这三步',first:[['tuner','调好四根弦','G、D、A、E'],['single-open','跟一节空弦课','看老师怎么拉，再跟着慢慢拉'],['library','选一首曲子，跟奏一遍','从入门曲目开始就好']],noneText:'应用会记下哪几小节没拉准，再从中排出每天的练习单。',
      tune:'调好四根弦',strings:'G、D、A、E',spot:(song,name)=>`《${song}》${name}`,whole:song=>`《${song}》整首拉一遍`,joined:'看看接起来稳不稳',days:n=>`${n} 天没练了`,
      step:(i,n)=>`今天第 ${i} 项，共 ${n} 项`,about:n=>`大约练 ${n} 分钟`,spent:(m,n)=>`练了 ${m} 分钟，共 ${n} 分钟`,ready:'这一项完成了',tuning:'四根弦都调准后继续',tuned:'调好了，下一项',next:'下一项',skip:'先跳过',back:'回练习单'},
    en:{title:'What to practise today',head:n=>`Practise for ${n} minutes today`,left:n=>`${n} ${n===1?'minute':'minutes'} left`,start:'Start',go:'Continue',limit:'Daily limit',minutes:n=>`${n} min`,ticked:'done',progress:(a,b)=>`${a} of ${b} done`,
      done:'Done for today',doneText:'Tomorrow brings a new list from your trouble spots.',again:'One more list',none:'Your first three steps',first:[['tuner','Tune the four strings','G, D, A, E'],['single-open','Take one lesson on open strings','Watch how it is done, then play slowly along'],['library','Pick a tune and play along once','A beginner tune is a good start']],noneText:'The app notes which bars were not in tune and makes a short list from them every day.',
      tune:'Tune the four strings',strings:'G, D, A, E',spot:(song,name)=>`${song}: ${name}`,whole:song=>`${song}: play it all once`,joined:'See how it holds together',days:n=>`not played for ${n} days`,
      step:(i,n)=>`Today: ${i} of ${n}`,about:n=>`About ${n} ${n===1?'minute':'minutes'}`,spent:(m,n)=>`${m} of ${n} minutes done`,ready:'This one is done',tuning:'Go on when all four are in tune',tuned:'In tune, next',next:'Next',skip:'Skip for now',back:'Back to the list'},
    ja:{title:'今日の練習',head:n=>`今日は ${n} 分練習`,left:n=>`残り ${n} 分`,start:'始める',go:'続ける',limit:'1日の上限',minutes:n=>`${n} 分`,ticked:'完了',progress:(a,b)=>`${b} 項目中 ${a} 項目が完了`,
      done:'今日の分は終わりです',doneText:'明日は苦手ノートから新しく作ります。',again:'もう1セット',none:'はじめての3ステップ',first:[['tuner','4本の弦を調弦','G・D・A・E'],['single-open','開放弦のレッスンを1つ','弾き方を見てから、ゆっくり合わせます'],['library','曲を選び、一度合わせて弾く','入門の曲から始めましょう']],noneText:'合わなかった小節を記録し、そこから毎日の練習リストを作ります。',
      tune:'4本の弦を調弦',strings:'G・D・A・E',spot:(song,name)=>`「${song}」${name}`,whole:song=>`「${song}」を通して弾く`,joined:'つなげて弾けるか確かめる',days:n=>`${n} 日ぶり`,
      step:(i,n)=>`今日の ${i} / ${n} 項目`,about:n=>`約 ${n} 分`,spent:(m,n)=>`${n} 分のうち ${m} 分練習`,ready:'この項目は完了です',tuning:'4本とも合ったら次へ',tuned:'合った、次へ',next:'次へ',skip:'今はとばす',back:'リストに戻る'},
    de:{title:'Was heute üben?',head:n=>`Heute: ${n} Minuten`,left:n=>`Noch ${n} ${n===1?'Minute':'Minuten'}`,start:'Los geht’s',go:'Weiter',limit:'Tageslimit',minutes:n=>`${n} Min.`,ticked:'erledigt',progress:(a,b)=>`${a} von ${b} erledigt`,
      done:'Für heute geschafft',doneText:'Morgen gibt es eine neue Liste aus deinen schwierigen Stellen.',again:'Noch eine Runde',none:'Die ersten drei Schritte',first:[['tuner','Die vier Saiten stimmen','G, D, A, E'],['single-open','Eine Lektion auf leeren Saiten','Erst ansehen, dann langsam mitspielen'],['library','Ein Stück wählen und einmal mitspielen','Ein leichtes Stück ist ein guter Anfang']],noneText:'Die App merkt sich, welche Takte noch nicht sauber waren, und macht daraus jeden Tag eine kurze Liste.',
      tune:'Die vier Saiten stimmen',strings:'G, D, A, E',spot:(song,name)=>`${song}: ${name}`,whole:song=>`${song}: einmal ganz spielen`,joined:'Hält es im Zusammenhang?',days:n=>`${n} Tage nicht geübt`,
      step:(i,n)=>`Heute: ${i} von ${n}`,about:n=>`Etwa ${n} ${n===1?'Minute':'Minuten'}`,spent:(m,n)=>`${m} von ${n} Minuten geübt`,ready:'Das ist geschafft',tuning:'Weiter, wenn alle vier stimmen',tuned:'Gestimmt, weiter',next:'Weiter',skip:'Später',back:'Zur Liste'}
  };
  const copy=lang=>COPY[lang]||COPY.en;
  const pad=n=>String(n).padStart(2,'0'),day=(at=new Date())=>`${at.getFullYear()}-${pad(at.getMonth()+1)}-${pad(at.getDate())}`;
  // Whole calendar days between two moments, by the clock of this device.
  function daysSince(at,now){const from=new Date(at),noon=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate());return Math.max(0,Math.round((noon(now)-noon(from))/864e5))||0;}
  /* Every place that needs work, the most needed first. Two such bars side by side are one place, because the trouble often sits where they meet.
     Trouble seen several times counts a little more than trouble seen once, and a tune left alone for days moves up, so its spots get their turn as well. */
  function spots(tunes,now){
    const list=[];
    for(const tune of tunes){
      const days=daysSince(tune.at,now),left=root.SVPracticeLog.rows(tune.bars).filter(row=>row.weight).sort((a,b)=>b.weight-a.weight||a.bar-b.bar);
      while(left.length){
        const row=left.shift(),near=SPAN>1?left.findIndex(other=>Math.abs(other.bar-row.bar)===1):-1,other=near<0?row:left.splice(near,1)[0];
        list.push({tune,from:Math.min(row.bar,other.bar),to:Math.max(row.bar,other.bar),why:row.kind,note:row.note||null,days,need:row.weight+Math.min(row.marks.length,5)*.06+(days<AGO?0:Math.min(days-AGO+1,8)*.05)});
      }
    }
    return list.sort((a,b)=>b.need-a.need);
  }
  const about=(tune,kind)=>({kind,song:tune.song,meter:tune.meter,semitone:tune.semitone,tune:tune.tune});
  /* The list for one day. `tunes` come from the practice log, latest first: {id, song, meter, semitone, tune, at, bars, seconds()}, where `seconds()` is how
     long the whole tune takes once. `tuned` leaves the tuning out, for another list on the same day, and `except` the places and tunes that were finished already. Null when there is nothing to go by yet. */
  function build({minutes,tunes,now=new Date(),tuned=false,except=[]}){
    if(!tunes.length)return null;
    const items=[],finished=item=>except.some(other=>same(other,item)),found=spots(tunes,now).filter(({tune,from,to})=>!finished({...about(tune,'spot'),from,to}));let left=minutes;
    const add=item=>{items.push({...item,spent:0,done:false});left-=item.minutes;};
    const whole=(tune,most,joined)=>({...about(tune,'whole'),minutes:Math.max(1,Math.min(most,LONGEST,Math.ceil(tune.seconds()*1.5/60))),joined,days:joined?0:daysSince(tune.at,now)});
    if(!tuned)add({kind:'tune',minutes:1});
    let last=null;
    if(found.length&&left>1){
      last=whole(found[0].tune,left-3,true);if(finished(last))last=null;else left-=last.minutes;
      // The neediest place first; after that a tune that is not on the list yet goes before one that is.
      const wanted=Math.min(SPOTS,Math.max(1,Math.floor(left/3))),chosen=[],times=spot=>chosen.filter(other=>other.tune.id===spot.tune.id).length;
      while(chosen.length<wanted&&found.length){let best=0;found.forEach((spot,i)=>{if(times(spot)<times(found[best]))best=i;});chosen.push(found.splice(best,1)[0]);}
      const each=Math.floor(left/chosen.length),rest=left%chosen.length;
      chosen.forEach(({tune,from,to,why,note,days},i)=>add({...about(tune,'spot'),minutes:Math.min(LONGEST,each+(i<rest?1:0)),from,to,why,note,days}));
    }
    // Time that is left goes to whole tunes, the one not played for the longest time first.
    const used=new Set(items.filter(item=>item.song).map(item=>[item.song,item.meter,item.semitone].join('/'))),others=[...tunes].reverse().filter(tune=>!used.has(tune.id)&&!finished(about(tune,'whole')));
    let count=last?1:0;for(const tune of others){if(count>=WHOLES||left<1)break;const item=whole(tune,LONGEST,false);if(item.minutes>left&&items.length>1)continue;add({...item,minutes:Math.min(item.minutes,Math.max(1,left))});count++;}
    if(last){left+=last.minutes;add(last);}
    return {day:day(now),minutes,at:null,items};
  }
  const within=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
  function known(item,tunes){return tunes.find(tune=>tune.song===item.song&&tune.meter===item.meter&&tune.semitone===item.semitone&&tune.tune===item.tune);}
  /* The list kept for today, or null: none yet, one of another day, or damaged. Tunes that were deleted, rewritten or cleared from the log drop out. */
  function read(value,tunes,now=new Date()){
    if(!value||typeof value!=='object'||value.day!==day(now)||!MINUTES.includes(value.minutes)||!Array.isArray(value.items)||value.items.length>20)return null;
    const items=[];let at=null;
    value.items.forEach((item,i)=>{
      if(!item||typeof item!=='object'||!within(item.minutes,1,20)||!within(item.spent,0,86400)||typeof item.done!=='boolean')return;
      const basic={kind:item.kind,minutes:item.minutes,spent:item.spent,done:item.done};let kept=null;
      if(item.kind==='tune')kept=basic;
      else if(['spot','whole'].includes(item.kind)&&known(item,tunes)){
        const {song,meter,semitone,tune}=item,days=within(item.days,0,99999)?item.days:0;
        if(item.kind==='whole')kept={...basic,song,meter,semitone,tune,days,joined:item.joined===true};
        else if(within(item.from,1,32768)&&within(item.to,item.from,item.from+SPAN-1)){const note=item.note;kept={...basic,song,meter,semitone,tune,days,from:item.from,to:item.to,why:['often','last'].includes(item.why)&&/^[A-G][#b]?-?\d$/.test(note?.pitch)&&['low','high','other'].includes(note?.state)?item.why:'uneven',note:null};if(kept.why!=='uneven')kept.note={pitch:note.pitch,state:note.state};}
      }
      if(!kept)return;if(value.at===i)at=items.length;items.push(kept);
    });
    return items.some(item=>item.kind!=='tune')?{day:value.day,minutes:value.minutes,at,items}:null;
  }
  const same=(a,b)=>a.kind===b.kind&&a.song===b.song&&a.meter===b.meter&&a.semitone===b.semitone&&a.from===b.from&&a.to===b.to;
  /* Another number of minutes: what was finished today stays and counts, and the rest of the time is planned anew. Time already spent on an item that is
     still on the list is kept. */
  function resize(plan,options){
    const isTune=item=>item.kind==='tune',done=plan.items.filter(item=>item.done),left=options.minutes-total(done),tuned=!plan.items.some(item=>isTune(item)&&!item.done);
    const fresh=left<2?null:build({...options,minutes:left,tuned,except:done}),rest=(fresh?fresh.items:[]).map(item=>{const spent=plan.items.find(old=>same(old,item))?.spent||0;return {...item,spent,done:spent>=item.minutes*60};});
    const items=[...done,...rest].sort((a,b)=>isTune(b)-isTune(a));
    return items.some(item=>!isTune(item))?{day:day(options.now),minutes:options.minutes,at:null,items}:null;
  }
  const active=plan=>plan&&plan.at!==null?plan.items[plan.at]||null:null;
  const complete=plan=>plan.items.every(item=>item.done);
  // The first item still open after `from`; when there is none, the first one that was left out, or null when all are done.
  function open(plan,from=-1){const i=plan.items.findIndex((item,k)=>k>from&&!item.done);return i<0?plan.items.findIndex(item=>!item.done):i;}
  const isFor=(item,log)=>Boolean(item)&&item.kind!=='tune'&&item.song===log.song&&item.meter===log.meter&&item.semitone===log.semitone;
  /* A play-along of the tune that is on now: `seconds` of it, `from`–`to` the bars, `passed` when they were all in tune up to the last speed, `through` when the
     whole tune was played to its end. An item is done when that worked, or when its time is over. True when something changed. */
  function practised(plan,log,{seconds,from,to,passed=false,through=false}){
    const item=active(plan);if(!isFor(item,log)||!(seconds>0))return false;
    item.spent=Math.min(86400,Math.round(item.spent+seconds));
    if(item.kind==='whole'?through:passed&&from<=item.from&&to>=item.to)item.done=true;
    if(item.spent>=item.minutes*60)item.done=true;
    return true;
  }
  // Tried means a quarter of its time. Going on ticks what was tried, and the strings, which only the player can judge; anything else stays open for later.
  const tried=(item,spent=item.spent)=>spent>=item.minutes*15;
  function leave(plan){const item=active(plan);if(item&&(item.kind==='tune'||tried(item)))item.done=true;}
  // Seconds left for the item that is on now, or 0 when nothing should be cut short.
  const remaining=(plan,log)=>{const item=active(plan);return isFor(item,log)&&!item.done?Math.max(1,item.minutes*60-item.spent):0;};
  const E=value=>String(value).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  // `tunes` as above, with `title` and `name(pitch)`, which gives a written pitch as it is shown when the tune is transposed.
  function called(item,lang,tunes){
    const c=copy(lang);if(item.kind==='tune')return c.tune;
    const song=known(item,tunes)?.title||'';return item.kind==='whole'?c.whole(song):c.spot(song,root.SVNoteReview.passage(item.from,item.to,lang));
  }
  function reason(item,lang,tunes){
    const c=copy(lang),log=root.SVPracticeLog;if(item.kind==='tune')return c.strings;
    const parts=[item.kind==='spot'?log.says({kind:item.why,note:item.note},lang,known(item,tunes)?.name||(name=>name)):item.joined?c.joined:log.copy(lang).fine];
    if(item.days>=AGO)parts.push(c.days(item.days));return parts.join(' · ');
  }
  function total(items){return items.reduce((sum,item)=>sum+item.minutes,0);}
  // What is left in whole minutes; an item half done counts for its other half.
  const leftOver=plan=>plan.items.reduce((sum,item)=>sum+(item.done?0:Math.max(1,Math.ceil((item.minutes*60-item.spent)/60))),0);
  const button=(text,action,kind='primary',extra='')=>`<button type="button" class="button ${kind}" data-action="${action}"${extra}>${E(text)}</button>`;
  /* The card on the home page. `begun` is true once the first item was opened. */
  function card({lang,plan,tunes,minutes}){
    const c=copy(lang),frame=(heading,inner,side='')=>`<section class="panel daily-plan" id="daily-plan" data-i18n-ignore aria-label="${E(c.title)}"><div class="daily-head"><div><span class="eyebrow">${E(c.title)}</span><h3>${E(heading)}</h3></div>${side}</div>${inner}</section>`;
    if(!plan)return frame(c.none,`<ol class="daily-items">${c.first.map(([to,name,why],i)=>`<li><button type="button" class="daily-item${i?'':' is-next'}" ${to==='single-open'?`data-action="open-lesson" data-id="${to}"`:`data-go="${to}"`}><i aria-hidden="true">${i+1}</i><span><strong>${E(name)}</strong><small>${E(why)}</small></span><em aria-hidden="true">›</em></button></li>`).join('')}</ol><p class="daily-note">${E(c.noneText)}</p>`);
    const all=complete(plan),ticked=plan.items.filter(item=>item.done).length,whole=total(plan.items),share=Math.round(total(plan.items.filter(item=>item.done))/whole*100),begun=plan.at!==null||ticked>0,next=open(plan);
    const side=`<label class="daily-limit"><span>${E(c.limit)}</span><select data-pref="planMinutes">${MINUTES.map(n=>`<option value="${n}"${n===minutes?' selected':''}>${E(c.minutes(n))}</option>`).join('')}</select></label>`;
    const rows=plan.items.map((item,i)=>{const name=called(item,lang,tunes),why=reason(item,lang,tunes);return `<li><button type="button" class="daily-item${item.done?' is-done':i===next&&begun?' is-next':''}" data-action="plan-open" data-id="${i}" aria-label="${E([name,why,c.minutes(item.minutes),...(item.done?[c.ticked]:[])].join(lang==='zh'?'，':lang==='ja'?'、':', '))}"><i aria-hidden="true">${item.done?'✓':i+1}</i><span><strong>${E(name)}</strong><small>${E(why)}</small></span><em>${E(c.minutes(item.minutes))}</em></button></li>`;}).join('');
    return frame(all?c.done:c.head(whole),`<div class="daily-bar" role="img" aria-label="${E(c.progress(ticked,plan.items.length))}"><i style="width:${share}%"></i></div><ol class="daily-items">${rows}</ol><div class="daily-foot">${all?button(c.again,'plan-again','secondary'):button(begun?c.go:c.start,'plan-start')}<span>${E(all?c.doneText:begun?c.left(leftOver(plan)):'')}</span></div>`,side);
  }
  /* The line above the play buttons, or on top of the tuner: which item this is, how far it got, and the way to the next one. `live` adds the seconds of a round
     that is still going on. */
  function step({lang,plan,live=0}){
    const c=copy(lang),item=active(plan);if(!item)return '';
    const spent=item.spent+live,on=plan.items.findIndex((other,k)=>k>plan.at&&!other.done)>=0;
    const says=item.done?c.ready:item.kind==='tune'?c.tuning:spent>=60?c.spent(Math.min(item.minutes,Math.floor(spent/60)),item.minutes):c.about(item.minutes),label=!on?c.back:item.kind==='tune'?c.tuned:item.done||tried(item,spent)?c.next:c.skip;
    return `<div class="daily-step${item.done?' is-done':''}"><i aria-hidden="true">${item.done?'✓':plan.at+1}</i><div><strong>${E(c.step(plan.at+1,plan.items.length))}</strong><small>${E(says)}</small></div>${button(label,'plan-next',item.done||item.kind==='tune'?'primary':'secondary')}</div>`;
  }
  return {MINUTES,copy,day,daysSince,spots,build,read,resize,active,complete,open,isFor,practised,leave,remaining,called,reason,card,step};
});
