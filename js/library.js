// The bookcase, the reading table, the catalogue and adding books.
'use strict';
const HUES=['#5a1a1a','#1d3b2c','#1c2c4a','#7a4a22','#3c1f3a','#23211f','#4d4a24','#2f4450','#6b2a14','#8a6a3a','#14403f','#451424'],FOILS=['#ffe39a','#f6cf73','#f4f5f8'];
const look=b=>{const h=hash(b.title+b.author+b.added),hue=HUES[h%12];return{hue,foil:h%12===9?'#2b1a0c':FOILS[(h>>5)%5>3?2:(h>>5)%2],lab:HUES[(h%12+3+(h>>8)%5)%12],
  w:Math.round(Math.min(82,40+Math.sqrt((b.chars||1)/1000)*1.25+(h>>11)%6)),hgt:188+(h>>14)%46,cloth:(h>>4)%3===0,label:(h>>7)%3===0&&h%12!==9,bands:2+(h>>9)%3}};
const DEV=matchMedia('(prefers-color-scheme:light)');
const Library={BASE:{general:['General',1000]},OLD:new Set(['reading','unread','finished']),
  shelves(){const out=[];for(const[k,[n,o]]of Object.entries(this.BASE)){const s=Store.shelves.get(k);out.push({id:k,name:s?.name||n,order:s?.order??o,status:true})}for(const[id,s]of Store.shelves)if(!this.BASE[id]&&!this.OLD.has(id))out.push({id,name:s.name||'Shelf',order:s.order??0,status:false});return out.sort((a,b)=>a.order-b.order)},
  placed(b){return!!(b.shelf&&!this.BASE[b.shelf]&&!this.OLD.has(b.shelf)&&Store.shelves.has(b.shelf))},
  setShelf(id,d){Store.shelves.set(id,d);Store.save('shelves/'+id,d);redraw()},
  fillWhich(){const sel=$('u-which'),list=this.shelves(),sig=list.map(s=>s.id+':'+s.name).join('|');if(sel.dataset.sig===sig)return;const v=sel.value;sel.dataset.sig=sig;sel.replaceChildren(el('option',{value:'all',textContent:'All shelves'}),...list.map(s=>el('option',{value:s.id,textContent:s.name})));sel.value=list.some(s=>s.id===v)?v:'all'},
  mode:'day',MODES:['day','sepia','calm','night'],NAMES:{day:'Day',sepia:'Sepia',calm:'Calm',night:'Night'},
  setMode(m,keep=true){this.mode=m;document.documentElement.dataset.mode=m;$('u-lampname').textContent=this.NAMES[m];$('u-lamp').setAttribute('aria-label',`Light: ${this.NAMES[m]}. Change the light`);const d=DARK.includes(m);if(keep){Prefs.mode=m;Prefs[d?'dk':'lt']=m;if(Prefs.look!=='Match Device'||keep==='pick'&&d===DEV.matches)Prefs.look=d?'Dark':'Light';savePrefs()}},
  first(){return Prefs.look==='Match Device'?(DEV.matches?Prefs.lt:Prefs.dk):this.MODES.includes(Prefs.mode)?Prefs.mode:'day'},
  cover(b){const k=look(b),c=el('div',{class:'u-cov'});c.style.setProperty('--hue',k.hue);c.style.setProperty('--foil',k.foil);c.append(el('span',{textContent:b.title}));if(b.cover)c.append(el('img',{src:'_blob/'+b.cover,alt:'',onerror(){this.remove()}}));return c},
  spine(id,b,tag='button'){const k=look(b),s=el(tag,{class:'u-spine'+(k.cloth?' u-cloth':'')+(k.label?' u-lab':''),style:{width:k.w+'px',height:k.hgt+'px'}});
    if(tag==='button'){s.type='button';s.dataset.book=id;s.setAttribute('aria-label',b.title+(b.author?', by '+b.author:''));s.onclick=()=>{if(s.held){s.held=false;return}this.take(id,s)};let ht,hx=0,hy=0;s.onpointerdown=e=>{if(e.button)return;s.held=false;hx=e.clientX;hy=e.clientY;clearTimeout(ht);ht=setTimeout(()=>{s.held=true;navigator.vibrate?.(15);this.move(id)},550)};s.onpointermove=e=>{if(Math.hypot(e.clientX-hx,e.clientY-hy)>10)clearTimeout(ht)};s.onpointerup=s.onpointercancel=s.onpointerleave=()=>clearTimeout(ht);s.oncontextmenu=e=>{e.preventDefault();clearTimeout(ht);s.held=false;this.move(id)}}
    for(const[n,v]of[['--hue',k.hue],['--foil',k.foil],['--lab',k.lab]])s.style.setProperty(n,v);
    for(const y of[14,...(k.bands>2?[22]:[])])s.append(el('i',{style:{top:y+'px'}}));s.append(el('i',{style:{bottom:'62px'}}));
    const short=b.title.split(/[:(]\s/)[0].trim(),room=k.hgt-32-70-(k.label?12:0),lines=k.w>=62?3:k.w>=46?2:1;let f=Math.min(17,k.w*.42/(lines>1?1.15:1));while(f>10&&short.length*f*.6>room*lines*.92)f-=.5;
    const t=el('b',{textContent:short});t.style.fontSize=f+'px';t.style.maxWidth=k.w-8+'px';s.append(t);if(b.author)s.append(el('em',{textContent:b.author.split(',')[0].trim().split(/\s+/).pop()}));return s},
  list(){const q=$('u-find').value.trim().toLowerCase(),by=$('u-sort').value,at=id=>Store.pos.get(id)?.at||0,sur=b=>(b.author||'~').split(',')[0].trim().split(/\s+/).pop(),ttl=b=>b.title.replace(/^(the|an?)\s+/i,'');
    return[...Store.books].filter(([,b])=>!q||(b.title+' '+b.author).toLowerCase().includes(q)).sort(([x,a],[y,b])=>by==='title'?ttl(a).localeCompare(ttl(b)):by==='author'?sur(a).localeCompare(sur(b))||ttl(a).localeCompare(ttl(b)):at(y)-at(x)||b.added-a.added)},
  draw(){
    this.fillWhich();const box=$('u-case'),all=this.list(),which=$('u-which').value,q=$('u-find').value.trim(),room=Math.max(180,box.clientWidth-28-34),rows=[];
    for(const{id:sid,name,status}of this.shelves()){if(which!=='all'&&which!==sid)continue;const bs=all.filter(([,b])=>status?!this.placed(b):b.shelf===sid);if(!bs.length&&(status||q))continue;
      let row=[],w=0,first=true;const push=()=>{rows.push({row,name:first?name:'',sid:first?sid:null,label:name});first=false;row=[];w=0};
      for(const[id,b]of bs){const t=look(b).w+2;if(w+t>room&&row.length)push();row.push(this.spine(id,b));w+=t}push()}
    const note=$('u-note');if(Store.ready){note.hidden=!!all.length;if(!Store.books.size)note.textContent='The shelves are empty. Press Add Book, or drop EPUB and PDF files anywhere on this page.';else if(!all.length)note.textContent=`No books match “${q}”.`;else if(!rows.length){note.hidden=false;note.textContent='This shelf is empty.'}}
    const least=Math.max(2,Math.ceil((innerHeight-250)/274));while(rows.length<least)rows.push({row:[],name:''});
    box.replaceChildren(...rows.flatMap(({row,name,sid,label})=>[el('div',{class:'u-row'},...row,row.length?el('div',{class:'u-end'}):null),el('div',{class:'u-board'},name?el('button',{class:'u-plate',type:'button',textContent:name,title:'Rename this shelf','aria-label':`Rename the ${label} shelf`,onclick:()=>this.rename(sid)}):null)]));
    this.table()},
  move(id){const b=Store.books.get(id);if(!b)return;const now=this.placed(b)?b.shelf:'general';
    panel('Move to a shelf',el('div',{},el('p',{class:'u-cap',textContent:`Choose a shelf for “${b.title}”.`}),el('ul',{class:'u-list'},...this.shelves().map(s=>{const g=el('button',{class:'u-go',type:'button',textContent:s.name,onclick:()=>{Store.update('books/'+id,{shelf:s.status?'':s.id});$('u-panel').close();toast(`Moved to ${s.name}.`,null,null,1800)}});if(s.id===now)g.setAttribute('aria-current','true');return el('li',{},g)}))))},
  rename(sid){const s=this.shelves().find(x=>x.id===sid);if(!s)return;const inp=el('input',{class:'u-in',value:s.name,'aria-label':'Shelf name',style:{flex:'1 1 200px'}}),save=()=>{const v=inp.value.trim();if(v&&v!==s.name)this.setShelf(sid,{name:v,order:s.order});$('u-panel').close()};inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();save()}};
    panel('Rename shelf',el('div',{},el('div',{class:'u-line'},inp,el('button',{class:'u-btn',type:'button',textContent:'Save',onclick:save})),el('p',{class:'u-cap',style:{marginTop:'12px'},textContent:'You can also add, reorder and remove shelves in Catalogue.'})));inp.focus();inp.select()},
  table(){const cur=[...Store.books].filter(([id,b])=>b.status==='reading'&&Store.pos.has(id)).sort((a,b)=>Store.pos.get(b[0]).at-Store.pos.get(a[0]).at)[0],box=$('u-current');
    if(!cur){box.replaceChildren(el('div',{},el('p',{textContent:Store.books.size?'Pick a book from the shelf':''})));return}
    const[id,b]=cur,p=Store.pos.get(id),c=this.cover(b);box.replaceChildren(c,el('div',{},el('p',{textContent:b.title}),el('p',{textContent:`${Math.round((p.f||0)*100)}% read, ${spoken(Store.seconds(id))} so far`})),el('button',{class:'u-btn',type:'button',textContent:'Continue',onclick:()=>this.take(id,c)}))},

  // Slide the book out, turn it to its cover, wait for it to load, then open it.
  async take(id,from){if(this.taking)return;this.taking=true;const b=Store.books.get(id);
    try{
      let read=()=>{};const load=Reader.load(id,b,f=>read(f));load.catch(()=>{});
      if(calm()){$('u-note').hidden=false;$('u-note').textContent='Opening '+b.title+'…';await load;$('u-note').hidden=true;Reader.show();return}
      const r=from.getBoundingClientRect(),h=Math.min(innerHeight*.6,540,innerWidth*1.05),w=h*.68,s0=r.height/h,t=look(b).w/look(b).hgt*h,spine=from.classList.contains('u-spine'),box=el('div',{class:'u-box',style:{width:t+'px',height:h+'px'}}),face=el('div',{class:'u-face',style:{left:t+'px',width:w+'px'}}),cov=this.cover(b),sp=this.spine(id,b,'div');
      sp.style.zoom=1;face.append(el('div',{class:'u-leaves'}),cov);box.append(sp,face);
      const k=h/look(b).hgt;sp.querySelector('b').style.fontSize=parseFloat(sp.querySelector('b').style.fontSize)*k+'px';sp.querySelector('b').style.maxWidth='none';
      const veil=el('div',{class:'u-veil'}),bar=el('progress',{max:1,value:0}),wait=el('div',{class:'u-wait',style:{top:innerHeight/2+h/2+22+'px'},hidden:true},bar,el('div',{textContent:'Fetching the book'})),take=$('u-take');
      take.replaceChildren(veil,box,wait);take.hidden=false;from.style.visibility='hidden';read=f=>{bar.value=f};
      const y0=r.top+r.height/2-h/2,cx=(innerWidth-w)/2,cy=(innerHeight-h)/2,T=(x,y,s,a)=>`translate(${x}px,${y}px) scale(${s}) rotateY(${a}deg)`;
      veil.animate([{opacity:0},{opacity:.82}],{duration:800,fill:'forwards'});
      if(spine){await box.animate([{transform:T(r.left,y0,s0,0)},{transform:T(r.left-4,y0-26,s0*1.1,0)}],{duration:260,easing:'ease-out',fill:'forwards'}).finished;
        await box.animate([{transform:T(r.left-4,y0-26,s0*1.1,0)},{transform:T(cx,cy,1,-90)}],{duration:760,easing:'cubic-bezier(.45,.05,.25,1)',fill:'forwards'}).finished}
      else await box.animate([{transform:T(r.left,y0,s0,-90)},{transform:T(cx,cy,1,-90)}],{duration:520,easing:'cubic-bezier(.45,.05,.25,1)',fill:'forwards'}).finished;
      const late=setTimeout(()=>wait.hidden=false,150);await load.finally(()=>clearTimeout(late));wait.hidden=true;
      await cov.animate([{transform:'rotateY(0)'},{transform:'rotateY(-150deg)'}],{duration:520,easing:'ease-in-out',fill:'forwards'}).finished;
      Reader.show();await take.animate([{opacity:1},{opacity:0}],{duration:260,fill:'forwards'}).finished;
    }catch(e){Reader.close();toast(`“${b.title}” could not be opened. ${problem(e)}`,'Try again',()=>this.take(id,document.querySelector(`[data-book="${id}"]`)||$('u-current')),9000)}
    finally{const t=$('u-take');t.hidden=true;t.getAnimations().forEach(a=>a.cancel());t.replaceChildren();from.style.visibility='';this.taking=false}},

  // Adding books, one at a time so that a tablet does not run out of memory.
  jobs:[],busy:false,
  add(files){for(const f of files){const p=el('progress',{max:1,value:0}),s=el('p',{textContent:'Waiting'}),card=el('div',{class:'u-card u-job'},el('p',{textContent:f.name}),p,s);$('u-tray').append(card);this.jobs.push({f,p,s,card})}this.next()},
  async next(){if(this.busy)return;this.busy=true;for(let j;j=this.jobs.shift();){
      try{if(!Store.ready)throw{message:'The library is still opening. Try again in a moment.'};if(!Store.assets)throw{message:'This view can’t save files. Open the library while signed in to Claude.'};
        const t=await Importer.add(j.f,(m,v)=>{j.s.textContent=m;j.p.value=v});j.p.value=1;j.s.textContent=`“${t}” is on the shelf.`;setTimeout(()=>j.card.remove(),4500)}
      catch(e){j.p.remove();j.s.textContent=e.code==='quota_or_state'||e.code==='quota_exceeded'?'The library is full. Remove a book in the Catalogue and try again.':problem(e);j.card.append(el('button',{class:'u-btn u-quiet',type:'button',textContent:'Dismiss',onclick:()=>j.card.remove()}))}}
    this.busy=false},

  async catalogue(){const body=el('div');panel('Catalogue',body);
    const m=Store.byDay(),days=Array.from({length:14},(_,i)=>{const d=new Date;d.setDate(d.getDate()-13+i);return[d,m.get(today(d))||0]}),top=Math.max(60,...days.map(d=>d[1])),sum=[...m.values()].reduce((a,b)=>a+b,0),n=Store.streak(),fig=(v,l)=>el('div',{},el('b',{textContent:v}),l);
    body.append(el('div',{class:'u-figs'},fig(spoken(days[13][1]),'read today'),fig(spoken(sum),'read in total'),fig(n===1?'1 day':n+' days','current streak')));
    if(sum)body.append(el('div',{class:'u-days','aria-hidden':'true'},...days.map(([d,s])=>el('i',{style:{height:100*s/top+'%'},title:`${d.toLocaleDateString()}: ${spoken(s)}`}))),el('p',{class:'u-cap',textContent:'Reading time over the last 14 days. The tallest bar is '+spoken(Math.max(...days.map(d=>d[1])))+'.'}));
    const places=[],shelfBox=el('div'),fillPlaces=()=>{const cs=this.shelves().filter(s=>!s.status);for(const p of places){const v=p.dataset.v;p.replaceChildren(el('option',{value:'',textContent:'Shelf: General'}),...cs.map(s=>el('option',{value:s.id,textContent:'Shelf: '+s.name})));p.value=cs.some(s=>s.id===v)?v:''}};
    const drawShelves=()=>{const list=this.shelves(),reorder=ids=>ids.forEach((sid,i)=>{const s=list.find(x=>x.id===sid);this.setShelf(sid,{name:s.name,order:i})}),mv=(i,d)=>{const ids=list.map(x=>x.id);[ids[i],ids[i+d]]=[ids[i+d],ids[i]];reorder(ids);drawShelves()};
      const nn=el('input',{class:'u-in',placeholder:'New shelf name','aria-label':'New shelf name',onkeydown:e=>{if(e.key==='Enter'){e.preventDefault();add()}}}),add=()=>{const v=nn.value.trim();if(!v)return;this.setShelf(uid(),{name:v,order:Math.min(1000,...list.map(s=>s.order))-1});drawShelves();fillPlaces()};
      shelfBox.replaceChildren(el('ul',{class:'u-list'},...list.map((s,i)=>el('li',{style:{alignItems:'center',flexWrap:'wrap',padding:'6px 0'}},
        el('input',{class:'u-in',value:s.name,'aria-label':'Shelf name',style:{flex:'1 1 180px'},onchange:e=>{const v=e.target.value.trim();if(!v){e.target.value=s.name;return}this.setShelf(s.id,{name:v,order:s.order});fillPlaces()}}),
        el('button',{class:'u-btn u-quiet',type:'button',textContent:'Up',disabled:!i,'aria-label':`Move ${s.name} up`,onclick:()=>mv(i,-1)}),
        el('button',{class:'u-btn u-quiet',type:'button',textContent:'Down',disabled:i===list.length-1,'aria-label':`Move ${s.name} down`,onclick:()=>mv(i,1)}),
        s.status?null:el('button',{class:'u-btn u-quiet',type:'button',textContent:'Remove','aria-label':`Remove the ${s.name} shelf`,onclick:async()=>{if(!await ask(`Remove the “${s.name}” shelf?`,'Its books go back to the General shelf. No books are deleted.','Remove shelf','Keep it'))return;Store.shelves.delete(s.id);Store.db.doc('shelves/'+s.id).delete().catch(e=>toast('The shelf could not be removed. '+problem(e)));for(const[bid,b]of Store.books)if(b.shelf===s.id)Store.update('books/'+bid,{shelf:''});drawShelves();fillPlaces();redraw()}})))),
        el('div',{class:'u-line',style:{marginTop:'10px'}},nn,el('button',{class:'u-btn',type:'button',textContent:'Add shelf',onclick:()=>add()})))};
    drawShelves();body.append(el('h3',{class:'u-nh',textContent:'Shelves'}),shelfBox,el('p',{class:'u-cap',textContent:'Use the Shelf menu beside each book below to place it on a shelf of your own.'}),el('h3',{class:'u-nh',textContent:'Books'}));
    for(const[id,b]of[...Store.books].sort((a,z)=>a[1].title.localeCompare(z[1].title))){
      const ti=el('input',{class:'u-in',value:b.title,'aria-label':'Title',onchange(){const v=this.value.trim();if(v)Store.update('books/'+id,{title:v});else this.value=b.title}}),au=el('input',{class:'u-in',value:b.author,placeholder:'Author','aria-label':'Author',onchange(){Store.update('books/'+id,{author:this.value.trim()})}}),st=el('select',{class:'u-in','aria-label':'Status',onchange(){Store.update('books/'+id,{status:this.value})}},...['reading','unread','finished'].map(v=>el('option',{value:v,textContent:v[0].toUpperCase()+v.slice(1),selected:b.status===v})));
      const pl=el('select',{class:'u-in','aria-label':'Shelf',onchange(){this.dataset.v=this.value;Store.update('books/'+id,{shelf:this.value})}});pl.dataset.v=b.shelf||'';places.push(pl);
      const row=el('div',{class:'u-ent'},this.cover(b),el('div',{},ti,au,el('div',{class:'u-line'},pl,el('button',{class:'u-btn u-quiet',type:'button',textContent:'Remove',onclick:async()=>{if(await this.remove(id))row.remove()}}),el('span',{textContent:`${b.kind.toUpperCase()}, ${mb(b.size)}, ${spoken(Store.seconds(id))} read`}))));body.append(row)}
    fillPlaces();if(!Store.books.size)body.append(el('p',{textContent:'There are no books here yet.'}));
    if(!Store.assets)return;
    try{const{assets,usage}=await Store.assets.list(),known=new Set;for(const id of Store.books.keys()){const s=await Store.db.doc('files/'+id).get();if(!s.exists)return;s.data().ids.forEach(x=>known.add(x))}
      body.append(el('p',{class:'u-cap',textContent:`${mb(usage.bytes)} of ${mb(usage.maxBytes)} used, in ${usage.files} of ${usage.maxFiles} files.`}));
      const lost=assets.filter(a=>!known.has(a.id)&&Date.now()-Date.parse(a.createdAt)>36e5);
      if(lost.length)body.append(el('button',{class:'u-btn u-quiet',type:'button',textContent:`Clear ${lost.length} leftover files from unfinished uploads`,async onclick(){this.disabled=true;await Store.drop(lost.map(a=>a.id));this.replaceWith('Cleared.')}}))}catch{}},
  async remove(id){const b=Store.books.get(id);if(!await ask(`Remove “${b.title}”?`,'This deletes the app’s copy of the book, along with your place, bookmarks, highlights and notes for it. It can’t be undone. Your original file in Google Drive is not touched, and your reading time is kept.','Remove book','Keep it'))return false;
    try{const f=await Store.db.doc('files/'+id).get(),ids=f.exists?f.data().ids:[],marks=await Store.db.collection('marks').where('book','==',id).get();await Store.db.doc('books/'+id).delete();for(const d of marks.docs)await Store.db.doc('marks/'+d.id).delete();await Store.db.doc('pos/'+id).delete();await Store.drop(ids);await Store.db.doc('files/'+id).delete();await Shelf.remove(m=>m.book===id);local.set('pos-'+id,null);toast(`“${b.title}” was removed.`);return true}
    catch(e){toast('The book could not be fully removed. '+problem(e));return false}}
};
function panel(title,body){$('u-panel').opened=Date.now();$('u-panel-t').textContent=title;$('u-panel-b').replaceChildren(body);if(!$('u-panel').open)$('u-panel').showModal();$('u-panel').scrollTop=0}
$('u-panel-x').onclick=()=>$('u-panel').close();$('u-panel').onclick=e=>{if(e.target===$('u-panel')&&Date.now()-($('u-panel').opened||0)>600)$('u-panel').close()};
let drawT;const redraw=()=>{clearTimeout(drawT);drawT=setTimeout(()=>{if(!Library.taking)Library.draw();else redraw()},60)};
$('u-find').oninput=redraw;$('u-which').onchange=redraw;$('u-sort').onchange=()=>{Prefs.sort=$('u-sort').value;savePrefs();redraw()};
$('u-add').onclick=()=>$('u-file').click();$('u-file').onchange=()=>{Library.add([...$('u-file').files]);$('u-file').value=''};
$('u-cat').onclick=()=>Library.catalogue();$('u-lamp').onclick=()=>Library.setMode(Library.MODES[(Library.MODES.indexOf(Library.mode)+1)%4],'pick');
let dragN=0;addEventListener('dragenter',e=>{if([...e.dataTransfer?.types||[]].includes('Files')&&$('u-reader').hidden){dragN++;$('u-drop').hidden=false;e.preventDefault()}});
addEventListener('dragover',e=>e.preventDefault());addEventListener('dragleave',()=>{if(--dragN<=0){dragN=0;$('u-drop').hidden=true}});addEventListener('drop',e=>{e.preventDefault();dragN=0;$('u-drop').hidden=true;if($('u-reader').hidden&&e.dataTransfer.files.length)Library.add([...e.dataTransfer.files])});
let lastW=innerWidth;addEventListener('resize',()=>{if(innerWidth!==lastW){lastW=innerWidth;redraw()}});
Library.setMode(Library.first(),false);$('u-sort').value=Prefs.sort;Library.draw();
(async()=>{const slow=setTimeout(()=>{if(!Store.ready)$('u-note').textContent='Your library is taking a while to answer. It will appear here once the connection is back.'},10000);
  Store.watchers.add(n=>{if(n==='books'||n==='pos'||n==='days'||n==='shelves'){if(Store.ready)clearTimeout(slow);if($('u-reader').hidden)redraw();if(n==='books'&&Store.ready&&Reader.book&&!$('u-reader').hidden&&!Store.books.has(Reader.book.id)){Reader.close();toast('This book was removed on another device.')}if(n==='pos')Reader.remote();if(n==='days')Clock.merge()}
    const m=/^#book-(\w+)$/.exec(location.hash);if(m&&Store.ready&&Store.posReady&&!Library.hashed){Library.hashed=true;const b=Store.books.get(m[1]);if(b)Reader.load(m[1],b,()=>{}).then(()=>Reader.show(),e=>toast(problem(e)));else history.replaceState(null,'',location.pathname)}});
  try{await Store.start();if(!local.get('prefs')){const p=await Store.db.doc('prefs/main').get();if(p.exists){Object.assign(Prefs,p.data());Library.setMode(Library.first(),false);$('u-sort').value=Prefs.sort}}}catch(e){clearTimeout(slow);$('u-note').hidden=false;$('u-note').textContent=problem(e)}})();
