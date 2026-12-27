// Storage for the standalone library. Everything is saved on this device first, in IndexedDB,
// so the app works with no connection. When Google Drive is connected it syncs:
//   - the book files you add go to the "EPUBs/PDFs" folder, unchanged
//   - the prepared copies the reader uses, and one library.json with your shelves, places,
//     highlights, notes and reading time, go to the app's hidden Drive folder
// The rest of the app talks to this file through the same small interface it used inside Claude.
'use strict';
const CFG=Object.assign({clientId:'',account:'pauldlibrary@gmail.com',folder:'EPUBs/PDFs',api:'https://www.googleapis.com',gsi:'https://accounts.google.com/gsi/client'},window.LIB_CONFIG||{});
const SCOPES='https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/drive.appdata';

const L={idb:null,docs:new Map,subs:new Set,changed:new Set,
  open(){return this.idb??=new Promise((ok,no)=>{const r=indexedDB.open('standalone-library',1);r.onupgradeneeded=()=>{for(const s of['docs','blobs','kv','orig'])r.result.createObjectStore(s)};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})},
  async tx(store,mode,fn){const db=await this.open();return new Promise((ok,no)=>{const t=db.transaction(store,mode);let r;try{r=fn(t.objectStore(store))}catch(e){no(e);return}t.oncomplete=()=>ok(r&&'result'in r?r.result:undefined);t.onerror=t.onabort=()=>no(t.error||new Error('Storage failed'))})},
  async entries(store,withValues=true){const db=await this.open();return new Promise((ok,no)=>{const out=[],r=db.transaction(store).objectStore(store)[withValues?'openCursor':'openKeyCursor']();r.onsuccess=()=>{const c=r.result;if(!c)return ok(out);out.push([c.key,withValues?c.value:null]);c.continue()};r.onerror=()=>no(r.error)})},
  kv:{get:k=>L.tx('kv','readonly',s=>s.get(k)),set:(k,v)=>L.tx('kv','readwrite',s=>s.put(v,k))},
  async load(){for(const[k,v]of await this.entries('docs'))this.docs.set(k,v)},
  // A record is {d: data, at: time, del: 1 when deleted}. The newest record wins when devices merge.
  async write(path,data,del){const prev=this.docs.get(path),rec={d:del?null:structuredClone(data),at:Math.max(Date.now(),(prev?.at||0)+1)};if(del)rec.del=1;
    this.docs.set(path,rec);await this.tx('docs','readwrite',s=>s.put(rec,path));this.ping(path);Sync.soon(/^(pos|days)\//.test(path)?25000:4000)},
  async take(path,rec){this.docs.set(path,rec);await this.tx('docs','readwrite',s=>s.put(rec,path));this.ping(path)},
  ping(path){this.changed.add(path.split('/')[0]);if(this.changed.size===1)queueMicrotask(()=>{const c=new Set(this.changed);this.changed.clear();for(const s of this.subs)if(c.has(s.c))try{s.n(s.q.pick())}catch(e){console.error(e)}})},
  ready:null
};
const merge=(a,b)=>{const o={...a};for(const[k,v]of Object.entries(b)){if(v&&typeof v==='object'&&!Array.isArray(v)&&o[k]&&typeof o[k]==='object'&&!Array.isArray(o[k]))o[k]=merge(o[k],v);else o[k]=v}return o};
const META={fromCache:false,hasPendingWrites:false};
const snap=(id,d)=>({id,exists:d!=null,data:()=>d??undefined,metadata:META});
const query=(c,f=[])=>({path:c,where:(k,o,v)=>query(c,[...f,[k,v]]),orderBy(){return this},limit(){return this},
  pick(){const docs=[];for(const[p,r]of L.docs){if(r.del)continue;const i=p.indexOf('/');if(p.slice(0,i)!==c||p.indexOf('/',i+1)>=0)continue;if(f.every(([k,v])=>r.d[k]===v))docs.push(snap(p.slice(i+1),r.d))}docs.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);return{docs,size:docs.length,empty:!docs.length,metadata:META,docChanges:()=>[]}},
  async get(){return this.pick()},
  onSnapshot(n){const s={c,q:this,n};L.subs.add(s);queueMicrotask(()=>{if(L.subs.has(s))n(this.pick())});return()=>L.subs.delete(s)},
  doc:id=>ref(c+'/'+(id||uid())),add:async d=>{const r=ref(c+'/'+uid());await r.set(d);return r}});
const ref=p=>({id:p.split('/').pop(),path:p,
  async get(){const r=L.docs.get(p);return snap(p.split('/').pop(),r&&!r.del?r.d:null)},
  set:d=>L.write(p,d),
  async update(d){const r=L.docs.get(p);if(!r||r.del)throw{code:'invalid_argument',message:'Nothing is saved at '+p};await L.write(p,merge(r.d,d))},
  async delete(){const r=L.docs.get(p);if(r&&!r.del)await L.write(p,null,true)},
  collection:x=>query(p+'/'+x)});
const DB={doc:ref,collection:c=>query(c)};

const hex=()=>[...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,'0')).join('');
const ASSETS={
  async upload(blob,o){const type=o?.type||blob.type,id=hex();await L.tx('blobs','readwrite',s=>s.put({b:blob,t:type,s:blob.size,at:Date.now()},id));Sync.soon();return{id,url:'_blob/'+id,sizeBytes:blob.size,contentType:type}},
  async list(){const assets=[];let bytes=0;for(const[id]of await L.entries('blobs',false)){const r=L.docs.get('_blobs/'+id),v=r&&!r.del?{s:r.d.s,t:r.d.t,at:r.at}:await L.tx('blobs','readonly',s=>s.get(id));if(!v)continue;bytes+=v.s;assets.push({id,url:'_blob/'+id,contentType:v.t,sizeBytes:v.s,createdAt:new Date(v.at).toISOString()})}
    let max=4*1024**3;try{const e=await navigator.storage.estimate();if(e.quota)max=e.quota}catch{}
    return{assets,usage:{files:assets.length,bytes,maxFiles:1e6,maxBytes:max}}},
  // The Drive copy goes on the next sync. Nothing is touched in the EPUBs/PDFs folder.
  async delete(id){await L.tx('blobs','readwrite',s=>s.delete(id));const r=L.docs.get('_blobs/'+id);if(r&&!r.del)await L.write('_blobs/'+id,{...r.d,rm:1});return{deleted:true}}
};
window.claude={use:async n=>{await L.ready;return n==='db'?DB:n==='assets'?ASSETS:null}};

// ---------- Google Drive ----------
const Sync={BIG:5*1024*1024,token:null,exp:0,state:'idle',err:'',last:0,busy:false,again:false,checked:false,folder:null,dataId:null,timer:null,
  setup:()=>!!CFG.clientId,
  live(){return navigator.onLine&&this.token&&Date.now()<this.exp-60000},
  // Places and reading time change constantly, so they wait longer than notes do. The sooner request wins.
  soon(ms=4000){const at=Date.now()+ms;if(this.timer&&this.due<=at)return;clearTimeout(this.timer);this.due=at;this.timer=setTimeout(()=>{this.timer=null;this.run()},ms)},
  async api(path,o={}){if(!this.live())throw{code:'auth',message:'Google Drive needs to be connected again.'};
    const r=await fetch(CFG.api+path,{method:o.method||'GET',body:o.body,headers:{Authorization:'Bearer '+this.token,...(o.headers||{})}});
    if(r.status===401){this.token=null;await L.kv.set('token',null);throw{code:'auth',message:'Google sign-in expired. Press Connect Drive.'}}
    if(r.status===404&&o.gone)return null;
    if(!r.ok)throw{message:`Google Drive answered ${r.status}. ${(await r.text()).replace(/\s+/g,' ').slice(0,160)}`};
    return o.raw?r:r.status===204?null:r.json()},
  find(q,space){return this.api(`/drive/v3/files?q=${encodeURIComponent(q)}${space?'&spaces='+space:''}&pageSize=1000&fields=files(id,name,size,md5Checksum,mimeType,modifiedTime,parents)`).then(r=>r.files||[])},
  esc:s=>s.replace(/\\/g,'\\\\').replace(/'/g,"\\'"),
  // Small files go in one request. Large ones use Drive's resumable upload, which is safer on a phone connection.
  async send(meta,blob,id){const type=blob.type||'application/octet-stream';
    if(blob.size>this.BIG&&!id){const r=await this.api('/upload/drive/v3/files?uploadType=resumable&fields=id',{method:'POST',raw:true,body:JSON.stringify(meta),headers:{'Content-Type':'application/json; charset=UTF-8','X-Upload-Content-Type':type,'X-Upload-Content-Length':String(blob.size)}});
      const at=r.headers.get('Location');if(at){const u=await fetch(at,{method:'PUT',body:blob,headers:{'Content-Type':type}});if(!u.ok)throw{message:'A large upload to Google Drive failed ('+u.status+').'};return(await u.json()).id}}
    if(id)return(await this.api(`/upload/drive/v3/files/${id}?uploadType=media&fields=id`,{method:'PATCH',body:blob,headers:{'Content-Type':type}})).id;
    const b='x'+hex(),body=new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,JSON.stringify(meta),`\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n`,blob,`\r\n--${b}--`]);
    return(await this.api('/upload/drive/v3/files?uploadType=multipart&fields=id',{method:'POST',body,headers:{'Content-Type':'multipart/related; boundary='+b}})).id},
  // The sign-in code loads early: Safari blocks a sign-in window that opens long after the tap.
  async start(){this.seen=await L.kv.get('signedIn');const early=()=>{if(this.setup()&&navigator.onLine)this.script().catch(()=>{})};early();addEventListener('online',early);const t=await L.kv.get('token');if(t&&t.exp>Date.now()+60000){this.token=t.token;this.exp=t.exp}this.show();
    addEventListener('online',()=>{this.show();this.run()});addEventListener('offline',()=>this.show());
    document.addEventListener('visibilitychange',()=>{this.run()});setInterval(()=>{if(!document.hidden)this.run()},60000);this.run()},
  script(){return this.gis??=new Promise((ok,no)=>{const s=document.createElement('script');s.src=CFG.gsi;s.onload=ok;s.onerror=()=>{this.gis=null;no({message:'Google sign-in could not load. Check your connection.'})};document.head.append(s)})},
  // Google shows its own sign-in window. The token lasts about an hour, then Drive asks again.
  async connect(){if(!this.setup())return toast('Google Drive is not set up for this copy of the app yet.');if(!navigator.onLine)return toast('Connect to the internet to sign in to Google Drive.');
    try{await this.script()}catch(e){return toast(problem(e))}
    const seen=this.seen;
    google.accounts.oauth2.initTokenClient({client_id:CFG.clientId,scope:SCOPES,hint:CFG.account,login_hint:CFG.account,callback:async r=>{
      if(!r.access_token)return toast('Google Drive was not connected.');
      if(!SCOPES.split(' ').every(s=>google.accounts.oauth2.hasGrantedAllScopes?google.accounts.oauth2.hasGrantedAllScopes(r,s):true)){toast('Allow both Drive permissions so the library can sync.');return}
      this.token=r.access_token;this.exp=Date.now()+(+r.expires_in||3600)*1000;this.checked=false;await L.kv.set('token',{token:this.token,exp:this.exp});this.seen=1;await L.kv.set('signedIn',1);this.run(0)},
      error_callback:e=>toast(e?.type==='popup_closed'?'Google sign-in was closed.':'Google sign-in failed.')}).requestAccessToken({prompt:seen?'':'consent'})},
  async run(){if(!this.setup()||!this.live())return this.show();if(this.busy){this.again=true;return}this.busy=true;this.state='sync';this.show();
    try{
      if(!this.checked){const a=await this.api('/drive/v3/about?fields=user(emailAddress)'),who=(a.user?.emailAddress||'').toLowerCase();
        if(who!==CFG.account){this.token=null;await L.kv.set('token',null);throw{message:`Drive is signed in as ${who}. This library only uses ${CFG.account}, so nothing was synced.`}}this.checked=true}
      if(!this.folder){const f=await this.find(`name='${this.esc(CFG.folder)}' and mimeType='application/vnd.google-apps.folder' and trashed=false and 'me' in owners`);
        this.folder=f[0]?.id||(await this.api('/drive/v3/files?fields=id',{method:'POST',body:JSON.stringify({name:CFG.folder,mimeType:'application/vnd.google-apps.folder'}),headers:{'Content-Type':'application/json'}})).id}
      // 1. Bring in what other devices saved.
      const df=await this.find("name='library.json' and trashed=false",'appDataFolder');this.dataId=df[0]?.id||null;
      const remote=this.dataId?(await this.api(`/drive/v3/files/${this.dataId}?alt=media`,{raw:true}).then(r=>r.json()).catch(()=>({docs:{}}))).docs||{}:{};
      for(const[p,r]of Object.entries(remote)){const l=L.docs.get(p);if(!l||r.at>l.at){await L.take(p,r);if(p.startsWith('_blobs/')&&(r.del||r.d?.rm))await L.tx('blobs','readwrite',s=>s.delete(p.slice(7)))}}
      // Match notes and places with the copy of the library inside Claude. A problem here never stops the main sync.
      if(typeof Bridge!=='undefined'&&Bridge.set())try{await Bridge.pass();Bridge.state='ok';Bridge.err=''}catch(e){if(e.code==='auth')throw e;Bridge.state='err';Bridge.err=problem(e)}
      // 2. Send book pieces this device made.
      // Only the names are listed here. Reading every stored book on each sync can crash an iPad.
      for(const[id]of await L.entries('blobs',false)){const d=L.docs.get('_blobs/'+id);if(d){if(d.del||d.d.rm)await L.tx('blobs','readwrite',s=>s.delete(id));continue}const v=await L.tx('blobs','readonly',s=>s.get(id));if(!v)continue;this.note(`Uploading ${mb(v.s)}`);
        const f=await this.send({name:id,parents:['appDataFolder']},v.b.type?v.b:new Blob([v.b],{type:v.t}));
        if(!await L.tx('blobs','readonly',s=>s.getKey(id))){await this.api('/drive/v3/files/'+f,{method:'DELETE',gone:1});continue}
        await L.write('_blobs/'+id,{f,t:v.t,s:v.s})}
      // 3. Remove pieces of books you removed.
      for(const[p,r]of L.docs)if(p.startsWith('_blobs/')&&!r.del&&r.d.rm===1){await this.api('/drive/v3/files/'+r.d.f,{method:'DELETE',gone:1});await L.write(p,null,true)}
      // 4. Put the original files of new books into EPUBs/PDFs.
      for(const[k,o]of await L.entries('orig')){this.note('Saving '+o.name+' to Drive');
        const there=await this.find(`'${this.folder}' in parents and name='${this.esc(o.name)}' and trashed=false`);
        if(!there.some(x=>+x.size===o.file.size))await this.send({name:o.name,parents:[this.folder]},o.file);await L.tx('orig','readwrite',s=>s.delete(k))}
      // 5. Send the merged library back if this device knows anything newer.
      let newer=!this.dataId;for(const[p,r]of L.docs)if(!remote[p]||r.at>remote[p].at){newer=true;break}
      if(newer){const out={v:1,saved:new Date().toISOString(),docs:Object.fromEntries(L.docs)},blob=new Blob([JSON.stringify(out)],{type:'application/json'});this.dataId=await this.send(this.dataId?{}:{name:'library.json',parents:['appDataFolder']},blob,this.dataId||undefined)}
      this.last=Date.now();this.state='ok';this.err=''}
    catch(e){this.state=e.code==='auth'?'idle':'err';this.err=problem(e)}
    finally{this.busy=false;this.show();if(this.again){this.again=false;this.soon(500)}}},
  note(t){const b=document.getElementById('u-sync');if(b)b.textContent=t},
  show(){const b=document.getElementById('u-sync');if(!b)return;let t;
    if(!this.setup())t='Drive not set up';else if(!navigator.onLine)t='Offline, saved here';else if(!this.live())t='Connect Drive';else if(this.busy)t='Syncing';else if(this.state==='err')t='Sync problem';else t=this.last?'Synced':'Connected';
    b.textContent=t;b.dataset.state=this.state}
};
L.ready=(async()=>{
  await L.load();
  try{navigator.storage?.persist?.()}catch{}
  if('serviceWorker'in navigator){try{await navigator.serviceWorker.register('sw.js');
    // Book pieces and pictures are served to the page by the service worker, so it must be in charge first.
    if(!navigator.serviceWorker.controller)await Promise.race([new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',r,{once:true})),new Promise(r=>setTimeout(r,4000))]);
    if(!navigator.serviceWorker.controller&&!sessionStorage.getItem('sw-reload')){sessionStorage.setItem('sw-reload','1');location.reload();await new Promise(()=>{})}}catch(e){console.error(e)}}
  await L.kv.set('drive',{api:CFG.api});
})();
