'use strict';
/* Early or late: when each note of a play-along really began, from the sound that was kept of it, against the beat of the score. Pure: numbers in, numbers out;
   no DOM, device or network. It only informs: neither the score, the speed-up nor the practice log depends on it. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.SVNoteTiming=api;
})(globalThis,function(){
  const BLOCK=.005,STEP=2*BLOCK,APART=55,TOP=4000; // seconds: a reading every two blocks from the eight around it; least distance in Hz of a partial from the other note's; highest partial
  const MANY=4; // partials that are listened to: a room makes some of them louder and others softer
  const SOFT=.3; // after a rest a note begins softly: this share of its strength is taken for its beginning
  const HUSH=.15; // below this share of its strength a note is not sounding: the player has stopped
  const LEAST=3; // notes that must be found before any of them is called early or late
  const GAP=.004,HOLE=.03; // seconds: a busy device loses pieces of the sound; shorter ones do no harm, longer silence is taken for a stop
  /* Where a piece of the sound is missing: silence that begins and ends at full strength. A bow never does that; it fades. */
  function holes(samples,rate){
    const found=[],side=Math.round(rate*.005),far=Math.round(rate*.04),power=(a,b)=>{let sum=0;a=Math.max(0,a);b=Math.min(samples.length,b);for(let i=a;i<b;i++)sum+=samples[i]*samples[i];return b>a?Math.sqrt(sum/(b-a)):0;};
    for(let i=0,from=-1;i<samples.length;i++){
      if(Math.abs(samples[i])<1e-5){if(from<0)from=i;continue;}
      if(from>0&&i-from>=rate*GAP&&i-from<=rate*HOLE&&power(from-side,from)>power(from-far,from)*.5&&power(i,i+side)>power(i,i+far)*.5)found.push([from/rate,i/rate]);
      from=-1;
    }
    return found;
  }
  // The sound at about 11 kHz: enough for the partials used here, and a phone gets through it four times as fast.
  function thin(samples,rate){
    const by=Math.max(1,Math.floor(rate/11025)),out=new Float32Array(Math.floor(samples.length/by));
    for(let i=0;i<out.length;i++){let sum=0;for(let k=0;k<by;k++)sum+=samples[i*by+k];out[i]=sum/by;}
    return {data:out,rate:rate/by,holes:holes(samples,rate)};
  }
  // Reading times between two moments, a whole number of blocks apart, and how strongly one partial sounds at each of them.
  function readings({rate},from,to){const block=Math.round(rate*BLOCK),first=Math.round(from*rate),count=Math.max(0,Math.floor((to-from)*rate/block/2)+1);return {block,first,times:Array.from({length:count},(_,i)=>(first+i*2*block)/rate)};}
  function strength({data,rate,holes:lost=[]},hz,{block,first,times},wide=4){
    // Turned back by its own frequency, the sound of a partial stands still and can be summed block by block; each reading weighs the blocks around it.
    const many=(times.length-1)*2+wide*2,re=new Float64Array(many),im=new Float64Array(many),step=2*Math.PI*hz/rate,cos=Math.cos(step),sin=Math.sin(step);let c=1,s=0,i=first-wide*block;
    for(let k=0;k<many;k++){let a=0,b=0;for(const end=i+block;i<end;i++){const v=data[i]||0;a+=v*c;b+=v*s;const next=c*cos-s*sin;s=s*cos+c*sin;c=next;}re[k]=a;im[k]=b;}
    const weights=Array.from({length:wide*2},(_,j)=>(1-Math.cos(Math.PI*(j+.5)/wide))/(wide*2*block));
    const level=times.map((_,t)=>{let a=0,b=0;weights.forEach((w,j)=>{a+=w*re[2*t+j];b+=w*im[2*t+j];});return Math.hypot(a,b);}),half=wide*block/rate;
    // Readings that a missing piece touches say nothing about the bow: they are drawn through from the one before to the one after.
    for(const [from,to] of lost){
      const a=times.findIndex(t=>t+half>from),next=times.findIndex(t=>t-half>=to);if(a<0||next===0)continue;
      const b=next<0?times.length:next,l=level[a-1]??level[b],r=level[b]??l;if(l===undefined)continue;
      for(let i=a;i<b;i++)level[i]=l+(r-l)*(i-a+1)/(b-a+1);
    }
    return level;
  }
  function loudness({data,rate},from,to){const a=Math.max(0,Math.round(from*rate)),b=Math.min(data.length,Math.round(to*rate));let sum=0;for(let i=a;i<b;i++)sum+=data[i]*data[i];return b>a?Math.sqrt(sum/(b-a)):0;}
  // The lowest partials of one note that the other note does not have.
  function own(hz,other){
    const found=[];
    for(let k=1;hz*k<TOP&&found.length<MANY;k++)if(!other||Math.abs(hz*k-Math.max(1,Math.round(hz*k/other))*other)>=APART)found.push(hz*k);
    return found;
  }
  const at=(list,share)=>{const sorted=[...list].sort((a,b)=>a-b);return sorted[Math.min(sorted.length-1,Math.floor(sorted.length*share))]||0;};
  /* The moment between `from` and `to` that best divides the note before from the new one. Each is measured by partials that only it has, as a share of its own
     strength, so a string that rings on or a soft start does not decide alone. */
  function change(sound,hz,before,from,to){
    const fresh=own(hz,before),old=before?own(before,hz):[];if(!fresh.length&&!old.length)return null;
    // Each partial against its own full strength, the strong ones counting more.
    const grid=readings(sound,from,to),{times}=grid;if(times.length<10)return null;const heard=partials=>{
      if(!partials.length)return null;const mean=times.map(()=>0);let weights=0,power=0;
      for(const f of partials){const level=strength(sound,f,grid),full=at(level,.8),weight=Math.sqrt(full);weights+=weight;power+=full*full;level.forEach((v,i)=>{mean[i]+=weight*Math.min(1,v/(full||1));});}
      return {share:mean.map(v=>v/(weights||1)),full:Math.sqrt(power)};
    };
    const a=heard(fresh);let b=heard(old);const all=Math.max(a?.full||0,b?.full||0);if(a&&b&&b.full<a.full*.1)b=null; // the note before was over long agoif(!(all>Math.max(.0008,loudness(sound,from,to)*.04))||a&&a.full<all*.1)return null;
    let sum=0,best=-Infinity,place=0;const lead=times.map((t,i)=>{const n=a?a.share[i]:null,o=b?b.share[i]:null;return n===null?2*o-1:o===null?Math.max(-1,1-n/SOFT):Math.max(n,o)<HUSH?1:o-n;}); // as long as neither is heard the new one has not begun
    lead.forEach((v,i)=>{sum+=v;if(sum>best){best=sum;place=i;}});
    const mean=list=>list.reduce((x,y)=>x+y,0)/list.length,near=Math.round(.2/STEP),left=lead.slice(Math.max(0,place+1-near),place+1),right=lead.slice(place+1,place+1+near);
    // Clearly the note before on one side and clearly the new one on the other, not at the edge of what was looked at.
    return left.length*STEP>=.04&&right.length*STEP>=.04&&mean(left)>.25&&mean(right)<-.25?times[place]+STEP/2:null;
  }
  /* The same note again: after a stop it begins where the sound comes back. Where the bow only turns, every partial of the string fades for a moment and comes back
     turned round. Vibrato makes such dips as well, so one only counts when it is much deeper than any other; else nobody can say when the second note began. */
  function again(sound,hz,from,to){
    const grid=readings(sound,from,to),{times}=grid,partials=[1,2,3,4,5].map(k=>k*hz).filter(f=>f<TOP),side=Math.round(.12/STEP),gap=Math.round(.03/STEP),dips=times.map(()=>0),heard=times.map(()=>0);let weights=0;
    for(const f of partials){
      const level=strength(sound,f,grid,3),full=at(level,.8),weight=Math.sqrt(Math.max(...level));weights+=weight;
      level.forEach((v,i)=>{const l=level.slice(Math.max(0,i-side),Math.max(0,i-gap)),r=level.slice(i+gap,i+side);const around=l.length<gap||r.length<gap?0:Math.min(at(l,.7),at(r,.7));heard[i]+=weight*Math.min(1,v/(full||1));dips[i]+=weight*(around>full*HUSH?Math.min(1,v/around):1);});
    }
    if(!(weights>0))return null;
    const stops=[];heard.forEach((v,i)=>{if(v>=HUSH*weights)return;const stop=stops.at(-1);if(stop?.to===i-1)stop.to=i;else stops.push({from:i,to:i});});
    const long=stops.filter(s=>s.to-s.from>=Math.round(.05/STEP)&&s.to<times.length-gap);if(long.length)return long.length===1?times[long[0].to]+STEP:null;
    let best=0;dips.forEach((v,i)=>{dips[i]=v/weights;if(dips[i]<dips[best])best=i;});
    const deep=dips[best],next=Math.min(1,...dips.filter((v,i)=>Math.abs(i-best)*STEP>.08));
    return deep<=.55&&(next>=.7||next>=deep*1.4)?times[best]:null;
  }
  const same=(a,b)=>Boolean(a&&b&&a.freq>0&&b.start-a.end<.02&&Math.abs(1200*Math.log2(b.freq/a.freq))<50);
  const api={holes,thin,readings,strength,own,change,again};
  /* When every note began, in seconds after the start of the music, or null where that cannot be told. `plan` are the notes with start and end, `notes` the verdicts
     on their pitch, `lag` how late the player was heard on the whole. */
  function onsets({take,plan,notes=[],lag=0,until=Infinity}){
    const lead=.6,last=Math.min(until,plan.at(-1)?.end??0)+Math.max(0,lag)+.6,samples=take?.read(-lead,last);if(!samples)return plan.map(()=>null);
    const sound=thin(samples,take.rate),pitch=(n,k)=>n&&n.freq>0?(['ok','low','high'].includes(notes[k]?.state)&&notes[k].hz)||n.freq:null;let off=lag;
    return plan.map((n,k)=>{
      const hz=pitch(n,k),before=plan[k-1],touches=before&&n.start-before.end<.02&&before.freq>0,was=touches?pitch(before,k-1):null;
      if(!hz||n.tieIn||n.start>=until-.05||notes[k]?.state==='unclear'&&notes[k].reason!=='short')return null;
      const length=n.end-n.start,room=touches?before.end-before.start:length,expected=n.start+off,from=expected-Math.min(.6,room*.6),to=Math.min(expected+Math.min(.6,length*.6),last);
      const found=same(before,n)&&was?again(sound,hz,Math.max(from,expected-.35)+lead,Math.min(to,expected+.35)+lead):change(sound,hz,was,from+lead,to+lead);
      if(found===null)return null;const when=found-lead;off+=Math.max(-.08,Math.min(.08,(when-n.start-off)*.35));return when;
    });
  }
  /* Early or late, against the beat the player keeps. A phone hears everything a little late and nobody follows a screen to the instant, so the distance that most
     notes share is taken off first; where two are equally common, the one of the first notes counts, right after the count. Someone who gets faster or slower all the
     way is measured by how they began. */
  const tolerance=beat=>Math.min(.16,Math.max(.1,beat*.15)); // seconds; what still counts as on the beat
  const middle=list=>{const sorted=[...list].sort((a,b)=>a-b),h=sorted.length>>1;return sorted.length%2?sorted[h]:(sorted[h-1]+sorted[h])/2;};
  function steady(points,limit){
    let best=0,centre=points[0].off;
    for(const p of points){const fit=points.reduce((sum,q)=>sum+Math.max(0,1-Math.abs(q.off-p.off)/limit),0);if(fit>best*1.02+.01){best=fit;centre=p.off;}}
    return middle(points.filter(q=>Math.abs(q.off-centre)<=limit*.6).map(q=>q.off));
  }
  // The speed drifts when a slanting line explains clearly more notes than a level one.
  function drift(points,limit,level){
    const span=points.at(-1).at-points[0].at;if(points.length<6||!(span>0))return null;
    const slopes=[];points.forEach((p,i)=>{for(const q of points.slice(i+1))if(q.at-p.at>=span/3)slopes.push((q.off-p.off)/(q.at-p.at));});if(!slopes.length)return null;
    const slope=middle(slopes),start=middle(points.map(p=>p.off-slope*(p.at-points[0].at))),total=slope*span,fits=f=>points.filter(p=>Math.abs(p.off-f(p))<=limit*.6).length,line=fits(p=>start+slope*(p.at-points[0].at));
    return Math.abs(total)>=limit*1.5&&line>=points.length*.75&&line>=fits(()=>level)*1.3?{total,start}:null;
  }
  /* `beat` is the length of one beat in seconds. Returns null when too few notes can be told, else {notes, offset, drift, count}: `notes` has one entry per plan item,
     null or {i, bar, state: 'on', 'early' or 'late', off: seconds after the beat, at: when it began}; `offset` is what was taken off, `drift` how many seconds the
     player fell back (negative: ran ahead) on the way, or 0. */
  function judge(plan,times,beat){
    const points=plan.flatMap((n,k)=>times[k]===null||times[k]===undefined?[]:[{at:n.start,off:times[k]-n.start}]);if(points.length<LEAST)return null;
    const limit=tolerance(beat),level=steady(points,limit),slant=drift(points,limit,level),offset=slant?slant.start:level,count={on:0,early:0,late:0};
    // Where the bow turned on the same note is less certain than where the pitch changed.
    const notes=plan.map((n,k)=>{if(times[k]===null||times[k]===undefined)return null;const off=times[k]-n.start-offset,state=Math.abs(off)<=limit*(same(plan[k-1],n)?1.3:1)?'on':off<0?'early':'late';count[state]++;return {i:n.i,bar:n.bar,state,off,at:times[k]};});
    // When not even half of the notes share a beat, there is nothing to measure them by.
    if(!slant&&points.filter(p=>Math.abs(p.off-level)<=limit).length*2<points.length)return null;
    return {notes,offset,drift:slant?slant.total:0,count};
  }
  /* The beats of the score on the clock of the notes: `zero` is where its first bar begins, in seconds after the start of the passage; a passage that is taken up
     again in the middle starts `offset` seconds later. */
  function grid(range,bpm,offset=0){
    const {ticksPerBar,timeSignature:{numerator},ppq}=range.score,perTick=60/(bpm*ppq);
    return {beats:numerator,beat:ticksPerBar/numerator*perTick,bar:ticksPerBar*perTick,zero:-range.startTick*perTick-offset};
  }
  // The beats between two moments of the sound, for a click on each; `late` is how far behind the score the player was heard.
  function clicks({beats,beat,zero},from,to,late=0){
    const out=[];for(let k=Math.max(0,Math.ceil((from-late-zero)/beat-1e-6));zero+k*beat+late<to-.02;k++)out.push({at:zero+k*beat+late,first:k%beats===0});return out;
  }
  // The beat of the bar at a moment of the passage, counted from 1.
  const beatAt=({beats,beat,zero},seconds)=>Math.floor((seconds-zero)/beat+1e-6)%beats+1;
  // What there is to say about one play-along, or null when it cannot be told. `sound` as in SVReplay.sound, with the verdicts on the pitch as `notes`.
  function listen(sound,beats){const found=judge(sound.plan,onsets(sound),beats.beat);return found&&{...found,plan:sound.plan,grid:beats};}

  const STATES=['on','early','late'],MARKS={on:'♩',early:'←',late:'→'};
  const COPY={
    zh:{title:'拍子',label:{on:'在拍子上',early:'早了',late:'晚了'},list:'拍子的结果',
      sum:(n,m)=>m?`${n} 个音里，${m} 个没在拍子上`:`${n} 个音都在拍子上`,none:'这次听不出每个音是从哪里开始的，没有判断拍子。',rows:'上排是谱面，下排是你拉的。',untold:n=>`有 ${n} 个音听不出是从哪里开始的，没有判断。`,
      drift:(fast,amount)=>`越拉越${fast?'快':'慢'}，到最后比开头的拍子${fast?'早':'晚'}了大约${amount}。`,amounts:['八分之一拍','四分之一拍','半拍','四分之三拍','一拍','一拍半','两拍'],beats:n=>` ${n} 拍`,
      off:(early,amount)=>`${early?'早':'晚'}了大约${amount}。`,on:'这个音在拍子上。',
      hold:n=>`前一个音要拉满${({'0.5':'半拍','1':'一整拍','1.5':'一拍半','2':'两拍','3':'三拍','4':'四拍'})[n]||'它的长度'}再换。`,rest:'休止要数满再起弓。',wait:'等拍子到了再起弓。',ready:'前一个音还在响的时候就准备好手指和弓，拍子一到就换。',set:'先把弓放到弦上，拍子一到就起弓。',
      more:n=>`一共 ${n} 个音没在拍子上。`,colon:'：',comma:'，',stop:'。'},
    en:{title:'Timing',label:{on:'On the beat',early:'Early',late:'Late'},list:'Notes by timing',
      sum:(n,m)=>m?`${m} of ${n} notes ${m===1?'was':'were'} off the beat`:`All ${n} notes were on the beat`,none:'It could not be heard where each note began, so the timing was not judged.',rows:'Top row: the score. Bottom row: what you played.',untold:n=>`For ${n} ${n===1?'note':'notes'} the beginning could not be heard, so ${n===1?'it was':'they were'} not judged.`,
      drift:(fast,amount)=>`You got ${fast?'faster and faster':'slower and slower'}: at the end about ${amount} ${fast?'ahead of':'behind'} the beat you began with.`,amounts:['an eighth of a beat','a quarter of a beat','half a beat','three quarters of a beat','one beat','a beat and a half','two beats'],beats:n=>`${n} beats`,
      off:(early,amount)=>`About ${amount} ${early?'early':'late'}.`,on:'This note was on the beat.',
      hold:n=>`Hold the note before it for ${({'0.5':'its full half beat','1':'its full beat','1.5':'its full beat and a half','2':'its full two beats','3':'its full three beats','4':'its full four beats'})[n]||'its full length'}.`,rest:'Count the rest to its end before you start.',wait:'Wait for the beat before you start.',ready:'Get finger and bow ready while the note before is still sounding, then change on the beat.',set:'Set the bow on the string beforehand and start on the beat.',
      more:n=>`${n} notes were off the beat.`,colon:': ',comma:', ',stop:'.'},
    ja:{title:'拍',label:{on:'拍どおり',early:'早い',late:'遅い'},list:'拍の結果',
      sum:(n,m)=>m?`${n} 音のうち ${m} 音が拍からずれました`:`${n} 音すべてが拍に合っていました`,none:'それぞれの音の始まりが聞き取れず、拍は判定していません。',rows:'上の段が譜面、下の段が自分の演奏です。',untold:n=>`${n} 音は始まりが聞き取れず、判定していません。`,
      drift:(fast,amount)=>`だんだん${fast?'速く':'遅く'}なり、最後は始めの拍より約${amount}${fast?'早く':'遅く'}なりました。`,amounts:['8分の1拍','4分の1拍','半拍','4分の3拍','1拍','1拍半','2拍'],beats:n=>` ${n} 拍`,
      off:(early,amount)=>`約${amount}${early?'早く':'遅く'}始まりました。`,on:'この音は拍どおりです。',
      hold:n=>`前の音を${({'0.5':'半拍ぶん','1':'1拍ぶん','1.5':'1拍半ぶん','2':'2拍ぶん','3':'3拍ぶん','4':'4拍ぶん'})[n]||'長さいっぱいに'}しっかり伸ばしてから替えましょう。`,rest:'休符を最後まで数えてから弾き始めましょう。',wait:'拍が来るまで待ってから弾き始めましょう。',ready:'前の音が鳴っているうちに指と弓を準備し、拍に合わせて替えましょう。',set:'先に弓を弦に置き、拍に合わせて弾き始めましょう。',
      more:n=>`全部で ${n} 音が拍からずれました。`,colon:'：',comma:'、',stop:'。'},
    de:{title:'Timing',label:{on:'Im Takt',early:'Zu früh',late:'Zu spät'},list:'Töne nach Timing',
      sum:(n,m)=>m?`${m} von ${n} Tönen ${m===1?'lag':'lagen'} neben dem Schlag`:`Alle ${n} Töne lagen auf dem Schlag`,none:'Es war nicht zu hören, wann die einzelnen Töne begannen; das Timing wurde nicht bewertet.',rows:'Obere Reihe: die Noten. Untere Reihe: dein Spiel.',untold:n=>`Bei ${n} ${n===1?'Ton':'Tönen'} war der Anfang nicht zu hören, deshalb ${n===1?'wurde er':'wurden sie'} nicht bewertet.`,
      drift:(fast,amount)=>`Du wurdest immer ${fast?'schneller':'langsamer'}: am Ende etwa ${amount} ${fast?'vor':'hinter'} dem Schlag vom Anfang.`,amounts:['einen Achtelschlag','einen Viertelschlag','einen halben Schlag','einen Dreiviertelschlag','einen Schlag','anderthalb Schläge','zwei Schläge'],beats:n=>`${n} Schläge`,
      off:(early,amount)=>`Etwa ${amount} zu ${early?'früh':'spät'}.`,on:'Dieser Ton lag auf dem Schlag.',
      hold:n=>`Halte den Ton davor ${({'0.5':'einen halben Schlag lang','1':'einen ganzen Schlag lang','1.5':'anderthalb Schläge lang','2':'zwei Schläge lang','3':'drei Schläge lang','4':'vier Schläge lang'})[n]||'bis zum Ende'} aus.`,rest:'Zähle die Pause zu Ende, bevor du anfängst.',wait:'Warte mit dem Anfang bis zum Schlag.',ready:'Bereite Finger und Bogen vor, solange der Ton davor noch klingt, und wechsle auf dem Schlag.',set:'Setz den Bogen vorher auf die Saite und beginne auf dem Schlag.',
      more:n=>`${n} Töne lagen neben dem Schlag.`,colon:': ',comma:', ',stop:'.'}
  };
  const copy=lang=>COPY[lang]||COPY.en,label=(state,lang)=>copy(lang).label[state],near=lang=>lang==='zh'||lang==='ja'?'':' ';
  const E=text=>String(text).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  // How far off, in parts of a beat that can be felt; the milliseconds would promise more than a microphone can tell.
  function amount(off,beat,lang){
    const c=copy(lang),x=Math.abs(off)/beat,step=[.1875,.375,.625,.875,1.25,1.75,2.25].findIndex(edge=>x<edge);return step<0?c.beats(Math.round(x)):c.amounts[step];
  }
  const wrong=timing=>timing?timing.notes.filter(n=>n&&n.state!=='on'):[],told=timing=>timing.notes.filter(Boolean),find=(timing,i)=>timing?.notes.find(n=>n?.i===i)||null;
  const summary=(timing,lang)=>copy(lang).sum(told(timing).length,wrong(timing).length);
  const drifted=(timing,lang)=>timing.drift?copy(lang).drift(timing.drift<0,amount(timing.drift,timing.grid.beat,lang)):'';
  // What was off with one note and what helps, or that it was on the beat.
  function says(timing,i,lang){
    const c=copy(lang),note=find(timing,i);if(!note)return '';if(note.state==='on')return c.on;
    const k=timing.plan.findIndex(n=>n.i===i),n=timing.plan[k],before=timing.plan[k-1],early=note.state==='early',rest=before&&!(before.freq>0),beats=before&&!before.tieIn&&!before.clippedStart?String(+((before.end-before.start)/timing.grid.beat).toFixed(2)):'';
    return c.off(early,amount(note.off,timing.grid.beat,lang))+near(lang)+(early?!before?c.wait:rest?c.rest:c.hold(beats):!before||rest?c.set:c.ready);
  }
  // One sentence for a player who is about to play the bars again: the note that was furthest off.
  function round(timing,{lang,name}){
    if(!timing)return '';const c=copy(lang),list=wrong(timing),head=c.title+c.colon;if(!list.length)return head+summary(timing,lang)+c.stop;if(timing.drift)return head+drifted(timing,lang);
    const worst=list.reduce((a,b)=>Math.abs(b.off)>Math.abs(a.off)?b:a),early=worst.state==='early';
    return head+name(timing.plan.find(n=>n.i===worst.i).pitch)+' '+label(worst.state,lang)+c.stop+(list.length>1?near(lang)+c.more(list.length):'');
  }
  /* One bar, twice: the notes of the score above and where they were played below. A note whose beginning could not be heard only has an outline.
     A picture for the eye; for a screen reader one sentence that names every note. */
  function line(timing,{bar,lang,name,title,selected=null}){
    const {plan,grid:{beat,beats,bar:length,zero},offset}=timing,from=zero+(bar-1)*length,pad=Math.min(beat*.4,length*.08),lo=from-pad,span=length+2*pad,pct=t=>+((Math.max(lo,Math.min(lo+span,t))-lo)/span*100).toFixed(2);
    const wide=text=>[...text].reduce((sum,ch)=>sum+(ch>'\u2e80'?11:6.6),6)/300*100; // share of the narrowest panel a word of 11 px takes
    const place=(a,b)=>`left:${pct(a)}%;width:${+Math.max(1.2,pct(b)-pct(a)).toFixed(2)}%`,began=k=>{const t=timing.notes[k];return t?t.at-offset:plan[k].start;};
    let score='',mine='',words='';const spoken=[];
    plan.forEach((n,k)=>{
      if(n.bar!==bar||!(n.freq>0))return;
      const text=name(n.pitch),note=timing.notes[k],on=n.i===selected?' is-selected':'';score+=`<b class="${on.trim()}" style="${place(n.start,n.end)}">${wide(text)<=pct(n.end)-pct(n.start)?E(text):''}</b>`;
      if(n.tieIn&&plan[k-1]?.bar===bar)return;
      // It lasts until the next one is heard; a tie carries it on.
      let last=k;while(plan[last+1]?.tieIn)last++;const next=plan[last+1],start=n.tieIn?n.start:began(k),end=next&&next.freq>0&&next.start-plan[last].end<.02?began(last+1):plan[last].end,state=n.tieIn?'held':note?.state||'untold';
      mine+=`<b class="is-${state}${on}" style="${place(start,Math.max(end,start+beat*.08))}"></b>`;
      if(note&&note.state!=='on'){const word=MARKS[note.state]+' '+label(note.state,lang),left=pct(start),fits=wide(word)<=pct(Math.max(n.end,end))-left+4;words+=`<i class="is-${note.state}" style="${left>80?'right:0':`left:${left}%`}">${E(fits?word:MARKS[note.state])}</i>`;}
      if(note)spoken.push(`${text} ${note.state==='on'?label('on',lang):copy(lang).off(note.state==='early',amount(note.off,beat,lang)).replace(/[.。]$/,'')}`);
    });
    const at=Array.from({length:beats},(_,k)=>`<i style="left:${pct(from+k*beat)}%">${k+1}</i>`).join('');
    return `<div class="beat-line" role="img" aria-label="${E(title+copy(lang).colon+spoken.join(copy(lang).comma))}"><span class="beat-grid">${at}</span><span class="beat-score">${score}</span><span class="beat-mine">${mine}</span><span class="beat-words">${words}</span></div>`;
  }
  /* Everything the note-by-note panel needs. `timing` is null when it could not be told; `name(pitch)` is a note as it is shown, `bar(n)` what a bar is called. The
     picture shows the bar of the chosen note, else the first one with a note off the beat. */
  function view(timing,{lang,name,bar,selected=null}){
    const c=copy(lang);if(!timing)return {block:`<div class="beat-review"><p class="help-text">${E(c.none)}</p></div>`,off:()=>false,chip:()=>'',says:()=>'',ok:()=>false,picture:''};
    const shown=(timing.plan.find(n=>n.i===selected)||wrong(timing)[0]||told(timing)[0]).bar,playable=timing.plan.filter(n=>n.freq>0&&!n.tieIn).length,untold=playable-told(timing).length,drift=drifted(timing,lang);
    const picture=`<p class="beat-bar">${E(bar(shown))}</p>`+line(timing,{bar:shown,lang,name,title:bar(shown),selected});
    const chips=STATES.filter(state=>timing.count[state]).map(state=>`<li class="is-${state}"><span aria-hidden="true">${MARKS[state]}</span> ${E(label(state,lang))} <strong>${timing.count[state]}</strong></li>`).join('');
    return {picture,off:i=>['early','late'].includes(find(timing,i)?.state),ok:i=>find(timing,i)?.state==='on',says:i=>says(timing,i,lang),chip:i=>{const note=find(timing,i);return note?`<span class="note-review-state is-${note.state}">${MARKS[note.state]} ${E(label(note.state,lang))}</span>`:'';},
      block:`<div class="beat-review"><h5>${E(summary(timing,lang))}</h5>${drift?`<p>${E(drift)}</p>`:''}<ul class="note-review-counts" aria-label="${E(c.list)}">${chips}</ul><div id="note-review-beat">${picture}</div><p class="help-text">${E(c.rows+(untold?near(lang)+c.untold(untold):''))}</p></div>`};
  }
  return {...api,onsets,tolerance,judge,grid,clicks,beatAt,listen,amount,wrong,find,summary,drifted,says,round,line,view,label,copy,LEAST,MARKS};
});
