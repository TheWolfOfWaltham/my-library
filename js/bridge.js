// Keeps highlights, notes, bookmarks and reading places the same in both copies of the library:
// the one inside Claude and the offline one. Each copy writes its own small record to the library's
// Google Drive and reads the other's. Books are matched by the fingerprint of the original file.
// For every item the newest change wins, and deletions are remembered so they carry across too.
'use strict';
const Bridge={marks:new Map,gone:new Map,ready:new Set,remote:null,busy:false,again:false,timer:null,due:0,last:0,state:'idle',err:'',link:null,
  NAMES:{claude:'My library sync from Claude',offline:'My library sync from the offline app'},FOLDER:'EPUBs/PDFs',ACCOUNT:'pauldlibrary@gmail.com',CHUNK:7600,
  // link: {read(): the other copy's record or null, write(record, hash)}
  async start(link){this.link=link;while(!Store.db)await sleep(200);const watch=(n,map)=>Store.db.collection(n).onSnapshot(s=>{const first=!this.ready.has(n);map.clear();for(const d of s.docs)map.set(d.id,d.data());if(!s.metadata.fromCache)this.ready.add(n);if(first&&link.kick)link.kick();this.soon(first?1500:6000)},()=>{});
    watch('marks',this.marks);watch('gone',this.gone);Store.watchers.add(n=>{if(n==='books')this.soon(3000);if(n==='pos')this.soon(45000)})},
  set(){return this.ready.has('marks')&&this.ready.has('gone')&&Store.ready&&Store.posReady},
  // A sooner request replaces a later one
  soon(ms){if(!this.link?.auto)return;const at=Date.now()+ms;if(this.timer&&this.due<=at)return;clearTimeout(this.timer);this.due=at;this.timer=setTimeout(()=>{this.timer=null;this.run()},ms)},
  stamp:m=>m.u||m.at||0,
  build(){const sums=new Map([...Store.books].map(([id,b])=>[id,b.sum])),sort=o=>Object.fromEntries(Object.entries(o).sort((a,b)=>a[0]<b[0]?-1:1)),marks={},gone={},pos={};
    for(const[id,m]of this.marks){const sum=sums.get(m.book);if(!sum)continue;const{book,u,...d}=m;marks[id]=[sum,this.stamp(m),d]}
    for(const[id,g]of this.gone)if(!marks[id]||marks[id][1]<=g.at)gone[id]=g.at;
    for(const[id,p]of Store.pos){const sum=sums.get(id);if(sum)pos[sum]={c:p.c,o:p.o,f:p.f,at:p.at,dev:p.dev,name:p.name}}
    return{v:1,marks:sort(marks),gone:sort(gone),pos:sort(pos)}},
  async apply(r){if(!r||r.v!==1)return 0;const ID=/^[a-z0-9]{6,40}$/,num=x=>Number.isFinite(x)&&x>=0,str=(x,n)=>typeof x==='string'?x.slice(0,n):'',ids=new Map([...Store.books].map(([id,b])=>[b.sum,id])),top=Date.now()+864e5;let n=0;
    for(const[id,at]of Object.entries(r.gone||{})){if(!ID.test(id)||!num(at)||at>top||(this.gone.get(id)?.at||0)>=at)continue;const m=this.marks.get(id);if(m&&this.stamp(m)>at)continue;
      this.gone.set(id,{at});await Store.db.doc('gone/'+id).set({at});if(m){this.marks.delete(id);await Store.db.doc('marks/'+id).delete();n++}}
    for(const[id,x]of Object.entries(r.marks||{})){if(!ID.test(id)||!Array.isArray(x))continue;const[sum,u,d]=x,book=ids.get(sum);if(!book||!d||!num(u)||u>top||!num(d.c)||!num(d.o)||!['hl','bm'].includes(d.k))continue;
      if((this.gone.get(id)?.at||0)>=u)continue;const cur=this.marks.get(id);if(cur&&this.stamp(cur)>=u)continue;
      const m={book,k:d.k,c:d.c,o:d.o,text:str(d.text,1200),at:num(d.at)?d.at:u,u};if(d.k==='hl'){if(!num(d.e)||d.e<=d.o)continue;m.e=d.e;m.color=['ye','gr','bl','pk'].includes(d.color)?d.color:'ye';m.note=str(d.note,4000)}
      this.marks.set(id,m);await Store.db.doc('marks/'+id).set(m);n++}
    for(const[sum,p]of Object.entries(r.pos||{})){const id=ids.get(sum);if(!id||!p||!num(p.c)||!num(p.o)||!num(p.at)||p.at>top)continue;const mine=Store.pos.get(id);if((mine?.at||0)>=p.at)continue;
      const q={c:p.c,o:p.o,f:num(p.f)?Math.min(1,p.f):0,at:p.at,dev:str(p.dev,40),name:str(p.name,40)||'other device',r:mine?.r||0,s:mine?.s||0};Store.pos.set(id,q);await Store.db.doc('pos/'+id).set(q);n++}
    return n},
  // One pass: read the other copy, take what is newer there, then save what is newer here.
  async pass(){const r=await this.link.read();if(r)this.remote=r;await this.apply(this.remote);const out=this.build(),text=JSON.stringify(out);await this.link.write(text,hash(text)+'-'+text.length);this.last=Date.now()},
  async run(){if(!this.link)return;if(!this.set())return this.soon(2000);if(this.busy){this.again=true;return}this.busy=true;this.state='sync';this.link.show?.();
    try{await this.pass();this.state='ok';this.err=''}catch(e){this.state='err';this.err=this.link.why?.(e)||problem(e);this.code=e?.code}
    finally{this.busy=false;this.link.show?.();if(this.again){this.again=false;this.soon(3000)}}},
  // Each record is kept in the description of a small Drive file, because the connection inside Claude can
  // change that but not a file's contents. It is compressed and cut into numbered parts to fit.
  async pack(text){const b=new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));
    const all=btoa(s),n=Math.max(1,Math.ceil(all.length/this.CHUNK)),gen=uid();return Array.from({length:n},(_,i)=>`mylib1 ${gen} ${i+1}/${n} `+all.slice(i*this.CHUNK,(i+1)*this.CHUNK))},
  // Returns null while parts from two different saves are mixed. The next pass reads them again.
  async unpack(parts){const p=parts.map(t=>/^mylib1 (\w+) (\d+)\/(\d+) ([\w+/=]*)$/.exec(t||'')).filter(Boolean),a=p.find(x=>x[2]==='1');if(!a)return null;const n=+a[3],set=Array.from({length:n},(_,i)=>p.find(x=>x[1]===a[1]&&+x[2]===i+1));if(set.some(x=>!x))return null;
    const s=atob(set.map(x=>x[4]).join('')),b=Uint8Array.from(s,c=>c.charCodeAt(0));return JSON.parse(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text())}
};
