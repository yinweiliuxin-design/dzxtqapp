/* "My violin": connects a SmartVio R5 over Bluetooth and shows what the violin itself reports.
 * Every number here was read from the violin. Before the first connection there are none; after a lost connection the
 * last ones stay in grey and cannot be changed. The connection belongs to this module, so it outlives a page change. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.SVR5Panel=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const LANGS=['zh','en','ja','de'],KEYS=['vol','tone','fx','mix'];
  const TEXT={
    title:['我的电子琴','My electric violin','わたしのエレキバイオリン','Meine E-Geige'],
    alt:['SmartVio R5 模块效果图：扬声器、三个旋钮、四个插孔、五个按键和 USB-C 口','Render of the SmartVio R5 module: speaker, three knobs, four sockets, five buttons and a USB-C port','SmartVio R5 モジュールの完成予想図。スピーカー、つまみ 3 個、端子 4 個、ボタン 5 個、USB-C 端子','Entwurfsbild des SmartVio-R5-Moduls: Lautsprecher, drei Regler, vier Buchsen, fünf Tasten und USB-C-Anschluss'],
    caption:['效果图。R5 还在研发，现在能连的是开发板。','Render. The R5 is still in development; today only the development board can be connected.','完成予想図です。R5 は開発中で、今接続できるのは開発ボードだけです。','Entwurfsbild. Das R5 ist noch in Entwicklung; verbinden lässt sich heute nur die Entwicklungsplatine.'],
    off:['未连接','Not connected','未接続','Nicht verbunden'],
    connecting:['正在连接…','Connecting…','接続中…','Verbinde …'],
    connected:['已连接','Connected','接続済み','Verbunden'],
    lost:['已断开','Disconnected','切断','Getrennt'],
    before:['连上以后，这里显示电量、输出，还有音量、音色、效果和伴奏比例，都从琴上读取。','Once connected, this shows the battery, the output, and the volume, tone, effect and backing level, all read from the violin.','接続すると、バッテリー、出力先、音量・音色・エフェクト・伴奏の値を楽器から読み取って表示します。','Nach dem Verbinden stehen hier Akku, Ausgang sowie Lautstärke, Klang, Effekt und Begleitung – alles aus der Geige gelesen.'],
    connect:['连接电子琴','Connect the violin','バイオリンに接続','Geige verbinden'],
    again:['重新连接','Reconnect','再接続','Erneut verbinden'],
    other:['换一台琴','Choose another violin','別の楽器を選ぶ','Andere Geige wählen'],
    cancel:['取消','Cancel','キャンセル','Abbrechen'],
    disconnect:['断开','Disconnect','切断','Trennen'],
    refresh:['重新读取','Read again','読み直す','Neu lesen'],
    device:['设备','Device','機器','Gerät'],
    battery:['电量','Battery','バッテリー','Akku'],
    noBattery:['琴没有报电量','Not reported','報告なし','Nicht gemeldet'],
    output:['声音从哪里出来','Where the sound comes out','音の出力先','Wo der Ton herauskommt'],
    hp:['耳机','Headphones','ヘッドホン','Kopfhörer'],
    spk:['外放','Speaker','スピーカー','Lautsprecher'],
    bt:['蓝牙耳机','Bluetooth headphones','Bluetooth ヘッドホン','Bluetooth-Kopfhörer'],
    'spk+bt':['外放 + 蓝牙','Speaker + Bluetooth','スピーカー + Bluetooth','Lautsprecher + Bluetooth'],
    delay:['蓝牙耳机里的声音会慢 0.15–0.25 秒，拉琴请用有线耳机。','Bluetooth headphones are 0.15–0.25 seconds late. Use wired headphones to play.','Bluetooth ヘッドホンは 0.15〜0.25 秒遅れます。演奏には有線ヘッドホンを使ってください。','Bluetooth-Kopfhörer hinken 0,15–0,25 Sekunden nach. Zum Spielen bitte Kabelkopfhörer nehmen.'],
    vol:['音量','Volume','音量','Lautstärke'],
    tone:['音色','Tone','音色','Klang'],
    fx:['效果','Effect','エフェクト','Effekt'],
    mix:['伴奏比例','Backing level','伴奏の割合','Begleitung'],
    knobs:['音色 50 是平直，小了偏暗，大了偏亮；伴奏比例 0 只听琴声。在琴上转旋钮，这里会跟着变。','Tone 50 is flat, lower is darker, higher is brighter. Backing 0 is the violin alone. Turning a knob on the violin moves these too.','音色は 50 が標準、小さいほど暗く、大きいほど明るくなります。伴奏 0 は楽器の音だけ。楽器のつまみを回すとここも変わります。','Klang 50 ist neutral, darunter dunkler, darüber heller. Begleitung 0 ist nur die Geige. Drehst du an der Geige, ändert es sich auch hier.'],
    stale:['下面是断开前的数值，重新连接后才能改。','These are the values from before the connection was lost. Reconnect to change them.','下は切断前の値です。変更するには再接続してください。','Das sind die Werte von vor der Trennung. Zum Ändern erneut verbinden.'],
    apply:['应用到琴','Send to the violin','楽器に適用','An die Geige senden'],
    applyNote:['把声音工作台里的音量（{v}）和混响（{r}）写到琴上，读回一致才算成功。R5 不存预设，预设存在 App 里。','Writes the volume ({v}) and reverb ({r}) of the sound studio to the violin and reads them back. The R5 stores no presets; they stay in the app.','サウンドスタジオの音量（{v}）とリバーブ（{r}）を楽器に書き込み、読み直して確かめます。R5 はプリセットを保存しません。プリセットはアプリに残ります。','Schreibt Lautstärke ({v}) und Hall ({r}) aus dem Klangstudio in die Geige und liest sie zurück. Das R5 speichert keine Presets; sie bleiben in der App.'],
    applied:['琴已确认：音量 {v}，效果 {r}。','Confirmed by the violin: volume {v}, effect {r}.','楽器が確認しました。音量 {v}、エフェクト {r}。','Von der Geige bestätigt: Lautstärke {v}, Effekt {r}.'],
    notApplied:['琴读回来的数值不一样，没有应用成功，请再试一次。','The violin reports different values, so nothing was confirmed. Please try again.','楽器の値が一致しません。適用できていないので、もう一度試してください。','Die Geige meldet andere Werte, also nicht übernommen. Bitte noch einmal versuchen.'],
    chooser:['没有选择电子琴。','No violin was chosen.','楽器が選ばれませんでした。','Keine Geige ausgewählt.'],
    failed:['没连上。请确认琴已经开机、就在旁边，再试一次。','No connection. Make sure the violin is switched on and close by, then try again.','接続できませんでした。電源が入っていて近くにあるか確かめて、もう一度試してください。','Keine Verbindung. Ist die Geige eingeschaltet und in der Nähe? Dann noch einmal versuchen.'],
    foreign:['这台设备没有 R5 的控制接口，已经松开。','This device has no R5 controls, so it was released.','この機器には R5 の操作機能がないため、切断しました。','Dieses Gerät hat keine R5-Steuerung und wurde wieder getrennt.'],
    broken:['琴发来的数据看不懂，没有显示。','The violin sent data that could not be read, so it is not shown.','楽器から届いたデータを読み取れなかったため、表示していません。','Die Geige hat unlesbare Daten gesendet; sie werden nicht angezeigt.'],
    write:['没写进去，琴上的数值没有变。请再试一次。','That was not written; the violin is unchanged. Please try again.','書き込めませんでした。楽器の値は変わっていません。もう一度試してください。','Nicht geschrieben; die Geige ist unverändert. Bitte noch einmal versuchen.'],
    dropped:['电子琴断开了。','The violin has disconnected.','バイオリンが切断されました。','Die Geige wurde getrennt.'],
    app:['安卓应用里还不能用蓝牙。请在手机的 Chrome 里打开网页版，再到这里连接。','Bluetooth does not work inside the Android app yet. Open the web version in Chrome on your phone and connect there.','Android アプリではまだ Bluetooth を使えません。スマートフォンの Chrome で Web 版を開いて接続してください。','In der Android-App geht Bluetooth noch nicht. Öffne die Webversion in Chrome auf dem Handy und verbinde dort.'],
    ios:['iPhone 和 iPad 的浏览器不支持网页蓝牙，暂时连不了。琴上的旋钮和按键照常能用。','Browsers on iPhone and iPad have no web Bluetooth, so they cannot connect yet. The knobs and buttons on the violin work as usual.','iPhone と iPad のブラウザは Web Bluetooth に対応していないため、まだ接続できません。楽器のつまみとボタンはそのまま使えます。','Browser auf iPhone und iPad können kein Web-Bluetooth, deshalb geht es dort noch nicht. Regler und Tasten an der Geige funktionieren wie immer.'],
    browser:['这个浏览器不支持网页蓝牙。请用安卓手机或电脑上的 Chrome 打开（网址以 https 开头）。','This browser has no web Bluetooth. Use Chrome on an Android phone or a computer (the address must start with https).','このブラウザは Web Bluetooth に対応していません。Android スマートフォンかパソコンの Chrome で開いてください（https で始まるアドレス）。','Dieser Browser kann kein Web-Bluetooth. Nimm Chrome auf einem Android-Handy oder Computer (die Adresse muss mit https beginnen).']
  };
  const problem=error=>{const code=error?.code&&typeof error.code==='string'?error.code:error?.name;
    return code==='NotFoundError'?'chooser':code==='UNSUPPORTED'?'foreign':code==='INVALID_RESPONSE'?'broken':'failed';};

  /* sounds() gives the values "send to the violin" would write; onChange(kind) tells the app: connected, lost, closed. */
  function create({env,device,icon,escape:E,sounds=()=>null,onChange=()=>{},onNotice=()=>{}}){
    const client=device.createClient(env),support=device.detectEnvironment(env);
    const able=support.nativeTransport||support.webBluetooth;
    let host=null,lang='zh',phase='off',note=null,holding=null,pending=0,closing=false;
    const T=(key,values={})=>TEXT[key][LANGS.indexOf(lang)].replace(/\{(\w)\}/g,(_,name)=>values[name]);
    const why=()=>support.androidWebView?'app':support.iOS?'ios':'browser';
    const say=(key,values,bad=false)=>{note=key?{key,values,bad}:null;};
    const send=client.createParamWriter(()=>{holding=null;say('write',{},true);draw();});
    const button=(act,label,look,glyph,extra='')=>`<button type="button" class="button ${look}" data-r5="${act}" ${extra}>${icon(glyph)}<span>${E(T(label))}</span></button>`;

    /* The sentence in the middle stays in the page, so a screen reader hears it change. */
    function sentence(){return note?T(note.key,note.values):!able?T(why()):phase==='lost'?T('stale'):phase==='off'?T('before'):'';}
    function view(){
      const s=client.getState(),live=phase==='connected',off=live?'':'disabled',wanted=sounds();
      const known=s.params&&(live||phase==='lost'||phase==='connecting'&&client.known());
      const actions=phase==='connecting'?button('stop','cancel','secondary','x'):live?button('refresh','refresh','secondary','refresh-cw')+button('disconnect','disconnect','secondary','bluetooth-off')
        :phase==='lost'?button('again','again','primary','bluetooth')+button('connect','other','secondary','list'):button('connect','connect','primary','bluetooth',able?'':'disabled');
      return {top:`<figure class="r5-art"><img src="visuals/r5-module.webp" width="556" height="289" alt="${E(T('alt'))}"><figcaption>${E(T('caption'))}</figcaption></figure>
      <div class="r5-head"><div><span class="eyebrow">SmartVio R5</span><h3>${E(T('title'))}</h3></div><span class="badge r5-state" data-state="${phase}">${E(T(phase))}</span></div>`,rest:`${known?`<dl class="r5-facts${live?'':' is-stale'}"><div><dt>${E(T('device'))}</dt><dd>${E(s.deviceName||'SmartVio R5')}</dd></div><div><dt>${E(T('battery'))}</dt><dd data-r5-battery>${E(s.battery==null?T('noBattery'):s.battery+'%')}</dd></div></dl>
      <div class="r5-outputs${live?'':' is-stale'}" role="group" aria-label="${E(T('output'))}"><h4>${E(T('output'))}</h4><div>${device.OUTPUT_MODES.map(mode=>`<button type="button" data-r5="output" data-code="${mode.code}" aria-pressed="${mode.code===s.output}" ${off}>${E(T(mode.key))}</button>`).join('')}</div><p class="help-text" data-r5-delay ${s.output>=2?'':'hidden'}>${E(T('delay'))}</p></div>
      <div class="r5-knobs${live?'':' is-stale'}">${KEYS.map(key=>`<label><span>${E(T(key))}</span><input type="range" min="0" max="100" step="1" value="${s.params[key]}" data-r5-knob="${key}" ${off}><output data-r5-value="${key}">${s.params[key]}</output></label>`).join('')}<p class="help-text">${E(T('knobs'))}</p></div>`:''}
      <div class="button-row r5-actions">${actions}</div>
      ${live&&wanted?`<div class="r5-apply">${button('apply','apply','secondary','sliders-horizontal')}<p class="help-text">${E(T('applyNote',{v:wanted.vol,r:wanted.fx}))}</p></div>`:''}`};
    }
    function draw(){
      if(!host?.isConnected)return;
      const focus=host.contains(host.ownerDocument.activeElement)?host.ownerDocument.activeElement.dataset:null;
      if(!host.querySelector('[data-r5-say]'))host.innerHTML='<div data-r5-top></div><p class="r5-say" data-r5-say role="status" aria-live="polite"></p><div data-r5-rest></div>';
      const parts=view(),said=host.querySelector('[data-r5-say]'),text=sentence();
      host.querySelector('[data-r5-top]').innerHTML=parts.top;host.querySelector('[data-r5-rest]').innerHTML=parts.rest;
      said.classList.toggle('is-bad',!!note?.bad||!able);if(said.textContent!==text)said.textContent=text;env.lucide?.createIcons?.({attrs:{'aria-hidden':'true'}});
      if(focus)(host.querySelector(focus.r5?`[data-r5="${focus.r5}"]${focus.code?`[data-code="${focus.code}"]`:''}`:focus.r5Knob?`[data-r5-knob="${focus.r5Knob}"]`:'button')||host.querySelector('.r5-actions button'))?.focus({preventScroll:true});
    }
    /* New readings only change the numbers, so a slider under the finger is never replaced. */
    function update(s){
      if(!host?.isConnected||!s.params)return;
      const battery=host.querySelector('[data-r5-battery]');if(battery)battery.textContent=s.battery==null?T('noBattery'):s.battery+'%';
      for(const b of host.querySelectorAll('[data-r5="output"]'))b.setAttribute('aria-pressed',String(Number(b.dataset.code)===s.output));
      const delay=host.querySelector('[data-r5-delay]');if(delay)delay.hidden=!(s.output>=2);
      for(const key of KEYS){if(key===holding)continue;const input=host.querySelector(`[data-r5-knob="${key}"]`),out=host.querySelector(`[data-r5-value="${key}"]`);if(input)input.value=s.params[key];if(out)out.textContent=s.params[key];}
    }
    client.subscribe((type,s)=>{
      if(type==='disconnected'){const own=closing;closing=false;holding=null;phase=own?'off':'lost';say(null);draw();onChange(own?'closed':'lost');if(!own)onNotice(T('dropped'));}
      else if(type==='error'){say('broken',{},true);draw();}
      else update(s);
    });
    async function connect(known=false){
      if(phase==='connecting'||phase==='connected'||!able)return;
      const before=phase;phase='connecting';closing=false;say(null);draw();
      try{await client.connect({known});phase='connected';say(null);draw();onChange('connected');}
      catch(error){phase=before==='lost'&&client.getState().params?'lost':'off';if(!closing)say(problem(error),{},true);closing=false;draw();onChange('closed');}
    }
    function disconnect(){if(phase!=='connected'&&phase!=='connecting')return;closing=true;client.disconnect();}
    async function work(task){pending++;onChange('writing');try{return await task();}finally{pending--;onChange('written');}}
    /* True only when the violin reads back exactly what was sent. */
    async function apply(){
      const wanted=sounds();if(phase!=='connected'||!wanted)return false;
      return work(async()=>{
        let done=false;try{done=await client.applyParams({vol:wanted.vol,fx:wanted.fx});}catch{say('write',{},true);draw();return false;}
        say(done?'applied':'notApplied',{v:wanted.vol,r:wanted.fx},!done);draw();return done;
      });
    }
    function onClick(event){
      const b=event.target.closest('[data-r5]');if(!b||b.disabled||!host.contains(b))return;const act=b.dataset.r5;
      if(act==='connect')void connect();else if(act==='again')void connect(true);else if(act==='stop'||act==='disconnect')disconnect();
      else if(act==='refresh')void work(async()=>{try{update(await client.refresh());say(null);}catch{say('failed',{},true);}draw();});
      else if(act==='output')void work(async()=>{try{await client.setOutput(Number(b.dataset.code));update(client.getState());}catch{say('write',{},true);draw();}});
      else if(act==='apply')void apply();
    }
    function onInput(event){const key=event.target.dataset?.r5Knob;if(!key)return;holding=key;const value=Number(event.target.value);host.querySelector(`[data-r5-value="${key}"]`).textContent=value;void send({[key]:value});}
    function onLetGo(event){const key=event.target.dataset?.r5Knob;if(!key)return;void work(async()=>{await send({[key]:Number(event.target.value)});if(holding===key)holding=null;});}
    function unmount(){if(!host)return;host.removeEventListener('click',onClick);host.removeEventListener('input',onInput);host.removeEventListener('change',onLetGo);host=null;holding=null;}
    function mount(target,options={}){
      if(LANGS.includes(options.lang))lang=options.lang;
      if(host!==target){unmount();host=target;if(!host)return;host.addEventListener('click',onClick);host.addEventListener('input',onInput);host.addEventListener('change',onLetGo);}
      if(note&&['applied','chooser'].includes(note.key))say(null);draw();
    }
    const status=()=>{const s=client.getState();return {supported:able,phase,connected:phase==='connected',writing:pending>0,deviceName:s.deviceName,battery:phase==='connected'?s.battery:null};};
    return {mount,unmount,connect,disconnect,apply,status};
  }
  return Object.freeze({create,TEXT,problem});
});
