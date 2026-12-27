'use strict';
/* Practising one to four bars until they are in tune at full speed ("拉准就加速"): they repeat by themselves, two rounds in tune in a row move the speed one
   step up. A round is in tune when every bar of it is, by the practice log's marks. The app can play the bars before each round ("听一遍，拉一遍").
   Also the words for choosing bars on the staff.
   Rules, words and HTML only; no DOM, microphone, clock or network. */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.SVBarDrill=api;
})(globalThis,function(root){
  const FIRST=['every','miss','off'],TURNS=['hear','count','play','rest']; // when the app plays the bars to the player first, and the steps of a round
  const BARS=4,CLEAN=2,QUIET=3,LONGEST=600,SPEEDS=7; // most bars that repeat, rounds in tune before the next speed, rounds without a clear sound before it stops, seconds, most speeds
  // `p` names the bars being practised: {name, title, many}, with `title` for the start of a sentence.
  const COPY={
    zh:{title:'拉准就加速',now:n=>`现在 ${n} BPM`,start:'连续拉准两遍，自动升到下一档。',last:()=>'这是最后一档，连续拉准两遍就练好了。',once:'拉准一遍，再来一遍就升速。',onceLast:()=>'拉准一遍，再来一遍就练好了。',up:n=>`连续两遍拉准，升到 ${n} BPM。`,where:name=>`${name}的 `,stay:n=>`留在 ${n} BPM 再来一遍。`,unclear:'这一遍没听清，不升也不降，再来一遍。',
      chip:{once:'再来一遍',unclear:'没听清'},steps:(k,all,n)=>`共 ${all} 档速度，现在第 ${k} 档，${n} BPM`,clean:n=>`这一档已连续拉准 ${n} 遍`,mic:'每遍之前先数拍。麦克风一直开着，点“停止”就关。',
      ready:(p,n,goal)=>p.many?`现在只练${p.name}，从 ${n} BPM 开始。点“跟奏练习”后会自动重复：每一小节都拉准算一遍，连续两遍就升一档，直到 ${goal} BPM。`:`现在只练${p.name}，从 ${n} BPM 开始。点“跟奏练习”后会自动重复：连续拉准两遍就升一档，直到 ${goal} BPM。`,
      long:(p,n)=>`现在练${p.name}，速度 ${n} BPM。想自动重复、拉准就加速，选四小节以内。`,
      done:(p,n)=>[`${p.name}练好了，已经到 ${n} BPM`,'回到原来的段落，整段拉一遍试试。'],limited:(p,n)=>[`${p.name}练到 ${n} BPM 了`,'再快的话，麦克风听不清这些短音。回到原来的段落，自己听着拉。'],
      stopped:(p,n)=>[`${p.name}练到 ${n} BPM`,'再点“跟奏练习”，从这一档接着练。'],quiet:(p,n)=>[`连续 3 遍没听清，先停下了`,`离麦克风近一点，再点“跟奏练习”，从 ${n} BPM 接着练。`],plan:(p,n)=>['这一项的时间到了',`麦克风已经关上。可以就练到这里，也可以点“跟奏练习”，从 ${n} BPM 接着练。`],time:(p,n)=>['练了 10 分钟，先歇一歇',`麦克风已经关闭。再点“跟奏练习”，从 ${n} BPM 接着练。`],hidden:(p,n)=>['离开应用时已自动停下',`麦克风已经关闭。再点“跟奏练习”，从 ${n} BPM 接着练。`],
      hear:{setting:'自动重复时，先放示范',every:'每遍都放',miss:'没拉准以后才放',off:'不放',chip:'先听示范',skip:'直接拉',steps:'每一遍的步骤',turns:['示范','数拍','你拉','结果'],ready:{every:()=>'每遍先放示范，再轮到你拉。',miss:()=>'有一遍没拉准，下一遍就先放示范。'},mic:'每遍之前先数拍。麦克风一直开着，但放示范时听到的不算；点“停止”就关。',failed:'示范没能播放，这次直接数拍。'},
      pick:{whole:'整首',numbers:'点小节数字，选一段来练',none:'点谱面选小节，只练那一段',one:'再点一个小节，连成一段',some:'点小节可以重新选',busy:'先点“停止”，再选小节。'}},
    en:{title:'In tune, then faster',now:n=>`Now ${n} BPM`,start:'Play it in tune twice in a row and the speed goes up.',last:p=>`This is the last speed. Play it in tune twice in a row and ${p.many?'these bars are':'the bar is'} done.`,once:'In tune once. Once more and the speed goes up.',onceLast:p=>`In tune once. Once more and ${p.many?'these bars are':'the bar is'} done.`,up:n=>`In tune twice in a row: up to ${n} BPM.`,where:name=>`${name}: `,stay:n=>`Once more at ${n} BPM.`,unclear:'That round was not heard clearly. The speed stays; try once more.',
      chip:{once:'Once more',unclear:'Unclear'},steps:(k,all,n)=>`${all} ${all===1?'speed':'speeds'}, now number ${k}: ${n} BPM`,clean:n=>`In tune ${n} ${n===1?'time':'times'} in a row at this speed`,mic:'Beats are counted before every round. The microphone stays open until you tap “Stop”.',
      ready:(p,n,goal)=>p.many?`Now practising ${p.name} only, starting at ${n} BPM. After “Microphone play-along” they repeat by themselves: a round counts when every bar is in tune, and two in a row raise the speed, until ${goal} BPM.`:`Now practising ${p.name} only, starting at ${n} BPM. After “Microphone play-along” it repeats by itself: in tune twice in a row and the speed goes up, until ${goal} BPM.`,
      long:(p,n)=>`Now practising ${p.name} at ${n} BPM. For repeats that speed up when you are in tune, choose four bars or fewer.`,
      done:(p,n)=>[`${p.title} ${p.many?'are':'is'} done, at ${n} BPM`,'Go back and play the whole passage.'],limited:(p,n)=>[`${p.title} ${p.many?'are':'is'} in tune at ${n} BPM`,'Any faster and the microphone cannot judge notes this short. Go back to the whole passage and trust your ear.'],
      stopped:(p,n)=>[`${p.title} ${p.many?'are':'is'} at ${n} BPM`,'Tap “Microphone play-along” to go on from this speed.'],quiet:(p,n)=>['Stopped after 3 rounds that were not heard clearly',`Move closer to the microphone, then tap “Microphone play-along” to go on at ${n} BPM.`],plan:(p,n)=>['Time for this one is up',`The microphone is off. Leave it here for today, or tap “Microphone play-along” to go on at ${n} BPM.`],time:(p,n)=>['10 minutes done, time for a short rest',`The microphone is off. Tap “Microphone play-along” to go on at ${n} BPM.`],hidden:(p,n)=>['Stopped when you left the app',`The microphone is off. Tap “Microphone play-along” to go on at ${n} BPM.`],
      hear:{setting:'When bars repeat, play them to me first',every:'Every round',miss:'Only after a miss',off:'Never',chip:'Listen first',skip:'Play now',steps:'The steps of a round',turns:['Listen','Count','Play','Result'],ready:{every:p=>`Each round the app plays ${p.many?'them':'it'} first, then it is your turn.`,miss:p=>`After a miss the app plays ${p.many?'them':'it'} to you before the next round.`},mic:'Beats are counted before every round. The microphone stays open until you tap “Stop”, but nothing is judged while the app plays.',failed:'The demonstration could not be played, so the count starts right away.'},
      pick:{whole:'All bars',numbers:'Tap a bar number for a passage',none:'Tap a bar to practise only that',one:'Tap a second bar for a passage',some:'Tap a bar to choose again',busy:'Tap “Stop” first, then choose bars.'}},
    ja:{title:'合ったら速く',now:n=>`いま ${n} BPM`,start:'2 回続けて合うと、自動で次の速度に上がります。',last:()=>'最後の速度です。2 回続けて合えば完成です。',once:'1 回合いました。もう 1 回で速度が上がります。',onceLast:()=>'1 回合いました。もう 1 回で完成です。',up:n=>`2 回続けて合いました。${n} BPM に上げます。`,where:name=>`${name}：`,stay:n=>`${n} BPM のままもう一度。`,unclear:'今回ははっきり聞き取れませんでした。速度はそのままで、もう一度。',
      chip:{once:'もう1回',unclear:'不明瞭'},steps:(k,all,n)=>`速度は全 ${all} 段階、いま ${k} 段階目、${n} BPM`,clean:n=>`この速度で ${n} 回続けて合いました`,mic:'毎回、先に拍を数えます。マイクは「停止」を押すまで開いたままです。',
      ready:(p,n,goal)=>p.many?`いまは${p.name}だけを ${n} BPM から練習します。「マイクで合わせて弾く」を押すと自動で繰り返します。すべての小節が合えば 1 回と数え、2 回続くたびに ${goal} BPM まで速くなります。`:`いまは${p.name}だけを ${n} BPM から練習します。「マイクで合わせて弾く」を押すと自動で繰り返し、2 回続けて合うたびに ${goal} BPM まで速くなります。`,
      long:(p,n)=>`いまは${p.name}を ${n} BPM で練習します。自動で繰り返し、合ったら速くするには、4 小節以内を選んでください。`,
      done:(p,n)=>[`${p.name}は完成です（${n} BPM）`,'元の範囲に戻って、通して弾いてみましょう。'],limited:(p,n)=>[`${p.name}は ${n} BPM まで合いました`,'これより速いと、短い音をマイクで判定できません。元の範囲に戻り、自分の耳で確かめながら弾きましょう。'],
      stopped:(p,n)=>[`${p.name}は ${n} BPM まで進みました`,'もう一度「マイクで合わせて弾く」を押すと、この速度から続けられます。'],quiet:(p,n)=>['3 回続けて聞き取れなかったので止めました',`マイクに近づいて「マイクで合わせて弾く」を押すと、${n} BPM から続けられます。`],plan:(p,n)=>['この項目の時間になりました',`マイクは閉じました。今日はここまででも、「マイクで合わせて弾く」を押して ${n} BPM から続けてもかまいません。`],time:(p,n)=>['10 分練習しました。少し休みましょう',`マイクは閉じました。「マイクで合わせて弾く」を押すと、${n} BPM から続けられます。`],hidden:(p,n)=>['アプリを離れたので止めました',`マイクは閉じました。「マイクで合わせて弾く」を押すと、${n} BPM から続けられます。`],
      hear:{setting:'繰り返すとき、先にお手本を流す',every:'毎回',miss:'合わなかったあとだけ',off:'流さない',chip:'まず聴く',skip:'すぐ弾く',steps:'1 回の流れ',turns:['お手本','カウント','弾く','結果'],ready:{every:()=>'毎回、先にお手本が流れ、そのあとに弾きます。',miss:()=>'合わなかったときは、次の回の前にお手本が流れます。'},mic:'毎回、先に拍を数えます。マイクは「停止」を押すまで開いたままですが、お手本のあいだの音は判定しません。',failed:'お手本を再生できませんでした。今回はすぐに拍を数えます。'},
      pick:{whole:'全体',numbers:'小節番号をタップして範囲を選択',none:'小節をタップしてそこだけ練習',one:'もう1つタップで範囲に',some:'タップで選び直し',busy:'先に「停止」を押してから、小節を選んでください。'}},
    de:{title:'Sauber, dann schneller',now:n=>`Jetzt ${n} BPM`,start:'Zweimal hintereinander sauber, dann wird es von selbst schneller.',last:p=>`Das ist das letzte Tempo. Noch zweimal hintereinander sauber, dann ${p.many?'sitzen die Takte':'sitzt der Takt'}.`,once:'Einmal sauber. Noch einmal, dann wird es schneller.',onceLast:p=>`Einmal sauber. Noch einmal, dann ${p.many?'sitzen die Takte':'sitzt der Takt'}.`,up:n=>`Zweimal hintereinander sauber: weiter mit ${n} BPM.`,where:name=>`${name}: `,stay:n=>`Noch einmal mit ${n} BPM.`,unclear:'Das war nicht klar zu hören. Das Tempo bleibt; noch einmal.',
      chip:{once:'Noch einmal',unclear:'Unklar'},steps:(k,all,n)=>`${all} ${all===1?'Tempo':'Tempi'}, jetzt Nummer ${k}: ${n} BPM`,clean:n=>`In diesem Tempo ${n}-mal hintereinander sauber`,mic:'Vor jeder Runde wird vorgezählt. Das Mikrofon bleibt offen, bis du auf „Stopp“ tippst.',
      ready:(p,n,goal)=>p.many?`Du übst jetzt nur die ${p.name}, zuerst mit ${n} BPM. Nach „Mit Mikrofon mitspielen“ wiederholen sie sich von selbst: Eine Runde zählt, wenn jeder Takt sauber ist; nach zwei hintereinander wird es schneller, bis ${goal} BPM.`:`Du übst jetzt nur ${p.name}, zuerst mit ${n} BPM. Nach „Mit Mikrofon mitspielen“ wiederholt er sich von selbst: zweimal hintereinander sauber, dann wird es schneller, bis ${goal} BPM.`,
      long:(p,n)=>`Du übst jetzt die ${p.name} mit ${n} BPM. Damit sie sich wiederholen und schneller werden, wähle höchstens vier Takte.`,
      done:(p,n)=>[`${p.title} ${p.many?'sitzen':'sitzt'}, mit ${n} BPM`,'Geh zurück und spiele den ganzen Abschnitt.'],limited:(p,n)=>[`${p.title} ${p.many?'sind':'ist'} mit ${n} BPM sauber`,'Schneller kann das Mikrofon so kurze Töne nicht beurteilen. Geh zurück zum ganzen Abschnitt und verlass dich auf dein Ohr.'],
      stopped:(p,n)=>[`${p.title} ${p.many?'sind':'ist'} bei ${n} BPM`,'Tippe auf „Mit Mikrofon mitspielen“, um in diesem Tempo weiterzuüben.'],quiet:(p,n)=>['Angehalten: 3 Runden waren nicht klar zu hören',`Geh näher ans Mikrofon und tippe auf „Mit Mikrofon mitspielen“, um mit ${n} BPM weiterzuüben.`],plan:(p,n)=>['Die Zeit hierfür ist um',`Das Mikrofon ist aus. Lass es für heute gut sein oder tippe auf „Mit Mikrofon mitspielen“, um mit ${n} BPM weiterzuüben.`],time:(p,n)=>['10 Minuten geübt, Zeit für eine kurze Pause',`Das Mikrofon ist aus. Tippe auf „Mit Mikrofon mitspielen“, um mit ${n} BPM weiterzuüben.`],hidden:(p,n)=>['Angehalten, als du die App verlassen hast',`Das Mikrofon ist aus. Tippe auf „Mit Mikrofon mitspielen“, um mit ${n} BPM weiterzuüben.`],
      hear:{setting:'Beim Wiederholen zuerst vorspielen',every:'In jeder Runde',miss:'Nur nach einem Fehler',off:'Nie',chip:'Erst zuhören',skip:'Gleich spielen',steps:'Die Schritte einer Runde',turns:['Hören','Zählen','Spielen','Ergebnis'],ready:{every:()=>'In jeder Runde spielt die App zuerst vor, dann bist du dran.',miss:()=>'Nach einem Fehler spielt die App vor der nächsten Runde zuerst vor.'},mic:'Vor jeder Runde wird vorgezählt. Das Mikrofon bleibt offen, bis du auf „Stopp“ tippst; während die App vorspielt, wird nichts gewertet.',failed:'Das Vorspielen hat nicht geklappt, deshalb wird gleich vorgezählt.'},
      pick:{whole:'Alles',numbers:'Taktnummer antippen: Abschnitt',none:'Takt antippen, nur ihn üben',one:'Zweiter Takt: ganzer Abschnitt',some:'Takt antippen: neu wählen',busy:'Tippe zuerst auf „Stopp“ und wähle dann Takte.'}}
  };
  const copy=lang=>COPY[lang]||COPY.en;
  // From the slow speed to the goal in steps of 5 BPM, or of 10, 15 … when that would take more than seven speeds. The last step always lands on the goal.
  function speeds(from,goal){
    if(from>=goal)return [from];
    let size=5;while(Math.ceil((goal-from)/size)+1>SPEEDS)size+=5;
    const list=[];for(let n=from;goal-n>=size/2;n+=size)list.push(n);
    return [...list,goal];
  }
  /* The passage goes from bar `from` to bar `to`; `bars` are those with notes in them, which are the ones that can be judged. `hears(bpm)` says whether the
     microphone can judge every one of them at that speed; short notes set a limit. Null when even the first speed is too fast. `limit` is how many seconds today's list has for it, 0 without a list. */
  function create({from,to=from,bars=[from],bpm,goal,hears=()=>true,limit=0}){
    const all=speeds(bpm,goal),steps=[];for(const n of all){if(!hears(n))break;steps.push(n);}
    return steps.length&&bars.length?{from,to,bars:[...bars],steps,limited:steps.length<all.length,limit,at:0,clean:0,quiet:0,event:'start',note:null,marks:{},over:null}:null;
  }
  // Whether the app plays the bars before the coming round. `first` is the player's choice, one of FIRST.
  const plays=(state,first)=>first==='every'||first==='miss'&&state.event==='miss';
  const speed=state=>state.steps[state.at],isLast=state=>state.at===state.steps.length-1;
  /* One round is over. `marks` are the practice log's marks by bar: '' in tune, text with the wrong notes, none when the bar was not heard clearly. One
     wrong bar is a miss; a round without a wrong bar but with an unclear one changes nothing.
     `note` is the note to work on, `seconds` how long this has been going on. */
  function judge(state,{marks={},note=null,seconds=0}){
    const next={...state,note:null,marks:{...state.marks}},heard=state.bars.map(bar=>marks[bar]);
    state.bars.forEach((bar,i)=>{if(heard[i]!==undefined)next.marks[bar]=heard[i];});
    if(heard.some(Boolean)){next.event='miss';next.quiet=0;next.clean=0;next.note=note;}
    else if(heard.includes(undefined)){next.event='unclear';next.quiet=state.quiet+1;if(next.quiet>=QUIET)next.over='quiet';}
    else{
      next.quiet=0;
      if(state.clean+1<CLEAN){next.event='once';next.clean=state.clean+1;}
      else if(isLast(state)){next.event='done';next.clean=CLEAN;next.over=state.limited?'limited':'done';}
      else{next.event='up';next.at=state.at+1;next.clean=0;}
    }
    // On today's list the time of an item can run out; one round in tune still gets its second try.
    if(!next.over&&state.limit&&seconds>=state.limit&&next.event!=='once')next.over='plan';
    if(!next.over&&seconds>=LONGEST)next.over='time';
    return next;
  }
  const stop=(state,why='stopped')=>state.over?state:{...state,over:why};
  // What the practice log keeps: however long it went on, one play-along with the latest mark of each bar, or two when all were in tune twice in a row at the last speed.
  const records=state=>['done','limited'].includes(state.over)?[state.marks,state.marks]:Object.keys(state.marks).length?[state.marks]:[];
  const E=text=>String(text).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const called=({from,to},lang)=>{const name=root.SVNoteReview.passage;return {name:name(from,to,lang),title:name(from,to,lang,{title:true}),many:to>from};};
  // `describe(note)` gives {name, heard, place}, as for the note-by-note panel. In a passage the sentence starts with the bar the note is in.
  function says(state,{lang,describe}){
    const c=copy(lang),p=called(state,lang),last=isLast(state);
    if(state.event==='miss')return (state.note?(p.many?c.where(root.SVNoteReview.passage(state.note.bar,state.note.bar,lang,{title:true})):'')+root.SVNoteReview.nudge(state.note,{lang,...describe(state.note)})+(lang==='zh'||lang==='ja'?'':' '):'')+c.stay(speed(state));
    if(state.event==='up')return c.up(speed(state))+(last?(lang==='zh'||lang==='ja'?'':' ')+c.last(p):'');
    return state.event==='unclear'?c.unclear:state.event==='once'?(last?c.onceLast(p):c.once):last?c.last(p):c.start;
  }
  const dots=(state,lang)=>`<span class="drill-dots" role="img" aria-label="${E(copy(lang).clean(state.clean))}">${Array.from({length:CLEAN},(_,i)=>`<i${i<state.clean?' class="on"':''}></i>`).join('')}</span>`;
  // The line above the staff: how the last round went while the next one is about to start, and speed and dots while playing. While the app plays the
  // bars it says to listen, with a button for a player who would rather start.
  function chip(state,{lang,describe,resting,turn}){
    const c=copy(lang),N=root.SVNoteReview,note=state.note;
    if(turn==='hear')return `<span class="drill-listen"><strong class="drill-chip">♪ ${E(c.hear.chip)}</strong><button class="button secondary log-hint" data-action="drill-skip">${E(c.hear.skip)}</button></span>`;
    const said=!resting?null:state.event==='miss'?['bad',note?`${N.MARKS[note.state]} ${N.signs(describe(note).name)} ${N.label(note.state,lang)}`:'']:state.event==='up'?['good',`↑ ${speed(state)} BPM`]:state.event==='once'?['good','✓ '+c.chip.once]:state.event==='unclear'?['','? '+c.chip.unclear]:null;
    return said?.[1]?`<strong class="drill-chip ${said[0]}">${E(said[1])}</strong>`:`<strong class="drill-chip">${speed(state)} BPM ${dots(state,lang)}</strong>`;
  }
  // The parts that change from round to round. The page swaps them one by one, so a screen reader hears only the new sentence.
  // `first` as in plays(), `turn` the step the round is at: both only matter when the app plays the bars first. `replay` is the button that stops to listen, once there is a round to hear, and `beat` a sentence on the timing of that round, which does not decide anything.
  function parts(state,view){
    const c=copy(view.lang),n=state.steps.length;
    return {turns:heard(view.first)?`<ol class="drill-turns" aria-label="${E(c.hear.steps)}">${c.hear.turns.map((name,i)=>`<li${TURNS[i]===view.turn?' aria-current="step"':''}>${E(name)}</li>`).join('')}</ol>`:'',now:`${E(c.now(speed(state)))} ${dots(state,view.lang)}`,
      steps:`<div class="drill-steps" role="img" aria-label="${E(c.steps(state.at+1,n,speed(state)))}">${state.steps.map((bpm,i)=>`<span class="${i<state.at?'is-done':i===state.at?'is-now':''}"><i style="height:${n===1?100:Math.round(30+70*i/(n-1))}%"></i><b>${bpm}</b></span>`).join('')}</div>`,says:E(says(state,view)),beat:E(view.beat||''),replay:view.replay||''};
  }
  const heard=first=>first==='every'||first==='miss';
  function panel(state,view){
    const c=copy(view.lang),p=parts(state,view);
    return `<section class="note-review bar-drill" aria-label="${E(c.title)}"><span class="eyebrow">${E(c.title)}</span><h4 data-drill="now">${p.now}</h4><div data-drill="turns">${p.turns}</div><p data-drill="says" role="status">${p.says}</p><p data-drill="beat" role="status">${p.beat}</p><div data-drill="replay">${p.replay}</div><div data-drill="steps">${p.steps}</div><p class="help-text">${E(heard(view.first)?c.hear.mic:c.mic)}</p></section>`;
  }
  // Before the first round: what will happen. Afterwards: how far it got.
  const ready=(state,goal,lang,first='off')=>{const c=copy(lang),p=called(state,lang);return c.ready(p,speed(state),state.limited?state.steps.at(-1):goal)+(heard(first)?(lang==='zh'||lang==='ja'?'':' ')+c.hear.ready[first](p):'');};
  // The choice in the practice settings; it only applies while bars repeat by themselves.
  function setting(first,{lang,off=false}){const c=copy(lang).hear;return `<label>${E(c.setting)}<select data-pref="hearFirst"${off?' disabled':''}>${FIRST.map(v=>`<option value="${v}"${v===first?' selected':''}>${E(c[v])}</option>`).join('')}</select></label>`;}
  function outcome(state,lang){const [title,text]=copy(lang)[state.over](called(state,lang),speed(state));return {title,text,done:['done','limited'].includes(state.over)};}
  // More bars than repeat by themselves: they are played once, and this says why.
  const long=(from,to,bpm,lang)=>copy(lang).long(called({from,to},lang),bpm);
  // Beside the name of the passage: what the next tap on the staff does. `count` is the number of bars in the tune; after a play-along only the numbers choose bars.
  function tip(from,to,count,lang,numbers=false){const c=copy(lang).pick;return count<2?'':numbers?c.numbers:from===to?c.one:from===1&&to===count?c.none:c.some;}
  /* What a tap on `bar` chooses: that bar, or everything up to it when one other bar is chosen now. */
  const pick=(from,to,bar)=>from===to&&bar!==from?[Math.min(from,bar),Math.max(from,bar)]:[bar,bar];
  return {BARS,CLEAN,QUIET,LONGEST,FIRST,speeds,create,plays,speed,judge,stop,records,says,chip,parts,panel,setting,ready,long,outcome,tip,pick,copy};
});
