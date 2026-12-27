/* Shared owner-referenced violin artwork and licensed-mesh technique renders.
 * svg({ id, variant: 'splash'|'learning'|'tutorial'|'mini', title, decorative, showBow, showLabels })
 * returns a complete SVG. IDs are namespaced per render, including repeated caller IDs.
 * The illustration does not load media, start sound, request permissions or install timers.
 */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVViolinArt=api;})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  let sequence=0;
  const E=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const BODY='M109 229C88 221 72 232 76 248L86 256 83 433 57 434C39 433 33 448 38 477 45 527 79 566 128 571 180 579 215 548 221 506 229 458 184 414 177 384 172 365 176 355 185 346 169 344 160 322 158 298 157 268 143 238 125 232Z M127 251C144 261 147 282 144 303 141 325 148 342 158 352 143 364 136 380 142 399L115 404 115 256Z M112 425C125 412 138 417 148 434 166 461 202 469 202 503 202 535 177 554 146 553 110 552 78 536 65 505 58 488 56 471 59 458L88 456C100 455 101 447 100 435L100 427Z';

  const ACOUSTIC_BODY='M113 225C98 220 88 227 84 241C59 233 41 249 43 277C44 302 68 317 76 330L67 344C91 349 94 369 83 387L69 397C49 404 32 427 35 459C39 517 77 568 122 572C168 568 207 518 211 459C214 427 197 404 177 397L163 387C151 369 155 349 179 344L170 330C178 317 202 302 203 277C205 249 187 233 162 241C158 227 148 220 133 225Z';
  const FRAME_BASE='visuals/technique-v35/';
  const instrument=value=>value==='acoustic'?'acoustic':'electric';
  function renderedFrame(name,attributes='',width=640,height=360){return '<image '+attributes+' href="'+FRAME_BASE+E(name)+'.webp" x="0" y="0" width="'+width+'" height="'+height+'" preserveAspectRatio="xMidYMid meet"/>';}
  function holdFrame(progress=1){const p=Math.max(0,Math.min(1,Number.isFinite(progress)?progress:1));return p<=.12?0:p<=.42?1:p<=.68?2:p<=.92?3:4;}
  function frameSequence(kind,names,still){return names.map((name,i)=>renderedFrame(name,'class="sv35-sequence-frame sv35-sequence-'+kind+(i===still?' sv35-sequence-still':'')+'" style="--sv35-phase:'+i+';--sv35-count:'+names.length+'"')).join('');}
  function renderedLesson(type,detail=false,options={}){
    const id='sv35-figure-'+(++sequence),accessible=options.decorative===false;
    // Keep a full instrument beside the close-up so the scroll, body and chinrest remain visible.
    const full=detail?'':(type==='acoustic'?'<g data-full-instrument="acoustic">'+acousticPhoto(8,10,110,295)+'</g>':'<svg data-full-instrument="electric" x="8" y="10" width="110" height="295" viewBox="0 0 480 640">'+svg({variant:'mini',instrumentType:'electric',showBow:false})+'</svg>');
    const frame=renderedFrame((detail?'bowcontact-':'stroke-')+type+'-2',detail?'data-v35-contact-frame=""':'data-v35-stroke-frame=""',detail?480:350,320);
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320" class="'+(detail?'sva-bow-detail':'sva-art sva-art-learning')+' sv35-model-figure" data-sv-violin="'+(type==='acoustic'?'acoustic-v29-3':'open-frame-v18')+'" data-instrument="'+type+'" data-reference="continuous-hand-mesh-v35" '+(accessible?'role="img" aria-labelledby="'+id+'"':'aria-hidden="true"')+' focusable="false">'+(accessible?'<title id="'+id+'">'+E(options.title||'Violin technique model')+'</title>':'')+full+(detail?frame:'<g transform="translate(130 0)">'+frame+'</g>')+'</svg>';
  }
  function updateLessonFrames(host,event,motion=.5,type='electric'){
    if(!host?.querySelectorAll)return;const at=Math.max(0,Math.min(1,Number(motion)||0)),phase=event?.bow==='up'?.5+at*.5:at*.5,index=Math.round(phase*8),selected=instrument(type);
    for(const [selector,prefix]of [['[data-v35-stroke-frame]','stroke-'],['[data-v35-contact-frame]','bowcontact-']])host.querySelectorAll(selector).forEach(image=>{const href=FRAME_BASE+prefix+selected+'-'+index+'.webp';if(image.getAttribute('href')!==href)image.setAttribute('href',href);});
  }
  function modelEquipment(kind,options={}){
    const type=instrument(options.instrumentType),position=options.position===3?3:1,finger=Math.max(1,Math.min(4,Math.round(Number(options.finger)||1)));let name;
    if(kind==='hold')name='hold-'+holdFrame(options.progress??1);else if(kind==='positions')name='left-'+type+'-'+position+'-'+finger;else if(kind==='stroke')name='stroke-'+type+'-'+Math.round(Math.max(0,Math.min(1,options.progress||0))*8);else if(kind==='bow')name='bow-full';else return null;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 280" class="sva-equipment-detail" data-equipment="'+kind+'" data-real-object="'+(kind==='hold'?'bow-hold':kind)+'" data-instrument="'+type+'" role="img" aria-label="'+E(options.label||kind)+'">'+renderedFrame(name,'',400,280)+'</svg>';
  }
  function bowShape(){return '<g data-real-object="bow"><path class="sva-bow-stick" style="fill:#77412d;stroke:#5b3025;stroke-width:.6" d="M68-18C168-12 274-2 410-17L410-14C274 1 168-8 68-14Z"/><path d="M80-16Q234-1 405-15" fill="none" stroke="#bc8556" stroke-width=".65"/><path class="sva-bow-tip" style="fill:#78422d;stroke:#4e3026;stroke-width:.7" d="M405-17Q418-20 421-4L422 1 410 1Q412-10 405-14Z"/><path d="M410 1h12v2h-12Z" fill="#e5ddc5"/><path class="sva-bow-hair" style="stroke:#e7dabb;stroke-width:2.3" d="M101 1H417"/>'+[0,1,2].map(i=>'<path d="M102 '+(i*.7)+'H417" stroke="#f5efd9" stroke-width=".2"/>').join('')+'<path class="sva-bow-frog" style="fill:#252724;stroke:#111b18;stroke-width:.7" d="M73-14 99-12Q95-6 104-5V2H76Q80-7 73-14Z"/><path d="M99-5h6v7h-6Z" fill="#b9c4c5"/><path d="M78 1h19" stroke="#c8c7b5" stroke-width="1.3"/><circle cx="86" cy="-6" r="2.4" fill="#d9d5c7" stroke="#7c827b" stroke-width=".6"/><path d="M101-13 116-12" stroke="#30332e" stroke-width="5.1"/><path d="M116-12 137-10" stroke="#bbc1bf" stroke-width="4.3"/>'+Array.from({length:12},(_,i)=>'<path d="M'+(117+i*1.7)+' '+(-14+i*.16)+'v4" stroke="#6c7470" stroke-width=".4"/>').join('')+'<path class="sva-bow-screw" style="stroke:#626d6a;stroke-width:2" d="M61-15H73"/><rect x="56" y="-18" width="8" height="6" rx="1.1" fill="#b9c3c4" stroke="#5a6562" stroke-width=".6"/></g>';}
  function bowHand(){return '';}
  function bowGroup(className,y,hand=true){return '<g class="'+className+'" data-bow-axis="horizontal"><g transform="translate(0 '+y+')">'+(hand?bowHand('back'):'')+bowShape()+(hand?bowHand():'')+'</g></g>';}
  function shoulderRest(){return '<g data-real-object="shoulder-rest"><ellipse cx="110" cy="88" rx="99" ry="5" fill="#c7c7be" opacity=".3"/><path d="M17 57C43 26 125 32 194 48Q211 52 205 65C132 48 57 48 29 76Q14 77 17 57Z" fill="#343a37" stroke="#202a27" stroke-width="1.4"/><path d="M18 64C53 33 133 44 205 59L205 67C135 52 64 47 30 80Q17 81 18 64Z" fill="#575d55"/><path d="M24 67C65 40 126 47 199 62" fill="none" stroke="#929688" stroke-width="1.8" opacity=".5"/>'+[32,189].map((x,i)=>'<g data-shoulder-foot="'+i+'"><path d="M'+x+' 57V29" stroke="#b4bcbc" stroke-width="5"/>'+[0,1,2,3].map(n=>'<path d="M'+(x-3)+' '+(35+n*4)+'h6" stroke="#68766f" stroke-width="1"/>').join('')+'<path d="M'+(x-10)+' 25q10 5 21 0m-21 0-4-10 7-3m18 13 3-10-7-3" fill="none" stroke="#353f3a" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/><ellipse cx="'+x+'" cy="57" rx="8" ry="3" fill="#1f2b25"/></g>').join('')+'</g>';}
  function rosin(){const id='sva-rosin-'+(++sequence);return '<g data-real-object="rosin"><defs><linearGradient id="'+id+'" x1="0" y1="0" x2=".8" y2="1"><stop stop-color="#e7bb60"/><stop offset=".46" stop-color="#ce8b28"/><stop offset="1" stop-color="#985516"/></linearGradient></defs><ellipse cx="99" cy="83" rx="92" ry="6" fill="#c2baaa" opacity=".25"/><g transform="translate(105 16) rotate(12)"><path d="M0 4 59 0 73 12 11 19Z" fill="#c8a272" stroke="#9c754b"/><path d="m11 19 62-7v7L11 27Z" fill="#aa7e4d"/></g><path d="M18 30 94 20 126 43 48 56Z" fill="#cca574" stroke="#9e7345"/><path d="M18 30 48 56v22L18 49Z" fill="#a77645"/><path d="M48 56 126 43v22L48 78Z" fill="#b88650"/><path d="M31 29 89 22 110 40 50 49Z" fill="url(#'+id+')" stroke="#b57822"/><path d="M31 29 50 49v17L31 48Z" fill="#ab661c"/><path d="M50 49 110 40v17L50 66Z" fill="#b77922"/><path d="m36 30 51-6 16 13-54 8Z" fill="#f4d68b" opacity=".25"/><path d="M24 30 45 49v25l-7-3V53L20 38Z" fill="#ddbb88"/><path d="M107 24 126 41v25l-9-3V45L96 27Z" fill="#d3ad75"/><path d="m48 29 42-5m-35 11 44-5m-36 11 42-6" fill="none" stroke="#f9da8a" stroke-width=".6" opacity=".5"/></g>';}
  function equipmentDetail(kind,options={}){const hand=kind==='hold',content=kind==='shoulder'?'<g transform="translate(20 25) scale(1.65)">'+shoulderRest()+'</g>':kind==='rosin'?'<g transform="translate(30 30) scale(1.8)">'+rosin()+'</g>':hand?'<g transform="translate(-115 -25) scale(3.3)">'+bowGroup('sva-grip-detail',84)+'</g>':'<g transform="translate(-32 40)">'+bowGroup('sva-equipment-bow',100,false)+'</g>';return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 280" class="sva-equipment-detail" data-equipment="'+E(kind)+'" role="img" aria-label="'+E(options.label||kind)+'"><rect width="400" height="280" rx="20" fill="var(--am-surface,#f4f7fb)"/>'+content+'</svg>';}
  function pose(event,progress=.5,instrumentType='electric'){const names=['G','D','A','E'],index=names.indexOf(event?.string),i=Math.max(0,index),open=[55,62,69,76][i],delta=Number.isFinite(event?.midi)?Math.max(0,Math.min(24,event.midi-open)):0,fraction=1-Math.pow(2,-delta/12),at=Math.max(0,Math.min(1,Number(progress)||0)),acoustic=instrumentType==='acoustic';return {bowX:(event?.bow==='up'?at:1-at)*90-45,bowY:0,stringIndex:index,fingerX:acoustic?113+i*7+(-6+i*3.5)*fraction:110+i*7+(-6+i*3)*fraction,fingerY:acoustic?110+303*fraction:72+335*fraction,pressed:!!event&&event.finger>0};}
  function bowDetail(options={}){return renderedLesson(instrument(options.instrumentType),true);}
  function teaching(options={}){
    const type=options.instrumentType==='acoustic'?'acoustic':'electric',step=['prepare','hold','tune','open','fingers','melody'].includes(options.step)?options.step:'prepare';
    const lang=['zh','en','ja','de'].includes(options.lang)?options.lang:'zh',index=['zh','en','ja','de'].indexOf(lang);
    const words={prepare:['琴、琴弓、肩托、松香','Violin, bow, shoulder rest, rosin','楽器・弓・肩当て・松脂','Violine, Bogen, Schulterstütze, Kolophonium'],hold:['肩颈放松 · 左手轻扶 · 右手持弓','Relax shoulders · support gently · bow in right hand','肩の力を抜く・左手は軽く・右手で弓を持つ','Schultern locker · links leicht stützen · rechts streichen'],tune:['由低到高：G — D — A — E','Low to high: G — D — A — E','低い方から：G — D — A — E','Tief nach hoch: G — D — A — E'],open:['空弦不按指 · 弓与琴桥平行','Open string · bow parallel to the bridge','開放弦・弓は駒と平行','Leere Saite · Bogen parallel zum Steg'],fingers:['0 空弦 → 1 食指 → 2 中指 → 3 无名指','0 open → 1 index → 2 middle → 3 ring','0 開放弦 → 1 人差し指 → 2 中指 → 3 薬指','0 leer → 1 Zeige- → 2 Mittel- → 3 Ringfinger'],melody:['看当前弦、指号和弓向，再进入有声练习','Read string, finger and bow before the audio lesson','弦・指・弓を確認してから音声練習へ','Saite, Finger und Bogen lesen, dann mit Ton üben']};
    if(['hold','open','fingers','melody'].includes(step)){
      const names=step==='hold'?[0,1,2,3,4].map(i=>'hold-'+i):step==='fingers'?[1,2,3,4].map(i=>'left-'+type+'-1-'+i):[0,1,2,3,4,5,6,7,8].map(i=>'stroke-'+type+'-'+i),kind=step==='hold'?'hold':step==='fingers'?'fingers':'stroke';
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" class="sva-teaching st-'+step+' sv35-teaching" data-instrument="'+type+'" data-reference="continuous-hand-mesh-v35" aria-hidden="true" focusable="false">'+frameSequence(kind,names,step==='hold'?4:step==='fingers'?0:2)+'<text class="st-caption" x="320" y="382" text-anchor="middle">'+E(words[step][index])+'</text></svg>';
    }
    let image=svg({id:'teach-'+step,variant:'learning',instrumentType:type,showBow:['open','melody'].includes(step),showLabels:['tune','open','fingers'].includes(step)}).replace('class="sva-art','x="30" y="15" width="520" height="345" class="sva-art');
    let overlays='';
    if(step==='prepare'){
      const labels=[['琴弓','肩托','松香'],['Bow','Shoulder rest','Rosin'],['弓','肩当て','松脂'],['Bogen','Schulterstütze','Kolophonium']][index];
      image=image.replace('width="520"','width="360"');
      overlays='<g class="st-preparation st-real-accessories">'+[30,143,256].map((y,i)=>'<rect x="370" y="'+(y-12)+'" width="247" height="104" rx="17" fill="var(--paper,#fff)" stroke="var(--line,#e2e8f0)"/><text x="386" y="'+(y+12)+'" fill="var(--ink,#1e2733)" font-size="18">'+E(labels[i])+'</text>').join('')+'<g transform="translate(357 43) scale(.58)">'+bowGroup('st-ready-bow',53,false)+'</g><g transform="translate(413 161) scale(.76)">'+shoulderRest()+'</g><g transform="translate(440 270) scale(.8)">'+rosin()+'</g></g>';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" class="sva-teaching st-'+step+'" data-instrument="'+type+'" aria-hidden="true" focusable="false">'+image+overlays+'<text class="st-caption" x="320" y="382" text-anchor="middle">'+E(words[step][index])+'</text></svg>';
  }


  // The photograph is framed in the same local coordinates used by the player.
  // Nut 110, bridge 413: fingers shorten the nut-to-bridge sounding length.
  // The crop removes transparent canvas padding without resampling the bitmap.
  const ACOUSTIC_ASSET='visuals/acoustic-brown-front-v29-3.webp';
  const ACOUSTIC_CROP='238 16 539 1500';
  function acousticPhoto(x,y,width,height){return '<svg class="sva-acoustic-photo" x="'+x+'" y="'+y+'" width="'+width+'" height="'+height+'" viewBox="'+ACOUSTIC_CROP+'" preserveAspectRatio="xMidYMid meet" overflow="hidden"><image href="'+ACOUSTIC_ASSET+'" width="1024" height="1536" preserveAspectRatio="none"/></svg>';}
  function acousticSvg(options={}){
    const variant=['splash','learning','tutorial','mini'].includes(options.variant)?options.variant:'splash',landscape=variant==='learning'||variant==='tutorial';
    const id='sva-acoustic-'+(++sequence),decorative=options.decorative!==false;
    const bow=options.showBow??(variant==='learning'),labels=options.showLabels??(variant==='learning');
    const transform=landscape?'translate(166 5) scale(.49)':'translate(116 14) rotate(-8 120 300)';
    const wires=['G','D','A','E'].map((name,i)=>'<g class="sva-string" data-string="'+name+'" style="--sva-string:'+i+'"><path class="sva-string-wire" d="M'+(113+i*7)+' 110 '+(107+i*10.5)+' 413 '+(108+i*9.7)+' 477"/></g>').join('');
    const guides=labels?'<g class="sva-labels">'+['G','D','A','E'].map((name,i)=>'<g class="sva-string-label" style="--sva-string:'+i+'"><circle cx="'+(134+i*71)+'" cy="293" r="16"/><text x="'+(134+i*71)+'" y="298">'+name+'</text></g>').join('')+'</g>':'';
    const hand='';
    const bowMarkup=bow?'<g'+(landscape?'':' transform="translate(0 228)"')+'>'+bowGroup('sva-bow',195)+'</g>':'';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+(landscape?'0 0 480 320':'0 0 480 640')+'" class="sva-art sva-art-'+variant+' sva-acoustic-reference" data-sv-violin="acoustic-v29-3" data-instrument="acoustic" data-reference="owner-brown-violin-20261103" focusable="false"'+(decorative?' aria-hidden="true"':' role="img" aria-labelledby="'+id+'-title"')+'>'+(!decorative?'<title id="'+id+'-title">'+E(options.title||'Brown acoustic violin')+'</title>':'')+
      '<g class="sva-instrument" transform="'+transform+'"><ellipse class="sva-ground" cx="127" cy="580" rx="77" ry="7"/>'+hand+acousticPhoto(23,15,200,558)+wires+
      '<g data-sva-finger-marker="" class="sva-finger-marker" visibility="hidden"><circle r="11"/><text text-anchor="middle" y="5">1</text></g></g>'+bowMarkup+guides+'</svg>';
  }

  function svg(options={}){
    if(options.variant==='learning'&&options.showBow!==false)return renderedLesson(instrument(options.instrumentType),false,options);
    if(options.instrumentType==='acoustic')return acousticSvg(options);
    const variant=['splash','learning','tutorial','mini'].includes(options.variant)?options.variant:'splash';
    const acoustic=options.instrumentType==='acoustic';
    const landscape=variant==='learning'||variant==='tutorial';
    const requested=String(options.id||'electric-violin').replace(/[^A-Za-z0-9_-]/g,'-').slice(0,48)||'electric-violin';
    const id='sva-'+requested+'-'+(++sequence),title=options.title||(acoustic?'Acoustic violin':'White open-frame electric violin');
    const decorative=options.decorative!==false,bow=options.showBow??(variant==='learning'),labels=options.showLabels??(variant==='learning');
    const viewBox=landscape?'0 0 480 320':'0 0 480 640';
    const transform=landscape?'translate(166 5) scale(.49)':'translate(116 14) rotate(-8 120 300)';
    const strings=[0,1,2,3].map((index)=>{
      const x=110+index*7;
      return '<g class="sva-string" style="--sva-string:'+index+'"><path class="sva-string-wire" d="M'+x+' 72 '+(104+index*10)+' 407 '+(112+index*7)+' 473"/><path class="sva-string-wrap" d="M'+(104+index*10)+' 438 '+(112+index*7)+' 473" stroke="'+['#bcb793','#547da5','#6d76a0','#a55a69'][index]+'"/></g>';
    }).join('');
    const guides=labels?'<g class="sva-labels">'+['G','D','A','E'].map((name,i)=>'<g class="sva-string-label" style="--sva-string:'+i+'"><circle cx="'+(134+i*71)+'" cy="293" r="16"/><text x="'+(134+i*71)+'" y="298">'+name+'</text></g>').join('')+'</g>':'';
    const body=acoustic?ACOUSTIC_BODY:BODY;
    const bowMarkup=bow?'<g'+(landscape?'':' transform="translate(0 228)"')+'>'+bowGroup('sva-bow',195)+'</g>':'';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+viewBox+'" class="sva-art sva-art-'+variant+'" data-sv-violin="'+(acoustic?'acoustic-v28':'open-frame-v18')+'" data-instrument="'+(acoustic?'acoustic':'electric')+'" focusable="false"'+(decorative?' aria-hidden="true"':' role="img" aria-labelledby="'+id+'-title"')+'>'+(!decorative?'<title id="'+id+'-title">'+E(title)+'</title>':'')+
      '<defs><radialGradient id="'+id+'-maple" cx=".42" cy=".4" r=".65"><stop stop-color="#e5ad5d"/><stop offset=".56" stop-color="#be793b"/><stop offset=".88" stop-color="#9b5229"/><stop offset="1" stop-color="#754128"/></radialGradient><linearGradient id="'+id+'-ceramic" x1="0" y1="0" x2="1" y2=".4"><stop stop-color="#d4ddda"/><stop offset=".24" stop-color="#fbfdf9"/><stop offset=".54" stop-color="#fffef7"/><stop offset=".82" stop-color="#e5ece6"/><stop offset="1" stop-color="#c3d0c9"/></linearGradient><linearGradient id="'+id+'-edge" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#aabbb3"/><stop offset=".48" stop-color="#edf2e9"/><stop offset="1" stop-color="#a4b6ac"/></linearGradient><linearGradient id="'+id+'-ebony" x1="0" y1="0" x2="1" y2=".2"><stop stop-color="#111f22"/><stop offset=".5" stop-color="#26373a"/><stop offset=".7" stop-color="#101a1c"/><stop offset="1" stop-color="#071012"/></linearGradient><linearGradient id="'+id+'-wood" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ead9b7"/><stop offset=".5" stop-color="#cbb88e"/><stop offset="1" stop-color="#b49c71"/></linearGradient><radialGradient id="'+id+'-halo"><stop stop-color="#e2eadd" stop-opacity=".85"/><stop offset="1" stop-color="#e2eadd" stop-opacity="0"/></radialGradient></defs>'+
      '<g class="sva-atmosphere" aria-hidden="true">'+(landscape?'<ellipse cx="242" cy="158" rx="167" ry="126" fill="url(#'+id+'-halo)"/><ellipse class="sva-orbit" cx="241" cy="160" rx="153" ry="102" transform="rotate(-18 241 160)"/>':'<ellipse cx="239" cy="359" rx="228" ry="254" fill="url(#'+id+'-halo)"/><ellipse class="sva-orbit" cx="242" cy="337" rx="164" ry="233" transform="rotate(20 242 337)"/><ellipse class="sva-orbit sva-orbit-second" cx="242" cy="337" rx="201" ry="195" transform="rotate(-24 242 337)"/>')+'</g>'+
      '<g class="sva-instrument" transform="'+transform+'"><ellipse class="sva-ground" cx="132" cy="585" rx="88" ry="9"/>'+
      '<path class="sva-body-depth" d="'+body+'" transform="translate(1 5)" fill="url(#'+id+'-edge)" fill-rule="evenodd"/>'+
      '<path class="sva-body" d="'+body+'" style="fill:url(#'+id+(acoustic?'-maple':'-ceramic')+')" fill="url(#'+id+'-ceramic)" fill-rule="evenodd" stroke="#b9c7bd" stroke-width="1.4"/>'+
      (acoustic?'<path class="sva-purfling" d="'+ACOUSTIC_BODY+'" transform="translate(4 8) scale(.965 .978)"/><path class="sva-f-hole" d="M89 343c-17-4-22 14-12 20 8 5 4 20-2 33-7 15-12 27-4 36 8 9 21 1 15-6-7-7-13 1-9 5M157 343c17-4 22 14 12 20-8 5-4 20 2 33 7 15 12 27 4 36-8 9-21 1-15-6 7-7 13 1 9 5"/><path class="sva-f-notch" d="M72 393h12m80 0h12"/>':'')+
      '<path class="sva-body-highlight" d="M109 241 100 434C99 454 86 452 58 450M186 441C214 468 218 495 207 520M80 535C114 564 157 569 185 548"/>'+
      '<path class="sva-neck" d="m106 70 26-1 4 263-37 3Z" fill="url(#'+id+'-ceramic)" stroke="#b9c7bd" stroke-width="1"/>'+
      '<g class="sva-pegs" fill="url(#'+id+'-ebony)"><path d="M108 79H84v-9h24ZM108 110H79v-9h29ZM131 64h29v10h-29ZM132 96h30v10h-30Z"/><path d="M83 65c-17-7-28 3-23 18 3 11 16 8 24 1ZM79 96c-18-7-28 3-22 19 4 10 15 6 23-1ZM160 60c17-5 25 4 21 18-3 10-14 8-22 2ZM162 91c17-5 25 4 21 18-3 10-14 8-22 2Z"/></g>'+
      '<path class="sva-scroll" d="M106 70 102 52C89 53 88 39 94 35 88 26 98 15 108 20 114 10 129 13 131 25 141 31 136 44 129 47L130 68Z" fill="url(#'+id+'-ceramic)" stroke="#bcc9c0" stroke-width="1.5"/><path class="sva-scroll-line" d="M107 54c16-2 20-14 11-23-8-8-14 3-8 6m2-16c-5 6-3 12 2 14"/>'+
      '<path class="sva-fingerboard" d="m106 84 25-1 13 270-52 3Z" fill="url(#'+id+'-ebony)"/><path class="sva-fingerboard-glint" d="m108 90-11 258"/>'+
      '<path class="sva-bridge-shadow" d="M92 410h54v8H91Z"/><path class="sva-bridge" d="M94 406c1-10 5-15 9-16 3 3 8 0 12-1 4-1 9-2 12-2 7 0 13 7 15 17l-5 2-2-5-6 1-1 7h-9l-2-6-9 1-1 7-7 1Z" fill="url(#'+id+'-wood)" stroke="#a89469" stroke-width="1.2"/>'+
      '<path class="sva-tailpiece" d="M102 443 140 440C144 453 139 478 133 493L126 554 114 555 112 494C105 477 99 455 102 443Z" fill="url(#'+id+'-ebony)" stroke="#26383a" stroke-width="1.1"/><path class="sva-tailpiece-glint" d="M108 451c-2 14 5 25 10 31l5 63"/>'+
      strings+
      '<g data-sva-finger-marker="" class="sva-finger-marker" visibility="hidden"><circle r="12"/><text text-anchor="middle" y="5">1</text></g>'+

      '<g class="sva-fine-tuners" fill="#a6aaa0" stroke="#34433f" stroke-width="1">'+[0,1,2,3].map(i=>'<circle cx="'+(109+i*8)+'" cy="468" r="3.2"/><path d="M'+(109+i*8)+' 464v8"/>').join('')+'</g>'+
      '<path class="sva-chinrest" d="M56 505C69 492 101 493 117 503L155 537C171 536 187 533 190 544 195 559 164 570 138 571 101 572 66 559 52 541 45 531 46 516 56 505Z" fill="url(#'+id+'-ebony)"/><path class="sva-chinrest-glint" d="M60 514c17-14 38-11 54-5M63 548c28 18 67 24 99 11"/>'+
      '<circle class="sva-signature" cx="96" cy="424" r="3.2"/><path class="sva-signature-line" d="M96 419v10m-5-5h10"/></g>'+bowMarkup+guides+'</svg>';
  }
  return Object.freeze({VERSION:'20261105-v35-anatomical',svg,pose,bowDetail,teaching,equipmentDetail:(kind,options={})=>modelEquipment(kind,options)||equipmentDetail(kind,options),updateLessonFrames,bowMarkup:(options={})=>bowGroup(options.className||'sva-reference-bow',Number(options.y)||0,false)});
});
