// Keeps the app itself on the device so it opens with no connection, and serves book files
// (the _blob/ addresses the reader asks for) from this device, or from Google Drive when a
// piece has not been downloaded here yet.
'use strict';
const VERSION='v3';
const SHELL=['./','index.html','manifest.json','icon-180.png','icon-512.png','config.js','css/app.css','css/reader.css','fonts/reader.woff2','fonts/reader-italic.woff2',
  'js/local.js','js/store.js','js/import.js','js/flip.js','js/reader.js','js/screen.js','js/library.js','js/bridge.js','js/standalone.js',
  'lib/jszip.min.js','lib/purify.min.js','lib/pdf.min.js','lib/pdf.worker.min.js','lib/pdf-lib.min.js'];
const FONTS=/^https:\/\/fonts\.(googleapis|gstatic)\.com\//;

self.addEventListener('install',e=>{e.waitUntil(caches.open('shell-'+VERSION).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('shell-')&&k!=='shell-'+VERSION)await caches.delete(k);await self.clients.claim()})())});

const idb=()=>new Promise((ok,no)=>{const r=indexedDB.open('standalone-library',1);r.onupgradeneeded=()=>{for(const s of['docs','blobs','kv','orig'])r.result.createObjectStore(s)};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const get=(db,store,key)=>new Promise((ok,no)=>{const r=db.transaction(store).objectStore(store).get(key);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const put=(db,store,key,val)=>new Promise((ok,no)=>{const t=db.transaction(store,'readwrite');t.objectStore(store).put(val,key);t.oncomplete=ok;t.onerror=()=>no(t.error)});
const fail=(status,text)=>new Response(text,{status,headers:{'Content-Type':'text/plain'}});

async function blob(id){
  const db=await idb(),have=await get(db,'blobs',id);
  if(have)return new Response(have.b,{headers:{'Content-Type':have.t,'Content-Length':String(have.s),'Cache-Control':'no-store'}});
  const rec=await get(db,'docs','_blobs/'+id),tok=await get(db,'kv','token'),drive=await get(db,'kv','drive');
  if(!rec||rec.del||!rec.d?.f)return fail(404,'missing');
  if(!tok||tok.exp<Date.now()+30000)return fail(401,'connect');
  let r;try{r=await fetch(`${drive?.api||'https://www.googleapis.com'}/drive/v3/files/${rec.d.f}?alt=media`,{headers:{Authorization:'Bearer '+tok.token}})}catch{return fail(503,'offline')}
  if(!r.ok)return fail(r.status===401?401:502,'drive '+r.status);
  const b=await r.blob();await put(db,'blobs',id,{b,t:rec.d.t,s:b.size,at:Date.now()});
  return new Response(b,{headers:{'Content-Type':rec.d.t,'Content-Length':String(b.size)}});
}
// The app shell is served from the device at once and refreshed in the background.
async function shell(req){
  const c=await caches.open('shell-'+VERSION),hit=await c.match(req,{ignoreSearch:true})||(req.mode==='navigate'?await c.match('index.html'):null);
  const fresh=fetch(req).then(r=>{if(r.ok||r.type==='opaque')c.put(req,r.clone());return r}).catch(()=>null);
  return hit||await fresh||fail(503,'offline');
}
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET')return;
  const i=u.pathname.indexOf('/_blob/');
  if(u.origin===location.origin&&i>=0)return e.respondWith(blob(u.pathname.slice(i+7)));
  if(u.origin===location.origin&&u.href.startsWith(self.registration.scope)||FONTS.test(u.href))e.respondWith(shell(e.request));
});
