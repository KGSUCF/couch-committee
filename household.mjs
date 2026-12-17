import {Drive, scope} from './drive.mjs';
import {clientId, pickerKey} from './google-config.mjs';
const scripts = new Map();
function script(src) {
  if (!scripts.has(src)) scripts.set(src,new Promise((resolve,reject)=>{
    const el=document.createElement('script');
    el.onload=resolve;
    el.onerror=()=>reject(Error('Google could not load. Check your connection and reload.'));
    el.src=src;
    document.head.append(el);
  }));
  return scripts.get(src);
}
export function household({validate, replace, fresh, lock}) {
  const $=id=>document.getElementById(id);
  let drive, pending, busy=false, timer, paused=false, connecting=false;
  function status(text,error=false) {
    $('sync').textContent=text;
    $('sync').classList.toggle('error',error);
    $('mode').textContent=drive?.meta ? drive.editable?'Household · Owner':'Household · Viewer':'This browser only';
    $('leave').hidden=!drive;
    $('refresh').hidden=!drive?.meta;
    $('refresh').disabled=busy || connecting;
    $('connect').disabled=busy || connecting || !clientId;
    $('connect').textContent=drive?'Reconnect Google Drive':'Connect Google Drive';
    $('leave').disabled=busy || connecting;
    $('create').disabled=busy || connecting || paused;
    $('shared').disabled=busy || connecting || !pickerKey || paused;
    $('retry').hidden=!pending || !paused;
    $('drive-file').hidden=!drive?.meta || !drive.editable;
    if (drive?.meta && drive.editable) $('drive-file').href='https://drive.google.com/file/d/'+drive.meta.id+'/view';
    lock(connecting || (!!drive && (!drive.editable || paused)));
  }
  const fail=e=>{paused=true;busy=connecting=false;status((pending?'Changes not saved to Drive. Export a backup before leaving. ':'')+e.message,true)};
  async function flush() {
    if (busy || !pending || paused || connecting) return;
    busy=true;
    status('Saving to Google Drive…');
    try {
      const snapshot=pending;
      await drive.write(snapshot);
      if (pending===snapshot) pending=null;
      busy=false;
      if (pending) return flush();
      status('Saved to Google Drive.');
    } catch(e) {fail(e)}
  }
  async function open(session,id,resume=false) {
    const data=await session.open(id);
    if (resume && pending) {
      if (!session.editable || drive.meta.id!==id || session.meta.version!==drive.meta.version)
        throw Error('Drive has a different version or account. Export before reloading.');
    } else {pending=null; replace(data)}
    drive=session;
    connecting=paused=busy=false;
    $('choice').hidden=true;
    status(drive.editable?'Household open. Changes save automatically.':'Viewing shared history. Only the owner can edit.');
    if (pending) flush();
  }
  async function connected(token) {
    const session=new Drive(token,validate);
    if (drive?.meta) return open(session,drive.meta.id,true);
    const id=await session.find('history');
    if (id) return open(session,id);
    drive=session;
    connecting=false;
    $('choice').hidden=false;
    $('shared').disabled=!pickerKey;
    status('No household found for this account. Owners can start fresh. Invited viewers can open a shared file.');
  }
  $('create').onclick=async()=>{
    if (busy || connecting || !confirm('Create a blank household in your Google Drive? Browser-only entries stay separate.')) return;
    busy=true;
    $('choice').hidden=true;
    status('Creating your private household…');
    try {await open(drive,await drive.create(fresh()))}
    catch(e){fail(e)}
  };
  $('shared').onclick=async()=>{
    if (busy) return;
    busy=true;
    status('Choose the shared viewing-history.json file.');
    try {
      await script('https://apis.google.com/js/api.js');
      await new Promise((resolve,reject)=>gapi.load('picker',{callback:resolve,onerror:()=>reject(Error('Picker unavailable.'))}));
      const p=google.picker;
      new p.PickerBuilder().setOAuthToken(drive.token).setAppId(clientId.split('-')[0])
        .setDeveloperKey(pickerKey).addView(new p.DocsView().setOwnedByMe(false).setQuery('viewing-history.json'))
        .setCallback(async result=>{
          if(result.action===p.Action.CANCEL){busy=false;status('Selection canceled.')}
          if(result.action===p.Action.PICKED){
            try {await open(drive,result.docs[0].id)} catch(e){fail(e)}
          }
        }).build().setVisible(true);
    } catch(e){fail(e)}
  };
  $('retry').onclick=()=>{paused=false;flush()};
  $('leave').onclick=()=>{
    if (connecting || (busy && pending)) return;
    if (pending && !confirm('Discard changes that have not reached Drive? Export first to keep them.')) return;
    pending=null;
    document.defaultView.location.reload();
  };
  async function refresh(manual) {
    if (!drive?.meta || busy || connecting || (!manual && (paused || pending || document.hidden))) return;
    if (pending && !confirm('Reload Drive and discard unsaved edits? Cancel to export them first.')) return;
    busy=true;
    if (manual) {paused=true;status("Opening saved history…");lock(true)}
    try {
      const meta=await drive.metadata(drive.meta.id);
      if (manual || (!pending && meta.version!==drive.meta.version)) {
        paused=true;status("Opening saved history…");lock(true);
        await open(drive,meta.id);
      } else {busy=false; if(pending) flush()}
    } catch(e){fail(e)}
  }
  $('refresh').onclick=()=>refresh(true);
  if(!clientId) {status('Google Drive setup is pending. Try the catalog here. Changes save only in this browser.');return ()=>false}
  status('Connect to open your household. Until then, changes stay in this browser.');
  $('connect').disabled=true;
  script('https://accounts.google.com/gsi/client').then(()=>{
    $('connect').disabled=false;
    $('connect').onclick=()=>{
      if (busy || connecting) return;
      connecting=true;
      status('Waiting for Google…');
      lock(true);
      try {
        google.accounts.oauth2.initTokenClient({client_id:clientId,scope,include_granted_scopes:false,
          callback:r=>r.access_token?connected(r.access_token).catch(fail):fail(Error('Google access was not granted.')),
          error_callback:()=>fail(Error('Google sign-in closed. Connect again when ready.'))
        }).requestAccessToken({prompt:'select_account'});
      } catch(e){fail(e)}
    };
  }).catch(fail);
  document.defaultView.setInterval(()=>refresh(false),30000);
  document.addEventListener('visibilitychange',()=>refresh(false));
  document.defaultView.addEventListener('beforeunload',e=>{if(pending){e.preventDefault();e.returnValue=true}});
  return next=>{
    if (!drive) return false;
    if (paused || !drive.editable || connecting) throw Error('History is read only.');
    pending=next;
    clearTimeout(timer);
    timer=setTimeout(flush,400);
    status('Waiting to save to Google Drive…');
    return true;
  };
}
