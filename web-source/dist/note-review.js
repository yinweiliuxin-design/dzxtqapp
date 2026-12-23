'use strict';
/* Words for the note-by-note result after a play-along: labels, where the finger goes, the summary and the detail panel. Pure: returns text and HTML,
   no DOM, device or network. The verdicts themselves come from SVScoreModel.reviewNotes. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.SVNoteReview=api;
})(globalThis,function(){
  const STATES=['ok','low','high','other','unclear'],PROBLEMS=['low','high','other'];
  const MARKS={ok:'✓',low:'▼',high:'▲',other:'✕',unclear:'?'};
  const LABELS={
    zh:{ok:'拉准了',low:'偏低',high:'偏高',other:'别的音',unclear:'没听清'},
    en:{ok:'In tune',low:'Flat',high:'Sharp',other:'Other note',unclear:'Unclear'},
    ja:{ok:'合った',low:'低め',high:'高め',other:'別の音',unclear:'不明瞭'},
    de:{ok:'Sauber',low:'Zu tief',high:'Zu hoch',other:'Anderer Ton',unclear:'Unklar'}
  };
  const COPY={
    zh:{
      heard:(ok,all)=>all===ok?`听清的 ${all} 个音都拉准了`:`听清了 ${all} 个音，拉准 ${ok} 个`,none:'这次没有听清的音',pick:'点谱面上的音或音名，看它该怎么调整。',bar:n=>`第 ${n} 小节`,
      share:n=>`拉准了 ${n}% 的时长`,off:(n,low)=>`大约偏${low?'低':'高'} ${n} 音分`,ok:'这个音不用改。',
      near:(heard,name)=>`听到的更接近 ${heard}，不是 ${name}。先核对升降号和手指位置。`,
      other:(heard,name)=>`听到的是 ${heard}，谱面上是 ${name}。可能按错了弦或手指，也可能比谱面快了或慢了。`,
      quiet:'声音太轻或太杂，没有判断，不算拉错。',short:'这个音太短，麦克风来不及判断，不算拉错。放慢速度再拉一次。',
      finger:(string,finger)=>`按第一把位，是 ${string} 弦 ${finger} 指。`,move:low=>low?'手指往琴马方向挪一点。':'手指往琴头方向退一点。',
      open:(string,low)=>`如果拉的是 ${string} 弦空弦，先用调音器把弦调准；如果是按弦，手指往${low?'琴马方向挪':'琴头方向退'}一点。`,
      only:(n,bpm)=>`只练第 ${n} 小节`+(bpm?` · 放慢到 ${bpm} BPM`:''),slower:bpm=>`再放慢到 ${bpm} BPM`,next:'下一处',clear:'清除标记',nudge:{low:n=>`${n} 偏低，`,high:n=>`${n} 偏高，`,open:low=>`空弦先调音，按弦的话手指往${low?'琴马方向挪':'琴头方向退'}一点。`,other:(heard,n)=>`${n} 拉成了别的音，听到的是 ${heard}。`},
      bars:(a,b)=>`第 ${a}${b} 小节`,focus:(name,many,bpm)=>`现在只练${name}，速度 ${bpm} BPM。点“跟奏练习”再来一遍。`,back:bpm=>`回到原来的段落 · ${bpm} BPM`,title:'逐音结果',list:'各类音的数量',estimate:'麦克风估算，仅供练习参考。'
    },
    en:{
      heard:(ok,all)=>all===ok?`${all===1?'The one note':`All ${all} notes`} heard clearly ${all===1?'was':'were'} in tune`:`${all} ${all===1?'note':'notes'} heard clearly, ${ok} in tune`,none:'No note was heard clearly this time',pick:'Tap a note on the staff or its name to see what to change.',bar:n=>`Bar ${n}`,
      share:n=>`In tune for ${n}% of its length`,off:(n,low)=>`about ${n} cents ${low?'flat':'sharp'}`,ok:'Nothing to change here.',
      near:(heard,name)=>`It sounded closer to ${heard} than ${name}. Check the sharps and flats and the finger position first.`,
      other:(heard,name)=>`${heard} was heard; the score has ${name}. It may be another string or finger, or you were ahead of or behind the score.`,
      quiet:'The sound was too soft or too noisy to judge. This is not counted as a mistake.',short:'This note is too short for the microphone to judge. This is not counted as a mistake. Try it again more slowly.',
      finger:(string,finger)=>`In first position: finger ${finger} on the ${string} string.`,move:low=>low?'Move the finger slightly towards the bridge.':'Move the finger slightly back towards the scroll.',
      open:(string,low)=>`If this was the open ${string} string, tune the string first. If it was fingered, move the finger slightly ${low?'towards the bridge':'back towards the scroll'}.`,
      only:(n,bpm)=>`Practise bar ${n} only`+(bpm?` · slow to ${bpm} BPM`:''),slower:bpm=>`Slow down to ${bpm} BPM`,next:'Next one',clear:'Clear marks',nudge:{low:n=>`${n} was flat. `,high:n=>`${n} was sharp. `,open:low=>`Tune the string if it was open; if not, move the finger slightly ${low?'towards the bridge':'back towards the scroll'}.`,other:(heard,n)=>`${heard} was heard instead of ${n}.`},
      bars:(a,b)=>`${b?'bars':'bar'} ${a}${b}`,focus:(name,many,bpm)=>`Now practising ${name} only at ${bpm} BPM. Tap “Microphone play-along” to try again.`,back:bpm=>`Back to the whole passage · ${bpm} BPM`,title:'Note by note',list:'Notes by result',estimate:'Estimated by microphone; for practice only.'
    },
    ja:{
      heard:(ok,all)=>all===ok?`はっきり聞き取れた ${all} 音はすべて合っていました`:`はっきり聞き取れた ${all} 音のうち ${ok} 音が合っていました`,none:'今回ははっきり聞き取れた音がありません',pick:'譜面の音か音名をタップすると、直し方が分かります。',bar:n=>`${n}小節目`,
      share:n=>`長さの ${n}% で合っていました`,off:(n,low)=>`約 ${n} セント${low?'低め':'高め'}`,ok:'この音は直さなくて大丈夫です。',
      near:(heard,name)=>`${name} より ${heard} に近く聞こえました。まず臨時記号・調号と指の位置を確認しましょう。`,
      other:(heard,name)=>`聞こえたのは ${heard}、譜面は ${name} です。弦や指の間違いか、譜面より早い・遅い可能性があります。`,
      quiet:'音が小さいか雑音が多く、判定していません。間違いには数えません。',short:'この音は短すぎてマイクでは判定できません。間違いには数えません。速度を落としてもう一度弾いてみましょう。',
      finger:(string,finger)=>`第1ポジションでは ${string} 線の ${finger} の指です。`,move:low=>low?'指を少し駒のほうへ動かしましょう。':'指を少し渦巻きのほうへ戻しましょう。',
      open:(string,low)=>`${string} 線の開放弦なら、先に調弦しましょう。押さえた音なら、指を少し${low?'駒のほうへ動かし':'渦巻きのほうへ戻し'}ましょう。`,
      only:(n,bpm)=>`${n}小節目だけ練習`+(bpm?` · ${bpm} BPM に落とす`:''),slower:bpm=>`さらに ${bpm} BPM に落とす`,next:'次の音',clear:'印を消す',nudge:{low:n=>`${n} が低めでした。`,high:n=>`${n} が高めでした。`,open:low=>`開放弦なら調弦を、押さえた音なら指を少し${low?'駒のほうへ動かし':'渦巻きのほうへ戻し'}ましょう。`,other:(heard,n)=>`${n} ではなく ${heard} が聞こえました。`},
      bars:(a,b)=>`${a}${b}小節目`,focus:(name,many,bpm)=>`いまは${name}だけを ${bpm} BPM で練習します。「マイクで合わせて弾く」をタップしてもう一度。`,back:bpm=>`元の範囲に戻る · ${bpm} BPM`,title:'音ごとの結果',list:'結果ごとの音の数',estimate:'マイクによる推定です。練習の参考にしてください。'
    },
    de:{
      heard:(ok,all)=>all===ok?`${all===1?'Der eine klar gehörte Ton war':`Alle ${all} klar gehörten Töne waren`} sauber`:`${all} ${all===1?'Ton':'Töne'} klar gehört, ${ok} sauber`,none:'Diesmal wurde kein Ton klar gehört',pick:'Tippe auf eine Note oder ihren Namen, um zu sehen, was zu ändern ist.',bar:n=>`Takt ${n}`,
      share:n=>`${n} % der Länge sauber`,off:(n,low)=>`etwa ${n} Cent zu ${low?'tief':'hoch'}`,ok:'Hier gibt es nichts zu ändern.',
      near:(heard,name)=>`Es klang eher nach ${heard} als nach ${name}. Prüfe zuerst die Vorzeichen und die Fingerposition.`,
      other:(heard,name)=>`Gehört wurde ${heard}, in den Noten steht ${name}. Vielleicht war es eine andere Saite oder ein anderer Finger, oder du warst schneller oder langsamer als die Noten.`,
      quiet:'Der Ton war zu leise oder zu unruhig und wurde nicht bewertet. Das zählt nicht als Fehler.',short:'Diese Note ist zu kurz für das Mikrofon. Das zählt nicht als Fehler. Spiele sie noch einmal langsamer.',
      finger:(string,finger)=>`In der ersten Lage: ${finger}. Finger auf der ${string}-Saite.`,move:low=>low?'Den Finger etwas in Richtung Steg schieben.':'Den Finger etwas in Richtung Schnecke zurücknehmen.',
      open:(string,low)=>`War es die leere ${string}-Saite, stimme zuerst die Saite. War die Note gegriffen, den Finger etwas in Richtung ${low?'Steg schieben':'Schnecke zurücknehmen'}.`,
      only:(n,bpm)=>`Nur Takt ${n} üben`+(bpm?` · langsamer, ${bpm} BPM`:''),slower:bpm=>`Noch langsamer: ${bpm} BPM`,next:'Nächste Stelle',clear:'Markierungen löschen',nudge:{low:n=>`${n} war zu tief. `,high:n=>`${n} war zu hoch. `,open:low=>`War die Saite leer, stimme sie; sonst den Finger etwas in Richtung ${low?'Steg schieben':'Schnecke zurücknehmen'}.`,other:(heard,n)=>`Gehört wurde ${heard} statt ${n}.`},
      bars:(a,b)=>`${b?'Takte':'Takt'} ${a}${b}`,focus:(name,many,bpm)=>`Du übst jetzt nur ${many?'die ':''}${name} mit ${bpm} BPM. Tippe auf „Mit Mikrofon mitspielen“ und versuche es noch einmal.`,back:bpm=>`Zurück zum ganzen Abschnitt · ${bpm} BPM`,title:'Ton für Ton',list:'Töne nach Ergebnis',estimate:'Mit dem Mikrofon geschätzt; nur zum Üben.'
    }
  };
  const copy=lang=>COPY[lang]||COPY.en,label=(state,lang)=>(LABELS[lang]||LABELS.en)[state];
  const signs=name=>name.replace('#','♯').replace('b','♭');
  /* Where a note lies in first position, or null when that is not certain. Six semitones above a string is either a high third or a low fourth finger. */
  function firstPosition(midi){
    if(!Number.isFinite(midi)||midi<55||midi>83)return null;
    const [string,open]=[['E',76],['A',69],['D',62],['G',55]].find(([,open])=>midi>=open),step=midi-open;
    return step===6?null:{string,finger:[0,1,1,2,2,3,null,4][step]};
  }
  // `note` is one verdict; `name` the written pitch, `heard` the pitch that was heard, `midi` the number of the written pitch.
  function advice(note,{lang,name,heard,midi}){
    const c=copy(lang),low=note.cents<0,place=firstPosition(midi);
    if(note.state==='ok')return c.ok;
    if(note.state==='unclear')return note.reason==='short'?c.short:c.quiet;
    if(note.state==='other')return c.other(signs(heard),signs(name));
    if(Math.abs(note.cents)>=75&&heard!==name)return c.near(signs(heard),signs(name))+(place?.finger?' '+c.finger(place.string,place.finger):'');
    return place?.finger===0?c.open(place.string,low):(place?c.finger(place.string,place.finger)+(lang==='zh'||lang==='ja'?'':' '):'')+c.move(low);
  }
  // What a passage is called: 第 2 小节, 第 2–3 小节; `title` when the name starts a sentence.
  function passage(from,to,lang,{title=false}={}){const name=copy(lang).bars(from,to>from?(lang==='ja'?'〜':'–')+to:'');return title?name[0].toUpperCase()+name.slice(1):name;}
  // One short sentence for a player who is about to play the bar again.
  function nudge(note,{lang,name,heard,midi}){
    const c=copy(lang),n=signs(name);
    if(note.state==='other')return c.nudge.other(signs(heard||'?'),n);
    return c.nudge[note.state](n)+(firstPosition(midi)?.finger===0?c.nudge.open(note.state==='low'):c.move(note.state==='low'));
  }
  function measured(note,lang){
    const c=copy(lang);if(note.share===null)return '';
    return [c.share(Math.round(note.share*100)),...(['low','high'].includes(note.state)?[c.off(Math.abs(note.cents),note.cents<0)]:[])].join(' · ');
  }
  const count=notes=>Object.fromEntries(STATES.map(state=>[state,notes.filter(n=>n?.state===state).length]));
  function summary(notes,lang){const n=count(notes),heard=n.ok+n.low+n.high+n.other;return heard?copy(lang).heard(n.ok,heard):copy(lang).none;}
  const problems=notes=>notes.filter(n=>PROBLEMS.includes(n?.state));
  // Everything there is to go through, in the order of the score: wrong in pitch or, by `beat`, off the beat.
  const trouble=(notes,beat)=>notes.filter(n=>n&&(PROBLEMS.includes(n.state)||beat?.off(n.i)));
  // The next slower speed: three quarters, on a round number, never below what the app offers.
  const slower=bpm=>Math.max(30,Math.min(bpm-1,Math.round(bpm*.75/5)*5));
  const E=text=>String(text).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const button=(text,action,kind='secondary',extra='')=>`<button type="button" class="button ${kind} small" data-action="${action}"${extra}>${E(text)}</button>`;
  /* The panel under the staff. `review` = {notes, selected}; `focus` = {bar, last, back} while a few bars are being practised, with the passage and speed to go back to;
     `replay` = {row, note, pick, kept}, the parts of replay.js, when the sound of the play-along can be heard again; `beat` is the view of note-timing.js on the same sound; `describe(note)` gives {name, heard, midi}. When they repeat by themselves, `ready` says so beforehand and `outcome` = {title, text, done} how it went. */
  function panel({review,focus,bpm,from,to,lang,describe,ready,outcome,replay,beat}){
    const c=copy(lang),back=focus?button(c.back(focus.back.bpm),'review-back',outcome?.done?'primary':'secondary'):'',ended=outcome?`<h4>${E(outcome.title)}</h4><p>${E(outcome.text)}</p>`:'';
    if(outcome&&(outcome.done||!review))return `<section class="note-review" aria-label="${E(outcome.title)}">${ended}${review&&beat?beat.block:''}${review&&replay?replay.row:''}<div class="note-review-actions">${back}${review?button(c.clear,'review-clear','ghost'):''}</div>${review&&replay?`<p class="help-text">${E(replay.kept)}</p>`:''}</section>`;
    if(!review)return focus?`<div class="note-review"><p>${E(ready||c.focus(passage(focus.bar,focus.last,lang),focus.last>focus.bar,bpm))}</p><div class="note-review-actions">${back}</div></div>`:'';
    const n=count(review.notes),chips=STATES.filter(state=>n[state]).map(state=>`<li class="is-${state}"><span aria-hidden="true">${MARKS[state]}</span> ${E(label(state,lang))} <strong>${n[state]}</strong></li>`).join('');
    return `<section class="note-review" aria-label="${E(c.title)}">${ended}${ended?`<p class="note-review-last">${E(summary(review.notes,lang))}</p>`:`<h4>${E(summary(review.notes,lang))}</h4>`}<ul class="note-review-counts" aria-label="${E(c.list)}">${chips}</ul>${beat?.block||''}${replay?.row||''}<div class="note-review-detail" id="note-review-detail" role="status">${detail({review,bpm,from,to,lang,describe,replay,beat})}</div><div class="note-review-actions">${back}${button(c.clear,'review-clear','ghost')}</div><p class="help-text">${E(c.estimate+(replay?(lang==='zh'||lang==='ja'?'':' ')+replay.kept:''))}</p></section>`;
  }
  const only=(bar,bpm,lang)=>copy(lang).only(bar,bpm);
  function detail({review,bpm,from,to,lang,describe,replay,beat}){
    const c=copy(lang),note=review.notes.find(n=>n&&n.i===review.selected);
    if(!note)return `<p>${E(replay?.pick||c.pick)}</p>`;
    const about=describe(note),line=measured(note,lang),alone=from===note.bar&&to===note.bar,pace=slower(bpm)<bpm?slower(bpm):0;
    // A note that was in tune but off the beat does have something to change; one that could not be judged says so first.
    const timing=beat?.says(note.i)||'',said=[...(note.state==='ok'&&beat?.off(note.i)?[]:[advice(note,{lang,...about})]),...(timing&&(note.state==='ok'||beat.off(note.i))?[timing]:[])].join(lang==='zh'||lang==='ja'?'':' ');
    const next=alone?(pace?c.slower(pace):''):c.only(note.bar,pace);
    return `<p class="note-review-title"><strong>${E(signs(about.name))}</strong> <span>${E(c.bar(note.bar))}</span> <span class="note-review-state is-${note.state}">${MARKS[note.state]} ${E(label(note.state,lang))}</span>${beat?` ${beat.chip(note.i)}`:''}</p>${line?`<p class="note-review-measure">${E(line)}</p>`:''}<p>${E(said)}</p><div class="note-review-actions">${replay?.note||''}${next?button(next,'review-bar','primary',` data-bar="${note.bar}"`):''}${trouble(review.notes,beat).length>1?button(c.next,'review-next'):''}</div>`;
  }
  return {STATES,MARKS,label,firstPosition,advice,nudge,measured,summary,problems,trouble,slower,panel,detail,signs,only,passage};
});
