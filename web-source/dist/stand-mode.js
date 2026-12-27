'use strict';
/* Practising with the phone on a music stand ("谱架模式"): the staff fills the screen, big enough to be read from where the player stands, with the beat above it, one
   large button and a few seconds to pick up the violin. How many bars stand in a row, and the words and parts around the staff.
   Rules, words and HTML only; no DOM, microphone, clock or network. */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.SVStandMode=api;
})(globalThis,function(root){
  const WAITS=[3,5,10],TURNS=['landscape','portrait']; // seconds to pick up the violin; how a phone lies on the stand
  const COPY={
    zh:{title:'谱架模式',exit:'退出',play:'跟奏练习',demo:'示范聆听',stop:'停止',settle:'架琴',wait:n=>`架琴 ${n} 秒`,time:'点开始后，先留几秒架琴',says:n=>`先架好琴，${n} 秒后开始。`,
      from:n=>`从第 ${n} 小节起`,restart:'从头',only:n=>`只练第 ${n} 小节`,back:'回到整段',portrait:'竖着放',landscape:'横着放',hint:'把手机横过来，音符更大。转不过来时，先关掉手机的竖屏锁定。',unheard:'这次没听清。离麦克风近一点，再拉一遍。'},
    en:{title:'Music stand',exit:'Exit',play:'Play along',demo:'Demo',stop:'Stop',settle:'Get ready',wait:n=>`${n} s until start`,time:'Seconds to pick up the violin after you start',says:n=>`Pick up your violin. It starts in ${n} seconds.`,
      from:n=>`From bar ${n}`,restart:'Start over',only:n=>`Only bar ${n}`,back:'Whole passage',portrait:'Hold it upright',landscape:'Turn it sideways',hint:'Turn the phone sideways for bigger notes. If the picture does not turn, switch off the rotation lock.',unheard:'That was not heard clearly. Move closer to the microphone and play it again.'},
    ja:{title:'譜面台モード',exit:'終了',play:'合わせて弾く',demo:'お手本',stop:'停止',settle:'構えて',wait:n=>`${n} 秒後に開始`,time:'開始してから楽器を構えるまでの秒数',says:n=>`楽器を構えましょう。${n} 秒後に始まります。`,
      from:n=>`${n}小節目から`,restart:'最初から',only:n=>`${n}小節目だけ`,back:'元の範囲へ',portrait:'縦に置く',landscape:'横に置く',hint:'スマートフォンを横にすると、音符が大きくなります。回らないときは、画面の向きのロックを外してください。',unheard:'今回ははっきり聞き取れませんでした。マイクに近づいて、もう一度弾きましょう。'},
    de:{title:'Notenpult',exit:'Schließen',play:'Mitspielen',demo:'Demo',stop:'Stopp',settle:'Ansetzen',wait:n=>`${n} s bis zum Start`,time:'Sekunden zum Ansetzen der Geige nach dem Start',says:n=>`Setz die Geige an. In ${n} Sekunden geht es los.`,
      from:n=>`Ab Takt ${n}`,restart:'Von vorn',only:n=>`Nur Takt ${n}`,back:'Ganzer Abschnitt',portrait:'Hochkant stellen',landscape:'Quer stellen',hint:'Dreh das Handy quer, dann werden die Noten größer. Dreht sich das Bild nicht, schalte die Ausrichtungssperre aus.',unheard:'Das war nicht klar zu hören. Geh näher ans Mikrofon und spiel es noch einmal.'}
  };
  const copy=lang=>COPY[lang]||COPY.en;
  const E=text=>String(text).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const phone=(width,height)=>Math.min(width,height)<600;
  // Bars in a row: two on a phone held upright, three on one that lies on its side, four where there is more room (see across() in score-staff.js).
  const inRow=(width,height)=>phone(width,height)?width>height?3:2:width<1000?3:4;
  const button=(text,action,icon,kind='secondary',extra='')=>`<button type="button" class="button ${kind}" data-action="${action}"${extra}><i data-lucide="${icon}"></i><span>${E(text)}</span></button>`;
  // The seconds that are left, where the beats will be.
  const left=(n,lang)=>`<b class="stand-left">${E(copy(lang).settle)} <strong>${n}</strong></b>`;
  // One sentence on a note of the last play-along, short enough to be read from a distance. `about` = {name, heard, place} and `beat` as for the note-by-note panel.
  function sentence(note,{lang,about,beat}){
    const N=root.SVNoteReview,off=beat?.off(note.i)?beat.says(note.i):'';
    if(N.problems([note]).length)return N.nudge(note,{lang,...about}).trim()+(off?(lang==='zh'||lang==='ja'?'':' ')+off:'');
    return N.signs(about.name)+' · '+(off||(note.state==='unclear'?N.advice(note,{lang,...about}):N.label(note.state,lang)));
  }
  /* What is around the staff. The page swaps the parts one by one, so that nothing jumps and a screen reader hears only what is new.
     `view`: `on` while something is played, counted or waited for; `passage` the name of the bars and `whole` the words of the button that leads back to all of them, if some are chosen;
     `from` the bar it goes on from after a stop, else 0; `chip` and `speed` HTML; `says` = {title, text} after a play-along; `only` a bar worth practising alone; `done` when chosen bars are
     in tune at full speed; `wait` the seconds, 0 where the app plays first; `turn` which way the phone is held where the app can turn it; `hint` whether the player should turn it;
     `find` the parts of note-finder.js while the notes are found one by one, and whether the app has a `sound`. */
  function parts(view){
    const {lang,on,from,only,wait,turn,says,find}=view,c=copy(lang),F=root.SVNoteFinder.copy(lang),small=(text,action)=>`<button type="button" class="button secondary small" data-action="${action}">${E(text)}</button>`;
    const time=wait?`<select data-pref="standWait" aria-label="${E(c.time)}">${WAITS.map(n=>`<option value="${n}"${n===wait?' selected':''}>${E(c.wait(n))}</option>`).join('')}</select>`:'';
    // There is no beat to look at then: the note that is waited for takes the place of the passage, and what was wrong with it that of the beat.
    if(find)return {where:`<strong>${find.name}</strong> <small>${find.number}</small>`,chip:`<span class="stand-find">${find.says}</span>`,tools:'',speed:find.short,says:'',
      actions:(find.sound?button(F.hear,'find-hear','volume-2','secondary',` aria-label="${E(F.hearThis)}"`):'')+button(F.leave,'find-skip','skip-forward','secondary',` aria-label="${E(F.leaveThis)}"`)+button(c.stop,'stop','square','primary')};
    const other=turn==='landscape'?'portrait':'landscape',turned=turn?`<button type="button" class="button secondary stand-turn" data-action="stand-turn" aria-label="${E(c[other])}" title="${E(c[other])}"><i data-lucide="rotate-cw-square"></i></button>`:'';
    return {
      where:`<strong>${E(from&&!on?c.from(from):view.passage)}</strong>`,
      chip:view.chip||'',
      tools:on||view.chip?'':(from?small(c.restart,'stand-restart'):view.whole?small(view.whole,'choose-all'):'')+time+turned+(view.hint&&!says?`<small class="help-text">${E(c.hint)}</small>`:''),
      speed:view.speed,
      actions:on?button(c.stop,'stop','square','primary'):view.done?button(c.play,'mic-practice','mic')+button(c.back,'review-back','undo-2','primary'):(only?button(c.only(only),'review-bar','repeat','secondary',` data-bar="${only}"`):button(c.demo,'play','play'))+button(F.title,'find-notes','footprints')+button(c.play,'mic-practice','mic','primary'),
      says:says&&!on?`${says.title?`<strong>${E(says.title)}</strong> `:''}${E(says.text||'')}`:''
    };
  }
  // The empty bar. The beats are for the eye; what happens is said by the page's own status line, the result by `says`.
  const bar=lang=>`<div class="stand-bar" id="stand-bar" data-i18n-ignore><button type="button" class="button secondary stand-exit" data-action="stand-exit"><i data-lucide="x"></i><span>${E(copy(lang).exit)}</span></button><div class="stand-where" data-part="where"></div><div class="stand-middle"><div class="count-in" id="stand-beats" aria-hidden="true" hidden></div><div class="stand-chip" data-part="chip"></div><div class="stand-tools" data-part="tools"></div></div><div class="stand-speed" data-part="speed"></div><div class="stand-actions" data-part="actions"></div><p class="stand-says" data-part="says" role="status"></p></div>`;
  return {WAITS,TURNS,phone,inRow,left,sentence,parts,bar,copy};
});
