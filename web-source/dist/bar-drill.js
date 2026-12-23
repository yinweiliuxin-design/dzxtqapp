'use strict';
/* Practising one bar until it is in tune at full speed ("拉准就加速"): the bar repeats by itself, two rounds in tune in a row move the speed one step up.
   Rules, words and HTML only; no DOM, microphone, clock or network. The verdict of a round is the practice log's mark for that bar. */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.SVBarDrill=api;
})(globalThis,function(root){
  const CLEAN=2,QUIET=3,LONGEST=600,SPEEDS=7; // rounds in tune before the next speed, rounds without a clear sound before it stops, seconds, most speeds
  const COPY={
    zh:{title:'拉准就加速',now:n=>`现在 ${n} BPM`,start:'连续拉准两遍，自动升到下一档。',last:'这是最后一档，连续拉准两遍就练好了。',once:'拉准一遍，再来一遍就升速。',onceLast:'拉准一遍，再来一遍就练好了。',up:n=>`连续两遍拉准，升到 ${n} BPM。`,stay:n=>`留在 ${n} BPM 再来一遍。`,unclear:'这一遍没听清，不升也不降，再来一遍。',
      chip:{once:'再来一遍',unclear:'没听清'},steps:(k,all,n)=>`共 ${all} 档速度，现在第 ${k} 档，${n} BPM`,clean:n=>`这一档已连续拉准 ${n} 遍`,mic:'每遍之前先数拍。麦克风一直开着，点“停止”就关。',
      ready:(bar,n,goal)=>`现在只练第 ${bar} 小节，从 ${n} BPM 开始。点“跟奏练习”后会自动重复：连续拉准两遍就升一档，直到 ${goal} BPM。`,
      done:(bar,n)=>[`第 ${bar} 小节练好了，已经到 ${n} BPM`,'回到原来的段落，整段拉一遍试试。'],limited:(bar,n)=>[`第 ${bar} 小节练到 ${n} BPM 了`,'再快的话，麦克风听不清这些短音。回到原来的段落，自己听着拉。'],
      stopped:(bar,n)=>[`第 ${bar} 小节练到 ${n} BPM`,'再点“跟奏练习”，从这一档接着练。'],quiet:(bar,n)=>[`连续 3 遍没听清，先停下了`,`离麦克风近一点，再点“跟奏练习”，从 ${n} BPM 接着练。`],time:(bar,n)=>['练了 10 分钟，先歇一歇',`麦克风已经关闭。再点“跟奏练习”，从 ${n} BPM 接着练。`],hidden:(bar,n)=>['离开应用时已自动停下',`麦克风已经关闭。再点“跟奏练习”，从 ${n} BPM 接着练。`]},
    en:{title:'In tune, then faster',now:n=>`Now ${n} BPM`,start:'Play it in tune twice in a row and the speed goes up.',last:'This is the last speed. Play it in tune twice in a row and the bar is done.',once:'In tune once. Once more and the speed goes up.',onceLast:'In tune once. Once more and the bar is done.',up:n=>`In tune twice in a row: up to ${n} BPM.`,stay:n=>`Once more at ${n} BPM.`,unclear:'That round was not heard clearly. The speed stays; try once more.',
      chip:{once:'Once more',unclear:'Unclear'},steps:(k,all,n)=>`${all} ${all===1?'speed':'speeds'}, now number ${k}: ${n} BPM`,clean:n=>`In tune ${n} ${n===1?'time':'times'} in a row at this speed`,mic:'Beats are counted before every round. The microphone stays open until you tap “Stop”.',
      ready:(bar,n,goal)=>`Now practising bar ${bar} only, starting at ${n} BPM. After “Microphone play-along” it repeats by itself: in tune twice in a row and the speed goes up, until ${goal} BPM.`,
      done:(bar,n)=>[`Bar ${bar} is done, at ${n} BPM`,'Go back and play the whole passage.'],limited:(bar,n)=>[`Bar ${bar} is in tune at ${n} BPM`,'Any faster and the microphone cannot judge notes this short. Go back to the whole passage and trust your ear.'],
      stopped:(bar,n)=>[`Bar ${bar} is at ${n} BPM`,'Tap “Microphone play-along” to go on from this speed.'],quiet:(bar,n)=>['Stopped after 3 rounds that were not heard clearly',`Move closer to the microphone, then tap “Microphone play-along” to go on at ${n} BPM.`],time:(bar,n)=>['10 minutes done, time for a short rest',`The microphone is off. Tap “Microphone play-along” to go on at ${n} BPM.`],hidden:(bar,n)=>['Stopped when you left the app',`The microphone is off. Tap “Microphone play-along” to go on at ${n} BPM.`]},
    ja:{title:'合ったら速く',now:n=>`いま ${n} BPM`,start:'2 回続けて合うと、自動で次の速度に上がります。',last:'最後の速度です。2 回続けて合えば完成です。',once:'1 回合いました。もう 1 回で速度が上がります。',onceLast:'1 回合いました。もう 1 回で完成です。',up:n=>`2 回続けて合いました。${n} BPM に上げます。`,stay:n=>`${n} BPM のままもう一度。`,unclear:'今回ははっきり聞き取れませんでした。速度はそのままで、もう一度。',
      chip:{once:'もう1回',unclear:'不明瞭'},steps:(k,all,n)=>`速度は全 ${all} 段階、いま ${k} 段階目、${n} BPM`,clean:n=>`この速度で ${n} 回続けて合いました`,mic:'毎回、先に拍を数えます。マイクは「停止」を押すまで開いたままです。',
      ready:(bar,n,goal)=>`いまは${bar}小節目だけを ${n} BPM から練習します。「マイクで合わせて弾く」を押すと自動で繰り返し、2 回続けて合うたびに ${goal} BPM まで速くなります。`,
      done:(bar,n)=>[`${bar}小節目は完成です（${n} BPM）`,'元の範囲に戻って、通して弾いてみましょう。'],limited:(bar,n)=>[`${bar}小節目は ${n} BPM まで合いました`,'これより速いと、短い音をマイクで判定できません。元の範囲に戻り、自分の耳で確かめながら弾きましょう。'],
      stopped:(bar,n)=>[`${bar}小節目は ${n} BPM まで進みました`,'もう一度「マイクで合わせて弾く」を押すと、この速度から続けられます。'],quiet:(bar,n)=>['3 回続けて聞き取れなかったので止めました',`マイクに近づいて「マイクで合わせて弾く」を押すと、${n} BPM から続けられます。`],time:(bar,n)=>['10 分練習しました。少し休みましょう',`マイクは閉じました。「マイクで合わせて弾く」を押すと、${n} BPM から続けられます。`],hidden:(bar,n)=>['アプリを離れたので止めました',`マイクは閉じました。「マイクで合わせて弾く」を押すと、${n} BPM から続けられます。`]},
    de:{title:'Sauber, dann schneller',now:n=>`Jetzt ${n} BPM`,start:'Zweimal hintereinander sauber, dann wird es von selbst schneller.',last:'Das ist das letzte Tempo. Noch zweimal hintereinander sauber, dann sitzt der Takt.',once:'Einmal sauber. Noch einmal, dann wird es schneller.',onceLast:'Einmal sauber. Noch einmal, dann sitzt der Takt.',up:n=>`Zweimal hintereinander sauber: weiter mit ${n} BPM.`,stay:n=>`Noch einmal mit ${n} BPM.`,unclear:'Das war nicht klar zu hören. Das Tempo bleibt; noch einmal.',
      chip:{once:'Noch einmal',unclear:'Unklar'},steps:(k,all,n)=>`${all} ${all===1?'Tempo':'Tempi'}, jetzt Nummer ${k}: ${n} BPM`,clean:n=>`In diesem Tempo ${n}-mal hintereinander sauber`,mic:'Vor jeder Runde wird vorgezählt. Das Mikrofon bleibt offen, bis du auf „Stopp“ tippst.',
      ready:(bar,n,goal)=>`Du übst jetzt nur Takt ${bar}, zuerst mit ${n} BPM. Nach „Mit Mikrofon mitspielen“ wiederholt er sich von selbst: zweimal hintereinander sauber, dann wird es schneller, bis ${goal} BPM.`,
      done:(bar,n)=>[`Takt ${bar} sitzt, mit ${n} BPM`,'Geh zurück und spiele den ganzen Abschnitt.'],limited:(bar,n)=>[`Takt ${bar} ist mit ${n} BPM sauber`,'Schneller kann das Mikrofon so kurze Töne nicht beurteilen. Geh zurück zum ganzen Abschnitt und verlass dich auf dein Ohr.'],
      stopped:(bar,n)=>[`Takt ${bar} ist bei ${n} BPM`,'Tippe auf „Mit Mikrofon mitspielen“, um in diesem Tempo weiterzuüben.'],quiet:(bar,n)=>['Angehalten: 3 Runden waren nicht klar zu hören',`Geh näher ans Mikrofon und tippe auf „Mit Mikrofon mitspielen“, um mit ${n} BPM weiterzuüben.`],time:(bar,n)=>['10 Minuten geübt, Zeit für eine kurze Pause',`Das Mikrofon ist aus. Tippe auf „Mit Mikrofon mitspielen“, um mit ${n} BPM weiterzuüben.`],hidden:(bar,n)=>['Angehalten, als du die App verlassen hast',`Das Mikrofon ist aus. Tippe auf „Mit Mikrofon mitspielen“, um mit ${n} BPM weiterzuüben.`]}
  };
  const copy=lang=>COPY[lang]||COPY.en;
  // From the slow speed to the goal in steps of 5 BPM, or of 10, 15 … when that would take more than seven speeds. The last step always lands on the goal.
  function speeds(from,goal){
    if(from>=goal)return [from];
    let size=5;while(Math.ceil((goal-from)/size)+1>SPEEDS)size+=5;
    const list=[];for(let n=from;goal-n>=size/2;n+=size)list.push(n);
    return [...list,goal];
  }
  /* `hears(bpm)` says whether the microphone can judge the bar at that speed; short notes set a limit. Null when even the first speed is too fast. */
  function create({bar,from,goal,hears=()=>true}){
    const all=speeds(from,goal),steps=[];for(const n of all){if(!hears(n))break;steps.push(n);}
    return steps.length?{bar,steps,limited:steps.length<all.length,at:0,clean:0,quiet:0,event:'start',note:null,mark:null,over:null}:null;
  }
  const speed=state=>state.steps[state.at],isLast=state=>state.at===state.steps.length-1;
  /* One round is over. `mark` is the practice log's mark of the bar: '' in tune, text with the wrong notes, undefined when it was not heard clearly.
     `note` is the note to work on, `seconds` how long this has been going on. An unclear round changes nothing. */
  function judge(state,{mark,note=null,seconds=0}){
    const next={...state,note:null};
    if(mark===undefined){next.event='unclear';next.quiet=state.quiet+1;if(next.quiet>=QUIET)next.over='quiet';}
    else{
      next.mark=mark;next.quiet=0;
      if(mark){next.event='miss';next.clean=0;next.note=note;}
      else if(state.clean+1<CLEAN){next.event='once';next.clean=state.clean+1;}
      else if(isLast(state)){next.event='done';next.clean=CLEAN;next.over=state.limited?'limited':'done';}
      else{next.event='up';next.at=state.at+1;next.clean=0;}
    }
    if(!next.over&&seconds>=LONGEST)next.over='time';
    return next;
  }
  const stop=(state,why='stopped')=>state.over?state:{...state,over:why};
  // What the practice log keeps: however long it went on, one mark, or two when the bar was in tune twice in a row at the last speed.
  const marks=state=>state.mark===null?[]:['done','limited'].includes(state.over)?['','']:[state.mark];
  const E=text=>String(text).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  // `describe(note)` gives {name, heard, midi}, as for the note-by-note panel.
  function says(state,{lang,describe}){
    const c=copy(lang),last=isLast(state);
    if(state.event==='miss')return (state.note?root.SVNoteReview.nudge(state.note,{lang,...describe(state.note)})+(lang==='zh'||lang==='ja'?'':' '):'')+c.stay(speed(state));
    if(state.event==='up')return c.up(speed(state))+(last?(lang==='zh'||lang==='ja'?'':' ')+c.last:'');
    return state.event==='unclear'?c.unclear:state.event==='once'?(last?c.onceLast:c.once):last?c.last:c.start;
  }
  const dots=(state,lang)=>`<span class="drill-dots" role="img" aria-label="${E(copy(lang).clean(state.clean))}">${Array.from({length:CLEAN},(_,i)=>`<i${i<state.clean?' class="on"':''}></i>`).join('')}</span>`;
  // The line above the staff: how the last round went while the next one is about to start, and speed and dots while playing.
  function chip(state,{lang,describe,resting}){
    const c=copy(lang),N=root.SVNoteReview,note=state.note;
    const said=!resting?null:state.event==='miss'?['bad',note?`${N.MARKS[note.state]} ${N.signs(describe(note).name)} ${N.label(note.state,lang)}`:'']:state.event==='up'?['good',`↑ ${speed(state)} BPM`]:state.event==='once'?['good','✓ '+c.chip.once]:state.event==='unclear'?['','? '+c.chip.unclear]:null;
    return said?.[1]?`<strong class="drill-chip ${said[0]}">${E(said[1])}</strong>`:`<strong class="drill-chip">${speed(state)} BPM ${dots(state,lang)}</strong>`;
  }
  // The parts that change from round to round. The page swaps them one by one, so a screen reader hears only the new sentence.
  function parts(state,view){
    const c=copy(view.lang),n=state.steps.length;
    return {now:`${E(c.now(speed(state)))} ${dots(state,view.lang)}`,
      steps:`<div class="drill-steps" role="img" aria-label="${E(c.steps(state.at+1,n,speed(state)))}">${state.steps.map((bpm,i)=>`<span class="${i<state.at?'is-done':i===state.at?'is-now':''}"><i style="height:${n===1?100:Math.round(30+70*i/(n-1))}%"></i><b>${bpm}</b></span>`).join('')}</div>`,says:E(says(state,view))};
  }
  function panel(state,view){
    const c=copy(view.lang),p=parts(state,view);
    return `<section class="note-review bar-drill" aria-label="${E(c.title)}"><span class="eyebrow">${E(c.title)}</span><h4 data-drill="now">${p.now}</h4><p data-drill="says" role="status">${p.says}</p><div data-drill="steps">${p.steps}</div><p class="help-text">${E(c.mic)}</p></section>`;
  }
  // Before the first round: what will happen. Afterwards: how far it got.
  const ready=(state,goal,lang)=>copy(lang).ready(state.bar,speed(state),state.limited?state.steps.at(-1):goal);
  function outcome(state,lang){const [title,text]=copy(lang)[state.over](state.bar,speed(state));return {title,text,done:['done','limited'].includes(state.over)};}
  return {CLEAN,QUIET,LONGEST,speeds,create,speed,judge,stop,marks,says,chip,parts,panel,ready,outcome,copy};
});
