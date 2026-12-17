import test from 'node:test';
import assert from 'node:assert/strict';
import {Drive} from '../drive.mjs';
import {emptyProfile,validateProfile} from '../core.mjs';
const profile=emptyProfile();
const meta={id:'file',version:'1',ownedByMe:true,capabilities:{canEdit:true},parents:['root'],appProperties:{committee:'history'}};
const drive=()=>new Drive('fake',v=>validateProfile(v,{shows:[],id_aliases:{}}));
test('Only the owner can save, even with a Drive editing grant',async()=>{
  const d=drive();
  d.metadata=async()=>({...meta,ownedByMe:false});
  d.request=async()=>Response.json(profile);
  await d.open('file');
  assert.equal(d.editable,false);
  await assert.rejects(d.write(profile),/owner/);
});
test('Reject invalid history before opening',async()=>{
  const d=drive();
  d.metadata=async()=>meta;
  d.request=async()=>Response.json({ratings:{}});
  await assert.rejects(d.open('file'),/supported/);
  assert.equal(d.meta,undefined);
});
test('Back up before writing, skip duplicate daily copies and stop on a stale version',async()=>{
  const d=drive(), calls=[];
  let version=1;
  d.metadata=async()=>({...meta,version:String(version)});
  d.request=async()=>Response.json(profile);
  d.find=async key=>key.startsWith('backup-')?undefined:key;
  d.json=async(path,method,body)=>{
    calls.push(method);
    if(method==='POST'){assert.equal(body.parents[0],'backups');return {id:'backup'}}
    assert.equal(body,profile);
    version++;
    return d.metadata();
  };
  await d.open('file');
  await d.write(profile);
  await d.write(profile);
  version++;
  await assert.rejects(d.write(profile),/changed elsewhere/);
  assert.deepEqual(calls,['POST','PATCH','PATCH']);
});
test('A failed backup stops the write',async()=>{
  const d=drive();
  d.meta=meta;d.editable=true;d.metadata=async()=>meta;
  d.find=async key=>key.startsWith('backup-')?undefined:key;
  d.json=async(path,method)=>{assert.equal(method,'POST');throw Error('Quota exceeded')};
  await assert.rejects(d.write(profile),/Quota/);
});
