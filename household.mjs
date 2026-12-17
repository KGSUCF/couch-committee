import {equalProfiles,reconcile} from './reconcile.mjs';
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
  const storage = document.defaultView;
  const key = 'couch-committee-google-hint';
  let hint = '', generation = 0, ready = false;
  try {hint = storage.localStorage.getItem(key) || ''} catch {}
  $('remember').checked = !!hint;
  function updateHint(email) {
    hint = email;
    try {
      if (email) storage.localStorage.setItem(key,email);
      else storage.localStorage.removeItem(key);
    } catch {
      $('remember-note').textContent='Could not update saved email. Check browser storage settings.';
    }
    $('switch-account').hidden = !hint || !!drive?.meta;
  }
  async function remember(session) {
    const request=++generation;
    if (!$('remember').checked || !session?.meta) return;
    try {
      const res=await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', {
        headers:{Authorization:'Bearer '+session.token},cache:'no-store',signal:AbortSignal.timeout(10000)
      });
      if (!res.ok) throw Error();
      const email=(await res.json()).user?.emailAddress;
      if (!email) throw Error();
      if (request===generation && $('remember').checked && session===drive) {
        updateHint(email);
        if (hint) $('remember-note').textContent='Uncheck to forget your email. Close household ends this session.';
      }
    } catch {
      if (request===generation) $('remember-note').textContent='Could not remember this account. You can still use Drive.';
    }
  }
  $('remember').onchange=()=>{
    generation++;
    if (!$('remember').checked) {
      updateHint('');
      $('remember-note').textContent='Google may ask you to choose an account next time.';
    } else remember(drive);
  };
  function status(text,error=false) {
    const banner=$('save-status');
    banner.hidden=!(pending || error || text==='Saved to Google Drive.');
    banner.textContent=error?'Drive needs attention · See details':pending?'Saving to Drive…':'Saved to Google Drive ✓ '+lastSave;
    banner.classList.toggle('error',error);
    $('switch-account').hidden=!hint || !!drive?.meta;
    $('switch-account').disabled=!ready || busy || connecting;
    $('sync').textContent=text;
    $('sync').classList.toggle('error',error);
    $('mode').textContent=drive?.meta ? drive.editable?'Household · Owner':'Household · Viewer':'This browser only';
    $('leave').hidden=!drive;
    $('refresh').hidden=!drive?.meta;
    $('refresh').disabled=busy || connecting;
    $('connect').disabled=busy || connecting || !ready || !clientId;
    $('connect').textContent=drive?'Reconnect Google Drive':'Connect Google Drive';
    $('leave').disabled=busy || connecting;
    $('create').disabled=busy || connecting || paused;
    $('shared').disabled=busy || connecting || !pickerKey || paused;
    $('save-now').hidden=!drive?.editable;
    $('save-now').disabled=!pending || paused || busy || connecting;
    $('retry').hidden=!pending || !paused;
    $('drive-file').hidden=!drive?.meta || !drive.editable;
    if (drive?.meta && drive.editable) $('drive-file').href='https://drive.google.com/file/d/'+drive.meta.id+'/view';
    lock(connecting || (!!drive && (!drive.editable || paused)));
  }
  let lastSave='';
  function rebase(session,remote) {
    if (!session.editable || drive.meta.id!==session.meta.id)
      throw Error('Reconnect as the owner of this household.');
    const merged=reconcile(drive.saved,pending,remote);
    if (!equalProfiles(merged,pending)) replace(merged);
    pending=equalProfiles(merged,remote)?null:merged;
    session.backedUp=drive.backedUp;
    drive=session;
  }
  const fail=e=>{paused=true;busy=connecting=false;status((pending?'Save unconfirmed. Export a backup before leaving. ':'')+e.message,true)};
  async function flush() {
    if (busy || !pending || paused || connecting) return;
    busy=true;
    status('Saving to Google Drive…');
    try {
      let retries=0;
      while (pending) {
        const snapshot=pending;
        try {
          await drive.write(snapshot);
          if (pending===snapshot) pending=null;
          retries=0;
        } catch (e) {
          if (!e.stale || ++retries>3) throw e;
          const session=new Drive(drive.token,validate);
          const remote=await session.open(drive.meta.id);
          // Include edits made while waiting for Drive, even after the upload started.
          rebase(session,remote);
        }
      }
      busy=false;
      lastSave=new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
      status('Saved to Google Drive.');
    } catch(e) {fail(e)}
  }
  async function open(session,id,resume=false) {
    const data=await session.open(id);
    if (resume && pending) {
      rebase(session,data);
    } else {pending=null; replace(data)}
    const newSession=drive!==session || !drive?.meta;
    drive=session;
    if (newSession || !$("choice").hidden) remember(session);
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
  $('save-now').onclick=()=>{clearTimeout(timer);flush()};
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
    ready=true;
    $('connect').disabled=false;
    $('switch-account').disabled=false;
    $('switch-account').onclick=()=>authorize(true);
    $('connect').onclick=()=>authorize(false);
    function authorize(choose){
      if (busy || connecting) return;
      connecting=true;
      status('Waiting for Google…');
      lock(true);
      try {
        const reuse = !choose && hint && $('remember').checked;
        google.accounts.oauth2.initTokenClient({client_id:clientId,scope,include_granted_scopes:false,
          ...(reuse ? {login_hint:hint} : {}),
          callback:r=>r.access_token?connected(r.access_token).catch(fail):fail(Error('Google access was not granted.')),
          error_callback:()=>fail(Error('Google sign-in closed. Connect again when ready.'))
        }).requestAccessToken({prompt:reuse?'':'select_account'});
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
