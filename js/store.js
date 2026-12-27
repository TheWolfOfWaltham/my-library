// Shared helpers, saved data (db), stored book files (assets) and the copy kept on this device.
'use strict';
const $=id=>document.getElementById(id);
const el=(tag,props={},...kids)=>{const e=document.createElement(tag);for(const[k,v]of Object.entries(props)){if(k==='class')e.className=v;else if(k==='style')Object.assign(e.style,v);else if(k.startsWith('on'))e[k]=v;else if(k.includes('-')||k==='role'||k==='for')e.setAttribute(k,v);else e[k]=v}e.append(...kids.filter(k=>k!=null));return e};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const MB=1048576;
const mb=n=>n<MB/10?'under 0.1 MB':(n/MB).toFixed(n<10*MB?1:0)+' MB';
const uid=()=>[...crypto.getRandomValues(new Uint8Array(9))].map(x=>x.toString(36).padStart(2,'0')).join('').slice(0,14);
const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0};
const local={get(k){try{return JSON.parse(localStorage.getItem('lib-'+k))}catch{return null}},set(k,v){try{localStorage.setItem('lib-'+k,JSON.stringify(v))}catch{}}};
const calm=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
const today=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const spoken=s=>{s=Math.round(s);if(s<60)return s?'under a minute':'0 min';const m=Math.round(s/60);return m<60?m+' min':`${Math.floor(m/60)} h ${m%60} min`};
const problem=e=>e?.message||e?.code||String(e);
let toastTimer;
function toast(text,label,act,ms=5000){const t=$('u-toast');t.replaceChildren(el('span',{textContent:text}));if(label)t.append(el('button',{class:'u-btn u-quiet',textContent:label,onclick:()=>{t.hidden=true;act()}}));t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,ms)}
function ask(title,text,yes,no='Cancel'){return new Promise(done=>{const d=$('u-ask');$('u-ask-t').textContent=title;$('u-ask-p').textContent=text;$('u-ask-y').textContent=yes;$('u-ask-n').textContent=no;d.returnValue='';d.onclose=()=>done(d.returnValue==='yes');d.showModal()})}

const DEVICE=local.get('device')||(()=>{const d=uid();local.set('device',d);return d})();
const DEVICE_NAME=/iPhone/.test(navigator.userAgent)?'iPhone':/iPad/.test(navigator.userAgent)||/Mac/.test(navigator.userAgent)&&navigator.maxTouchPoints>1?'iPad':/Mac/.test(navigator.userAgent)?'Mac':/Windows/.test(navigator.userAgent)?'Windows computer':'other device';

const Store={db:null,assets:null,books:new Map,pos:new Map,days:new Map,shelves:new Map,ready:false,daysReady:false,watchers:new Set,
  async start(){
    const[db,assets]=await Promise.all([claude.use('db'),claude.use('assets')]);
    this.db=db;this.assets=assets;
    if(!db)throw{message:'Your library can only be opened while you are signed in to Claude.'};
    const watch=(name,map,flag)=>db.collection(name).onSnapshot(s=>{map.clear();for(const d of s.docs)map.set(d.id,d.data());if(!s.metadata.fromCache)this[flag]=true;this.tell(name)},e=>{$('u-note').textContent='The library lost its connection. Reload to try again. ('+problem(e)+')';$('u-note').hidden=false});
    watch('books',this.books,'ready');watch('shelves',this.shelves,'shelvesReady');watch('pos',this.pos,'posReady');watch('days',this.days,'daysReady')},
  tell(n){for(const w of this.watchers)w(n)},
  // One write at a time per document. A newer value replaces one that is still waiting.
  queue:new Map,
  save(path,data){const q=this.queue.get(path);if(q){q.next=data;return q.done}
    const job={next:data};this.queue.set(path,job);
    job.done=(async()=>{try{while(job.next){const d=job.next;job.next=null;try{await this.db.doc(path).set(d)}catch(e){if(e.code!=='unavailable')throw e;await sleep(500+Math.random()*900);await this.db.doc(path).set(job.next||d)}}}finally{this.queue.delete(path)}})();
    job.done.catch(e=>toast('A change could not be saved. '+problem(e)));return job.done},
  update(path,data){return this.db.doc(path).update(data).catch(e=>{toast('A change could not be saved. '+problem(e))})},
  async upload(blob,type){for(let i=0;;i++)try{return(await this.assets.upload(blob,{type})).id}catch(e){if(i<5&&(e.code==='rate_limited'||e.code==='store_unavailable'||e.code==='upstream_error'))await sleep(800*2**i);else throw e}},
  async drop(ids){for(const id of ids)for(let i=0;;i++)try{await this.assets.delete(id);break}catch(e){if(i<4&&e.code==='rate_limited')await sleep(800*2**i);else break}},
  seconds(book){let s=0;for(const d of this.days.values())s+=d.b?.[book]||0;return s},
  byDay(){const m=new Map;for(const d of this.days.values())m.set(d.d,(m.get(d.d)||0)+Object.values(d.b||{}).reduce((a,b)=>a+b,0));return m},
  streak(){const m=this.byDay(),d=new Date;let n=0;if(!((m.get(today(d))||0)>=60))d.setDate(d.getDate()-1);while((m.get(today(d))||0)>=60){n++;d.setDate(d.getDate()-1)}return n}
};

// Recently opened books stay on this device in IndexedDB, so they open quickly.
const Shelf={db:null,LIMIT:500*MB,
  open(){return this.db??=new Promise(ok=>{try{const r=indexedDB.open('library',1);r.onupgradeneeded=()=>{r.result.createObjectStore('files');r.result.createObjectStore('meta')};r.onsuccess=()=>ok(r.result);r.onerror=r.onblocked=()=>ok(null)}catch{ok(null)}})},
  async run(store,mode,fn){const db=await this.open();if(!db)return;return new Promise(ok=>{try{const t=db.transaction(store,mode),r=fn(t.objectStore(store));t.oncomplete=()=>ok(r?.result);t.onerror=t.onabort=()=>ok(undefined)}catch{ok(undefined)}})},
  get(id){return this.run('files','readonly',s=>s.get(id))},
  async put(id,book,buf){await this.run('files','readwrite',s=>s.put(buf,id));await this.run('meta','readwrite',s=>s.put({book,size:buf.byteLength,at:Date.now()},id));await this.trim(book)},
  async all(){const db=await this.open();if(!db)return[];return new Promise(ok=>{const out=[],r=db.transaction('meta').objectStore('meta').openCursor();r.onsuccess=()=>{const c=r.result;if(c){out.push({id:c.key,...c.value});c.continue()}else ok(out)};r.onerror=()=>ok(out)})},
  async remove(test){for(const m of await this.all())if(test(m)){await this.run('files','readwrite',s=>s.delete(m.id));await this.run('meta','readwrite',s=>s.delete(m.id))}},
  async trim(keep){let room=this.LIMIT;try{const e=await navigator.storage.estimate();if(e.quota)room=Math.min(room,e.quota*.5)}catch{}
    const all=await this.all();let total=all.reduce((a,m)=>a+m.size,0);if(total<=room)return;
    const last=new Map;for(const m of all)last.set(m.book,Math.max(last.get(m.book)||0,m.at));
    for(const[b]of[...last].sort((a,b)=>a[1]-b[1])){if(b===keep||total<=room)continue;total-=all.filter(m=>m.book===b).reduce((a,m)=>a+m.size,0);await this.remove(m=>m.book===b)}},
  async fetch(id,book,onBytes){let buf=await this.get(id);if(buf){onBytes(buf.byteLength);this.run('meta','readwrite',s=>s.put({book,size:buf.byteLength,at:Date.now()},id));return buf}
    const r=await fetch('_blob/'+id);if(!r.ok)throw{message:r.status===404?'Part of this book is missing from storage.':'The book could not be downloaded ('+r.status+').'};
    const rd=r.body.getReader(),bits=[];for(;;){const{done,value}=await rd.read();if(done)break;bits.push(value);onBytes(value.length)}
    buf=await new Blob(bits).arrayBuffer();this.put(id,book,buf).catch(()=>{});return buf}
};
