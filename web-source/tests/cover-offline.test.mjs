import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const read=file=>readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');
test('offline accepts the public cover-credit document without accepting sign-in pages as documentation or the app',async()=>{
  const origin='https://offline-cover.test/';let content=read('covers-v33/credits.html');
  const env={URL,Response,self:{location:{href:origin+'sw.js'},addEventListener(){}},fetch:async()=>new Response(content,{headers:{'Content-Type':'text/html; charset=utf-8'}})};
  const checkedFetch=vm.runInNewContext(read('sw.js')+'\ncheckedFetch;',env);
  assert.equal((await checkedFetch(origin+'covers-v33/credits.html')).status,200);
  await assert.rejects(()=>checkedFetch(origin+'index.html'),/入口未返回琴房页面/);
  content='<html><title>Sign in</title><p>Log in before continuing</p></html>';
  await assert.rejects(()=>checkedFetch(origin+'covers-v33/credits.html'),/封面资料未返回完整页面/);
  await assert.rejects(()=>checkedFetch(origin+'index.html'),/入口未返回琴房页面/);
  content=read('index.html');assert.equal((await checkedFetch(origin+'index.html')).status,200);
});
