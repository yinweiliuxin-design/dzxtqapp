'use strict';
/* Where the left hand goes: string and finger of every note in first position, for the staff and for the advice after a play-along, with the words around it.
   Pure: no DOM, device or network. */
(function(root,factory){
  const api=factory(root.SVScoreModel);
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.SVFingering=api;
})(globalThis,function(model){
  const LETTERS='CDEFGAB',NATURAL=[0,2,4,5,7,9,11],TOP=83; // the fourth finger on the E string
  // A line is a place on the staff counted in letters, whatever sharp or flat stands before the note; height is the number of its natural note.
  const line=name=>{const {letter,octave}=model.pitchParts(name);return octave*7+LETTERS.indexOf(letter);},height=at=>NATURAL[(at%7+7)%7]+(Math.floor(at/7)+1)*12;
  const STRINGS=['E5','A4','D4','G3'].map(open=>({name:open[0],midi:model.midi(open),line:line(open)}));
  /* Each finger looks after one letter, whatever sharp or flat stands before it: C♯5 is the second finger and D♭5 a low third one, D♯5 a high third and E♭5 a low
     fourth, E♯4 a high first. A note that can be an open string is one, and a sharp just above an open string is a low first finger. */
  function place(midi,at){
    const string=STRINGS.find(s=>midi>=s.midi);if(!string||!(midi<=TOP))return null;
    return {string:string.name,finger:midi===string.midi?0:Math.max(1,Math.min(4,at-string.line))};
  }
  /* The place of every note of a tune, as a function of its written name. A tune that is moved by some semitones is written anew for this, in the way that needs the
     fewest sharps and flats, so that its low and high fingers stay what they are in that key. */
  function finder(names,semitone=0){
    const notes=[...new Set(names)].filter(name=>name!=='R').map(name=>({name,midi:model.midi(name)+semitone,line:line(name)})),near=Math.round(semitone*7/12);let shift=0,least=Infinity;
    for(const by of semitone?[near,near-1,near+1]:[0]){const signs=notes.reduce((sum,n)=>sum+Math.abs(n.midi-height(n.line+by)),0);if(signs<least){least=signs;shift=by;}}
    const places=new Map(notes.map(n=>[n.name,place(n.midi,n.line+shift)]));return name=>places.get(name)||null;
  }
  // How much of it the staff shows: every finger, only where the string changes, or nothing.
  const MODES=['all','change','none'];
  const COPY={
    zh:{title:'谱面标指法',modes:['每个音都标','只标换弦处','不标'],string:s=>`${s} 弦`,place:(s,f)=>f?`${s} 弦 ${f} 指`:`${s} 弦空弦`,help:'数字是左手的手指：0 空弦，1 食指，2 中指，3 无名指，4 小指。音符下面写的是哪根弦。按第一把位标，够不到的音不标。D4、A4、E5 标空弦，也可以在低一根的弦上用 4 指拉，以老师教的为准。'},
    en:{title:'Fingering on the staff',modes:['Every note','Only where the string changes','Off'],string:s=>`${s} string`,place:(s,f)=>f?`finger ${f} on the ${s} string`:`open ${s} string`,help:'The numbers are the fingers of the left hand: 0 open string, 1 index, 2 middle, 3 ring, 4 little finger. Below the notes is the string. All in first position; notes it cannot reach are left out. D4, A4 and E5 are marked as open strings; finger 4 on the next lower string works too. Your teacher has the last word.'},
    ja:{title:'譜面の指番号',modes:['すべての音','弦が変わるところだけ','表示しない'],string:s=>`${s} 線`,place:(s,f)=>f?`${s} 線 ${f} の指`:`${s} 線の開放弦`,help:'数字は左手の指です：0 開放弦、1 人差し指、2 中指、3 薬指、4 小指。音符の下は使う弦です。第1ポジションの指番号で、届かない音には付きません。D4・A4・E5 は開放弦にしていますが、1 本低い弦の 4 の指でも弾けます。先生の指示を優先してください。'},
    de:{title:'Fingersatz in den Noten',modes:['Bei jedem Ton','Nur beim Saitenwechsel','Aus'],string:s=>`${s}-Saite`,place:(s,f)=>f?`${f}. Finger auf der ${s}-Saite`:`leere ${s}-Saite`,help:'Die Zahlen sind die Finger der linken Hand: 0 leere Saite, 1 Zeige-, 2 Mittel-, 3 Ring-, 4 kleiner Finger. Unter den Noten steht die Saite. Alles in der ersten Lage; Töne außerhalb bleiben ohne Zahl. D4, A4 und E5 stehen als leere Saite; der 4. Finger auf der nächsttieferen Saite geht auch. Im Zweifel gilt, was deine Lehrkraft sagt.'}
  };
  const copy=lang=>COPY[lang]||COPY.en;
  // The choice in the practice settings.
  function setting(mode,lang){
    const c=copy(lang);
    return `<label>${c.title}<select data-pref="fingering" aria-describedby="fingering-note">${MODES.map((m,i)=>`<option value="${m}"${m===mode?' selected':''}>${c.modes[i]}</option>`).join('')}</select></label><small class="help-text" id="fingering-note">${c.help}</small>`;
  }
  // What the staff needs (see score-staff.js), or null when it shows none. `says(name)` is the same in words, for a screen reader: to that, the staff is a picture.
  const view=(find,mode,lang)=>mode==='none'?null:{find,every:mode!=='change',string:copy(lang).string,says(name){const at=find(name);return at?copy(lang).place(at.string,at.finger):'';}};
  return {MODES,place,finder,setting,view,copy};
});
