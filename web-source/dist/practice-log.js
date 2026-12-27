'use strict';
/* The practice log ("难点本"): how each bar of a tune went in the last few play-alongs, kept on this device only, and which bar to practise first.
   One store plus the words and HTML for it; no DOM, microphone or network. The verdicts come from SVScoreModel.reviewNotes. */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.SVPracticeLog=api;
})(globalThis,function(root){
  const KEY='smartvio-practice-log-v1',RUNS=5,TUNES=40,LONGEST=300000;
  /* One mark is one play-along of one bar: '' when it was in tune, otherwise up to three written notes with what went wrong, worst first ("F#5l,G5h"). */
  const CODES={l:'low',h:'high',o:'other'},LETTERS={low:'l',high:'h',other:'o'},NOTE='[A-G][#b]?-?\\d[lho]',MARK=new RegExp(`^(?:${NOTE}(?:,${NOTE}){0,2})?$`);
  const COPY={
    zh:{title:'难点本',first:(song,n)=>`《${song}》今天先练第 ${n} 小节`,clean:song=>`《${song}》最近都拉准了`,only:name=>`${name}最近几次`,bar:n=>`第 ${n} 小节`,all:n=>`看全部 ${n} 小节`,
      steady:'一直很稳',good:'拉准了',better:'进步了',mostly:'基本拉准',uneven:'还不稳定',often:{low:n=>`常偏低：${n}`,high:n=>`常偏高：${n}`,other:n=>`常拉成别的音：${n}`},last:{low:n=>`上次偏低：${n}`,high:n=>`上次偏高：${n}`,other:n=>`上次拉成别的音：${n}`},
      runs:list=>`最近 ${list.length} 次，从早到晚：${list.join('、')}`,legend:'每个圆点是一次跟奏或慢慢认，右边是最近一次。没听清的小节不记。',intro:'打开曲子就知道先练哪里。',empty:'跟奏一次后，这里会记下哪几小节没拉准。',start:n=>`先练第 ${n} 小节`,fine:'最近都拉准了',
      count:n=>`${n} 首`,open:'去练',openTune:song=>`去练《${song}》`,shift:n=>`移调 ${n>0?'+':''}${n} 半音`,kept:'记录只保存在这台设备上。换手机前，用“作品备份与恢复”带走。',clear:'清空难点本',ask:'清空难点本？',askText:'所有曲子的小节记录都会删除，练习历史和录音不受影响。',cleared:'难点本已清空。',failed:'没有清空，请重试。'},
    en:{title:'Trouble spots',first:(song,n)=>`${song}: start with bar ${n} today`,clean:song=>`${song}: in tune lately`,only:name=>`${name}, last few times`,bar:n=>`Bar ${n}`,all:n=>`See all ${n} bars`,
      steady:'Always steady',good:'In tune',better:'Getting better',mostly:'Mostly in tune',uneven:'Not steady yet',often:{low:n=>`Often flat: ${n}`,high:n=>`Often sharp: ${n}`,other:n=>`Often another note: ${n}`},last:{low:n=>`Flat last time: ${n}`,high:n=>`Sharp last time: ${n}`,other:n=>`Another note last time: ${n}`},
      runs:list=>`Last ${list.length} ${list.length===1?'time':'times'}, oldest first: ${list.join(', ')}`,legend:'Each dot is one play-along or one round of finding notes; the one on the right is the latest. Bars that were not heard clearly are left out.',intro:'Open a tune and know where to start.',empty:'After a play-along, the bars that were not in tune are listed here.',start:n=>`Start with bar ${n}`,fine:'In tune lately',
      count:n=>`${n} ${n===1?'tune':'tunes'}`,open:'Practise',openTune:song=>`Practise ${song}`,shift:n=>`Transposed ${n>0?'+':''}${n}`,kept:'Kept on this device only. Before you change phones, take it along with “Back up and restore your work”.',clear:'Clear trouble spots',ask:'Clear all trouble spots?',askText:'The bar records of every tune will be deleted. Practice history and recordings stay.',cleared:'Trouble spots cleared.',failed:'Nothing was cleared. Try again.'},
    ja:{title:'苦手ノート',first:(song,n)=>`「${song}」今日は${n}小節目から`,clean:song=>`「${song}」最近はすべて合っています`,only:name=>`${name}の最近の結果`,bar:n=>`${n}小節目`,all:n=>`全 ${n} 小節を見る`,
      steady:'ずっと安定',good:'合いました',better:'良くなりました',mostly:'ほぼ合っています',uneven:'まだ不安定',often:{low:n=>`低めになりがち：${n}`,high:n=>`高めになりがち：${n}`,other:n=>`別の音になりがち：${n}`},last:{low:n=>`前回は低め：${n}`,high:n=>`前回は高め：${n}`,other:n=>`前回は別の音：${n}`},
      runs:list=>`最近 ${list.length} 回、古い順：${list.join('、')}`,legend:'丸ひとつが演奏または音さがし1回分で、右端が最新です。はっきり聞き取れなかった小節は記録しません。',intro:'曲を開けば、どこから練習するかが分かります。',empty:'マイクで合わせて弾くと、合わなかった小節がここに残ります。',start:n=>`${n}小節目から`,fine:'最近はすべて合っています',
      count:n=>`${n} 曲`,open:'練習する',openTune:song=>`「${song}」を練習する`,shift:n=>`移調 ${n>0?'+':''}${n} 半音`,kept:'記録はこの端末だけに保存されます。機種変更の前に「作品のバックアップと復元」で持ち出してください。',clear:'苦手ノートを消す',ask:'苦手ノートを消しますか？',askText:'すべての曲の小節の記録を削除します。練習履歴と録音は残ります。',cleared:'苦手ノートを消しました。',failed:'消せませんでした。もう一度お試しください。'},
    de:{title:'Schwierige Stellen',first:(song,n)=>`${song}: heute mit Takt ${n} beginnen`,clean:song=>`${song}: zuletzt alles sauber`,only:name=>`${name}, die letzten Male`,bar:n=>`Takt ${n}`,all:n=>`Alle ${n} Takte ansehen`,
      steady:'Immer sicher',good:'Sauber',better:'Wird besser',mostly:'Meist sauber',uneven:'Noch unsicher',often:{low:n=>`Oft zu tief: ${n}`,high:n=>`Oft zu hoch: ${n}`,other:n=>`Oft anderer Ton: ${n}`},last:{low:n=>`Zuletzt zu tief: ${n}`,high:n=>`Zuletzt zu hoch: ${n}`,other:n=>`Zuletzt anderer Ton: ${n}`},
      runs:list=>`${list.length===1?'Letztes Mal':`Letzte ${list.length} Male, ältestes zuerst`}: ${list.join(', ')}`,legend:'Jeder Punkt ist einmal Mitspielen oder Töne finden, rechts das letzte Mal. Takte, die nicht klar zu hören waren, fehlen.',intro:'Stück öffnen und wissen, wo du anfängst.',empty:'Nach dem Mitspielen stehen hier die Takte, die noch nicht sauber waren.',start:n=>`Mit Takt ${n} beginnen`,fine:'Zuletzt alles sauber',
      count:n=>`${n} ${n===1?'Stück':'Stücke'}`,open:'Üben',openTune:song=>`${song} üben`,shift:n=>`Transponiert ${n>0?'+':''}${n}`,kept:'Nur auf diesem Gerät gespeichert. Nimm es vor einem Gerätewechsel mit „Werke sichern und wiederherstellen“ mit.',clear:'Schwierige Stellen löschen',ask:'Alle schwierigen Stellen löschen?',askText:'Die Taktaufzeichnungen aller Stücke werden gelöscht. Übungsverlauf und Aufnahmen bleiben.',cleared:'Schwierige Stellen gelöscht.',failed:'Es wurde nichts gelöscht. Versuche es noch einmal.'}
  };
  const copy=lang=>COPY[lang]||COPY.en;
  const read=mark=>mark?mark.split(',').map(text=>({pitch:text.slice(0,-1),state:CODES[text.at(-1)]})):[];
  // The mark for a bar with these notes wrong, worst first.
  const write=notes=>[...new Set(notes.map(n=>n.pitch+LETTERS[n.state]))].slice(0,3).join(',');
  /* One mark for every bar of a play-along that can be judged: the player got to its end and at least half of its notes were heard clearly. */
  function marks(coverage,notes){
    const bars=new Map();
    coverage.plan.forEach((n,i)=>{
      if(!coverage.eligible[i])return;
      const bar=bars.get(n.bar)||{notes:0,heard:0,reached:true,wrong:[]},note=notes[i];bars.set(n.bar,bar);bar.notes++;
      if(!note)bar.reached=false;else if(note.state!=='unclear'){bar.heard++;if(note.state!=='ok')bar.wrong.push(note);}
    });
    const result={};
    for(const [bar,{notes:all,heard,reached,wrong}] of bars)if(reached&&heard*2>=all)result[bar]=write(wrong.sort((a,b)=>a.share-b.share));
    return result;
  }
  // Changes when the tune itself is rewritten, because its old bars then no longer say anything about the new ones.
  function fingerprint(text){let a=5381,b=52711;for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a,33)^c;b=Math.imul(b,31)^c;}return (a>>>0).toString(36)+(b>>>0).toString(36);}
  /* What the last marks of one bar (oldest first) say. `weight` is 0 when nothing needs work; otherwise recent play-alongs count more than old ones. */
  function verdict(list){
    const bad=list.filter(Boolean).length,last=list.at(-1);let clean=0;while(clean<list.length&&!list[list.length-1-clean])clean++;
    if(!bad)return {kind:list.length>=3?'steady':'good',weight:0};
    if(clean>=2&&(bad>=2||list[0])||list.length===2&&clean===1)return {kind:'better',weight:0};
    if(clean&&bad===1)return {kind:'mostly',weight:0};
    let sum=0,weight=0;list.forEach((mark,k)=>{sum+=2**k;if(mark)weight+=2**k;});weight/=sum;
    const times=new Map();for(const mark of [...list].reverse())for(const text of mark?mark.split(','):[])times.set(text,(times.get(text)||0)+1);
    const [text,count]=[...times].reduce((best,row)=>row[1]>best[1]?row:best),note=read(text)[0];
    if(count>1)return {kind:'often',note,weight};
    return last?{kind:'last',note:read(last)[0],weight}:{kind:'uneven',weight};
  }
  const rows=bars=>Object.keys(bars).map(Number).sort((a,b)=>a-b).map(bar=>({bar,marks:bars[bar],...verdict(bars[bar])}));
  // The bar to practise first: the most trouble lately, then the best known, then the earliest in the tune.
  const first=list=>list.filter(row=>row.weight).sort((a,b)=>b.weight-a.weight||b.marks.length-a.marks.length||a.bar-b.bar)[0]||null;
  const same=(a,b)=>a.song===b.song&&a.meter===b.meter&&a.semitone===b.semitone;
  const whole=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
  function tune(value){
    if(!value||typeof value!=='object'||typeof value.song!=='string'||!/^[a-zA-Z0-9_-]{1,160}$/.test(value.song)||!/^(?:[1-9]|1[0-2])\/(?:2|4|8|16)$/.test(value.meter)||!whole(value.semitone,-6,6)||typeof value.tune!=='string'||!/^[a-z0-9]{1,16}$/.test(value.tune)||typeof value.at!=='string'||value.at.length>40||!Number.isFinite(Date.parse(value.at))||!value.bars||typeof value.bars!=='object'||Array.isArray(value.bars))return null;
    const bars={};for(const [bar,list] of Object.entries(value.bars))if(/^\d{1,5}$/.test(bar)&&whole(Number(bar),1,32768)&&Array.isArray(list)&&list.length&&list.length<=RUNS&&list.every(mark=>typeof mark==='string'&&MARK.test(mark)))bars[Number(bar)]=[...list];
    return Object.keys(bars).length?{song:value.song,meter:value.meter,semitone:value.semitone,tune:value.tune,at:value.at,bars}:null;
  }
  // Reads a stored or restored log. Damaged tunes are left out; anything that is not a log of this version is refused.
  function validate(value){
    if(value?.schema!==1||!Array.isArray(value.tunes))throw Error('Invalid practice log');
    const tunes=[];for(const row of value.tunes.map(tune))if(row&&tunes.length<TUNES&&!tunes.some(other=>same(other,row)))tunes.push(row);
    return {schema:1,tunes};
  }
  function create(options={}){
    let storage;try{storage=options.storage===undefined?root.localStorage:options.storage;}catch{storage=null;}
    const now=options.now||(()=>new Date().toISOString());let text,state={schema:1,tunes:[]},writable=true;
    // Another tab or a restored backup may have changed the store, so it is read again whenever its text is different.
    function current(){
      let stored;try{stored=storage?.getItem(KEY)??null;}catch{return state;}
      if(stored!==text){text=stored;writable=true;state={schema:1,tunes:[]};if(stored!==null)try{state=validate(JSON.parse(stored));}catch{try{writable=!(JSON.parse(stored)?.schema>1);}catch{/* Not readable at all: start again. */}}}
      return state;
    }
    function record(entry,bars){
      const added=Object.entries(bars);if(!added.length)return false;
      const before=current(),old=before.tunes.find(row=>same(row,entry)),kept=old?.tune===entry.tune?old.bars:{},next={...kept};
      for(const [bar,mark] of added)next[bar]=[...(kept[bar]||[]),mark].slice(-RUNS);
      const row=tune({...entry,at:now(),bars:next});if(!row)return false;
      const tunes=[row,...before.tunes.filter(other=>!same(other,entry))].slice(0,TUNES);let packed=JSON.stringify({schema:1,tunes});
      while(packed.length>LONGEST&&tunes.length>1){tunes.pop();packed=JSON.stringify({schema:1,tunes});}
      state={schema:1,tunes};if(!writable)return false;
      try{storage.setItem(KEY,packed);text=packed;return true;}catch{return false;}
    }
    return {record,state:()=>JSON.parse(JSON.stringify(current())),
      bars(entry){const row=current().tunes.find(other=>same(other,entry));return row&&row.tune===entry.tune?row.bars:{};},
      clear(){try{storage.removeItem(KEY);text=null;state={schema:1,tunes:[]};writable=true;return {committed:true};}catch{return {committed:false};}}};
  }
  const E=value=>String(value).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const button=(text,action,kind,extra='')=>`<button type="button" class="button ${kind} small" data-action="${action}"${extra}>${E(text)}</button>`;
  // `name(pitch)` turns a written pitch into the one shown, which differs when the tune is transposed.
  function says(row,lang,name){const c=copy(lang),say=c[row.kind];return row.note?say[row.note.state](root.SVNoteReview.signs(name(row.note.pitch))):say;}
  function line(row,lang,name,alone){
    const review=root.SVNoteReview,states=row.marks.map(mark=>read(mark)[0]?.state||'ok');
    return `<li>${alone?'':`<span class="log-bar">${E(copy(lang).bar(row.bar))}</span>`}<span class="log-marks" role="img" aria-label="${E(copy(lang).runs(states.map(state=>review.label(state,lang))))}">${states.map(state=>`<i class="is-${state}">${review.MARKS[state]}</i>`).join('')}</span><span class="log-says">${E(says(row,lang,name))}</span></li>`;
  }
  /* The panel on the practice page. `focus` = {bar, last} while a few bars are being practised; `brief` folds the panel away while a fresh note-by-note result is on screen. */
  function panel({lang,title,bars,bpm,focus,brief,name}){
    const c=copy(lang),all=rows(bars),lines=list=>`<ul class="log-rows">${list.map(row=>line(row,lang,name)).join('')}</ul>`,signs=['ok','low','high','other'].map(state=>`<span>${root.SVNoteReview.MARKS[state]} ${E(root.SVNoteReview.label(state,lang))}</span>`).join(' '),legend=`<p class="help-text">${E(c.legend)}</p><p class="help-text log-signs">${signs}</p>`;
    if(focus){const chosen=all.filter(row=>row.bar>=focus.bar&&row.bar<=focus.last),alone=focus.bar===focus.last;return chosen.length?`<section class="practice-log"><h4>${E(c.only(root.SVNoteReview.passage(focus.bar,focus.last,lang,{title:true})))}</h4><ul class="log-rows">${chosen.map(row=>line(row,lang,name,alone)).join('')}</ul>${legend}</section>`:'';}
    if(!all.length)return '';
    const start=first(all),heading=start?c.first(title,start.bar):c.clean(title);
    if(brief)return `<details class="practice-log"><summary><strong>${E(c.title)}</strong> <span>${E(start?c.start(start.bar):c.fine)}</span></summary>${lines(all)}${legend}</details>`;
    // A long tune shows the bars that need work; the others are one tap away.
    const short=all.length<=6,shown=short?all:all.filter(row=>row.weight).sort((a,b)=>b.weight-a.weight).slice(0,4).sort((a,b)=>a.bar-b.bar);
    const pace=root.SVNoteReview.slower(bpm);
    return `<section class="practice-log" aria-label="${E(c.title)}"><span class="eyebrow">${E(c.title)}</span><h4>${E(heading)}</h4>${shown.length?lines(shown):''}${short?'':`<details><summary>${E(c.all(all.length))}</summary>${lines(all)}</details>`}${start?`<div class="note-review-actions">${button(root.SVNoteReview.only(start.bar,pace<bpm?pace:0,lang),'review-bar','primary',` data-bar="${start.bar}"`)}</div>`:''}${legend}</section>`;
  }
  // One tap from the top of the practice page to the panel, for a phone where the panel is further down.
  function hint({lang,bars,focus}){const start=focus?null:first(rows(bars));return start?button(copy(lang).start(start.bar)+' ↓','log-show','secondary log-hint'):'';}
  /* The panel on the settings page, above the practice history. `tunes` = [{id, title, date, semitone, bars, name}], latest first. */
  function overview({lang,tunes}){
    const c=copy(lang);
    const list=tunes.map(row=>{const start=first(rows(row.bars)),facts=[row.date,...(row.semitone?[c.shift(row.semitone)]:[]),...(start?[c.start(start.bar),says(start,lang,row.name)]:[c.fine])];return `<div class="saved-row"><div class="activity-left"><strong>${E(row.title)}</strong><small>${E(facts.join(' · '))}</small></div>${button(c.open,'log-open',start?'primary':'secondary',` data-id="${E(row.id)}" aria-label="${E(c.openTune(row.title))}"`)}</div>`;}).join('');
    return `<section class="panel" id="practice-log-overview" data-i18n-ignore><div class="panel-header"><h3>${E(c.title)}</h3>${tunes.length?`<span class="badge">${E(c.count(tunes.length))}</span>`:''}</div><p>${E(tunes.length?c.intro:c.empty)}</p>${list}${tunes.length?`<p class="help-text">${E(c.kept)}</p>${button(c.clear,'log-clear','ghost')}`:''}</section>`;
  }
  return {KEY,RUNS,TUNES,copy,write,marks,fingerprint,verdict,rows,first,validate,create,says,panel,hint,overview};
});
