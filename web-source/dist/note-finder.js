'use strict';
/* Finding the notes of a tune one by one ("慢慢认"): there is no beat, the staff waits at one note until it is played in tune and then goes on to the next. What is
   heard comes in as the readings of pitch.js, 25 a second. This file decides what is in tune, what is a wrong try and what is a new stroke of the bow, and has the
   words and HTML around it. No DOM, microphone, clock or network. */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.SVNoteFinder=api;
})(globalThis,function(root){
  const HOLD=.26,WRONG=.32; // seconds in tune until a note is found; seconds of another steady pitch until that is a wrong try
  const SWING=75,DRIFT=25,NEAR=75,FAR=150; // cents: vibrato stays this near to its middle, and a finger that slides past a note moves on by more than DRIFT; nearer than NEAR it is the right finger a little off; FAR as in score-model.js
  const VIOLIN=180,LOWEST=320,SURE=.85; // Hz: below the lowest string, also when tuned low; notes the body of a violin hardly sounds itself, only their overtones; least confidence
  const DEEP=.16,GONE=.03; // a sound below this share of its strength, for so many seconds, has stopped. Vibrato alone makes the sound of one stroke dip to a quarter.
  const TROUBLE=3,ROWS=5; // tries from which a note is one to practise; most notes in the list at the end
  const BLUR=2.2,QUIET=90,LONGEST=1200; // seconds: sound without a pitch before the player is told; without any note before it stops; at most
  // What the player is told right away is in two parts: what was heard | what to do. On a music stand the first has to be read from a distance.
  const COPY={
    zh:{title:'慢慢认',short:(string,finger)=>`${string} 弦${finger?` ${finger} 指`:'空弦'}`,note:(k,name,place)=>`第 ${k} 个音：${name}${place?'，'+place:''}`,wait:'等你拉',ok:'对了|下一个',same:'对了|下一个音一样，停一下再拉',skip:'先跳过|下一个',before:name=>`${name} 已经对了|拉下一个`,
      low:'低了一点|手指往琴马方向挪一点',high:'高了一点|手指往琴头方向退一点',open:low=>`${low?'低':'高'}了一点|空弦先调音，按弦的话手指往${low?'琴马方向挪':'琴头方向退'}一点`,other:(heard,low)=>`听到的是 ${heard}|${low?'低':'高'}了，再找找`,blur:'听不清是哪个音|只拉一根弦，离麦克风近一点',
      hear:'听一听',leave:'跳过',hearThis:'听一听这个音',leaveThis:'跳过这个音',count:(n,left)=>`找到 ${n} 个音，还剩 ${left} 个`,help:'不数拍，拉第一个音就开始，拉准了才走到下一个。这里不管长短，合拍子用“跟奏练习”。麦克风一直开着，点“停止”就关。',
      tries:n=>`${n} 次`,skipped:'跳过',list:'试了好几次的音',more:n=>`还有 ${n} 个，看谱面上的标记。`,tap:'点谱面上的音，可以听它的音高。',again:'再来一遍',go:'接着找',restart:'从头找',clear:'清除标记',estimate:'麦克风估算，仅供练习参考。',
      all:n=>`${n} 个音都找到了`,rest:(bar,n)=>`从第 ${bar} 小节起，${n} 个音都找到了`,part:(n,s)=>`找到 ${n} 个音，跳过 ${s} 个`,stopped:(n,bar)=>`找到 ${n} 个音，停在第 ${bar} 小节`,none:'还没有找到音',unheard:'没有听到琴声',quiet:'一分半钟没有听到琴声，先停下了',time:'找了 20 分钟，先歇一歇',hidden:'离开应用时已自动停下',
      worst:(k,name,n)=>`试得最多的是第 ${k} 个音 ${name}，${n} 次，记进难点本。`,first:'每个音都是一次就拉准。',easy:'没有哪个音要试三次以上。',next:'接下来点“跟奏练习”，合上拍子。',missed:'跳过的音在谱面上标着问号。',on:bar=>`再点“慢慢认”，从第 ${bar} 小节接着找。`,off:'麦克风已经关闭。',nearer:'离麦克风近一点，再点“慢慢认”。',demo:'先点“示范聆听”听一遍，再来找。'},
    en:{title:'Find notes',short:(string,finger)=>finger?`${string} string, finger ${finger}`:`open ${string} string`,note:(k,name,place)=>`Note ${k}: ${name}${place?', '+place:''}`,wait:'Your turn',ok:'Got it|Next one',same:'Got it|Same note again: stop the bow, then play it',skip:'Skipped|Next one',before:name=>`${name} is done|Play the next one`,
      low:'A little flat|Move the finger slightly towards the bridge',high:'A little sharp|Move the finger slightly back towards the scroll',open:low=>`A little ${low?'flat':'sharp'}|Tune the open string, or finger it nearer the ${low?'bridge':'scroll'}`,other:(heard,low)=>`That was ${heard}|Too ${low?'low':'high'}. Keep looking`,blur:'No clear note|Play one string only, closer to the microphone',
      hear:'Listen',leave:'Skip',hearThis:'Listen to this note',leaveThis:'Skip this note',count:(n,left)=>`${n} ${n===1?'note':'notes'} found, ${left} to go`,help:'No beat: it starts with your first note and moves on when a note is in tune. How long you hold it does not matter; use “Microphone play-along” for the beat. The microphone stays open until you tap “Stop”.',
      tries:n=>`${n} ${n===1?'try':'tries'}`,skipped:'Skipped',list:'Notes that took several tries',more:n=>`${n} more, marked on the staff.`,tap:'Tap a note on the staff to hear its pitch.',again:'Once more',go:'Go on',restart:'From the start',clear:'Clear marks',estimate:'Estimated by microphone; for practice only.',
      all:n=>n===1?'The one note is found':`All ${n} notes found`,rest:(bar,n)=>`From bar ${bar} on, ${n===1?'the last note is':`all ${n} notes are`} found`,part:(n,s)=>`${n} ${n===1?'note':'notes'} found, ${s} skipped`,stopped:(n,bar)=>`${n} ${n===1?'note':'notes'} found, stopped in bar ${bar}`,none:'No note found yet',unheard:'No violin was heard',quiet:'Stopped after a minute and a half without a note',time:'20 minutes done, time for a short rest',hidden:'Stopped when you left the app',
      worst:(k,name,n)=>`Note ${k}, ${name}, took the most tries: ${n}. It is now in your trouble spots.`,first:'Every one at the first try.',easy:'None took more than two tries.',next:'Now tap “Microphone play-along” to add the beat.',missed:'Skipped notes have a question mark on the staff.',on:bar=>`Tap “Find notes” to go on from bar ${bar}.`,off:'The microphone is off.',nearer:'Move closer to the microphone, then tap “Find notes” again.',demo:'Tap “Listen to the demo” first, then try again.'},
    ja:{title:'音さがし',short:(string,finger)=>`${string} 線${finger?` ${finger} の指`:'の開放弦'}`,note:(k,name,place)=>`${k} 番目の音：${name}${place?'、'+place:''}`,wait:'弾いてください',ok:'合いました|次の音です',same:'合いました|次も同じ音。弓を止めてから弾きましょう',skip:'とばしました|次の音です',before:name=>`${name} は合いました|次の音を弾きましょう`,
      low:'少し低めです|指を少し駒のほうへ動かしましょう',high:'少し高めです|指を少し渦巻きのほうへ戻しましょう',open:low=>`少し${low?'低め':'高め'}です|開放弦なら調弦を、指なら${low?'駒':'渦巻き'}のほうへ`,other:(heard,low)=>`聞こえたのは ${heard}|${low?'低':'高'}すぎます。もう一度探しましょう`,blur:'音がはっきりしません|1 本の弦だけを、マイクの近くで',
      hear:'聴く',leave:'とばす',hearThis:'この音を聴く',leaveThis:'この音をとばす',count:(n,left)=>`${n} 音見つかりました。残り ${left} 音`,help:'拍は数えません。最初の音を弾くと始まり、合うと次の音へ進みます。長さは問いません。拍に合わせるときは「マイクで合わせて弾く」を使いましょう。マイクは「停止」を押すまで開いたままです。',
      tries:n=>`${n} 回`,skipped:'とばした',list:'何度か試した音',more:n=>`ほかに ${n} 音あります。譜面の印を見てください。`,tap:'譜面の音をタップすると、その高さを聴けます。',again:'もう一度',go:'続きから',restart:'最初から',clear:'印を消す',estimate:'マイクによる推定です。練習の参考にしてください。',
      all:n=>`${n} 音すべて見つかりました`,rest:(bar,n)=>`${bar}小節目から、${n} 音すべて見つかりました`,part:(n,s)=>`${n} 音が見つかり、${s} 音をとばしました`,stopped:(n,bar)=>`${n} 音が見つかり、${bar}小節目で止まりました`,none:'まだ音が見つかっていません',unheard:'楽器の音が聞こえませんでした',quiet:'1 分半のあいだ音が聞こえなかったので止めました',time:'20 分練習しました。少し休みましょう',hidden:'アプリを離れたので止めました',
      worst:(k,name,n)=>`いちばん多く試したのは ${k} 番目の音 ${name}（${n} 回）です。苦手ノートに記録しました。`,first:'すべて 1 回で合いました。',easy:'3 回以上試した音はありません。',next:'次は「マイクで合わせて弾く」で拍に合わせましょう。',missed:'とばした音には、譜面に「?」が付いています。',on:bar=>`「音さがし」を押すと、${bar}小節目から続けられます。`,off:'マイクは閉じました。',nearer:'マイクに近づいて、もう一度「音さがし」を押してください。',demo:'先に「お手本を聴く」で聴いてから、もう一度探しましょう。'},
    de:{title:'Töne finden',short:(string,finger)=>finger?`${string}-Saite, ${finger}. Finger`:`leere ${string}-Saite`,note:(k,name,place)=>`Ton ${k}: ${name}${place?', '+place:''}`,wait:'Du bist dran',ok:'Richtig|Weiter zum nächsten',same:'Richtig|Derselbe noch einmal: Bogen anhalten, dann streichen',skip:'Ausgelassen|Weiter zum nächsten',before:name=>`${name} hast du schon|Spiel den nächsten Ton`,
      low:'Etwas zu tief|Den Finger ein wenig in Richtung Steg schieben',high:'Etwas zu hoch|Den Finger ein wenig zurück in Richtung Schnecke',open:low=>`Etwas zu ${low?'tief':'hoch'}|Leere Saite stimmen oder den Finger näher ${low?'zum Steg':'zur Schnecke'}`,other:(heard,low)=>`Das war ${heard}|Zu ${low?'tief':'hoch'}. Such weiter`,blur:'Kein klarer Ton|Nur eine Saite streichen, näher am Mikrofon',
      hear:'Hören',leave:'Auslassen',hearThis:'Diesen Ton anhören',leaveThis:'Diesen Ton auslassen',count:(n,left)=>`${n} ${n===1?'Ton':'Töne'} gefunden, noch ${left}`,help:'Ohne Takt: Es beginnt mit deinem ersten Ton und geht weiter, sobald ein Ton stimmt. Wie lange du ihn hältst, ist egal; für den Takt nimm „Mit Mikrofon mitspielen“. Das Mikrofon bleibt offen, bis du auf „Stopp“ tippst.',
      tries:n=>`${n}-mal`,skipped:'Ausgelassen',list:'Töne, die mehrere Versuche brauchten',more:n=>`Noch ${n}, in den Noten markiert.`,tap:'Tippe auf eine Note, um ihren Ton zu hören.',again:'Noch einmal',go:'Weiter',restart:'Von vorn',clear:'Markierungen löschen',estimate:'Mit dem Mikrofon geschätzt; nur zum Üben.',
      all:n=>n===1?'Der eine Ton ist gefunden':`Alle ${n} Töne gefunden`,rest:(bar,n)=>n===1?`Ab Takt ${bar} ist auch der letzte Ton gefunden`:`Ab Takt ${bar} alle ${n} Töne gefunden`,part:(n,s)=>`${n} ${n===1?'Ton':'Töne'} gefunden, ${s} ausgelassen`,stopped:(n,bar)=>`${n} ${n===1?'Ton':'Töne'} gefunden, angehalten in Takt ${bar}`,none:'Noch kein Ton gefunden',unheard:'Es war keine Geige zu hören',quiet:'Angehalten: eineinhalb Minuten lang war kein Ton zu hören',time:'20 Minuten geübt, Zeit für eine kurze Pause',hidden:'Angehalten, als du die App verlassen hast',
      worst:(k,name,n)=>`Die meisten Versuche brauchte Ton ${k}, ${name}: ${n}. Er steht jetzt bei den schwierigen Stellen.`,first:'Jeder beim ersten Versuch.',easy:'Keiner brauchte mehr als zwei Versuche.',next:'Tippe jetzt auf „Mit Mikrofon mitspielen“ und nimm den Takt dazu.',missed:'Ausgelassene Töne haben in den Noten ein Fragezeichen.',on:bar=>`Tippe auf „Töne finden“, um ab Takt ${bar} weiterzumachen.`,off:'Das Mikrofon ist aus.',nearer:'Geh näher ans Mikrofon und tippe noch einmal auf „Töne finden“.',demo:'Tippe zuerst auf „Demo anhören“ und versuche es dann noch einmal.'}
  };
  const copy=lang=>COPY[lang]||COPY.en;
  const cents=(hz,freq)=>1200*Math.log2(hz/freq),same=(a,b)=>Math.abs(cents(a.freq,b.freq))<50,mean=list=>list.reduce((sum,hz)=>sum+hz,0)/list.length;
  // How far a pitch went, in cents, from the first third of these readings to the last. Vibrato goes back and forth and hardly counts.
  const moved=list=>{const n=Math.ceil(list.length/3);return Math.abs(cents(mean(list.slice(-n)),mean(list.slice(0,n))));};

  /* What there is to find: the sounding notes of a plan (see score-model.js), numbered, from `from` seconds on. A tune moved down can go below the lowest string; the
     violin does not have those notes, so nobody has to find them. Also how many there are in the whole passage. */
  function notes(plan,from=0,semitone=0){
    const all=plan.filter(n=>n.freq>0&&root.SVScoreModel.midi(n.pitch)+semitone>=55).map((n,k)=>({i:n.i,number:k+1,bar:n.bar,pitch:n.pitch,freq:n.freq,start:n.start})),left=all.filter(n=>n.start>=from-.01);
    return {notes:left.length?left:all,total:all.length};
  }
  /* `tries` are the wrong ones of each note, `said` is what the player is told now, `over` why it ended. `ear` is what the sound was like lately: the last `stroke` of the
     bow, `hit` the pitch of the note found last, `loud` how loud the found notes were. */
  function create({notes,total=notes.length,tolerance=35}){
    return {notes,total,tolerance,at:0,tries:notes.map(()=>[]),done:notes.map(()=>''),said:null,over:null,
      ear:{at:null,began:0,heard:0,to:-1,off:true,top:0,low:0,high:0,deep:0,stroke:0,begun:0,loud:0,recent:[],hit:null,near:[],nearAt:-1,blur:0,last:null,deaf:false,from:0}};
  }
  const now=state=>state.notes[Math.min(state.at,state.notes.length-1)];
  // Whether the note waited for is the one that was just found once more, for which the bow has to begin anew.
  const again=state=>state.at>0&&state.at<state.notes.length&&state.done[state.at-1]==='found'&&same(now(state),state.notes[state.at-1]);

  /* When the bow begins a new stroke: the sound had stopped for a moment, or had been fading for longer, and comes back. Read from the short pieces of the newest
     reading, `levels`, because the reading itself is as long as the gap between two strokes. */
  function strokes(ear,meta){
    const levels=meta.levels||[meta.level],step=(meta.analysisWindowMs||85)/1000/levels.length,floor=Math.max(meta.gate||.008,ear.loud*.1);
    levels.forEach((level,k)=>{
      const at=meta.audioTime-(levels.length-1-k)*step;if(at<=ear.to+step/2)return;ear.to=at;
      if(ear.off){ear.low=Math.min(ear.low,level);if(level>=Math.max(floor*1.5,ear.low*2.5))Object.assign(ear,{off:false,stroke:ear.stroke+1,begun:at,top:level,low:level,high:at,deep:0});return;}
      ear.top=Math.max(level,ear.top*.5**(step/2));
      if(level>=ear.top*.6)Object.assign(ear,{high:at,low:level,deep:0});
      else{ear.low=Math.min(ear.low,level);ear.deep=level<Math.max(ear.top*DEEP,floor)?ear.deep+step:0;if(ear.deep>=GONE||at-ear.high>=.25&&ear.low<=ear.top*.4)ear.off=true;}
    });
  }
  // The pitch, in Hz, that was held for the last moment, or 0. A string that only rings on gets softer all the time, and nobody is playing it.
  function steady({recent,loud},at){
    const list=recent.filter(r=>r.at>=at-WRONG-.001),n=list.length;if(n<5||at-list[0].at<WRONG-.06)return 0;
    const tones=list.filter(r=>r.hz).map(r=>r.hz),hz=mean(tones);if(tones.length<n*.8||tones.filter(t=>Math.abs(cents(t,hz))<=SWING).length<n*.8||moved(tones)>DRIFT*1.5)return 0;
    const first=list[0].level+list[1].level,last=list[n-1].level+list[n-2].level;
    return last<first*.6||last/2<loud*.2||hz<VIOLIN?0:hz;
  }
  /* One reading of the microphone (see monitor() in pitch.js). Returns whether something the player sees has changed. */
  function hear(state,meta){
    const {ear,notes,tolerance}=state,at=meta?.audioTime;if(state.over||!Number.isFinite(at))return false;
    if(ear.at===null)Object.assign(ear,{at,began:at,heard:at});
    const step=Math.min(.1,Math.max(0,at-ear.at));ear.at=at;strokes(ear,meta);
    if(ear.deaf||at<ear.from){ear.heard=at;return false;}
    const note=now(state),repeats=again(state),fresh=ear.stroke!==ear.hit?.stroke;
    /* The note is known, so a reading that finds its period is good enough for it even when the pitch alone would not be: the lowest notes have next to no
       fundamental, and a beginner's bow scratches. To tell the player that a note was wrong takes more than that. */
    const sure=meta.valid&&meta.confidence>=SURE?meta.frequency:0,weak=['missing-fundamental','multiple-or-noisy'].includes(meta.reason)&&meta.candidateFrequency||0;
    const hz=sure||(meta.reason==='missing-fundamental'&&note.freq<LOWEST&&weak<LOWEST?weak:0),tone=sure||weak;
    ear.recent.push({at,hz,tone,level:meta.level});while(ear.recent[0].at<at-.6)ear.recent.shift();
    const holds=(goal,since=0)=>{
      const list=ear.recent.filter(r=>r.at>=Math.max(since,at-HOLD-.001)),tones=list.map(r=>r.tone).filter(hz=>hz&&Math.abs(cents(hz,goal.freq))<=SWING);
      if(list.length<4||at-list[0].at<HOLD-.06||tones.length<list.length*.75||tones.at(-1)!==list.at(-1).tone||meta.level<ear.loud*.1||list.some(r=>r.hz&&Math.abs(cents(r.hz,goal.freq))>SWING))return 0;
      return Math.abs(cents(mean(tones),goal.freq))<=tolerance&&moved(tones)<=DRIFT?mean(tones):0;
    };
    const found=(last,pitch)=>{
      for(let k=state.at;k<=last;k++)state.done[k]='found';
      state.at=last+1;state.said={key:'ok'};if(state.at===notes.length)state.over='done';
      Object.assign(ear,{heard:at,loud:ear.loud?ear.loud*.7+meta.level*.3:meta.level,recent:[],hit:{hz:pitch,stroke:ear.stroke},near:[],blur:0,last:null});return true;
    };
    if(!repeats||fresh){const pitch=holds(note,repeats?ear.begun+.04:0);if(pitch)return found(state.at,pitch);}
    if(tone&&Math.abs(cents(tone,note.freq))<=tolerance){if(at-ear.nearAt>.1)ear.near=[];ear.near.push(tone);ear.nearAt=at;}
    /* A player who goes on is right as well: when the next other note is in tune, the one before it was played too, if it only repeated a found note, where the turn of
       the bow is easily missed, or was in tune but too short. */
    if(repeats||ear.near.length>3&&moved(ear.near.slice(-4))<=DRIFT/2&&at-ear.nearAt<HOLD+.2){let next=state.at+1;while(next<notes.length&&same(notes[next],note))next++;const pitch=next<notes.length&&holds(notes[next]);if(pitch)return found(next,pitch);}
    // Sound without a pitch: two strings at once, a scratch, or something else in the room.
    const sounds=meta.level>=Math.max((meta.gate||.008)*1.5,ear.loud*.15);
    const clear=hz>=VIOLIN||tone&&Math.abs(cents(tone,note.freq))<=tolerance;ear.blur=Math.min(BLUR+.5,Math.max(0,ear.blur+(clear?-2*step:sounds?step:-step/2)));
    if(ear.blur>=BLUR&&state.said?.key!=='blur'){state.said={key:'blur'};return true;}
    if(!ear.blur&&state.said?.key==='blur'){state.said=null;return true;}
    if(at-ear.began>LONGEST||at-ear.heard>QUIET){state.over=at-ear.heard>QUIET?'quiet':'time';return true;}
    const pitch=steady(ear,at);if(!pitch)return false;ear.heard=at;
    const off=cents(pitch,note.freq);if(Math.abs(off)<=tolerance)return false;ear.near=[];
    // The note before is still sounding, or is played once more because the player did not see that it was found. Neither is a mistake.
    if(ear.hit&&Math.abs(cents(pitch,ear.hit.hz))<=40){if(!fresh)return false;if(!repeats){if(state.said?.key==='before')return false;state.said={key:'before'};return true;}}
    // One stroke is one try, however long the finger looks for its place, unless it goes to another note or past the right one.
    const low=off<0,last=ear.last,tries=state.tries[state.at],counts=!last||last.stroke!==ear.stroke||last.low!==low||Math.abs(cents(pitch,last.hz))>120;ear.last={stroke:ear.stroke,low,hz:pitch};
    if(counts&&tries.length<99)tries.push({state:Math.abs(off)>FAR?'other':low?'low':'high'});
    const far=Math.abs(off)>=NEAR,shown=low+(far?String(Math.round(12*Math.log2(pitch/note.freq))):''),changed=counts||state.said?.shown!==shown;
    if(changed)state.said={key:far?'far':'near',low,hz:pitch,shown};
    return changed;
  }
  function skip(state){
    if(state.over)return state;
    state.done[state.at]='skipped';state.at++;state.said={key:'skip'};if(state.at===state.notes.length)state.over='done';
    Object.assign(state.ear,{recent:[],hit:null,near:[],blur:0,last:null});return state;
  }
  // While the app plays the note to the player, and for a moment after it, the microphone hears the app.
  function deafen(state,on){const {ear}=state;ear.deaf=on;if(!on)Object.assign(ear,{from:(ear.at||0)+.35,recent:[],near:[],blur:0,off:true,low:0});return state;}
  const stop=(state,why='stopped')=>{state.over||=why;return state;};

  // Which way a note went wrong most often; between two, the later one.
  const kind=tries=>{const n={};tries.forEach((t,k)=>{n[t.state]=(n[t.state]||0)+1+k/1000;});return Object.keys(n).sort((a,b)=>n[b]-n[a])[0];};
  const hard=(state,k)=>state.tries[k].length>=TROUBLE-1||state.done[k]==='skipped';
  // The verdict on every note that is over, as the staff shows it: in tune also when it took a second try.
  const states=state=>Object.fromEntries(state.notes.flatMap((n,k)=>state.done[k]||hard(state,k)?[[n.i,hard(state,k)?kind(state.tries[k])||'unclear':'ok']]:[]));
  const heard=state=>state.done.includes('found')||state.tries.some(t=>t.length);
  // The notes that took several tries, the most first, and those that were left out.
  const trouble=state=>state.notes.flatMap((n,k)=>hard(state,k)?[{...n,tries:state.tries[k].length+(state.done[k]==='found'?1:0),skipped:state.done[k]==='skipped',state:kind(state.tries[k])||'unclear'}]:[]).sort((a,b)=>b.tries-a.tries);
  // One mark for each bar, for the practice log: a bar is in tune only when all of it was found, but trouble counts wherever it stopped.
  function marks(state){
    const bars=new Map();state.notes.forEach((n,k)=>{const bar=bars.get(n.bar)||{whole:true,wrong:[]};bars.set(n.bar,bar);if(state.done[k]!=='found')bar.whole=false;if(hard(state,k)&&state.tries[k].length)bar.wrong.push({pitch:n.pitch,state:kind(state.tries[k]),tries:state.tries[k].length});});
    return Object.fromEntries([...bars].filter(([,bar])=>bar.whole||bar.wrong.length).map(([bar,{wrong}])=>[bar,root.SVPracticeLog.write(wrong.sort((a,b)=>b.tries-a.tries))]));
  }

  const E=text=>String(text).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const button=(text,action,kind='secondary',extra='')=>`<button type="button" class="button ${kind} small" data-action="${action}"${extra}>${E(text)}</button>`;
  const placed=(place,lang)=>place?root.SVFingering.copy(lang).place(place.string,place.finger):'';
  // `describe({pitch,hz})` gives {name, heard, place}, as for the note-by-note panel.
  const about=(state,{lang,describe})=>{const note=now(state),{name,place,heard}=describe({pitch:note.pitch,hz:state.said?.hz}),{signs}=root.SVNoteReview;return {note,name:signs(name),place,at:placed(place,lang),heard:heard?signs(heard):''};};
  // What the player is told: `kind` as on the staff, or '' while nothing was judged; `text` what was heard and `more` what to do.
  function verdict(state,view){
    const c=copy(view.lang),{name,place,heard}=about(state,view),said=state.said,as=(kind,words)=>{const [text,more='']=words.split('|');return {kind,text,more};};
    if(!said)return as('',c.wait);
    if(said.key==='ok')return as('ok',again(state)?c.same:c.ok);
    if(said.key==='before')return as('',c.before(root.SVNoteReview.signs(view.describe({pitch:state.notes[state.at-1].pitch}).name)));
    if(said.key==='near'||said.key==='far'&&heard===name)return as(said.low?'low':'high',place?.finger===0?c.open(said.low):said.low?c.low:c.high);
    return said.key==='far'?as('other',c.other(heard,said.low)):said.key==='blur'?as('unclear',c.blur):as('',c.skip);
  }
  const full=(text,lang)=>text&&text+(/[.。!?！？]$/.test(text)?'':lang==='zh'||lang==='ja'?'。':'.'),join=(list,lang)=>list.filter(Boolean).join(lang==='zh'||lang==='ja'?'':' ');
  // The same as two or three sentences, to be read out.
  function says(state,view){const c=copy(view.lang),{note,name,at}=about(state,view),{text,more}=verdict(state,view);return join([text,more,c.note(note.number,name,at)].map(part=>full(part,view.lang)),view.lang);}
  /* The parts that change from note to note; the page swaps them one by one. `sound` is whether the app can play the note. After several wrong tries the button for that stands out. */
  function parts(state,view){
    const c=copy(view.lang),{note,name,place}=about(state,view),{kind,text,more}=verdict(state,view),stuck=state.tries[Math.min(state.at,state.notes.length-1)].length>=TROUBLE-1;
    return {says:`<strong${kind?` class="is-${kind}"`:''}>${kind?root.SVNoteReview.MARKS[kind]+' ':''}${E(text)}</strong>${more?` <span>${E(more)}</span>`:''}`,note:E(c.note(note.number,name,place?'@':'')).replace('@',()=>`<span>${E(c.short(place.string,place.finger))}</span>`),
      tools:(view.sound?button(c.hear,'find-hear',stuck?'primary':'secondary',` aria-label="${E(c.hearThis)}"`):'')+button(c.leave,'find-skip','secondary',` aria-label="${E(c.leaveThis)}"`),count:E(c.count(state.done.filter(d=>d==='found').length,state.notes.length-state.at)),name:E(name),short:place?E(c.short(place.string,place.finger)):'',number:`${note.number}/${state.total}`};
  }
  // The empty lines above the staff. What they say is read out by the status line of the page.
  const LINE='<p class="find-says" data-find="says" aria-hidden="true"></p><div class="find-note"><span data-find="note" aria-hidden="true"></span><span class="find-tools" data-find="tools"></span></div>';
  // The panel under the staff while it goes on.
  function panel(state,view){const c=copy(view.lang);return `<section class="note-review" aria-label="${E(c.title)}"><span class="eyebrow">${E(c.title)}</span><h4 data-find="count">${parts(state,view).count}</h4><p class="help-text">${E(c.help)}</p></section>`;}
  // How it went, in two sentences.
  function outcome(state,{lang,describe}){
    const c=copy(lang),list=trouble(state),found=state.done.filter(d=>d==='found').length,left=state.done.filter(d=>d==='skipped').length,done=state.over==='done',bar=now(state).bar,worst=list.find(n=>n.tries);
    if(!done&&!heard(state)&&!left)return {done,title:state.over==='stopped'?c.unheard:c[state.over],text:join([state.over==='stopped'?'':c.off,state.over==='hidden'?c.on(bar):c.nearer],lang)};
    const title=done?left?c.part(found,left):state.notes[0].number>1?c.rest(state.notes[0].bar,found):c.all(found):state.over==='stopped'?found?c.stopped(found,bar):c.none:c[state.over];
    const text=[worst?c.worst(worst.number,root.SVNoteReview.signs(describe({pitch:worst.pitch}).name),worst.tries):'',list.some(n=>n.skipped&&n.state==='unclear')?c.missed:''];
    return {done,title,text:join(done?[...text,...(list.length?[]:[state.tries.some(t=>t.length)?c.easy:c.first,c.next])]:state.over==='stopped'&&!found?[...text,c.demo]:[state.over==='stopped'?'':c.off,...text,c.on(bar)],lang)};
  }
  // The panel after it ended: the notes that took several tries and what to do next. `selected` is the one that was tapped.
  function report(state,view){
    const {lang,describe}=view,c=copy(lang),N=root.SVNoteReview,{title,text,done}=outcome(state,view),list=trouble(state),more=list.length-ROWS;
    const row=n=>{const {name,place}=describe({pitch:n.pitch});return `<li><button type="button" class="find-row" data-action="find-note" data-id="${n.i}" aria-pressed="${n.i===view.selected}"><span>${E(c.note(n.number,N.signs(name),placed(place,lang)))}</span><span class="note-review-state is-${n.state}">${N.MARKS[n.state]} ${E([n.state==='unclear'?'':N.label(n.state,lang),n.skipped?c.skipped:c.tries(n.tries)].filter(Boolean).join(' · '))}</span></button></li>`;};
    return `<section class="note-review" aria-label="${E(title)}"><h4>${E(title)}</h4><p>${E(text)}</p>${list.length?`<ul class="find-rows" aria-label="${E(c.list)}">${list.slice(0,ROWS).map(row).join('')}</ul>${more>0?`<p class="help-text">${E(c.more(more))}</p>`:''}`:''}<div class="note-review-actions">${done?button(c.again,'find-again',list.length?'primary':'secondary'):button(c.go,'find-notes','primary')+(state.at||state.notes[0].number>1?button(c.restart,'find-again'):'')}${done?button(view.play,'mic-practice',list.length?'secondary':'primary'):''}${heard(state)?button(c.clear,'review-clear','ghost'):''}</div>${heard(state)?`<p class="help-text">${E(join([view.sound?c.tap:'',c.estimate],lang))}</p>`:''}</section>`;
  }
  // The small words on the card of a note that is over.
  function card(state,i,lang){const k=state.notes.findIndex(n=>n.i===i);return k<0||!state.done[k]?'':state.done[k]==='skipped'?copy(lang).skipped:copy(lang).tries(state.tries[k].length+1);}
  return {HOLD,WRONG,TROUBLE,QUIET,LONGEST,LINE,copy,notes,create,now,again,hear,skip,deafen,stop,states,trouble,marks,heard,verdict,says,parts,panel,outcome,report,card};
});
