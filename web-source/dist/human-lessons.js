/* The teacher before the exercise: what to watch for, a public video in its author's own player, opened only after a tap, and a short clip that comes with the
   app. Where the page has no player for them the videos are links; an edition without them (see build-edition.cjs) keeps the points and the clip. */
(function(root){'use strict';
 const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),states=new WeakMap();
 // The videos for each step of the journey and each lesson, and which of the six pieces of advice goes with it.
 const TOPICS={prepare:['prep-toolkit','equipment'],hold:['posture','violin-hold','bow-hold','bow-holds'],tune:['tuning'],open:['smooth-bowing','crossing'],fingers:['left-hand','first-melody','third-finger'],melody:['first-melody','third-finger'],
  settle:['posture','violin-hold'],'single-open':['smooth-bowing'],'open-strings':['smooth-bowing'],'g-open':['smooth-bowing'],'e-open':['smooth-bowing'],'rhythm-pulse':['smooth-bowing'],crossing:['crossing'],
  'first-finger':['left-hand'],'three-fingers':['first-melody','third-finger'],'d-fingers':['left-hand','third-finger'],'first-fingers':['left-hand','first-scale'],'low-second':['left-hand'],'g-major':['bpo-scales','first-scale'],vibrato:['vibrato'],
  'first-melody':['first-melody','third-finger'],'dawn-melody':['third-finger','first-melody'],'call-response':['first-melody']};
 const ADVICE={settle:'hold','first-finger':'fingers','three-fingers':'fingers','d-fingers':'fingers','first-fingers':'fingers','low-second':'fingers','g-major':'fingers',vibrato:'fingers','first-melody':'melody','dawn-melody':'melody','call-response':'melody'};
 const COPY={
  zh:{region:'老师示范',title:'先看老师怎么做',choose:'选一段视频',play:'在这里播放',open:'去 YouTube 看',speaks:'英语讲解，字幕看原平台',page:'作者网页',note:'视频讲的是技巧，不和谱子同步。打不开 YouTube 时，看图解就行。',failed:'播放器打不开。可以去作者网页看，或者看下面的短片和图解。',
   clip:'看两位演奏者（30 秒短片）',clipNote:'看手腕怎样放松、弓怎样走、怎样换弦。这是巴赫二重奏的一段，不是这一步的讲解，也不用来打分。',changes:'改动：截取 00:15–00:45，缩放并转码。',figure:'动作图解',
   prepare:'检查琴弦、弓毛和松香；肩托要舒服、稳当。',hold:'右手拇指自然弯曲，小指保持弧形；肩颈放松，不要夹紧琴颈。',tune:'一根一根拉空弦，先听参考音，再看偏低还是偏高。从 A 弦开始。',open:'看弓毛贴着弦，慢慢拉，弓和琴码保持平行。',fingers:'指尖落弦，手指自然弯曲；拇指轻轻托着，手腕放松。',melody:'先听完整的一句，再分成小段慢慢拉。'},
  en:{region:'A teacher shows it',title:'Watch a teacher first',choose:'Choose a video',play:'Play it here',open:'Watch on YouTube',speaks:'In English; captions come from the source',page:'Author’s page',note:'The video explains the technique and does not follow the score. If YouTube does not open, the drawing shows the movement.',failed:'The player did not open. Try the author’s page, or the short clip and the drawing below.',
   clip:'Watch two players (30-second clip)',clipNote:'See how the wrists stay loose, how the bow travels and how it changes strings. It is part of a Bach duo, not a lesson for this step, and nothing is scored from it.',changes:'Changes: excerpt 00:15–00:45, resized and transcoded.',figure:'The movement, drawn',
   prepare:'Check the strings, bow hair and rosin. The shoulder rest should feel comfortable and steady.',hold:'Bend the bow thumb naturally and keep the little finger curved. Relax neck and shoulders, and do not grip the neck of the violin.',tune:'Play one open string at a time. Listen to the reference note, then see whether you are low or high. Start with A.',open:'Watch the hair stay on the string. Bow slowly, parallel to the bridge.',fingers:'Land on the fingertips with curved fingers, a light thumb and a loose wrist.',melody:'Hear the whole phrase first, then play it slowly in short pieces.'},
  ja:{region:'先生のお手本',title:'まず先生の弾き方を見る',choose:'動画を選ぶ',play:'ここで再生',open:'YouTube で見る',speaks:'英語の解説・字幕は配信元のもの',page:'作者のページ',note:'動画は弾き方の解説で、楽譜とは同期しません。YouTube が開かないときは図解をご覧ください。',failed:'再生できませんでした。作者のページか、下の短い動画と図解をご覧ください。',
   clip:'2人の演奏を見る（30秒）',clipNote:'手首の力の抜き方、弓の動き、移弦を見ます。バッハの二重奏の一部で、この手順の解説や採点には使いません。',changes:'変更：00:15–00:45 を抜粋し、サイズを変えて変換。',figure:'動きの図解',
   prepare:'弦・弓の毛・松脂を確かめ、肩当てを楽で安定した位置に合わせます。',hold:'右の親指と小指を自然に曲げ、首と肩の力を抜きます。ネックは握りません。',tune:'開放弦を1本ずつ弾き、基準の音を聴いてから高いか低いかを見ます。A線から始めましょう。',open:'弓の毛が弦についているのを見ながら、駒と平行にゆっくり弾きます。',fingers:'指を自然に曲げ、指先で押さえます。親指は軽く、手首は楽に。',melody:'まず一節を通して聴き、短く区切ってゆっくり弾きます。'},
  de:{region:'So macht es eine Lehrkraft',title:'Zuerst zusehen',choose:'Video wählen',play:'Hier abspielen',open:'Auf YouTube ansehen',speaks:'Auf Englisch; Untertitel vom Anbieter',page:'Originalseite',note:'Das Video erklärt die Technik und läuft nicht mit den Noten mit. Öffnet sich YouTube nicht, hilft die Zeichnung.',failed:'Das Video ließ sich nicht öffnen. Versuche die Originalseite oder den Clip und die Zeichnung unten.',
   clip:'Einem Geigenduo zusehen (30 Sekunden)',clipNote:'Achte auf lockere Handgelenke, den Weg des Bogens und die Saitenwechsel. Ein Ausschnitt aus einem Bach-Duo, keine Anleitung für diesen Schritt und keine Bewertung.',changes:'Änderungen: Ausschnitt 00:15–00:45, skaliert und umgewandelt.',figure:'Die Bewegung als Zeichnung',
   prepare:'Prüfe Saiten, Bogenhaare und Kolophonium. Die Schulterstütze soll bequem und fest sitzen.',hold:'Rechter Daumen und kleiner Finger bleiben gebogen. Hals und Schultern locker, den Geigenhals nicht umklammern.',tune:'Spiele die leeren Saiten einzeln. Höre den Vergleichston und sieh dann, ob du zu tief oder zu hoch bist. Beginne mit A.',open:'Sieh zu, dass die Haare auf der Saite bleiben. Streiche langsam und parallel zum Steg.',fingers:'Setze die gebogenen Finger mit der Kuppe auf, Daumen leicht, Handgelenk locker.',melody:'Höre erst die ganze Phrase und spiele sie dann langsam in kurzen Stücken.'}
 };
 const copy=lang=>COPY[lang]||COPY.en,data=()=>root.SVHumanLessonData||{videos:[]},player=()=>data().player||'';
 const label=(v,lang)=>v.label?.[lang]||v.label?.en||v.title,link=(url,text)=>'<a href="'+E(url)+'" target="_blank" rel="noopener noreferrer">'+E(text)+' ↗</a>';
 function sourceList(topic){return (TOPICS[topic]||TOPICS.open).map(key=>data().videos.find(v=>v.key===key)).filter(Boolean);}
 function unmount(host){const s=states.get(host);if(!s)return;s.dispose();states.delete(host);}
 function mount(host,topic,lang='zh',options={}){
  unmount(host);if(!host?.querySelector)return;
  const c=copy(lang),list=sourceList(topic),doc=host.ownerDocument||root.document,section=doc.createElement('section');section.className='hl-teacher';section.dataset.i18nIgnore='';section.setAttribute('aria-label',c.region);
  const s={section,frame:null,current:0},clip=()=>section.querySelector('video'),pauseFrame=()=>{if(s.frame?.contentWindow)s.frame.contentWindow.postMessage(JSON.stringify({event:'command',func:'pauseVideo',args:[]}),player());};
  function video(){const v=list[s.current],inside=player(),picture=options.instrumentType==='electric'?'visuals/violin-electric-v27.svg':'visuals/acoustic-brown-front-v29-3.webp',face='<img class="hl-local-cover" src="'+picture+'" alt="" loading="lazy"><span class="hl-play" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12-7.5z"/></svg></span><span class="hl-preview-title">'+E(label(v,lang))+'<small>'+E(inside?c.play:c.open)+'</small></span>';
   return (list.length>1?'<div class="hl-options" role="group" aria-label="'+E(c.choose)+'">'+list.map((item,i)=>'<button type="button" data-hl="choose" data-index="'+i+'" aria-pressed="'+(i===s.current)+'">'+E(label(item,lang))+'</button>').join('')+'</div>':'')
    +'<div class="hl-player">'+(inside?'<button type="button" class="hl-preview" data-hl="play">'+face+'</button>':'<a class="hl-preview" href="'+E(v.watchUrl)+'" target="_blank" rel="noopener noreferrer">'+face+'</a>')+'</div>'
    +'<p class="hl-source"><cite>'+E(v.title)+'</cite><br>'+E(v.author)+' · '+E(c.speaks)+'<br>'+(v.officialPage&&v.officialPage!==v.watchUrl?link(v.officialPage,c.page)+' · ':'')+link(v.watchUrl,'YouTube')+'</p><p class="hl-status" role="status">'+E(c.note)+'</p>';}
  function draw(){pauseFrame();clip()?.pause();s.frame=null;
   section.innerHTML='<header><h3>'+E(c.title)+'</h3><p>'+E(c[topic in COPY.en?topic:ADVICE[topic]||'open'])+'</p></header>'+(list.length?video():'')
    +'<details class="hl-observe"><summary>'+E(c.clip)+'</summary><p>'+E(c.clipNote)+'</p><video controls playsinline preload="none" poster="assets/lessons/retorica-observation.jpg" aria-label="'+E(c.clip)+'"><source src="assets/lessons/retorica-observation.mp4" type="video/mp4"></video><p class="hl-credit">Retorica: Harriet Mackenzie &amp; Philippa Mo. Video: Classical Music Media. Director: Raphaël Mouterde. <a href="https://commons.wikimedia.org/wiki/File:Retorica_-_Bach_Invention_No.2_in_C_minor.webm" target="_blank" rel="noopener noreferrer">Wikimedia Commons</a> · <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener noreferrer">CC BY 3.0</a>. '+E(c.changes)+'</p></details>';
   section.querySelector('img')?.addEventListener('error',e=>e.target.remove(),{once:true});clip()?.addEventListener('play',()=>{pauseFrame();options.beforePlay?.();});
  }
  function play(){const v=list[s.current],frame=doc.createElement('iframe');options.beforePlay?.();clip()?.pause();frame.title=v.title;frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';
   // The holding part of the long preparation video starts at 10:26.
   frame.src=player()+'/embed/'+v.videoId+'?playsinline=1&rel=0&autoplay=1&enablejsapi=1&origin='+encodeURIComponent(root.location.origin)+(topic==='hold'&&v.key==='prep-toolkit'?'&start=626':'');
   s.frame=frame;section.querySelector('.hl-player').replaceChildren(frame);frame.addEventListener('load',()=>{if(s.frame===frame)frame.contentWindow?.postMessage(JSON.stringify({event:'listening',id:'silvio-teacher'}),player());});}
  function click(event){const el=event.target.closest?.('[data-hl]');if(!el||!section.contains(el))return;if(el.dataset.hl==='choose'){s.current=Number(el.dataset.index);draw();section.querySelector('[data-index="'+s.current+'"]')?.focus?.({preventScroll:true});}else if(el.dataset.hl==='play')play();}
  function message(event){if(!s.frame||event.origin!==player()||event.source!==s.frame.contentWindow)return;let said;try{said=typeof event.data==='string'?JSON.parse(event.data):event.data;}catch{return;}if(said?.event==='onError')section.querySelector('.hl-status').textContent=c.failed;}
  function visibility(){if(doc.hidden){pauseFrame();clip()?.pause();}}
  function detail(event){if(event.target.classList?.contains('hl-observe')&&!event.target.open)clip()?.pause();}
  s.dispose=()=>{pauseFrame();clip()?.pause();section.removeEventListener('click',click);section.removeEventListener('toggle',detail,true);root.removeEventListener?.('message',message);doc.removeEventListener('visibilitychange',visibility);s.frame?.remove();section.remove();};
  draw();host.prepend(section);section.addEventListener('click',click);section.addEventListener('toggle',detail,true);root.addEventListener?.('message',message);doc.addEventListener('visibilitychange',visibility);states.set(host,s);return s;
 }
 // In a step of the journey: the teacher first, then the drawing that moves, which can be folded away.
 function decorate(host,topic,lang,options={}){
  unmount(host);const figure=host?.querySelector?.('.lj-figure');if(!figure)return;const doc=host.ownerDocument||root.document,details=doc.createElement('details'),summary=doc.createElement('summary'),slot=doc.createElement('div');
  details.className='hl-model';details.open=true;summary.textContent=copy(lang).figure;figure.before(details);details.append(summary,figure);slot.className='hl-slot';details.before(slot);
  const inner=mount(slot,topic,lang,options);states.set(host,{dispose:()=>{inner?.dispose();states.delete(slot);slot.remove();}});
 }
 root.SVHumanLessons={mount,decorate,unmount,sourceList};
})(typeof globalThis==='object'?globalThis:this);
