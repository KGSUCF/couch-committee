import {equalProfiles} from './reconcile.mjs';
// OAuth tokens live only in this tab. Drive enforces the file's sharing permissions.
const api = 'https://www.googleapis.com/drive/v3/files';
const folder = 'application/vnd.google-apps.folder';
const fields = 'id,name,version,ownedByMe,capabilities(canEdit),parents,trashed,appProperties';
export const scope = 'https://www.googleapis.com/auth/drive.file';
export class Drive {
  constructor(token, validate) {
    this.token = token;
    this.validate = validate;
  }
  async request(path, method = 'GET', body, headers = {}) {
    const url = path.startsWith('upload/') ? 'https://www.googleapis.com/' + path : api + path;
    const response = await fetch(url, {
      method, cache: 'no-store', signal: AbortSignal.timeout(25000),
      headers: {Authorization: 'Bearer ' + this.token, ...(body ? {'Content-Type':'application/json'} : {}), ...headers},
      body: body && JSON.stringify(body)
    });
    if (!response.ok) throw Error(({
      401:'Your Google session expired. Reconnect with the same account.',
      403:'Drive denied access. Check sharing permissions and Google setup.',
      404:'File unavailable. Check your account and sharing permissions.',
      412:'Another device saved first. Export any pending changes before reloading.'
    })[response.status] || 'Google Drive returned an error (' + response.status + ').');
    return response;
  }
  async json(...args) { return (await this.request(...args)).json(); }
  async find(key, parent) {
    const q = "trashed = false and 'me' in owners and appProperties has { key='committee' and value='"+key+"' }" +
      (parent ? " and '"+parent+"' in parents" : '');
    const result = await this.json('?' + new URLSearchParams({q, fields:'incompleteSearch,nextPageToken,files(id)',pageSize:10}));
    if (result.incompleteSearch || result.nextPageToken || result.files.length > 1)
      throw Error('Drive found an ambiguous set of files. Check for duplicates before continuing.');
    return result.files[0]?.id;
  }
  async ensureFolder(key, name, parent) {
    return await this.find(key,parent) || (await this.json('?fields=id','POST',{
      name, mimeType:folder, appProperties:{committee:key}, ...(parent ? {parents:[parent]} : {})
    })).id;
  }
  async create(profile) {
    if (await this.find('history')) throw Error('A profile already exists. Reconnect to open it.');
    const root = await this.ensureFolder('root','Couch Committee');
    await this.ensureFolder('backups','backups',root);
    const metadata = {name:'viewing-history.json',parents:[root],appProperties:{committee:'history'}};
    const boundary='committee_'+crypto.randomUUID();
    const part = value => '--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(value)+'\r\n';
    const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',{
      method:'POST',headers:{Authorization:'Bearer '+this.token,'Content-Type':'multipart/related; boundary='+boundary},
      body:part(metadata)+part(profile)+'--'+boundary+'--',signal:AbortSignal.timeout(25000)
    });
    if (!response.ok) throw Error('Could not create viewing history. Reconnect before trying again.');
    return (await response.json()).id;
  }
  async metadata(id) {
    if (!/^[\w-]+$/.test(id)) throw Error('Invalid Drive file.');
    const meta = await this.json('/'+id+'?fields='+fields);
    if (meta.trashed || meta.appProperties?.committee !== 'history') throw Error('Choose the original Couch Committee viewing-history.json.');
    return meta;
  }
  async open(id) {
    let meta = await this.metadata(id);
    for (let attempt=0; attempt<3; attempt++) {
      const response = await this.request('/'+id+'?alt=media');
      const profile = this.validate(await response.json());
      const after = await this.metadata(id);
      if (after.version === meta.version) {
        this.meta = after;
        this.editable = !!(after.ownedByMe && after.capabilities?.canEdit);
        this.saved = structuredClone(profile);
        return profile;
      }
      meta = after;
    }
    throw Error('History is still changing. Please retry.');
  }
  async write(profile) {
    const {id,version,parents} = this.meta;
    const check = async () => {
      const current = await this.metadata(id);
      if (!this.editable || !current.ownedByMe || !current.capabilities?.canEdit) throw Error('Only the file owner can save.');
      if (version !== current.version) {
        const error=Error('Drive has a newer version.');
        error.stale=true;
        throw error;
      }
    };
    await check();
    const day = new Date().toISOString().slice(0,10);
    if (this.backedUp !== day) {
      const root = await this.find('root');
      if (!root || !parents?.includes(root)) throw Error('Return the file to its original Couch Committee folder before saving.');
      const dest = await this.ensureFolder('backups','backups',root);
      if (!await this.find('backup-'+day,dest))
        await this.json('/'+id+'/copy?fields=id','POST',{name:'history-before-'+day+'.json',parents:[dest],appProperties:{committee:'backup-'+day}});
      this.backedUp = day;
      await check();
    }
    try {
      this.meta = await this.json('upload/drive/v3/files/'+id+'?uploadType=media&fields='+fields,'PATCH',profile);
    } catch (error) {
      // A lost upload response does not mean the upload failed. Read before retrying.
      const probe=new Drive(this.token,this.validate);
      const remote=await probe.open(id).catch(()=>null);
      if (!remote || !probe.editable || !equalProfiles(profile,remote)) throw error;
      this.meta=probe.meta;
    }
    this.saved=structuredClone(profile);
  }
}
