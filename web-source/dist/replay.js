'use strict';
/* Listening again to the last play-along, beside the demonstration: which sound belongs to which note, and the buttons and words. Pure: returns numbers, text and
   HTML; no DOM, device or network. The sound itself is a take of the audio engine and is only kept in memory (see createTake in audio-engine.js). */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.SVReplay=api;
})(globalThis,function(){
  const COPY={
    zh:{title:'对比着听',demo:'示范',mine:'我刚才拉的',note:'对比这个音',beat:'带拍子声',pause:'停下来，听听刚才拉的',pick:'点谱面上的音或音名，先听示范，再听你拉的，看它该怎么调整。',kept:'只在这台设备上临时留着这一遍：再拉、换曲或离开练习页就删掉。'},
    en:{title:'Listen and compare',demo:'Demo',mine:'What I played',note:'Compare this note',beat:'Add the beat',pause:'Stop and hear what I played',pick:'Tap a note on the staff or its name to hear the demo, then what you played, and to see what to change.',kept:'Only this play-along is kept, on this device and for now: it is deleted when you play again, change the tune or leave the practice page.'},
    ja:{title:'聴き比べ',demo:'お手本',mine:'自分の演奏',note:'この音を聴き比べる',beat:'拍の音も鳴らす',pause:'止めて、いまの演奏を聴く',pick:'譜面の音か音名をタップすると、お手本、自分の演奏の順に流れ、直し方も分かります。',kept:'この演奏だけを、この端末に一時的に残しています。もう一度弾く、曲を変える、練習ページを離れると消えます。'},
    de:{title:'Zum Vergleich anhören',demo:'Demo',mine:'Mein Spiel',note:'Diesen Ton vergleichen',beat:'Mit Taktschlag',pause:'Anhalten und mein Spiel anhören',pick:'Tippe auf eine Note oder ihren Namen: Du hörst die Demo, dann dein Spiel, und siehst, was zu ändern ist.',kept:'Nur dieser Durchgang bleibt vorübergehend auf diesem Gerät. Er wird gelöscht, wenn du wieder spielst, das Stück wechselst oder die Übungsseite verlässt.'}
  };
  const copy=lang=>COPY[lang]||COPY.en;
  /* What there is to hear after a play-along. `plan` are its notes in seconds, `until` how far it went, `lag` how late the player was
     heard, as the verdicts found it. */
  function sound({take,plan,lag=0,until}){if(!take)return null;const notes=plan.filter(n=>n.start<until-.02);return notes.length?{take,plan:notes,lag,until:Math.min(until,notes.at(-1).end)}:null;}
  // All of it: the notes for the demonstration, and from where to where the take is played.
  const whole=s=>({demo:s.plan,from:Math.min(0,s.lag),to:s.until+Math.max(0,s.lag)+.1});
  // One note. The demonstration of a very short one is held a little longer, and of a long one both parts end early. The delay is an estimate that rather comes out
  // too short, so the first moment is left out: it may still be the note before.
  const SHORT=.6,LONG=2.5,BEFORE=.05;
  function note(s,i){
    const k=s.plan.findIndex(n=>n.i===i),n=s.plan[k];if(!n||!(n.freq>0))return null;
    const length=Math.min(LONG,n.end-n.start),demo=[{...n,start:0,end:Math.max(SHORT,length)}],began=k=>s.timing?.notes[k]?.at;
    // Where it was heard to begin (see note-timing.js), it is cut there and before the next one.
    if(Number.isFinite(began(k)))return {demo,from:began(k),to:Math.max(began(k)+.15,Math.min(began(k)+length,began(k+1)??Infinity))};
    return {demo,from:n.start+s.lag+BEFORE,to:n.start+s.lag+length};
  }
  // The note that is heard at a moment of the take, to show it on the staff.
  const at=(s,seconds)=>s.plan.find(n=>seconds-s.lag>=n.start&&seconds-s.lag<n.end)?.i??-1;
  const E=text=>String(text).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const ICON='<svg viewBox="0 0 24 24" aria-hidden="true"><path class="is-play" d="M7 4l13 8-13 8z"/><path class="is-stop" d="M6 6h12v12H6z"/></svg>';
  // `now` = {what, part} while something is heard. While one note is compared its button says which of the two it is.
  const label=(what,now,lang)=>copy(lang)[what==='note'&&now?.what==='note'?now.part:what];
  const button=(what,now,lang,kind='secondary')=>`<button type="button" class="button ${kind} small replay-button" data-action="hear" data-id="${what}" aria-pressed="${now?.what===what}">${ICON}<span>${E(label(what,now,lang))}</span></button>`;
  // `beat` is whether clicks go with the player's own sound, or undefined when there is nothing to click.
  const row=(now,lang,beat)=>`<div class="replay" role="group" aria-label="${E(copy(lang).title)}">${button('demo',now,lang)}${button('mine',now,lang)}${beat===undefined?'':`<label class="replay-beat"><input type="checkbox" data-pref="replayBeat"${beat?' checked':''}>${E(copy(lang).beat)}</label>`}</div>`;
  const pause=lang=>`<button type="button" class="button secondary small" data-action="hear" data-id="mine">${E(copy(lang).pause)}</button>`;
  // Above the staff, where the player is looking: which of the two is heard. It covers what is there, so the score does not move.
  const chip=(now,lang)=>now?`<span class="drill-listen"><strong class="drill-chip">♪ ${E(copy(lang)[now.part])}</strong></span>`:'';
  // Everything the note-by-note panel needs.
  const view=(now,lang,beat)=>({row:row(now,lang,beat),note:button('note',now,lang),pick:copy(lang).pick,kept:copy(lang).kept});
  return {sound,whole,note,at,label,row,pause,chip,view,copy};
});
