'use strict';
/* The practice staff: writes score ticks as note values (dots, ties, triplets, beams, rests) and draws them as SVG; also works out where to scroll while a tune plays. Pure: no DOM, device or network. */
(function(root,factory){
  const api=factory(root.SVScoreModel);
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.SVScoreStaff=api;
})(globalThis,function(model){
  // A note value is a power of two: 0 whole, 1 half, 2 quarter, 3 eighth, 4 sixteenth ... Each dot adds half of what came before it.
  const lengthOf=(value,dots,ppq)=>4*ppq/2**value*(2-2**-dots);
  const SHAPES=[];for(let value=0;value<=6;value++)for(let dots=0;dots<=2;dots++)SHAPES.push({value,dots});
  const single=(ticks,ppq)=>SHAPES.find(s=>lengthOf(s.value,s.dots,ppq)===ticks)||null;
  const nearest=(ticks,ppq)=>SHAPES.filter(s=>s.dots<2).reduce((a,b)=>Math.abs(lengthOf(b.value,b.dots,ppq)-ticks)<Math.abs(lengthOf(a.value,a.dots,ppq)-ticks)?b:a);

  /* One entry per printed symbol. A sound that crosses a bar line, or has no single note value, becomes several tied symbols. */
  function notate(score){
    const ppq=score.ppq,bar=score.ticksPerBar,{numerator,denominator}=score.timeSignature;
    const compound=denominator>=8&&numerator%3===0,beat=compound?ppq*1.5:ppq,fine=ppq/16,third=ppq/12;
    const levels=[...(bar===beat*4?[beat*2]:[]),beat,ppq/2,ppq/4,ppq/8,fine]; // strongest places in the bar first
    const even=t=>t%fine===0;
    const snap=t=>{const a=Math.round(t/fine)*fine,b=Math.round(t/third)*third;return Math.abs(t-b)<Math.abs(t-a)?b:a;};
    // Can one symbol stand here? The beat must stay visible: off-beat values are allowed where printed music uses them, otherwise the sound is split and tied.
    function fits(a,b,rest){
      const shape=single(b-a,ppq);if(!shape)return false;
      const {dots}=shape,base=lengthOf(shape.value,0,ppq),crosses=Math.floor(a/beat)!==Math.floor((b-1)/beat);
      if(rest){
        if(compound&&a%beat===0&&b-a<=beat)return dots<2;
        return dots?dots===1&&base<beat&&a%(base*2)===0:base<=levels[0]&&a%base===0;
      }
      if(crosses&&(compound||b-a<beat))return a%beat===0&&b%beat===0;
      return dots>1?a%(base*2)===0:dots?compound||a%base===0||b%(base*2)===0:a%(base/2)===0;
    }
    function split(a,b,rest){
      if(!even(a)||!even(b)){ // triplets are written beat by beat
        const line=even(a)?Math.floor(b/ppq)*ppq:Math.ceil(a/ppq)*ppq;
        const at=line>a&&line<b?line:single((b-a)*1.5,ppq)||a%third||b%third?0:[third*4,third*2].map(unit=>(Math.ceil(b/unit)-1)*unit).find(t=>t>a);
        return at?[...split(a,at,rest),...split(at,b,rest)]:[[a,b]];
      }
      if(rest&&a===0&&b===bar||fits(a,b,rest))return [[a,b]];
      for(const unit of levels){
        const first=(Math.floor(a/unit)+1)*unit,last=(Math.ceil(b/unit)-1)*unit;
        if(first<b){const at=a%unit?first:last;return [...split(a,at,rest),...split(at,b,rest)];}
      }
      return [[a,b]];
    }
    // Anything shorter than a sixty-fourth is an ornament: it is printed small and its time stays with the note before it.
    const spans=[];let graces=[];
    for(const n of score.events){
      if(n.durationTicks<fine){if(n.pitch!=='R')graces.push(n);if(spans.length)spans.at(-1).end=n.endTick;continue;}
      spans.push({n,start:spans.length?n.startTick:graces[0]?.startTick??n.startTick,end:n.endTick,graces});graces=[];
    }
    if(!spans.length&&graces.length){ // nothing but ornaments: the last one is printed as the main note
      const start=Math.min(graces[0].startTick,Math.ceil(score.totalTicks/bar)*bar-fine);
      spans.push({n:graces.pop(),start,end:Math.max(start+fine,score.totalTicks),graces});graces=[];
    }
    const symbols=[];
    for(const {n,start,end,graces:before} of spans){
      const rest=n.pitch==='R',stop=snap(end),parts=[];
      for(let a=snap(start);a<stop;){
        const index=Math.floor(a/bar),from=index*bar,b=Math.min(stop,from+bar);
        for(const [s,e] of split(a-from,b-from,rest))parts.push({bar:index+1,start:s,ticks:e-s,triplet:!even(s)||!even(e),whole:rest&&s===0&&e===bar});
        a=b;
      }
      parts.forEach((part,i)=>{
        const {value,dots}=part.whole?{value:0,dots:0}:part.triplet?single(part.ticks*1.5,ppq)||nearest(part.ticks*1.5,ppq):single(part.ticks,ppq)||nearest(part.ticks,ppq);
        symbols.push({source:n.sourceIndex,pitch:n.pitch,rest,...part,value,dots,tieIn:!rest&&i>0,tieOut:!rest&&i<parts.length-1,graces:i?[]:before,beam:null,group:null});
      });
    }
    if(graces.length&&symbols.length)symbols.at(-1).after=graces;
    // Eighths and shorter are beamed inside one beat; a rest or a longer note ends the beam. Triplets run until they are back on the beat grid.
    let beam=0,group=0;
    symbols.forEach((s,i)=>{
      const before=symbols[i-1],together=before&&before.bar===s.bar;
      if(!s.rest&&s.value>2){
        const joined=together&&!before.rest&&before.value>2&&Math.floor(before.start/beat)===Math.floor(s.start/beat);
        s.beam=joined?before.beam:++beam;
      }
      if(s.triplet)s.group=together&&before.triplet&&!even(s.start)?before.group:++group;
    });
    return symbols;
  }

  /* ---- Layout. The staff's top line is y 0; lines are 12 apart, one step is 6. ---- */
  const GAP=6,MIDDLE=34,LEFT=75,BETWEEN=122; // MIDDLE is the staff step of B4
  /* A row: at most `bars` of them share `room`; its lines end at `end`, and the picture shows `width` of it from `from` on. On the practice page that is four bars
     with a margin. On a music stand (see stand-mode.js) it is two, three or four that fill the screen; two stand closer together, for a phone held upright. */
  const PAGE={bars:4,room:800,end:895,from:0,width:920};
  const across=inRow=>{if(!inRow)return PAGE;const room=inRow<3?340:inRow*200,end=LEFT+room-9;return {bars:inRow,room,end,from:14,width:end-2};};
  // Shares a width by weight, but never gives an item less than its minimum.
  function spread(items,width){
    const least=items.reduce((sum,i)=>sum+i.min,0);if(least>=width)return items.map(i=>least?i.min*width/least:0);
    const fixed=new Set();
    for(;;){
      const free=items.filter(i=>!fixed.has(i)),room=items.reduce((left,i)=>fixed.has(i)?left-i.min:left,width),share=free.reduce((sum,i)=>sum+i.weight,0);
      const tight=free.filter(i=>i.min>room*i.weight/share);
      if(!tight.length)return items.map(i=>fixed.has(i)?i.min:room*i.weight/share);
      tight.forEach(i=>fixed.add(i));
    }
  }
  function layout(score,{pitch=p=>p,inRow=0}={}){
    const {bars:most,room}=across(inRow);
    const count=Math.max(1,Math.ceil(score.totalTicks/score.ticksPerBar)),bars=Array.from({length:count},(_,i)=>({number:i+1,symbols:[]}));
    for(const symbol of notate(score))bars[symbol.bar-1].symbols.push(symbol);
    for(const bar of bars){
      const signs={}; // a sharp or flat holds to the end of the bar, so a later plain note on that line needs a natural
      const place=(name,tied)=>{
        const at=model.staffPosition(pitch(name),0,GAP),sign=tied?'':at.accidental==='#'?'♯':at.accidental==='b'?'♭':signs[at.step]?'♮':'';
        signs[at.step]=at.accidental;return {...at,sign};
      };
      for(const s of bar.symbols){
        s.small=s.graces.map(n=>({source:n.sourceIndex,...place(n.pitch)}));
        if(!s.rest)Object.assign(s,place(s.pitch,s.tieIn));
        s.tail=(s.after||[]).map(n=>({source:n.sourceIndex,...place(n.pitch)}));
      }
      const beams=new Map();for(const s of bar.symbols)if(s.beam)beams.set(s.beam,[...(beams.get(s.beam)||[]),s]);
      for(const s of bar.symbols)if(!s.rest){
        const farthest=(beams.get(s.beam)||[s]).reduce((a,b)=>Math.abs(b.step-MIDDLE)>Math.abs(a.step-MIDDLE)?b:a);
        s.up=farthest.step<MIDDLE;s.flags=s.beam&&beams.get(s.beam).length===1?s.value-2:0;
      }
      const smallWidth=list=>list.reduce((sum,g)=>sum+(g.sign?18:11),list.length?3:0);
      for(const s of bar.symbols){
        const ledger=!s.rest&&s.ledgerYs.length;
        s.before=s.rest?8+3*Math.max(0,s.value-3):s.sign?(ledger?26:23):ledger?11:8;s.left=s.before+smallWidth(s.small);
        s.behind=Math.max(ledger?11:8,s.dots?9+6.5*s.dots:0,s.flags?(s.up?18:10):0);s.right=s.behind+smallWidth(s.tail);
      }
      const list=bar.symbols,used=list.length?list.at(-1).start+list.at(-1).ticks:0;
      bar.lead=list.length?{weight:list[0].start,min:0}:null;bar.rest={weight:score.ticksPerBar-used,min:0};
      bar.indent=list.length?Math.max(0,list[0].left-23):0;
      bar.items=list.map((s,i)=>({weight:s.ticks,min:i<list.length-1?s.right+list[i+1].left+2:Math.max(0,s.right-8)}));
      bar.need=36+bar.indent+Math.max(24,bar.items.reduce((sum,i)=>sum+i.min,0));
    }
    const rows=[];
    for(const bar of bars){
      const row=rows.at(-1);
      if(row&&row.length<most&&row.reduce((sum,b)=>sum+b.need,bar.need)<=room)row.push(bar);else rows.push([bar]);
    }
    rows.forEach((row,i)=>{
      // A short last row keeps the bar width of the row above instead of stretching, unless its notes need more room.
      const usual=room/(i===rows.length-1?Math.max(row.length,rows[i-1]?.length??most):row.length);
      const total=Math.min(room,Math.max(usual*row.length,1.2*row.reduce((sum,b)=>sum+b.need,0)));
      let x=LEFT;
      spread(row.map(b=>({weight:1,min:b.need})),total).forEach((width,k)=>{
        const bar=row[k],items=[bar.lead,...bar.items,bar.rest].filter(v=>v&&(v.weight>0||v.min>0));
        const sizes=spread(items,width-36-bar.indent);
        bar.x=x;bar.width=width;let at=x+15+bar.indent+(bar.lead?.weight>0?sizes.shift():0);
        const small=(list,end)=>{for(const g of [...list].reverse()){end-=11;g.x=end;if(g.sign)end-=7;}};
        bar.symbols.forEach((s,n)=>{s.x=s.whole?x-9+width/2:at;at+=sizes[n];small(s.small,s.x-s.before+3);small(s.tail,s.x+s.right+3);});
        x+=width;
      });
    });
    return rows;
  }

  /* ---- Drawing ---- */
  const num=v=>String(Math.round(v*10)/10);
  const line=(x1,y1,x2,y2,width=1.6)=>`<line x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}" stroke="currentColor" stroke-width="${width}"/>`;
  const dot=(x,y,r=2.3)=>`<circle class="staff-dot" cx="${num(x)}" cy="${num(y)}" r="${r}" fill="currentColor"/>`;
  const curve=(d,width)=>`<path d="${d}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round"/>`;
  const sign=(x,y,text,size=19)=>`<text x="${num(x)}" y="${num(y)}" font-size="${size}">${text}</text>`;
  const strip=(x1,y1,x2,y2,thick)=>`<path class="staff-beam" d="M${num(x1)} ${num(y1)}L${num(x2)} ${num(y2)}v${thick}L${num(x1)} ${num(y1+Number(thick))}Z" fill="currentColor"/>`;
  const flag=s=>(s.flags>1?[12,7,5.5,14]:[14,9,4,19]).map((v,i)=>i%2&&!s.up?-v:v).join(' ');
  function restShape(s){
    const x=s.x;
    if(s.value<2)return `<rect class="staff-rest" x="${num(x-7)}" y="${s.value?18:12}" width="14" height="6" fill="currentColor"/>`;
    if(s.value===2)return `<path class="staff-rest" d="M${num(x-3.6)} 7.5L${num(x+4.8)} 18C${num(x+1)} 22 ${num(x+1.2)} 25 ${num(x+6)} 32C${num(x+1)} 29.6 ${num(x-2)} 32.4 ${num(x+2)} 40.5C${num(x-7.6)} 35.4 ${num(x-5.8)} 27 ${num(x+1.2)} 28L${num(x-4.8)} 20.4C${num(x-.8)} 16.4 ${num(x-.8)} 13 ${num(x-3.6)} 7.5Z" fill="currentColor"/>`;
    const hooks=s.value-2,parts=[];
    for(let i=0;i<hooks;i++){const hx=x+1.5-i*2.6,hy=17+i*9;parts.push(dot(hx-4.5,hy,2.9).replace('staff-dot','staff-rest'),curve(`M${num(hx-4.5)} ${num(hy+2)}q5.4 2.6 9-3.2`,1.7));}
    return parts.join('')+curve(`M${num(x+6)} 15.6L${num(x+6-hooks*2.6-3.8)} ${num(15.6+9*hooks+11)}`,1.7);
  }
  /* Marks under the staff after a play-along: a tick, a triangle pointing down (flat) or up (sharp), a cross (another note), a question mark (not heard). */
  const MARK={ok:'M-5 0L-1.5 4L5-4.5',low:'M-6-4.5H6L0 5.5Z',high:'M-6 4.5H6L0-5.5Z',other:'M-4.5-4.5L4.5 4.5M4.5-4.5L-4.5 4.5',unclear:'M-3.6-2.6C-3.6-7.6 3.8-7.4 3.6-2.8C3.4.2 0-.2 0 3M0 6.4V6.6',early:'M6.5 0H-6M-1.5-4.5L-6 0L-1.5 4.5',late:'M-6.5 0H6M1.5-4.5L6 0L1.5 4.5'};
  // `marks` maps a note's sourceIndex to its verdict, `beats` those that began early or late to that; `selected` is the one whose detail is shown.
  /* `bars` = {label(n)} makes the bars something to choose by tapping: a bar anywhere on it, or only its number once `marks` are shown, because a tap on a
     note then means that note. For a screen reader only the bars remain, as buttons. `from` and `to` are what is chosen now; anything less than the whole tune gets a coloured ground. */
  /* `fingers` = {find(name), every, string(name)} from fingering.js writes the finger above each note, or only above the first one on another string, and below the
     notes on which string they are. */
  /* `inRow` as for across(): how many bars stand in a row, or 0 for the practice page. On a music stand the picture says how many times wider than high two rows are, from the bar numbers
     of one down to the notes of the next: style.css keeps both of them on a low screen, so the player can read on before the staff moves. */
  function svg(score,{pitch,from=1,to=0,label='',marks=null,beats=null,selected=null,bars=null,fingers=null,inRow=0}={}){
    const rows=layout(score,{pitch,inRow}),sheet=across(inRow);let top=0,below=0,shapes='',held='',two=0,before=null;
    const count=rows.flat().length,last=to||count,part=from>1||last<count,within=b=>part&&b.number>=from&&b.number<=last,outside=number=>number<from||(to>0&&number>to);
    rows.forEach((row,index)=>{
      let high=-22,low=48,out='';const reach=(...ys)=>{for(const y of ys){high=Math.min(high,y);low=Math.max(low,y);}};
      const right=row.at(-1).x+row.at(-1).width-9,flat=row.flatMap(b=>b.symbols);
      const verdict=source=>marks?.[source]?' is-'+marks[source]:'';
      const fade=number=>outside(number)?' opacity=".28"':'';
      // Small notes stand before the note they lead into.
      const ornaments=(list,number)=>{
        if(!list.length)return '';
        const tip=Math.min(...list.map(g=>g.y))-19,a=list[0].x+4,b=list.at(-1).x+4;reach(tip-2);
        const heads=list.map(g=>`<g class="staff-note staff-small${verdict(g.source)}" data-note="${g.source}"${fade(number)}>${g.ledgerYs.map(y=>line(g.x-7,y,g.x+7,y)).join('')}${g.sign?sign(g.x-13,g.y+4,g.sign,13):''}<ellipse cx="${num(g.x)}" cy="${num(g.y)}" rx="4.4" ry="3.2" transform="rotate(-18 ${num(g.x)} ${num(g.y)})" fill="currentColor" stroke="currentColor"/>${line(g.x+4,g.y,g.x+4,tip,1.2)}</g>`).join('');
        return heads+(list.length>1?strip(a,tip,b,tip,2.4)+strip(a,tip+4,b,tip+4,2.4):curve(`M${num(a)} ${num(tip)}q8 5 2.5 11M${num(a-4)} ${num(tip+10)}l10-7`,1.2));
      };
      for(let l=0;l<5;l++)out+=`<line x1="25" y1="${l*12}" x2="${sheet.end}" y2="${l*12}" class="staff-line"/>`;
      out+='<text x="29" y="40" font-size="55" font-family="Georgia,serif">𝄞</text>';
      // Stems first: a beam is one straight line that every stem in its group reaches.
      const groups=new Map();for(const s of flat)if(s.beam)groups.set(s.beam,[...(groups.get(s.beam)||[]),s]);
      for(const s of flat)if(!s.rest){const way=s.up?-1:1;s.stem=s.x-way*6.3;s.end=way<0?Math.min(s.y-36-Math.max(0,s.flags-1)*8,24):Math.max(s.y+36+Math.max(0,s.flags-1)*8,24);}
      for(const list of groups.values()){
        if(list.length<2)continue;
        const way=list[0].up?-1:1,a=list[0],z=list.at(-1),inner=list.slice(1,-1),reachOut=s=>way*s.y;
        const level=inner.some(s=>reachOut(s)>Math.max(reachOut(a),reachOut(z)))?0:Math.max(-8,Math.min(8,(z.y-a.y)*.45)),slope=level/(z.stem-a.stem);
        const need=list.map(s=>way*(s.y-slope*(s.stem-a.stem))+25+8*(s.value-3));
        if(way<0)for(const s of list.slice(1))for(const g of s.small)need.push(32+8*(s.value-3)-g.y+slope*(g.x-a.stem));
        const start=way*Math.max(...need,way*24-(level*way<0?level*way:0));
        for(const s of list){s.end=start+slope*(s.stem-a.stem);s.over=Math.min(s.end,start+slope*Math.max(0,s.x-8-a.stem));}
        const thick=5,edge=s=>s.end-(way<0?0:thick);let beams=strip(a.stem-.8,edge(a),z.stem+.8,edge(z),thick);
        for(let depth=4;depth<=Math.max(...list.map(s=>s.value));depth++){
          const shift=-way*8*(depth-3);
          for(let i=0;i<list.length;i++){
            if(list[i].value<depth)continue;let k=i;while(list[k+1]?.value>=depth)k++;
            let x1=list[i].stem-.8,x2=list[k].stem+.8;
            if(k===i){const back=i>0&&(i===list.length-1||list[i-1].dots>0||!list[i+1].dots);if(back)x1=list[i].stem-9;else x2=list[i].stem+9;}
            const y=x=>edge(a)+slope*(x-a.stem)+shift;beams+=strip(x1,y(x1),x2,y(x2),thick);i=k;
          }
        }
        reach(a.end,z.end);out+=`<g${fade(row.find(b=>b.symbols.includes(a)).number)}>${beams}</g>`;
      }
      const triplets=new Map();for(const s of flat)if(s.group)triplets.set(s.group,[...(triplets.get(s.group)||[]),s]);
      const above=notes=>Math.min(0,...notes.map(s=>s.end),...notes.map(s=>s.y-6))-5; // where the 3 of a triplet stands
      // A finger stands over its note, above stem, beam, tie, small notes and the 3 of a triplet.
      // `held` is the string being played, up to the first note on another one; a chosen passage starts afresh, as its player does.
      const runs=[];
      if(fingers)for(const s of flat)if(!s.rest){
        const place=fingers.find(s.pitch),string=place&&place.string+outside(s.bar);if(!place){runs.push(null);held='';continue;}
        const run=runs.at(-1);if(run?.is!==string)runs.push({is:string,string:place.string,bar:s.bar,now:s.bar,from:s.x,to:s.x,bars:[]});else{run.to=s.x;if(run.now!==s.bar){run.now=s.bar;run.bars.push(s.x);}}
        if(!s.tieIn&&(fingers.every||string!==held)){
          const three=triplets.get(s.group)?.filter(t=>!t.rest);
          s.finger=place.finger;s.fingerY=Math.min(-7,s.y-11,s.up?(s.over??s.end)-5:0,s.sign?s.y-16:0,!s.up&&(s.tieIn||s.tieOut)?s.y-21:0,s.small.length?Math.min(...s.small.map(g=>g.y))-24:0,three?.[0].up?above(three)-15:0);reach(s.fingerY-16);
        }
        held=string;
      }
      for(const b of row){
        const first=b.symbols[0],tops=first&&!first.rest&&first.x<b.x+32?Math.min(first.y-((first.tieIn||first.tieOut)&&!first.up?20:first.sign?14:8),...first.small.map(g=>g.y-22),first.finger===undefined?0:first.fingerY-20):0;b.labelY=Math.min(-14,tops);
      }
      // With fingers in the row the bar numbers share one line above them, so the two are never taken for each other.
      if(fingers){const level=Math.min(...row.map(b=>b.labelY));for(const b of row)b.labelY=level;}
      for(const b of row){
        const labelY=b.labelY;reach(labelY-(bars?20:16));
        out+=`<text class="bar-label${within(b)?' is-chosen':''}" x="${num(b.x)}" y="${num(labelY)}">${b.number}</text><line x1="${num(b.x+b.width-9)}" y1="0" x2="${num(b.x+b.width-9)}" y2="48" class="staff-bar"/>`;
        for(const s of b.symbols){
          out+=ornaments(s.small,b.number);
          if(s.rest){
            out+=`<g class="staff-note" data-note="${s.source}"${fade(b.number)}>${restShape(s)}${s.dots?dot(s.x+11,18):''}</g>`;
          }else{
            const {x,y}=s,hollow=s.value<2;reach(y-6,y+6,s.value?s.end:y);if(s.sign)reach(y-12);
            out+=`<g class="staff-note${verdict(s.source)}" data-note="${s.source}"${fade(b.number)}>${s.ledgerYs.map(at=>line(x-10.5,at,x+10.5,at)).join('')}${s.sign?sign(x-(s.ledgerYs.length?23:21),y+5,s.sign):''}`
              +`<ellipse cx="${num(x)}" cy="${num(y)}" rx="7" ry="5" transform="rotate(-18 ${num(x)} ${num(y)})" fill="${hollow?'var(--paper,#fff)':'currentColor'}" stroke="currentColor" stroke-width="1.6"/>`
              +(s.value?line(s.stem,y,s.stem,s.end,1.7):'')
              +Array.from({length:s.flags},(_,i)=>`<path class="staff-flag" d="M${num(s.stem)} ${num(s.end+(s.up?8:-8)*i)}q${flag(s)}" fill="none" stroke="currentColor" stroke-width="2"/>`).join('')
              +Array.from({length:s.dots},(_,i)=>dot(x+13+6.5*i,s.step%2?y:y-GAP)).join('')+'</g>';
          }
          out+=ornaments(s.tail,b.number);
        }
      }
      // Ties join the symbols of one sound, on the side away from the stems; one that crosses to the next row is drawn in two halves.
      flat.forEach((s,i)=>{
        const way=s.up?1:-1,at=s.y+way*9,arc=(x1,x2)=>{const mid=num((x1+x2)/2),bend=way*(8+Math.min(8,(x2-x1)/16));reach(at+bend/2);return `<path class="staff-tie" d="M${num(x1)} ${num(at)}Q${mid} ${num(at+bend)} ${num(x2)} ${num(at)}Q${mid} ${num(at+bend-way*3.4)} ${num(x1)} ${num(at)}Z" fill="currentColor"${fade(s.bar)}/>`;};
        if(s.tieOut)out+=arc(s.x+3,flat[i+1]?flat[i+1].x-3:right+5);
        if(s.tieIn&&!i)out+=arc(s.x-26,s.x-3);
      });
      for(const list of triplets.values()){
        const notes=list.filter(s=>!s.rest),a=list[0],z=list.at(-1),up=!notes.length||notes[0].up,x1=a.rest?a.x-6:Math.min(a.x,a.stem),x2=z.rest?z.x+6:Math.max(z.x,z.stem),mid=(x1+x2)/2;
        const beamed=notes.length===list.length&&notes.every(s=>s.beam===notes[0].beam);
        const edge=up?above(notes):Math.max(48,...notes.map(s=>s.end),...notes.map(s=>s.y+6))+15;reach(edge-(up?12:0),edge+(up?0:3));
        out+=`<text class="staff-triplet" x="${num(mid)}" y="${num(edge)}" text-anchor="middle" font-size="14" font-style="italic" font-family="Georgia,serif"${fade(a.bar)}>3</text>`;
        if(!beamed){const y=edge-5,hook=up?5:-5;out+=`<g${fade(a.bar)}>${curve(`M${num(x1)} ${num(y+hook)}V${num(y)}H${num(mid-7)}M${num(mid+7)} ${num(y)}H${num(x2)}V${num(y+hook)}`,1.1)}</g>`;}
      }
      out+=flat.filter(s=>s.finger!==undefined).map(s=>`<text class="staff-finger" x="${num(s.x)}" y="${num(s.fingerY)}" text-anchor="middle"${fade(s.bar)}>${s.finger}</text>`).join('');
      // The strings stand in one line below the notes: a stroke under all that is played on one of them, and its name where it begins, in short where the next one is near.
      // `again` is the name at the start of each further bar, for screens that show only a part of the row (see style.css): there the beginning has moved out of sight, unless it is just before that bar.
      const strings=runs.filter(Boolean),played=low;
      if(strings.length){
        const y=low+8;reach(y+23);
        out+=strings.map((r,i)=>{const name=fingers.string(r.string),wide=[...name].reduce((sum,c)=>sum+(c>'\u2e80'?18:/[A-Z]/.test(c)?12:/[a-z]/.test(c)?8.7:6),4.5),end=strings[i+1]?.from??sheet.from+sheet.width-8,text=(x,again='')=>`<text${again} x="${num(x-8)}" y="${num(y+19)}">${wide<=end-x?name:r.string}</text>`;let last=r.from;
          const further=fingers.every?r.bars.filter(x=>x-last>=Math.max(wide+14,100)&&end-x>=20&&(last=x)):[];return `<g class="staff-string"${fade(r.bar)}><path d="M${num(r.from-8)} ${num(y)}H${num(r.to+8)}"/>${text(r.from)}${further.map(x=>text(x,' class="again"')).join('')}</g>`;}).join('');
      }
      // The marks stand in one line below everything else in the row, so they never touch beams, ties or a triplet's 3.
      if(before)two=Math.max(two,Math.max(BETWEEN,before.low-high+10)+played-before.high);before={high,low};
      const judged=marks?flat.filter(s=>!s.rest&&!s.tieIn&&marks[s.source]):[];
      if(judged.length){
        // An arrow in a second line: to the left for early, to the right for late.
        const y=low+15,start=high+4,off=judged.filter(s=>beats?.[s.source]),end=off.length?y+17:y;reach(end+8);
        out=judged.map(s=>`<rect class="staff-pick${s.source===selected?' is-selected':''}" data-pick="${s.source}" x="${num(s.x-12)}" y="${num(start)}" width="24" height="${num(end+11-start)}" rx="7"/>`).join('')+out
          +judged.map(s=>`<path class="staff-mark is-${marks[s.source]}" d="${MARK[marks[s.source]]}" transform="translate(${num(s.x)} ${num(y)})"/>`).join('')
          +off.map(s=>`<path class="staff-mark is-${beats[s.source]}" d="${MARK[beats[s.source]]}" transform="translate(${num(s.x)} ${num(end)})"/>`).join('');
      }
      if(bars){
        const ground=row.filter(within),edge=b=>b.x-9;
        if(ground.length)out=`<rect class="bar-ground" x="${num(edge(ground[0]))}" y="${num(high)}" width="${num(ground.reduce((sum,b)=>sum+b.width,0))}" height="${num(low+6-high)}" rx="10"/>`+out;
        const start=high-(marks?12:0),tall=b=>(marks?b.labelY+8:low+6)-start;
        out=`<g aria-hidden="true">${out}</g>`+row.map(b=>`<rect class="bar-pick" role="button" tabindex="${b.number===from?0:-1}" data-bar="${b.number}" aria-label="${bars.label(b.number)}" aria-pressed="${within(b)}" x="${num(edge(b))}" y="${num(start)}" width="${num(marks?Math.min(72,b.width):b.width)}" height="${num(tall(b))}" rx="10"/>`).join('');
      }
      top=index?top+Math.max(BETWEEN,below-high+10):Math.max(38,(bars?16:4)-high);below=low;
      shapes+=`<g transform="translate(0 ${num(top)})">${out}</g>`;
    });
    return `<svg class="score-svg" viewBox="${sheet.from} 0 ${sheet.width} ${num(top+Math.max(112,below+8))}" role="${bars?'group':'img'}" aria-label="${label}"${inRow&&two?` style="--two-rows:${Math.floor(sheet.width/two*100)/100}"`:''}>${shapes}</svg>`;
  }
  /* Where a box scrolls to keep the note being played in view, or null when it can stay. `box` holds its edges, visible width, scroll offsets and their
     limits; `note` and `row` are rectangles on screen; `from` is where a scroll still under way will end. The note stays in the left part of the box and
     its row near the top, so the player sees what comes next. */
  function follow(box,note,row,from={left:box.scrollLeft,top:box.scrollTop}){
    const within=(value,max)=>Math.round(Math.max(0,Math.min(max,value))),x=note.left-box.left+box.scrollLeft,seen=x-from.left;
    const left=seen<box.width*.05||seen+note.width>box.width*.62?within(x-box.width*.25,box.maxLeft):from.left;
    const down=row?row.top-box.top+box.scrollTop-from.top:0,top=down<0||down>20?within(from.top+down-6,box.maxTop):from.top;
    return Math.abs(left-from.left)<2&&Math.abs(top-from.top)<2?null:{left,top};
  }
  return {notate,layout,svg,follow};
});
