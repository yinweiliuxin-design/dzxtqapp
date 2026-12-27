/* Song labels in the catalogue of the administrator page: level, key and practice goal. A saved draft stays here;
   a published label replaces the one that comes with the app. Score rights are a separate list. */
(function(root){'use strict';
const PATH='/api/admin/library/profiles',{KEYS,keyName}=root.SVLearningB;
// page: {request,lang,esc,stamp,dialog,closeDialog,announce,errorText,writable,redraw} from admin.js
root.SVLibraryAdmin={create(page){
  const E=page.esc,W=(...texts)=>texts[['zh','en','ja','de'].indexOf(page.lang())]||texts[1],$=selector=>document.querySelector(selector);
  let rows=new Map(),history=[],state='idle',problem='',busy=false,ticket=0;
  const level=v=>({starter:W('入门','Beginner','入門','Einstieg'),intermediate:W('进阶','Intermediate','中級','Mittelstufe')}[v]||W('未分级','Not graded','未分類','Nicht eingestuft'));
  const key=v=>v==='unmarked'?W('没标调','Key not given','調の表示なし','Tonart nicht angegeben'):keyName(v,page.lang());
  const changed=row=>row.status==='published'&&JSON.stringify(row.metadata)!==JSON.stringify(row.published);
  const status=row=>row.status==='published'?W('已发布','Published','公開済み','Veröffentlicht')+(changed(row)?' · '+W('有未发布的修改','unpublished changes','未公開の変更あり','unveröffentlichte Änderungen'):''):row.status==='withdrawn'?W('已撤回','Withdrawn','取り下げ済み','Zurückgezogen'):W('草稿','Draft','下書き','Entwurf');
  function keep(value){if(!value||!Array.isArray(value.profiles)||!Array.isArray(value.history))throw Error('Invalid label response');rows=new Map(value.profiles.map(row=>[row.id,row]));history=value.history;state='ready';}
  async function load(){
    if(state==='loading'||busy)return;const n=++ticket;state='loading';problem='';
    try{const value=await page.request(PATH);if(n===ticket)keep(value);}catch(error){if(n!==ticket)return;state='failed';problem=page.errorText(error);}
    page.redraw();
  }
  // One cell of the catalogue table.
  function cell(song){
    if(state==='failed')return `<small role="alert">${E(problem)}</small>`;const row=rows.get(song.id);if(!row)return '<small>…</small>';
    const text=row.status==='bundled'?W('未标注','No label yet','未設定','Noch keine Angaben'):[level(row.metadata.difficulty),key(row.metadata.key)].join(' · ');
    return `<span>${E(text)}</span>${row.status==='bundled'?'':`<span class="admin-table-meta">${E(status(row))}</span>`}<button type="button" class="admin-button small" data-label-act="open" data-id="${E(song.id)}">${E(W('编辑标注','Edit labels','表示を編集','Angaben bearbeiten'))}</button>`;
  }
  const field=(label,control)=>`<label class="admin-field"><span>${E(label)}</span>${control}</label>`,options=(list,name,now)=>list.map(v=>`<option value="${E(v)}"${v===now?' selected':''}>${E(name(v))}</option>`).join('');
  function open(id){
    const row=rows.get(id);if(!row)return;const m=row.metadata,past=history.filter(item=>item.id===id),title=row.titles?.[page.lang()]||row.title,off=page.writable()?'':' disabled';
    page.dialog(title,`<form id="admin-label-form" data-id="${E(id)}"><p class="admin-note">${E(id)}${row.status==='bundled'?'':' · '+E(status(row))}</p>
      <fieldset class="admin-plain"${off}><div class="admin-grid-two">${field(W('程度','Level','レベル','Niveau'),`<select name="difficulty">${options(['starter','intermediate','ungraded'],level,m.difficulty)}</select>`)}${field(W('调','Key','調','Tonart'),`<select name="key">${options(['unmarked',...KEYS],key,m.key)}</select>`)}</div>
      ${field(W('练习目标（公开，按原文显示，不会翻译）','Practice goal (public, shown as written, not translated)','練習の目標（公開・翻訳されません）','Übungsziel (öffentlich, wird nicht übersetzt)'),`<input name="goal" maxlength="180" value="${E(m.goal)}">`)}
      ${field(W('核对依据（发布前必填，不公开）','What you checked it against (needed to publish, not public)','確認した資料（公開前に必須・非公開）','Prüfgrundlage (nötig zum Veröffentlichen, nicht öffentlich)'),`<textarea name="reviewNote" maxlength="1000" rows="3">${E(m.reviewNote)}</textarea>`)}
      <label class="admin-switch"><input type="checkbox" name="confirmed"><span>${E(W('我已对照乐谱核对程度和调','I have checked level and key against the score','楽譜でレベルと調を確認しました','Ich habe Niveau und Tonart anhand der Noten geprüft'))}</span></label></fieldset>
      <div class="admin-modal-error" role="alert"></div>
      <div class="admin-modal-actions">${row.status==='published'?`<button type="button" class="admin-button danger" data-label-act="withdraw"${off}>${E(W('撤回','Withdraw','取り下げ','Zurückziehen'))}</button>`:''}<button type="submit" class="admin-button" data-label-act="save"${off}>${E(W('保存草稿','Save draft','下書きを保存','Entwurf speichern'))}</button><button type="button" class="admin-button primary" data-label-act="publish"${off}>${E(W('发布','Publish','公開','Veröffentlichen'))}</button></div>
      ${past.length?`<details class="admin-label-history"><summary>${E(W('发布记录','Published versions','公開履歴','Veröffentlichte Fassungen'))}</summary>${past.map(item=>`<div class="admin-compact-line"><span>${E(item.revision)} · ${E(page.stamp(item.at))}</span><button type="button" class="admin-button small" data-label-act="rollback" data-revision="${E(item.revision)}"${off}>${E(W('恢复这一版','Restore this version','この版に戻す','Diese Fassung wiederherstellen'))}</button></div>`).join('')}</details>`:''}</form>`);
  }
  async function act(action,revision){
    const form=$('#admin-label-form'),row=rows.get(form?.dataset.id);if(!row||busy||!page.writable())return;
    const values=new FormData(form),metadata=Object.fromEntries(['difficulty','key','goal','reviewNote'].map(name=>[name,String(values.get(name)||'').trim()])),confirmed=values.has('confirmed'),say=text=>{const node=form.querySelector('.admin-modal-error');if(node)node.textContent=text;};
    if(action==='publish'&&!metadata.reviewNote)return say(W('发布前请写下核对依据。','Write what you checked it against before publishing.','公開前に確認した資料を記入してください。','Notiere vor dem Veröffentlichen die Prüfgrundlage.'));
    if(['publish','rollback'].includes(action)&&!confirmed)return say(W('请先勾选“我已对照乐谱核对程度和调”。','Tick “I have checked level and key against the score” first.','「楽譜でレベルと調を確認しました」にチェックを入れてください。','Bestätige zuerst, dass Niveau und Tonart geprüft sind.'));
    const send=body=>page.request(PATH+'/action',{id:row.id,version:rows.get(row.id).version,...body}).then(keep),buttons=[...form.querySelectorAll('button')];
    busy=true;ticket++;say('');buttons.forEach(button=>{button.disabled=true;});
    try{
      if(action==='save'||action==='publish'&&(!row.version||JSON.stringify(metadata)!==JSON.stringify(row.metadata)))await send({action:'save',metadata});
      if(action!=='save')await send({action,...(action==='withdraw'?{}:{confirmed}),...(action==='rollback'?{revision}:{})});
      page.closeDialog();page.announce(action==='save'?W('草稿已保存，应用里还没有变化。','Draft saved; the app has not changed yet.','下書きを保存しました。アプリはまだ変わりません。','Entwurf gespeichert; die App ist noch unverändert.'):action==='withdraw'?W('已撤回，应用改用自带的标注。','Withdrawn; the app uses its own labels again.','取り下げました。アプリは付属の表示に戻ります。','Zurückgezogen; die App zeigt wieder ihre eigenen Angaben.'):W('已发布，应用下次打开曲库时生效。','Published; the app shows it the next time the library opens.','公開しました。次に曲ライブラリを開くと反映されます。','Veröffentlicht; die App zeigt es beim nächsten Öffnen der Bibliothek.'));
    }catch(error){say(page.errorText(error));buttons.forEach(button=>{button.disabled=false;});}
    finally{busy=false;page.redraw();}
  }
  document.addEventListener('click',event=>{const target=event.target.closest('[data-label-act]');if(!target||target.disabled||target.type==='submit')return;const action=target.dataset.labelAct;if(action==='open')open(target.dataset.id);else void act(action,Number(target.dataset.revision));});
  document.addEventListener('submit',event=>{if(event.target.id!=='admin-label-form')return;event.preventDefault();void act('save');});
  return {cell,load,needed:()=>state==='idle',reset(){ticket++;rows=new Map();history=[];state='idle';problem='';}};
}};
})(window);
