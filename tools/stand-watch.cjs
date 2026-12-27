// For the browser checks of the music stand (谱架模式). Both run inside the page:
// p.evaluate(where) tells what fills the screen, what can still be reached beside it and how big the notes are;
// p.evaluate(follow) starts to watch whether the note that is played is always in sight, and the staff of the next row with it; p.evaluate(()=>window.__follow()) ends it and gives {seen, hidden, cut, turns}.
'use strict';
exports.where=()=>{
  const q=s=>document.querySelector(s),panel=q('.score-panel'),reach=e=>!e.closest('.score-panel,[inert]')&&e.getClientRects().length&&getComputedStyle(e).visibility==='visible',text=s=>q(s)?.innerText.replace(/\s+/g,' ').trim()||'';
  return {stand:document.documentElement.hasAttribute('data-stand'),full:Boolean(document.fullscreenElement),covers:[[2,2],[innerWidth-3,2],[2,innerHeight-3],[innerWidth-3,innerHeight-3]].every(([x,y])=>panel.contains(document.elementFromPoint(x,y))),
    beside:[...document.querySelectorAll('a[href],button,select,input')].filter(reach).length,scale:+q('.score-svg').getScreenCTM().a.toFixed(3),y:Math.round(scrollY),focus:document.activeElement?.dataset.action||'',
    passage:text('.stand-where'),says:text('.stand-says'),actions:[...document.querySelectorAll('.stand-actions [data-action]')].map(b=>b.dataset.action).join(' ')};
};
exports.follow=()=>{
  let seen=0,hidden=0,cut=0,turns=0,top=null,since=0;const id=setInterval(()=>{
    const played=document.querySelector('.staff-note.current'),note=played?.getBoundingClientRect(),staff=document.querySelector('.score-scroll'),box=staff?.getBoundingClientRect(),next=played?.closest('g[transform]').nextElementSibling?.querySelectorAll('.staff-line');if(!note)return;
    if(top!==null&&Math.abs(staff.scrollTop-top)>20){turns++;since=performance.now();}top=staff.scrollTop;seen++;
    // The staff glides to the next row; it may take a moment.
    if(performance.now()-since<=400)return;if(note.top<box.top-1||note.bottom>box.bottom+1)hidden++;if(next?.length&&[...next].at(-1).getBoundingClientRect().bottom>box.bottom)cut++;
  },50);
  window.__follow=()=>{clearInterval(id);return {seen,hidden,cut,turns};};
};
