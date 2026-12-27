// Pieces that only this standalone copy needs: the Drive buttons, saving original files,
// and clearer messages when a book has not been downloaded to this device yet.
'use strict';
// Book pieces already live on the device (see local.js), so the old download cache is not needed.
Shelf.get=async()=>undefined;Shelf.put=async()=>{};Shelf.trim=async()=>{};Shelf.remove=async()=>{};
Shelf.fetch=async(id,book,on)=>{let r;try{r=await fetch('_blob/'+id)}catch{throw{message:'This book could not be read from this device.'}}
  if(!r.ok){const t=await r.text();throw{message:t==='connect'?'This book isn’t downloaded on this device yet. Press Connect Drive, then open it again.':t==='offline'?'This book isn’t downloaded on this device yet. Open it once while you’re online and it will stay here.':t==='missing'?'This book hasn’t finished syncing from the device where you added it. Open the library there while online.':'The book could not be downloaded from Google Drive ('+t+').'}}
  const b=await r.arrayBuffer();on(b.byteLength);return b};

const origKey=(name,size)=>hash(name)+'-'+size;
const add0=Importer.add.bind(Importer);
Importer.add=async(file,step)=>{const t=await add0(file,step);const k=origKey(file.name,file.size);
  if(!file.fromDrive)await L.tx('orig','readwrite',s=>s.put({name:file.name,file},k));
  await L.write('origs/'+k,{name:file.name,size:file.size,at:Date.now()});Sync.soon(1500);return t};

// Books you put in the EPUBs/PDFs folder yourself, such as from your computer.
async function fromDrive(){
  if(!Sync.setup())return toast('Google Drive is not set up for this copy of the app yet.');
  if(!navigator.onLine)return toast('Connect to the internet to see the books in your Drive folder.');
  if(!Sync.live())return Sync.connect();
  const body=el('div',{},el('p',{class:'u-cap',textContent:'Looking in your EPUBs/PDFs folder…'}));panel('From Google Drive',body);
  try{if(!Sync.folder)await Sync.run();
    const fs=(await Sync.find(`'${Sync.folder}' in parents and trashed=false`)).filter(f=>/\.(epub|pdf)$/i.test(f.name)||/epub|pdf/.test(f.mimeType)).sort((a,b)=>a.name.localeCompare(b.name));
    const have=f=>L.docs.has('origs/'+origKey(f.name,+f.size))&&!L.docs.get('origs/'+origKey(f.name,+f.size)).del;
    const fresh=fs.filter(f=>!have(f));
    body.replaceChildren(el('p',{class:'u-cap',textContent:fs.length?`${fs.length} books in the folder, ${fresh.length} not on your shelves yet.`:'The folder has no EPUB or PDF files yet.'}));
    const rows=new Map,list=el('ul',{class:'u-list'});
    for(const f of fs){const st=el('small',{textContent:`${mb(+f.size)}${have(f)?', on your shelves':''}`}),btn=have(f)?null:el('button',{class:'u-btn',type:'button',textContent:'Add',onclick:()=>grab(f)});rows.set(f.id,{st,btn});list.append(el('li',{},el('span',{class:'u-go'},f.name,st),btn))}
    if(fresh.length>1)body.append(el('button',{class:'u-btn',type:'button',textContent:`Add all ${fresh.length}`,onclick:async function(){this.disabled=true;for(const f of fresh)await grab(f)}}));
    body.append(list);
    async function grab(f){const row=rows.get(f.id);if(!row.btn||row.btn.disabled)return;row.btn.disabled=true;
      try{const r=await Sync.api(`/drive/v3/files/${f.id}?alt=media`,{raw:true}),total=+f.size||0,rd=r.body.getReader(),bits=[];let got=0;
        for(;;){const{done,value}=await rd.read();if(done)break;bits.push(value);got+=value.length;row.st.textContent=`Downloading ${total?Math.round(got/total*100)+'%':mb(got)}`}
        const file=new File(bits,f.name,{type:/\.pdf$/i.test(f.name)?'application/pdf':'application/epub+zip'});file.fromDrive=true;
        row.st.textContent='Added to the queue below';row.btn.remove();row.btn=null;Library.add([file])}
      catch(e){row.btn.disabled=false;row.st.textContent='Download failed. '+problem(e)}}}
  catch(e){body.replaceChildren(el('p',{textContent:'The folder could not be read. '+problem(e)}))}}

{const tools=$('u-tools');
  const sync=el('button',{id:'u-sync',class:'u-btn u-quiet',type:'button',onclick(){
    if(!Sync.setup())return toast('Google Drive is not set up for this copy of the app yet.');
    if(!navigator.onLine)return toast('You’re offline. Everything is saved on this device and syncs when you’re back online.',null,null,6000);
    if(!Sync.live())return Sync.connect();
    if(Sync.state==='err')return toast(Sync.err,'Try again',()=>Sync.run(),10000);
    toast(Sync.last?'Last synced at '+new Date(Sync.last).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'.'+(Bridge.state==='err'?' Notes from the Claude app could not be matched. '+Bridge.err:''):'Syncing now.','Sync now',()=>Sync.run())}});
  tools.insertBefore(el('button',{id:'u-drive',class:'u-btn u-quiet',type:'button',textContent:'From Drive',onclick:fromDrive}),$('u-add'));
  tools.insertBefore(sync,$('u-cat'));
  // Two-way sync with the copy inside Claude. Sync.run in local.js decides when a pass happens.
  let own=[],sent=null;const NOTE='Notes from the offline My library app. The copy inside Claude reads them from this file’s description.';
  Bridge.start({auto:false,kick:()=>Sync.soon(1500),
    async read(){const fs=await Sync.api(`/drive/v3/files?q=${encodeURIComponent(`name contains 'My library sync' and trashed=false and 'me' in owners`)}&pageSize=100&fields=files(id,name,description,modifiedTime)`).then(r=>r.files||[]);
      own=fs.filter(f=>f.name.startsWith(Bridge.NAMES.offline));return Bridge.unpack(fs.filter(f=>f.name.startsWith(Bridge.NAMES.claude)).map(f=>f.description))},
    async write(text,h){sent??=await L.kv.get('bridge');if(own.length&&sent===h)return;const parts=await Bridge.pack(text);
      for(let i=0;i<parts.length;i++){const name=Bridge.NAMES.offline+(i?' '+(i+1):'');let id=own.find(f=>f.name===name)?.id;
        if(!id){id=await Sync.send({name,parents:['root']},new Blob([NOTE],{type:'text/plain'}));own.push({id,name})}
        await Sync.api(`/drive/v3/files/${id}?fields=id`,{method:'PATCH',body:JSON.stringify({description:parts[i]}),headers:{'Content-Type':'application/json'}})}
      sent=h;await L.kv.set('bridge',h)}});
  Sync.start()}
