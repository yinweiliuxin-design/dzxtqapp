/* Small training: reading, listening, rhythm and memory; the notes of first position; what the lessons heard; and the page for one's own scores.
   No login. Everything stays on this device, and sound starts only after a tap. */
(function(root){
 'use strict';
 const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const KINDS=['reading','hearing','rhythm','memory'],OPEN={G:55,D:62,A:69,E:76},MAJOR=[['C',0],['G',7],['D',2],['A',9]];
 const COPY={
  zh:{training:'小训练',trainingNote:'每次几分钟，练读谱、听音、拍子和记忆。不用登录。',kinds:['读谱','听高低','拍节奏','记旋律'],
   begin:'开始',again:'再听一遍',next:'下一题',quiet:'按“开始”后才会出声，随时可以停。',
   ask:{reading:'谱上是哪个音？',hearing:'第二个音比第一个高，还是低？',rhythm:'先听四拍，再照同样的快慢点四下。',memory:'听三个音，再按顺序点出来。'},
   staff:'高音谱表上的一个音符',higher:'更高',lower:'更低',tap:'跟着拍子点这里',taps:n=>`点了 ${n} / 4 下`,bpm:n=>`每分钟 ${n} 拍`,
   right:'对了。',wrong:'这次不对，',place:(s,f)=>f?`${s} 弦 ${f} 指`:`${s} 弦空弦`,was:n=>`这是 ${n}`,step:(a,b,up)=>`${a} 到 ${b}，${up?'高':'低'}了一个全音。`,order:list=>`顺序是 ${list}。`,
   steady:'四下都很稳。',faster:'点快了一点，再听一遍试试。',slower:'点慢了一点，再听一遍试试。',uneven:'四下的间隔不一样长，再听一遍试试。',
   tally:(a,b)=>`最近 ${b} 题答对 ${a} 题`,
   board:'指板查音',boardNote:'点一格，听这个音，看它的名字和指法。这里是第一把位。',nut:'空弦',tonic:'唱名怎么算',fixed:'固定唱名（C 是 Do）',movable:n=>`首调唱名（${n} 是 Do）`,low:'靠后',high:'靠前',
   review:'课程里的测音',reviewNote:'在课程里打开麦克风跟练后，这里会记下哪几个音常偏高或偏低。只存汇总结果，不存录音。',reviewNone:'还没有记录。先跟一节课：打开麦克风，拉一遍。',reviewStart:'从空弦课开始',
   heard:(p,s)=>`听清了 ${p}% · 练了 ${s}`,near:'基本准',high1:'常偏高',low1:'常偏低',retry:'再练这个音',seconds:n=>n<60?`${n} 秒`:`${Math.round(n/60)} 分钟`,
   damaged:'以前的学习记录读不出来，原数据没有动；这次的变化只在关闭页面前有效。',volatile:'浏览器不让保存，这次的记录关闭页面后会消失。',
   score:'我的乐谱',scoreNote:'打开自己的 MusicXML 乐谱来看。文件只在这台设备上读，不会上传；现在只能看，还不能跟奏。',choose:'选择乐谱文件',types:'支持 .musicxml、.xml 和 .mxl，最大 8 MB。多数打谱软件（MuseScore、Sibelius、Finale）都能导出。',reading:'正在打开…',opened:(t,n)=>`${t} · ${n} 个音符`,failed:'打不开：',made:'乐谱显示',
   links:'更多练法',teacher:'一步一步学',small:'小训练',hands:'看手型和运弓',own:'打开自己的乐谱',
   filter:'按调和音域筛选',level:'程度',key:'调',range:'音域',all:'全部',levels:{starter:'入门',intermediate:'进阶',ungraded:'未分级'},first:'第一把位能拉完',extended:'要换把',noKey:'没标调',filterNote:'程度和音域只是练习参考，不是考级。',goal:'练习目标：',offline:'没连上网，先用应用自带的标注。',firstBadge:'第一把位'},
  en:{training:'Skills',trainingNote:'A few minutes at a time: reading, listening, rhythm and memory. No account needed.',kinds:['Read notes','Higher or lower','Tap the beat','Remember'],
   begin:'Start',again:'Hear it again',next:'Next one',quiet:'Sound starts when you tap Start. Stop at any time.',
   ask:{reading:'Which note is this?',hearing:'Is the second note higher or lower than the first?',rhythm:'Hear four beats, then tap four times just as fast.',memory:'Hear three notes, then tap them in the same order.'},
   staff:'One note on the treble staff',higher:'Higher',lower:'Lower',tap:'Tap here with the beat',taps:n=>`${n} of 4 taps`,bpm:n=>`${n} beats a minute`,
   right:'Right.',wrong:'Not this time. ',place:(s,f)=>f?`finger ${f} on the ${s} string`:`open ${s} string`,was:n=>`This is ${n}`,step:(a,b,up)=>`${a} to ${b} is one whole step ${up?'up':'down'}.`,order:list=>`The order was ${list}.`,
   steady:'All four were steady.',faster:'A little fast. Listen again and try once more.',slower:'A little slow. Listen again and try once more.',uneven:'The gaps were not even. Listen again and try once more.',
   tally:(a,b)=>`${a} right in the last ${b}`,
   board:'Notes on the fingerboard',boardNote:'Tap a place to hear the note and see its name and finger. This is first position.',nut:'Open',tonic:'Do-re-mi names',fixed:'Fixed do (C is Do)',movable:n=>`Movable do (${n} is Do)`,low:'low',high:'high',
   review:'What the lessons heard',reviewNote:'When you play a lesson with the microphone on, this shows which notes were often high or low. Only the summary is kept, never the sound.',reviewNone:'Nothing yet. Play one lesson with the microphone on.',reviewStart:'Start with open strings',
   heard:(p,s)=>`${p}% heard clearly · ${s}`,near:'about right',high1:'often high',low1:'often low',retry:'Practise this note',seconds:n=>n<60?`${n} s`:`${Math.round(n/60)} min`,
   damaged:'Older learning records could not be read. They were left untouched; new results last until you close the page.',volatile:'This browser does not let the app save. New results are gone when you close the page.',
   score:'My score',scoreNote:'Open your own MusicXML score to read it. The file is read on this device only and never uploaded. For now you can view it, not play along.',choose:'Choose a score file',types:'.musicxml, .xml and .mxl up to 8 MB. Most notation programs (MuseScore, Sibelius, Finale) can export it.',reading:'Opening…',opened:(t,n)=>`${t} · ${n} notes`,failed:'Could not open it: ',made:'Score display',
   links:'More ways to practise',teacher:'Learn step by step',small:'Skills',hands:'Hands and bowing',own:'Open my own score',
   filter:'Filter by key and range',level:'Level',key:'Key',range:'Range',all:'All',levels:{starter:'Beginner',intermediate:'Intermediate',ungraded:'Not graded'},first:'All in first position',extended:'Needs shifting',noKey:'Key not given',filterNote:'Level and range are a guide for practice, not exam grades.',goal:'Practice goal: ',offline:'Offline: using the labels that come with the app.',firstBadge:'First position'},
  ja:{training:'小さな練習',trainingNote:'1回数分で、読譜・聴き取り・リズム・記憶を練習します。登録はいりません。',kinds:['音を読む','高い・低い','拍をたたく','覚える'],
   begin:'始める',again:'もう一度聴く',next:'次の問題',quiet:'「始める」を押すと音が出ます。いつでも止められます。',
   ask:{reading:'この音はどれ？',hearing:'2つ目の音は1つ目より高い？低い？',rhythm:'4拍を聴いてから、同じ速さで4回たたきます。',memory:'3つの音を聴いて、同じ順に押します。'},
   staff:'ト音記号の五線にある音符',higher:'高い',lower:'低い',tap:'拍に合わせて押す',taps:n=>`4回中 ${n} 回`,bpm:n=>`1分間に ${n} 拍`,
   right:'正解です。',wrong:'残念、',place:(s,f)=>f?`${s} 線の ${f} の指`:`${s} 線の開放弦`,was:n=>`これは ${n} です`,step:(a,b,up)=>`${a} から ${b} へ、全音${up?'高く':'低く'}なりました。`,order:list=>`順番は ${list} です。`,
   steady:'4回ともそろっていました。',faster:'少し速めです。もう一度聴いてみましょう。',slower:'少し遅めです。もう一度聴いてみましょう。',uneven:'間隔がそろっていません。もう一度聴いてみましょう。',
   tally:(a,b)=>`直近 ${b} 問中 ${a} 問正解`,
   board:'指板の音',boardNote:'マスを押すと音が鳴り、音名と指が分かります。第1ポジションです。',nut:'開放弦',tonic:'ドレミの数え方',fixed:'固定ド（C がド）',movable:n=>`移動ド（${n} がド）`,low:'低め',high:'高め',
   review:'レッスンで聞こえた音',reviewNote:'マイクをオンにしてレッスンを弾くと、高め・低めになりやすい音がここに出ます。残すのはまとめだけで、音声は残しません。',reviewNone:'まだ記録がありません。マイクをオンにしてレッスンを1つ弾きましょう。',reviewStart:'開放弦から始める',
   heard:(p,s)=>`${p}% を聞き取り · ${s}`,near:'ほぼ合っています',high1:'高くなりがち',low1:'低くなりがち',retry:'この音を練習',seconds:n=>n<60?`${n} 秒`:`${Math.round(n/60)} 分`,
   damaged:'以前の学習記録を読めませんでした。元のデータはそのままで、今回の結果はページを閉じると消えます。',volatile:'このブラウザでは保存できません。今回の結果はページを閉じると消えます。',
   score:'自分の楽譜',scoreNote:'自分の MusicXML 楽譜を開いて読めます。ファイルはこの端末だけで読み、送信しません。今は表示だけで、合わせて弾く機能はまだありません。',choose:'楽譜ファイルを選ぶ',types:'.musicxml、.xml、.mxl（8 MB まで）。MuseScore、Sibelius、Finale などから書き出せます。',reading:'開いています…',opened:(t,n)=>`${t} · 音符 ${n} 個`,failed:'開けませんでした：',made:'楽譜の表示',
   links:'ほかの練習',teacher:'順番に学ぶ',small:'小さな練習',hands:'手の形と運弓',own:'自分の楽譜を開く',
   filter:'調と音域で絞る',level:'レベル',key:'調',range:'音域',all:'すべて',levels:{starter:'入門',intermediate:'中級',ungraded:'未分類'},first:'第1ポジションだけ',extended:'移動が必要',noKey:'調の表示なし',filterNote:'レベルと音域は練習の目安で、検定の級ではありません。',goal:'練習の目標：',offline:'オフラインのため、アプリ内の表示を使っています。',firstBadge:'第1ポジション'},
  de:{training:'Kurztraining',trainingNote:'Ein paar Minuten: Noten lesen, hören, klopfen, merken. Ohne Konto.',kinds:['Noten lesen','Höher oder tiefer','Takt klopfen','Merken'],
   begin:'Start',again:'Noch einmal hören',next:'Nächste Aufgabe',quiet:'Ton kommt erst nach dem Tippen auf „Start“. Jederzeit beenden.',
   ask:{reading:'Welche Note ist das?',hearing:'Ist der zweite Ton höher oder tiefer als der erste?',rhythm:'Höre vier Schläge und tippe dann viermal genauso schnell.',memory:'Höre drei Töne und tippe sie in derselben Reihenfolge.'},
   staff:'Eine Note im Violinschlüssel',higher:'Höher',lower:'Tiefer',tap:'Hier im Takt tippen',taps:n=>`${n} von 4 Schlägen`,bpm:n=>`${n} Schläge pro Minute`,
   right:'Richtig.',wrong:'Diesmal nicht. ',place:(s,f)=>f?`Finger ${f} auf der ${s}-Saite`:`leere ${s}-Saite`,was:n=>`Das ist ${n}`,step:(a,b,up)=>`Von ${a} nach ${b} geht es einen Ganzton ${up?'hinauf':'hinunter'}.`,order:list=>`Die Reihenfolge war ${list}.`,
   steady:'Alle vier waren gleichmäßig.',faster:'Etwas zu schnell. Höre noch einmal zu.',slower:'Etwas zu langsam. Höre noch einmal zu.',uneven:'Die Abstände waren ungleich. Höre noch einmal zu.',
   tally:(a,b)=>`${a} der letzten ${b} richtig`,
   board:'Töne auf dem Griffbrett',boardNote:'Tippe auf eine Stelle: Du hörst den Ton und siehst Namen und Finger. Das ist die erste Lage.',nut:'Leer',tonic:'Do-Re-Mi-Namen',fixed:'Festes Do (C ist Do)',movable:n=>`Relatives Do (${n} ist Do)`,low:'tief',high:'hoch',
   review:'Was die Lektionen gehört haben',reviewNote:'Spielst du eine Lektion mit Mikrofon, steht hier, welche Töne oft zu hoch oder zu tief waren. Gespeichert wird nur die Zusammenfassung, kein Ton.',reviewNone:'Noch nichts. Spiele eine Lektion mit eingeschaltetem Mikrofon.',reviewStart:'Mit leeren Saiten beginnen',
   heard:(p,s)=>`${p} % klar gehört · ${s}`,near:'ungefähr richtig',high1:'oft zu hoch',low1:'oft zu tief',retry:'Diesen Ton üben',seconds:n=>n<60?`${n} s`:`${Math.round(n/60)} Min.`,
   damaged:'Ältere Lerndaten waren nicht lesbar. Sie bleiben unverändert; neue Ergebnisse gelten nur, bis du die Seite schließt.',volatile:'Dieser Browser erlaubt kein Speichern. Neue Ergebnisse verschwinden beim Schließen der Seite.',
   score:'Meine Noten',scoreNote:'Öffne eigene MusicXML-Noten zum Lesen. Die Datei bleibt auf diesem Gerät und wird nicht hochgeladen. Vorerst nur ansehen, noch nicht mitspielen.',choose:'Notendatei wählen',types:'.musicxml, .xml und .mxl bis 8 MB. Die meisten Notenprogramme (MuseScore, Sibelius, Finale) können das exportieren.',reading:'Wird geöffnet…',opened:(t,n)=>`${t} · ${n} Noten`,failed:'Öffnen nicht möglich: ',made:'Notendarstellung',
   links:'Mehr zum Üben',teacher:'Schritt für Schritt lernen',small:'Kurztraining',hands:'Hände und Bogen',own:'Eigene Noten öffnen',
   filter:'Nach Tonart und Umfang filtern',level:'Niveau',key:'Tonart',range:'Umfang',all:'Alle',levels:{starter:'Einstieg',intermediate:'Fortgeschritten',ungraded:'Nicht eingestuft'},first:'Ganz in der ersten Lage',extended:'Mit Lagenwechsel',noKey:'Tonart nicht angegeben',filterNote:'Niveau und Umfang sind eine Hilfe zum Üben, keine Prüfungsstufe.',goal:'Übungsziel: ',offline:'Offline: Es gelten die Angaben aus der App.',firstBadge:'Erste Lage'}
 };
 root.SVLearningBUI={KINDS,create(options){
  const env=options.environment||root,B=env.SVLearningB,store=B.create({environment:env}),context=()=>options.getContext?.()||{};
  let host=null,page='',kind='reading',current=null,answers=[],taps=[],result=null,touched=null,tonic='',profiles={},profileState='',profilesRead=false,filterOpen=false,generation=0,renderer=null;
  const filters={difficulty:'all',key:'all',position:'all'};
  const lang=()=>COPY[context().lang]?context().lang:'en',C=()=>COPY[lang()];
  const freq=midi=>(context().a4||440)*2**((midi-69)/12),name=midi=>B.note(midi),solfege=midi=>B.solfege(midi,tonic===''?0:Number(tonic),tonic!=='');
  const glyph=id=>'<i data-lucide="'+id+'" aria-hidden="true"></i>';
  const button=(text,action,extra='',cls='button secondary')=>'<button type="button" class="'+cls+'" data-lb="'+action+'"'+(extra?' '+extra:'')+'>'+text+'</button>';
  const go=(text,id,ic,extra='')=>'<button type="button" class="lb-link" data-go="'+id+'"'+(extra?' '+extra:'')+'>'+glyph(ic)+'<span>'+E(text)+'</span></button>';
  const heading=(title,note)=>'<header class="page-heading lb-heading"><div><h2>'+E(title)+'</h2><p>'+E(note)+'</p></div></header>';
  // Every way in stands in one row: on the home page and under the lessons.
  function links(ids=['learn','training','technique','score']){const c=C(),all={learn:[c.teacher,'graduation-cap'],training:[c.small,'sparkles'],technique:[c.hands,'hand'],score:[c.own,'file-music']};
   return '<nav class="lb-links'+(ids.length===3?' is-three':'')+'" aria-label="'+E(c.links)+'" data-i18n-ignore>'+ids.map(id=>go(all[id][0],id,all[id][1])).join('')+'</nav>';}
  function storageNote(){const s=store.state(),text=s.corrupt?C().damaged:s.volatile?C().volatile:'';return text?'<p class="lb-warning">'+E(text)+'</p>':'';}
  /* Songs: labels published by the teachers' desk go before the ones that come with the app. */
  const profile=song=>({...B.songProfile(song),...(profiles[song.id]||{})});
  const keyName=key=>B.keyName(key,lang());
  const inFirst=p=>p.firstPositionRange;
  function matches(song){const p=profile(song);return (filters.difficulty==='all'||p.difficulty===filters.difficulty)&&(filters.key==='all'||p.key===filters.key)&&(filters.position==='all'||(filters.position==='first')===inFirst(p));}
  function badges(song){const p=profile(song),list=[p.key!=='unmarked'&&keyName(p.key),inFirst(p)&&C().firstBadge].filter(Boolean);return list.map(text=>' · <span data-i18n-ignore>'+E(text)+'</span>').join('');}
  // What the teachers' desk wants from this piece; filled in place, because practice may be running when the labels arrive.
  const goalText=song=>{const goal=profiles[song.id]?.goal;return goal?C().goal+goal:'';};
  const goal=song=>{const text=goalText(song);return '<p class="lb-goal" data-lb-goal="'+E(song.id)+'" data-i18n-ignore'+(text?'':' hidden')+'>'+E(text)+'</p>';};
  function fillGoal(){const line=host?.querySelector('[data-lb-goal]'),text=line?goalText({id:line.dataset.lbGoal}):'';if(line){line.textContent=text;line.hidden=!text;}}
  const filtering=()=>Object.values(filters).some(v=>v!=='all');
  // A choice that would not separate any songs is left out.
  function libraryFilter(songs){const c=C(),list=songs.map(profile),has=pick=>[...new Set(list.map(pick))],levels=has(p=>p.difficulty).filter(v=>c.levels[v]),keys=has(p=>p.key).sort((a,b)=>(a==='unmarked')-(b==='unmarked')||a.localeCompare(b)),ranges=has(inFirst);
   const field=(id,label,values)=>values.length<2&&filters[id]==='all'?'':'<label>'+E(label)+'<select data-lb-filter="'+id+'">'+[['all',c.all],...values].map(([v,t])=>'<option value="'+E(v)+'"'+(filters[id]===v?' selected':'')+'>'+E(t)+'</option>').join('')+'</select></label>';
   return '<details class="lb-filter"'+(filterOpen||filtering()?' open':'')+' data-i18n-ignore><summary>'+E(c.filter)+'</summary><div class="lb-filter-grid">'+field('key',c.key,keys.map(k=>[k,k==='unmarked'?c.noKey:keyName(k)]))+field('position',c.range,ranges.length<2?[]:[['first',c.first],['extended',c.extended]])+field('difficulty',c.level,levels.map(v=>[v,c.levels[v]]))+'</div><p class="help-text">'+E(profileState?c.offline+' ':'')+E(c.filterNote)+'</p></details>';}
  /* The small exercises. */
  function noteOnStaff(midi){const letters='CDEFGAB',text=name(midi),step=letters.indexOf(text[0])+7*(Number(text.at(-1))-4)-6,y=57-step*6,lines=[];for(let at=93;at<=y;at+=12)lines.push(at);for(let at=21;at>=y;at-=12)lines.push(at);const up=step<0,x=up?172:158;
   return '<svg class="lb-note-score" viewBox="0 -14 330 142" role="img" aria-label="'+E(C().staff)+'">'+[33,45,57,69,81].map(at=>'<path d="M25 '+at+'H305" class="staff-line"/>').join('')+lines.map(at=>'<path d="M151 '+at+'H179" class="staff-line"/>').join('')+'<text x="31" y="73" font-size="55" font-family="Georgia,serif" fill="currentColor">𝄞</text><ellipse cx="165" cy="'+y+'" rx="7.6" ry="5.6" transform="rotate(-18 165 '+y+')" fill="currentColor"/><path d="M'+x+' '+y+'v'+(up?-40:40)+'" stroke="currentColor" stroke-width="1.6"/></svg>';}
  const answer=(value,label,right)=>button(E(label),'answer','data-answer="'+E(value)+'"'+(result?' disabled'+(right?' data-right':String(value)===String(result.given)?' data-given':''):''),'lb-answer');
  function exercise(){const c=C(),i=KINDS.indexOf(kind),recent=store.state().games.filter(g=>g.kind===kind).slice(0,20),tally=recent.length?'<p class="help-text">'+E(c.tally(recent.filter(g=>g.correct).length,recent.length))+'</p>':'';
   const tabs='<div class="lb-tabs" role="group" aria-label="'+E(c.training)+'">'+KINDS.map((k,n)=>button(E(c.kinds[n]),'game','data-kind="'+k+'" aria-pressed="'+(k===kind)+'"','lb-tab')).join('')+'</div>';let body;
   if(!current)body='<p>'+E(c.ask[kind])+'</p><p class="help-text">'+E(c.quiet)+'</p><div class="button-row">'+button(E(c.begin),'question','','button primary')+'</div>'+tally;
   else{
    body='<p class="lb-ask">'+E(c.ask[kind])+'</p>';
    if(kind==='reading')body+=noteOnStaff(current.midi)+'<div class="lb-answers">'+current.options.map(m=>answer(m,name(m).replace(/\d/,'')+' · '+B.solfege(m),m===current.answer)).join('')+'</div>';
    if(kind==='hearing')body+='<div class="lb-answers is-two">'+['higher','lower'].map(v=>answer(v,c[v],v===current.answer)).join('')+'</div>';
    if(kind==='memory')body+='<p class="lb-memory" aria-live="polite">'+E([0,1,2].map(n=>answers[n]===undefined?'·':name(answers[n]).replace(/\d/,'')).join('  '))+'</p><div class="lb-answers">'+current.options.map(m=>button(E(name(m).replace(/\d/,'')+' · '+B.solfege(m)),'memory','data-answer="'+m+'"'+(result?' disabled':''),'lb-answer')).join('')+'</div>';
    if(kind==='rhythm')body+='<p class="help-text">'+E(c.bpm(current.bpm)+' · '+c.taps(taps.length))+'</p><div class="button-row">'+button(E(c.tap),'tap',result?'disabled':'','button primary lb-beat')+'</div>';
    body+='<p id="lb-feedback" class="lb-feedback'+(result?result.correct?' is-right':' is-wrong':'')+'" role="status">'+E(result?.text||'')+'</p><div class="button-row">'+(kind==='reading'?'':button(E(c.again),'replay'))+button(E(c.next),'question','',result?'button primary':'button secondary')+'</div>'+tally;
   }
   return '<section class="panel lb-game" aria-label="'+E(c.kinds[i])+'">'+tabs+body+'</section>';}
  /* All notes of first position: a column for each string, a row for each half step. */
  function fingerboard(){const c=C(),strings=Object.keys(OPEN),rows=[c.nut,'1 '+c.low,'1','2 '+c.low,'2','3','3 '+c.high,'4'];
   const cell=(string,semi)=>{const midi=OPEN[string]+semi,on=touched?.string===string&&touched.semi===semi;return '<button type="button" data-lb="touch" data-string="'+string+'" data-semi="'+semi+'" aria-pressed="'+on+'" aria-label="'+E(c.place(string,semi?Number(rows[semi][0]):0)+' '+name(midi))+'">'+E(name(midi).replace(/\d/,''))+'</button>';};
   const at=touched&&{midi:OPEN[touched.string]+touched.semi,finger:touched.semi?Number(rows[touched.semi][0]):0};
   return '<section class="panel lb-board"><h3>'+E(c.board)+'</h3><p class="help-text">'+E(c.boardNote)+'</p><label class="lb-tonic">'+E(c.tonic)+'<select data-lb-tonic><option value=""'+(tonic===''?' selected':'')+'>'+E(c.fixed)+'</option>'+MAJOR.map(([n,v])=>'<option value="'+v+'"'+(tonic===String(v)?' selected':'')+'>'+E(c.movable(n))+'</option>').join('')+'</select></label><p class="lb-touched" role="status">'+(at?'<strong>'+E(name(at.midi))+'</strong> '+E(solfege(at.midi))+' · '+E(c.place(touched.string,at.finger)):'')+'</p><div class="lb-frets"><span></span>'+strings.map(s=>'<b>'+s+'</b>').join('')+rows.map((row,semi)=>'<span>'+E(row)+'</span>'+strings.map(s=>cell(s,semi)).join('')).join('')+'</div></section>';}
  /* Which notes of a lesson were often high or low, with the way back to exactly that note. */
  function review(){const c=C(),sessions=store.state().sessions.slice(0,5),date=at=>{try{return new Intl.DateTimeFormat({zh:'zh-CN',en:'en-US',ja:'ja-JP',de:'de-DE'}[lang()],{month:'short',day:'numeric'}).format(new Date(at));}catch{return '';}};
   const verdict=n=>Math.abs(n.meanCents)<=20?c.near:n.meanCents>0?c.high1:c.low1;
   return '<section class="panel lb-review"><h3>'+E(c.review)+'</h3><p class="help-text">'+E(c.reviewNote)+'</p>'+(sessions.length?sessions.map(r=>{const notes=r.notes.filter(n=>n.valid>=3).sort((a,b)=>Math.abs(b.meanCents)-Math.abs(a.meanCents)).slice(0,3);
    return '<article class="lb-attempt"><div><strong>'+E(typeof r.title==='string'?r.title:r.title?.[lang()]||r.title?.en||r.id)+'</strong><small>'+E(date(r.at)+' · '+c.heard(Math.round(r.valid/Math.max(1,r.total)*100),c.seconds(Math.round(r.seconds))))+'</small></div>'+(notes.length?'<ul>'+notes.map(n=>'<li><span>'+E(name(n.midi)+' · '+verdict(n))+'</span>'+button(E(c.retry),'retry','data-id="'+E(r.id)+'" data-at="'+n.start+'"','button secondary small')+'</li>').join('')+'</ul>':'')+'</article>';}).join(''):'<p>'+E(c.reviewNone)+'</p><div class="button-row">'+button(E(c.reviewStart),'open-course','data-id="single-open"')+'</div>')+'</section>';}
  const training=()=>heading(C().training,C().trainingNote)+storageNote()+'<div class="lb-training">'+exercise()+fingerboard()+review()+'</div>';
  function score(){const c=C();return heading(c.score,c.scoreNote)+'<section class="panel lb-own-score"><label class="button primary lb-file">'+glyph('file-music')+'<span>'+E(c.choose)+'</span><input type="file" data-lb-score accept=".musicxml,.xml,.mxl"></label><p class="help-text">'+E(c.types)+'</p><p id="lb-score-status" role="status"></p><div id="lb-score-view" class="lb-score-view" hidden></div><p class="help-text">'+E(c.made)+': <a href="vendor/score/opensheetmusicdisplay-LICENSE.txt" target="_blank" rel="noopener">OpenSheetMusicDisplay · BSD-3-Clause</a> · <a href="vendor/score/fflate-LICENSE.txt" target="_blank" rel="noopener">fflate · MIT</a></p></section>';}
  // Redraws one part of the page and gives the focus back to the control that was used.
  function redraw(selector,markup,focus){const old=host?.querySelector(selector);if(!old)return;const box=env.document.createElement('div');box.innerHTML=markup;old.replaceWith(box.firstElementChild);options.icons?.();if(focus)host.querySelector(focus)?.focus({preventScroll:true});}
  const drawGame=focus=>redraw('.lb-game',exercise(),focus);
  const quiet=()=>options.stop?.();
  const sound=(notes,seconds=.7)=>options.play?.(notes.map((midi,i)=>({i,freq:freq(midi),start:i*seconds,end:(i+.82)*seconds})));
  async function replay(){result=null;answers=[];taps=[];if(kind==='rhythm')await sound([69,69,69,69],60/current.bpm);else if(current.sequence)await sound(current.sequence);}
  async function question(){current=B.question(kind,Math.floor(Math.random()*0xffffffff));result=null;answers=[];taps=[];drawGame();if(kind!=='reading')await replay();}
  function finish(correct,text,given){result={correct,text,given};store.game(kind,correct?1:0,1);drawGame('[data-lb="question"]');}
  function answered(given){const c=C(),correct=given===String(current.answer),letter=m=>name(m).replace(/\d/,'');let text;
   if(kind==='reading'){const written=name(current.midi).replace('♯','#').replace('♭','b'),at=env.SVFingering?.finder([written])(written);text=c.was(name(current.midi))+(at?(lang()==='zh'||lang()==='ja'?'，':', ')+c.place(at.string,at.finger):'')+(lang()==='zh'||lang()==='ja'?'。':'.');}
   else text=c.step(letter(current.sequence[0]),letter(current.sequence[1]),current.answer==='higher');
   finish(correct,(correct?c.right+' ':c.wrong)+text,given);}
  function tapped(){taps.push(env.performance.now());if(taps.length<4){drawGame('[data-lb="tap"]');return;}
   const beat=60000/current.bpm,gaps=taps.slice(1).map((v,i)=>v-taps[i]),mean=gaps.reduce((a,b)=>a+b)/3,c=C(),even=gaps.every(v=>Math.abs(v-mean)<beat*.15),near=Math.abs(mean-beat)<beat*.12;
   finish(even&&near,!even?c.uneven:near?c.steady:mean<beat?c.faster:c.slower);}
  async function click(event){
   const el=event.target.closest?.('[data-lb]');if(!el||!host?.contains(el)||el.disabled)return;const action=el.dataset.lb;
   try{
    if(action==='open-course'||action==='retry'){quiet();await options.openLesson?.(el.dataset.id,Number(el.dataset.at)||0);return;}
    if(action==='touch'){touched={string:el.dataset.string,semi:Number(el.dataset.semi)};redraw('.lb-board',fingerboard(),`[data-lb="touch"][data-string="${touched.string}"][data-semi="${touched.semi}"]`);await sound([OPEN[touched.string]+touched.semi],1.1);return;}
    if(action==='game'){quiet();kind=KINDS.includes(el.dataset.kind)?el.dataset.kind:'reading';current=null;result=null;answers=[];taps=[];drawGame(`[data-kind="${kind}"]`);return;}
    if(action==='question'){quiet();await question();return;}
    if(!current)return;
    if(action==='replay'){await replay();drawGame('[data-lb="replay"]');return;}
    if(result)return;
    if(action==='answer')answered(el.dataset.answer);
    if(action==='memory'){answers.push(Number(el.dataset.answer));if(answers.length<current.sequence.length){drawGame(`[data-lb="memory"][data-answer="${el.dataset.answer}"]`);return;}const c=C(),correct=answers.every((n,i)=>n===current.sequence[i]);finish(correct,(correct?c.right+' ':c.wrong)+c.order(current.sequence.map(m=>name(m).replace(/\d/,'')).join(' → ')));}
    if(action==='tap')tapped();
   }catch(error){options.notify?.(error.message);}
  }
  async function openScore(file){
   const token=++generation,c=C(),status=host.querySelector('#lb-score-status'),view=host.querySelector('#lb-score-view'),stale=()=>token!==generation||!host;status.textContent=c.reading;view.replaceChildren();view.hidden=true;
   try{
    const tools=await env.SVScoreImport.dependencies(env);if(stale())return;
    const read=await env.SVScoreImport.read(file,{inflate:tools.inflate,inflateAsync:tools.inflateAsync,DOMParser:env.DOMParser});if(stale())return;
    renderer?.clear?.();view.hidden=false;const sheet=renderer=new tools.OSMD(view,{autoResize:true,backend:'svg',drawTitle:true});await sheet.load(read.text);if(stale()){sheet.clear();return;}
    sheet.render();status.textContent=c.opened(read.title,read.notes);
   }catch(error){if(!stale()){view.replaceChildren();view.hidden=true;status.textContent=c.failed+error.message;}}
  }
  function change(event){const el=event.target;
   if(el.dataset.lbFilter){filters[el.dataset.lbFilter]=el.value;const id=el.dataset.lbFilter;options.render?.();host?.querySelector?.(`[data-lb-filter="${id}"]`)?.focus({preventScroll:true});return;}
   if(el.hasAttribute('data-lb-tonic')){tonic=el.value;redraw('.lb-board',fingerboard(),'[data-lb-tonic]');return;}
   if(el.hasAttribute('data-lb-score')&&el.files[0])void openScore(el.files[0]);}
  // Published labels are fetched once a visit, and only where the app is online anyway.
  function readProfiles(){if(profilesRead||context().mode==='offline'||env.navigator?.onLine===false)return;profilesRead=true;const token=generation;
   env.fetch('/api/library/profiles').then(r=>{if(!r.ok)throw Error();return r.json();}).then(r=>{profileState='';const incoming=Object.fromEntries((r.profiles||[]).map(p=>[p.id,p.metadata]));if(JSON.stringify(incoming)===JSON.stringify(profiles))return;profiles=incoming;if(token!==generation||!host)return;if(page==='library')options.render?.();else fillGoal();}).catch(()=>{profilesRead=false;profileState='offline';});}
  // Stays open while choosing, although every choice draws the library again.
  const toggled=event=>{if(event.target?.classList?.contains('lb-filter')&&event.target.isConnected)filterOpen=event.target.open;};
  function unmount(){generation++;renderer?.clear?.();renderer=null;store.flush();if(host){host.removeEventListener('click',click);host.removeEventListener('change',change);host.removeEventListener('toggle',toggled,true);host=null;}}
  function mount(element,id){unmount();if(id!==page){current=null;result=null;answers=[];taps=[];}host=element;page=id;if(!host)return;host.addEventListener('click',click);host.addEventListener('change',change);host.addEventListener('toggle',toggled,true);if(id==='library'||id==='practice')readProfiles();}
  return {store,links,libraryFilter,filtering,matches,badges,goal,render:id=>id==='score'?score():training(),mount,unmount};
 }};
})(typeof globalThis==='object'?globalThis:this);
