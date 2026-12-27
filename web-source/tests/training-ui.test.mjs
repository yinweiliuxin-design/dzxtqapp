import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8'),words=html=>html.replace(/<option\b[^>]*>[^<]*<\/option>/g,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim(),flush=()=>new Promise(r=>setImmediate(r));
const env={};env.globalThis=env;vm.createContext(env);for(const name of ['score-model.js','fingering.js','learning-b.js','learning-b-ui.js'])vm.runInContext(read('dist/'+name),env);
const B=env.SVLearningB,NOTES={C:60,D:62,E:64,F:65,G:67,A:69,B:71};

/* The page with the parts it draws again. A tap needs a button that is really there and not switched off. */
function harness({lang='zh',saved,page='training',a4=440,mode='full',fetch=()=>{network++;throw Error('No network');},online=true}={}){
  const rows=new Map(),listeners={},played=[],opened=[],notices=[];if(saved)rows.set(B.KEY,saved);let markup='',focus='',clock=1000,network=0,renders=0,stops=0;
  const environment=Object.assign(Object.create(env),{localStorage:{getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v)},performance:{now:()=>clock},navigator:{onLine:online},fetch:(...args)=>{network++;return fetch(...args);},document:{createElement:()=>({set innerHTML(v){this.firstElementChild={markup:v};}})}});
  const part=name=>{const from=markup.indexOf('<section class="panel '+name.slice(1)),until=markup.indexOf('</section>',from)+10;return from<0?null:{replaceWith(v){markup=markup.slice(0,from)+v.markup+markup.slice(until);}};};
  const host={addEventListener:(k,fn)=>listeners[k]=fn,removeEventListener:k=>delete listeners[k],contains:()=>true,querySelector:s=>s==='.lb-game'||s==='.lb-board'?part(s):{focus(){focus=s;}}};
  const ui=env.SVLearningBUI.create({environment,getContext:()=>({lang,mode,a4}),render(){renders++;},stop(){stops++;},play:async list=>{played.push(JSON.parse(JSON.stringify(list)));},openLesson:async(...args)=>{opened.push(args);},notify:t=>notices.push(t)});
  markup=ui.render(page);ui.mount(host,page);
  const h={ui,rows,played,opened,notices,listeners,host,html:()=>markup,text:()=>words(markup),focus:()=>focus,network:()=>network,renders:()=>renders,stops:()=>stops,wait(ms){clock+=ms;},
    async tap(action,data={}){const attrs=Object.entries(data).map(([k,v])=>`data-${k}="${v}"`),button=[...markup.matchAll(/<button\b[^>]*>/g)].map(m=>m[0]).find(b=>b.includes(`data-lb="${action}"`)&&attrs.every(a=>b.includes(a)));assert.ok(button,'no button '+action+' '+attrs);assert.doesNotMatch(button,/ disabled/,'switched off');const el={dataset:{lb:action,...data},disabled:false};el.closest=()=>el;await listeners.click({target:el});await flush();},
    change(data,value,extra={}){listeners.change({target:{dataset:data,value,hasAttribute:n=>'data-'+Object.keys(data)[0].replace(/[A-Z]/g,c=>'-'+c.toLowerCase())===n,...extra}});}};
  return h;
}

test('the page has the four exercises, all notes of first position and what the lessons heard, and stays silent',()=>{
  const h=harness();assert.match(h.text(),/^小训练 每次几分钟，练读谱、听音、拍子和记忆。不用登录。 读谱 听高低 拍节奏 记旋律 谱上是哪个音？/);assert.match(h.text(),/还没有记录。先跟一节课/);assert.equal([...h.html().matchAll(/data-lb="touch"/g)].length,32);
  assert.deepEqual([h.played.length,h.network(),h.rows.size],[0,0,0],'nothing sounds, loads or is saved before a tap');
  const shape=html=>[...html.matchAll(/data-(lb|go|lb-[a-z]+)="?([\w-]*)/g)].map(m=>m[1]+m[2]).join();
  for(const lang of ['en','ja','de']){const other=harness({lang});assert.equal(shape(other.html()),shape(h.html()),lang);if(lang!=='ja')assert.doesNotMatch(other.html(),/[\u3400-\u9fff]/,lang);assert.doesNotMatch(other.html(),/undefined|NaN/,lang);}
});
test('reading: one note on the staff, the answer says its name and where it is played, and the count goes on',async()=>{
  const h=harness();await h.tap('question');assert.match(h.html(),/class="lb-note-score"/);assert.equal(h.played.length,0,'reading needs no sound');
  const spots={C:'G 弦 3 指',D:'D 弦空弦',E:'D 弦 1 指',F:'D 弦 2 指',G:'D 弦 3 指',A:'A 弦空弦',B:'A 弦 1 指'},seen=new Set();let right=0;
  for(let i=0;i<40;i++){const given=i%2?'69':'60';await h.tap('answer',{answer:given});const letter=/这是 ([A-G])4，(.+?)。/.exec(h.text());assert.ok(letter,h.text());assert.equal(letter[2],spots[letter[1]]);seen.add(letter[1]);
    const ok=NOTES[letter[1]]===Number(given);right+=ok;assert.match(h.text(),ok?/对了。 这是/:/这次不对，这是/);assert.equal(/ data-given/.test(h.html()),!ok);assert.match(h.html(),new RegExp(`data-answer="${NOTES[letter[1]]}" disabled data-right`));assert.equal(h.focus(),'[data-lb="question"]');await h.tap('question');}
  assert.ok(seen.size>4);assert.equal(h.ui.store.state().games.length,40);assert.equal(h.ui.store.state().games.filter(g=>g.correct).length,right);assert.match(h.text(),/最近 20 题答对 \d+ 题/);
});
test('hearing: two notes a whole step apart, heard again on request, judged once',async()=>{
  const h=harness({a4:442});await h.tap('game',{kind:'hearing'});await h.tap('question');assert.equal(h.played.length,1);const [a,b]=h.played[0],up=b.freq>a.freq;assert.ok(Math.abs(Math.abs(12*Math.log2(b.freq/a.freq))-2)<1e-6);
  await h.tap('replay');assert.deepEqual(h.played[1],h.played[0]);await h.tap('answer',{answer:up?'higher':'lower'});assert.match(h.text(),new RegExp(`对了。 [A-G♭♯]+ 到 [A-G♭♯]+，${up?'高':'低'}了一个全音。`));await assert.rejects(h.tap('answer',{answer:'higher'}),/switched off/);
  assert.ok([a.freq,b.freq].every(f=>Math.abs((12*Math.log2(f/442)+1200)%1)<1e-6||Math.abs((12*Math.log2(f/442)+1200)%1-1)<1e-6),'at the user’s own A');
});
test('rhythm: four taps, steady and at the heard speed',async()=>{
  const h=harness();for(const [factor,shift,says] of [[1,0,/四下都很稳/],[.7,0,/点快了一点/],[1.4,0,/点慢了一点/],[1,.3,/间隔不一样长/]]){
    await h.tap('game',{kind:'rhythm'});await h.tap('question');const beat=(h.played.at(-1)[1].start-h.played.at(-1)[0].start)*1000;for(let i=0;i<4;i++){await h.tap('tap');h.wait(beat*(factor+(i===1?shift:0)));}
    assert.match(h.text(),says);assert.match(h.text(),/点了 4 \/ 4 下/);}
  assert.deepEqual(Array.from(h.ui.store.state().games,g=>g.correct),[0,0,0,1]);
});
test('memory: every note that is played can be tapped, in the order it was heard',async()=>{
  const midi=f=>Math.round(69+12*Math.log2(f/440)),h=harness();await h.tap('game',{kind:'memory'});
  for(let i=0;i<30;i++){await h.tap('question');const heard=h.played.at(-1).map(n=>midi(n.freq)),given=i%3?heard:[...heard].reverse();assert.equal(heard.length,3);for(const n of given)await h.tap('memory',{answer:n});assert.match(h.text(),given.join()===heard.join()?/对了。 顺序是/:/这次不对，顺序是/);}
  for(let i=0;i<200;i++){const q=B.question('memory',i);assert.ok(q.sequence.every(n=>q.options.includes(n)));}
});
test('fingerboard: a place sounds at the user’s A, with its name, finger and do-re-mi',async()=>{
  const h=harness({a4:442});await h.tap('touch',{string:'A',semi:0});assert.equal(h.played[0][0].freq,442);assert.match(h.text(),/A4 La · A 弦空弦/);await h.tap('touch',{string:'D',semi:4});assert.match(h.text(),/F♯4 Fi · D 弦 2 指/);
  h.change({lbTonic:''},'2');assert.match(h.text(),/F♯4 Mi · D 弦 2 指/,'in D the third note is Mi');assert.equal(h.focus(),'[data-lb-tonic]');await h.tap('touch',{string:'E',semi:7});assert.match(h.text(),/B5 La · E 弦 4 指/);
});
test('review: the notes that were most often off, and the way back to exactly that note',async()=>{
  const note=(id,index,midi,start,valid,meanCents)=>({id,index,midi,start,end:start+2,total:10,valid,sum:meanCents===null?0:meanCents*valid,meanCents}),saved=JSON.stringify({schema:1,minutes:10,tasks:{},games:[],sessions:[{id:'single-open',title:{zh:'空弦',en:'Open strings'},at:'2026-12-20T10:00:00.000Z',seconds:95,total:40,valid:30,notes:[note('a',0,55,0,9,8),note('b',1,62,2,9,-34),note('c',2,69,4,9,41),note('d',3,76,6,1,300),note('e',4,55,8,9,22)]}]});
  const h=harness({saved});assert.match(h.text(),/空弦 12月20日 · 听清了 75% · 练了 2 分钟 A4 · 常偏高 再练这个音 D4 · 常偏低 再练这个音 G3 · 常偏高 再练这个音/);assert.doesNotMatch(h.text(),/E5 · /,'heard once is not often');
  await h.tap('retry',{id:'single-open',at:4});assert.deepEqual(h.opened,[['single-open',4]]);assert.equal(h.stops(),1);
  const empty=harness();await empty.tap('open-course',{id:'single-open'});assert.deepEqual(empty.opened,[['single-open',0]]);
  const evil=harness({saved:saved.replace('"空弦"','"<img src=x onerror=alert(1)>"')});assert.doesNotMatch(evil.html(),/<img/);assert.match(harness({saved:'{"schema":9}'}).text(),/以前的学习记录读不出来，原数据没有动/);
});
test('library: labels that would not separate any song are left out, and the choices stay open while choosing',async()=>{
  const song=(id,melody,extra={})=>({id,melody,category:'classic',practice:{kind:'excerpt'},...extra}),songs=[song('S1','A4:1 E5:1'),song('S2','A4:1 E6:1'),song('S3','D4:1',{category:'beginner'})];
  const plain=harness({page:'library',mode:'offline'}),html=plain.ui.libraryFilter(songs);assert.doesNotMatch(html,/data-lb-filter="key"/,'no key is given yet');assert.match(html,/data-lb-filter="position"/);assert.match(html,/data-lb-filter="difficulty"/);assert.doesNotMatch(html,/ open/);assert.equal(plain.network(),0);
  assert.match(plain.ui.badges(songs[0]),/第一把位/);assert.equal(plain.ui.badges(songs[1]),'');plain.change({lbFilter:'position'},'first');assert.deepEqual(songs.map(s=>plain.ui.matches(s)),[true,false,true]);assert.equal(plain.renders(),1);assert.equal(plain.focus(),'[data-lb-filter="position"]');assert.match(plain.ui.libraryFilter(songs),/ open/);
  plain.change({lbFilter:'position'},'all');assert.doesNotMatch(plain.ui.libraryFilter(songs),/ open/);plain.listeners.toggle({target:{classList:{contains:n=>n==='lb-filter'},isConnected:true,open:true}});assert.match(plain.ui.libraryFilter(songs),/ open/);
  const labels={profiles:[{id:'S1',metadata:{difficulty:'intermediate',key:'A',firstPositionRange:true}},{id:'S2',metadata:{difficulty:'starter',key:'F#m',firstPositionRange:false}}]},h=harness({page:'library',fetch:async url=>{assert.equal(url,'/api/library/profiles');return {ok:true,json:async()=>labels};}});
  await flush();await flush();assert.equal(h.renders(),1,'published labels are shown when they arrive');assert.equal(h.ui.badges(songs[0]).replace(/<[^>]+>/g,''),' · A 大调 · 第一把位');assert.match(h.ui.badges(songs[1]),/升 F 小调/);const now=h.ui.libraryFilter(songs);assert.match(now,/<option value="F#m">升 F 小调<\/option>/);assert.match(now,/<option value="unmarked">没标调<\/option>/);h.change({lbFilter:'key'},'A');assert.deepEqual(songs.map(s=>h.ui.matches(s)),[true,false,false]);
  const lost=harness({page:'library',fetch:async()=>({ok:false})});await flush();await flush();assert.match(lost.ui.libraryFilter(songs),/没连上网，先用应用自带的标注/);
});
test('a published practice goal appears under the title without drawing the practice page again',async()=>{
  const labels={profiles:[{id:'S1',metadata:{difficulty:'starter',key:'Bb',goal:'先把前四小节拉稳 <b>',firstPositionRange:true}}]},h=harness({page:'practice',fetch:async()=>({ok:true,json:async()=>labels})});
  const line={dataset:{lbGoal:'S1'},hidden:true,textContent:''};h.host.querySelector=s=>s==='[data-lb-goal]'?line:null;assert.match(h.ui.goal({id:'S1'}),/data-lb-goal="S1" data-i18n-ignore hidden><\/p>/);
  await flush();await flush();assert.equal(h.renders(),0,'practice may be running');assert.deepEqual([line.textContent,line.hidden],['练习目标：先把前四小节拉稳 <b>',false]);assert.match(h.ui.goal({id:'S1'}),/练习目标：先把前四小节拉稳 &lt;b&gt;<\/p>/);assert.match(h.ui.goal({id:'S2'}),/ hidden><\/p>/);
});
test('keys have their proper name in every language',()=>{
  const names=lang=>['C','Bb','B','F#m','Bbm','Bm','Eb','Ebm'].map(key=>B.keyName(key,lang));
  assert.deepEqual(names('zh'),['C 大调','降 B 大调','B 大调','升 F 小调','降 B 小调','B 小调','降 E 大调','降 E 小调']);
  assert.deepEqual(names('en'),['C major','B♭ major','B major','F♯ minor','B♭ minor','B minor','E♭ major','E♭ minor']);
  assert.deepEqual(names('ja'),['C 長調','B♭ 長調','B 長調','F♯ 短調','B♭ 短調','B 短調','E♭ 長調','E♭ 短調']);
  assert.deepEqual(names('de'),['C-Dur','B-Dur','H-Dur','fis-Moll','b-Moll','h-Moll','Es-Dur','es-Moll']);
});
test('one’s own score: a file, only to look at, and nothing is drawn after leaving',async()=>{
  const view={hidden:true,children:0,replaceChildren(){this.children=0;}},status={textContent:''};
  for(const lang of ['zh','en','ja','de'])assert.match(harness({lang,page:'score'}).html(),/<input type="file" data-lb-score accept="\.musicxml,\.xml,\.mxl">/);
  const h=harness({page:'score'});assert.match(h.text(),/只在这台设备上读，不会上传；现在只能看，还不能跟奏/);assert.equal(h.network(),0);
  const drawn=[],fake={dependencies:async()=>({OSMD:class{constructor(v){this.v=v;}async load(){}render(){drawn.push(this);}clear(){}}}),read:async file=>{if(file.bad)throw Error('不是乐谱');return {text:'<x/>',title:'我的曲子',notes:12};}};env.SVScoreImport=fake;
  h.host.querySelector=s=>s==='#lb-score-status'?status:s==='#lb-score-view'?view:null;const pick=file=>h.change({lbScore:''},'',{files:[file]});
  pick({});for(let i=0;i<6;i++)await flush();assert.equal(status.textContent,'我的曲子 · 12 个音符');assert.equal(view.hidden,false);assert.equal(drawn.length,1);pick({bad:true});for(let i=0;i<6;i++)await flush();assert.equal(status.textContent,'打不开：不是乐谱');assert.equal(view.hidden,true);
  pick({});h.ui.unmount();for(let i=0;i<6;i++)await flush();assert.equal(drawn.length,1);delete env.SVScoreImport;
});
