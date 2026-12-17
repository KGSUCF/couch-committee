import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {emptyProfile,setViewing} from '../core.mjs';
import {Drive} from '../drive.mjs';
import {household} from '../household.mjs';
import {reconcile} from '../reconcile.mjs';
const {JSDOM}=createRequire(import.meta.url)('jsdom');
function rate(p,id,rating='yes'){
  const next=setViewing(p,id,'seen');
  next.ratings[id]=rating;
  return next;
}
test('Different edits merge. Conflicting ratings or viewing statuses stop safely',()=>{
  const base=rate(emptyProfile(),'Cheers');
  const local=rate(base,'Frasier');
  const remote=rate(base,'The Studio','meh');
  assert.deepEqual(reconcile(base,local,remote),rate(remote,'Frasier'));
  assert.throws(()=>reconcile(base,local,rate(base,'Frasier','no')),/Frasier/);
  assert.throws(()=>reconcile(base,local,setViewing(base,'Frasier','not-seen')),/Frasier/);
  assert.deepEqual(reconcile(base,local,local),local);
});
test('Ratings entered during a slow save and a version change reach Drive together',async t=>{
  const dom=new JSDOM(readFileSync(new URL('../index.html',import.meta.url),'utf8'),{url:'https://example.org/'});
  t.after(()=>dom.window.close());
  globalThis.document=dom.window.document;
  const $=id=>document.getElementById(id);
  let options, remote=emptyProfile(), visible, writes=0, resolveWrite;
  const delayed=new Promise(resolve=>resolveWrite=resolve);
  globalThis.google={accounts:{oauth2:{initTokenClient:o=>({requestAccessToken:()=>options=o})}}};
  t.mock.method(Drive.prototype,'find',async()=> 'original');
  t.mock.method(Drive.prototype,'open',async function(){
    this.meta={id:'original'};this.editable=true;this.saved=structuredClone(remote);return remote;
  });
  t.mock.method(Drive.prototype,'write',async function(p){
    if(++writes===1) {
      await delayed;
      this.saved=p;
      remote=rate(p,'Phone');
    } else if (writes===2) throw Object.assign(Error('version changed'),{stale:true});
    else remote=p;
  });
  const save=household({replace:p=>visible=p,lock:()=>{}});
  document.querySelector('script[src*="accounts.google.com"]').onload();
  await new Promise(resolve=>setImmediate(resolve));
  $('connect').click();
  await options.callback({access_token:'fake'});
  for (let i=1;i<=12;i++){
    visible=rate(visible,'Show '+i);
    save(visible);
    if(i===1) $('save-now').click();
  }
  resolveWrite();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(writes,3);
  assert.equal(Object.keys(remote.ratings).length,13);
  assert.deepEqual(visible,remote);
  assert.match($('save-status').textContent,/Saved to Google Drive/);
});
