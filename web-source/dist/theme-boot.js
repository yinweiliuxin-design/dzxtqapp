/* Runs in <head>, before the first paint: without it the dark theme opens with a white screen until client.js has rendered.
   client.js owns the setting and keeps the attribute and the browser bar in step after that. */
(()=>{
  'use strict';
  let theme;
  try{theme=JSON.parse(localStorage.getItem('sv12-prefs')||'{}')?.theme;}catch{}
  if(theme!=='dark')return;
  document.documentElement.dataset.theme='dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content','#13171d');
})();
