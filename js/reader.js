// The open book: turning pages, places, bookmarks, highlights, search, time and display settings.
'use strict';
const TOUCH=matchMedia('(pointer:coarse)').matches;
pdfjsLib.GlobalWorkerOptions.workerSrc='lib/pdf.worker.min.js';
const FONTS={Literata:'Literata, Georgia, serif',Garamond:'"EB Garamond", Garamond, serif',Caslon:'"Libre Caslon Text", Georgia, serif',Georgia:'Georgia, serif',Hyperlegible:'"Atkinson Hyperlegible", Verdana, sans-serif',Newsreader:'Newsreader, Georgia, serif','New York':'ui-serif, Georgia, serif',Charter:'Charter, "Bitstream Charter", Cambria, serif',Palatino:'Palatino, "Palatino Linotype", serif','San Francisco':'-apple-system, system-ui, sans-serif','Avenir Next':'"Avenir Next", Avenir, "Segoe UI", sans-serif'};
const Prefs=Object.assign({mode:'day',sort:'read',font:'Literata',size:19,line:1.55,margin:1,turn:'Curl',look:'',lt:'day',dk:'night',guide:false,single:false,tip:false,own:{}},local.get('prefs')||{});
const DARK=['calm','night'],dark=()=>DARK.includes(Library.mode);
// Type settings belong to each theme. Day, Sepia and Night start from the settings you already had.
const baseOpt=m=>({f:m==='calm'?'Newsreader':Prefs.font,b:false,on:true,ls:m==='calm'?1.55:Prefs.line,cs:0,ws:0,mg:m==='calm'?0:[-20,0,25][Prefs.margin]??0,just:null}),opt=(m=Library.mode)=>({...baseOpt(m),...(Prefs.own?.[m]||{})});
let prefT;const savePrefs=()=>{local.set('prefs',{...Prefs});clearTimeout(prefT);prefT=setTimeout(()=>{if(Store.db)Store.save('prefs/main',{...Prefs})},900)};

class Book{
  constructor(id,b){this.id=id;this.b=b;this.pdf=b.kind==='pdf';this.ch=[];this.im={};this.urls={};this.toc=[];this.marks=new Map;this.docs=[];this.cache=new Map}
  async load(tick){const files=[...this.b.parts,...(this.pdf?this.b.pdf.slice():[])],total=files.reduce((a,f)=>a+f.size,0)||1;let got=0;const on=n=>{got+=n;tick(Math.min(1,got/total))};
    for(const f of this.b.parts){const recs=JSON.parse(new TextDecoder().decode(await Shelf.fetch(f.id,this.id,on)));for(const r of recs)if(r.k==='ch')this.ch[r.i]=r.v;else if(r.k==='im')this.im[r.i]=r.v;else this[r.k]=r.v}
    if(this.pdf){this.bufs=[];for(const f of this.b.pdf)this.bufs.push(await Shelf.fetch(f.id,this.id,on));this.total=this.b.pages;await this.page(0)}
    else{let n=0;this.cum=this.ch.map(c=>{const a=n;n+=Math.max(c.n,250);return a});this.total=n;this.css=(this.css||[]).join('\n')}}
  src(k){const i=this.im[k];if(!i)return'';if(this.urls[k])return this.urls[k];if(i.a)return'_blob/'+i.a;if(!this.urls[k]){const[h,d]=i.d.split(','),s=atob(d),u=new Uint8Array(s.length);for(let j=0;j<s.length;j++)u[j]=s.charCodeAt(j);this.urls[k]=URL.createObjectURL(new Blob([u],{type:h.slice(5).split(';')[0]}));i.d=''}return this.urls[k]}
  chapterName(c,o=0){let t='';for(const x of this.toc)if(x.c<c||x.c===c&&x.o<=o)t=x.t;return t}
  frac(c,o){return this.pdf?(this.total>1?c/(this.total-1):1):(this.cum[c]+Math.min(o,this.ch[c].n))/this.total}
  at(f){if(this.pdf)return{c:Math.round(f*(this.total-1)),o:0};const x=f*this.total;let c=this.cum.length-1;while(c>0&&this.cum[c]>x)c--;return{c,o:Math.max(0,Math.min(Math.round(x-this.cum[c]),this.ch[c].n-1))}}
  // PDF pages
  async page(p){const i=this.b.pdf.findIndex(s=>p>=s.first&&p<s.first+s.count);this.docs[i]??=pdfjsLib.getDocument({data:this.bufs[i].slice(0),isEvalSupported:false}).promise;return(await this.docs[i]).getPage(p-this.b.pdf[i].first+1)}
  key(p){return p+'@'+G.W+'x'+G.H+'@'+G.zoom}
  ready(p){const c=this.cache.get(this.key(p));return c?.done}
  render(p){const k=this.key(p);let c=this.cache.get(k);if(c){this.cache.delete(k);this.cache.set(k,c);return c.job}
    c={};c.job=(async()=>{const pg=await this.page(p),v=pg.getViewport({scale:1}),fit=Math.min(G.W/v.width,G.H/v.height),w=v.width*fit,h=v.height*fit;let px=Math.min(devicePixelRatio||1,2)*Math.max(1,Math.min(G.zoom,3));px=Math.min(px,Math.sqrt(9e6/(w*h)));
      const cv=document.createElement('canvas');cv.width=Math.round(w*px);cv.height=Math.round(h*px);await pg.render({canvasContext:cv.getContext('2d',{alpha:false}),viewport:pg.getViewport({scale:cv.width/v.width})}).promise;
      cv.at=i=>({width:w+'px',height:h+'px',top:(G.H-h)/2+'px',left:(G.k===1?(G.W-w)/2:i?G.W:G.W-w)+'px'});c.done=cv;return cv})();
    c.job.catch(()=>this.cache.delete(k));this.cache.set(k,c);while(this.cache.size>8)this.cache.delete(this.cache.keys().next().value);return c.job}
  close(){for(const u of Object.values(this.urls))URL.revokeObjectURL(u);for(const d of this.docs)d?.then(x=>x.destroy(),()=>{});this.unsub?.()}
}

const Reader={book:null,panes:[],cur:null,loc:null,flash:null,back:null,
  async load(id,b,tick){this.close(true);const B=new Book(id,b);this.next=B;await B.load(tick);
    const[ms,ps]=await Promise.all([Store.db.collection('marks').where('book','==',id).get(),Store.db.doc('pos/'+id).get()]);for(const d of ms.docs)B.marks.set(d.id,d.data());
    await Promise.race([document.fonts.load(`16px "${FONTS[opt().f].split(',')[0].replaceAll('"','')}"`).catch(()=>{}),sleep(2500)]);
    if(this.next!==B)throw{message:'Another book was opened.'};
    const mine=local.get('pos-'+id),theirs=ps.exists?ps.data():null;this.book=B;B.start=mine||theirs||{c:0,o:0};B.other=mine&&theirs&&theirs.dev!==DEVICE&&theirs.at>mine.at?theirs:null;B.stat={r:theirs?.r||0,s:theirs?.s||0};
    this.build()},
  build(){const st=$('u-stage');st.replaceChildren();if(!this.style){this.style=el('style');document.head.append(this.style)}this.style.textContent=this.book.pdf?'':this.book.css;
    this.panes=[0,1,2].map(()=>new Pane);for(const p of this.panes){st.append(p.el);p.el.pane=p}this.blank=el('div',{class:'u-blank'},el('div',{class:'u-sh'}));st.append(this.blank);$('u-reader').hidden=false;$('u-reader').style.opacity=0;
    $('u-reader').classList.toggle('r-pdf',this.book.pdf);this.zoomTo(1,0,0);this.measure();this.cur=this.panes[0];this.role();if(this.flows()){Flow.open();this.cur=Flow}this.go(this.book.start.c,this.book.start.o||0,{quiet:true});this.count()},
  flows(){return Prefs.turn==='Scroll'&&!this.book?.pdf},
  show(){const B=this.book;if(!B)return;Library.hashed=true;clearTimeout(this.backT);this.backT=setTimeout(()=>{if(this.book)$('u-library').style.visibility='hidden'},900);$('u-reader').style.opacity='';document.documentElement.style.overflow='hidden';$('u-library').inert=true;$('u-reader').classList.remove('u-hush');this.heads();clearTimeout(this.hushT);this.hushT=setTimeout(()=>this.hush(true),2600);
    if(location.hash!=='#book-'+B.id)history.pushState(null,'','#book-'+B.id);
    B.unsub=Store.db.collection('marks').where('book','==',B.id).onSnapshot(s=>{if(this.book!==B||s.metadata.hasPendingWrites)return;B.marks=new Map(s.docs.map(d=>[d.id,d.data()]));this.remark()},()=>{});
    if(B.b.status==='unread')Store.update('books/'+B.id,{status:'reading'});Clock.start(B.id);if(B.other)this.offer(B.other);this.moved(false);
    if(B.pdf&&dark()&&!local.get('pdfnight')){local.set('pdfnight',1);toast('Dark themes invert PDF pages, so pictures are inverted too. You can turn this off for a book in Themes & Settings.',null,null,9000)}},
  close(silent){clearTimeout(this.backT);$('u-library').style.visibility='';clearTimeout(this.saveT);this.job=0;Screen.reset();Flow.shut();if(this.book){if(!silent||this.loc)this.save(true);this.book.close()}this.next=this.book=null;this.loc=null;Clock.stop();$('u-reader').hidden=true;$('u-pop').hidden=$('u-ask-pos').hidden=true;$('u-library').inert=false;document.documentElement.style.overflow='';if(this.style)this.style.textContent='';$('u-stage').replaceChildren();if(!silent){if(location.hash.startsWith('#book-'))history.replaceState(null,'',location.pathname);Library.draw()}},
  hush(v){if(!this.book)return;if(v&&($('u-panel').open||!$('u-ask-pos').hidden||Screen.busy()))return;clearTimeout(this.hushT);const r=$('u-reader');if(r.classList.contains('u-hush')===!!v)return;r.classList.toggle('u-hush',v);this.msg=null;this.heads()},
  measure(){this.size=innerWidth+'x'+innerHeight;const vw=innerWidth,vh=innerHeight,B=this.book,o=opt(),i=getComputedStyle($('r-inset')),sat=parseFloat(i.paddingTop)||0,sab=parseFloat(i.paddingBottom)||0,short=vh<520;G.k=vw>=820&&vw>vh*1.05&&!Prefs.single&&!this.flows()?2:1;let w=vw/G.k,h=vh;
    if(B.pdf){const r=B.b.ratio||.77;if(w/h>r)w=h*r;else h=w/r}
    G.W=Math.floor(w);G.H=Math.floor(h);G.SW=G.W*G.k;G.spine=G.k>1?G.W:0;const m=Math.max(12,G.W*.095*(1+(o.on?o.mg:0)/50));G.mx=Math.round(m+Math.max(0,(G.W-2*m-680)/2));G.top=sat+(short?40:61);G.ph=G.H-G.top-sab-(short?46:vh<700?88:103);G.hy=sat+(short?10:30);G.fy=G.H-sab-(short?32:67);G.lh=Prefs.size*(o.on?o.ls:1.55);
    const st=$('u-stage');Object.assign(st.style,{width:G.SW+'px',height:G.H+'px',left:Math.round((vw-G.SW)/2)+'px',top:Math.round((vh-G.H)/2)+'px'});st.classList.toggle('u-two',G.k>1);Screen.vars(st,o);
    for(const[k,v]of[['--fs',Prefs.size+'px'],['--ph',G.ph+'px'],['--mx',G.mx+'px'],['--top',G.top+'px']])st.style.setProperty(k,v);$('u-reader').style.setProperty('--hy',G.hy+'px');$('u-reader').style.setProperty('--fy',vh-sab-(short?32:67)+'px');$('u-reader').classList.toggle('r-room',(vh-G.H)/2>=46);
    Object.assign(this.blank.style,{width:G.W+'px',height:G.H+'px'});this.panes.forEach(p=>{p.size();p.pp.forEach(o=>o.shown='')})},
  relayout(){if(!this.book)return;const l=this.loc;this.stop();this.zoomTo(1,0,0);this.measure();if(this.flows()){this.role();Flow.open();this.cur=Flow}else if(this.cur===Flow){Flow.shut();this.cur=this.panes[0];this.role()}this.go(l.c,l.o,{quiet:true});this.count()},

  // Exact page counts. Each chapter is laid out once, out of sight, whenever the type or the screen changes.
  key(){const o=opt();return[G.W,G.H,G.mx,G.ph,Prefs.size,o.f,o.b,o.on,o.ls,o.cs,o.ws,o.just].join()},
  // Runs only while nothing is being touched, one chapter at a time, so it never competes with reading.
  // Until it finishes, page numbers come from the chapters measured so far.
  count(){const B=this.book;if(B.pdf){B.counted=true;return this.heads()}const key=this.key(),me=this.job=(this.jobs=(this.jobs||0)+1);if(B.pnk!==key){B.pnk=key;B.pn={};B.counted=false;const s=local.get('pn-'+B.id)?.all?.[key];if(s?.length===B.ch.length){s.forEach((n,i)=>B.pn[i]={n,len:B.ch[i].n});B.counted=true}}
    if(this.cur!==Flow&&this.cur.c>=0)B.pn[this.cur.c]={n:this.cur.n,len:this.cur.len,x:1};if(B.counted)return this.heads();
    const p=new Pane;let i=0;this.touched=performance.now();const busy=()=>this.turn||this.down||document.hidden||Screen.busy()||performance.now()-(this.touched||0)<1800||!$('u-pop').hidden;
    const step=()=>{if(this.book!==B||this.job!==me){p.el.remove();return}if(busy())return setTimeout(step,500);if(!p.el.isConnected){$('u-stage').append(p.el);p.size()}
      while(i<B.ch.length&&B.pn[i]?.x)i++;if(i<B.ch.length){const t=performance.now();while(i<B.ch.length&&performance.now()-t<8){if(!B.pn[i]?.x){p.fill(i,true);B.pn[i]={n:p.n,len:p.len,x:1}}i++}return setTimeout(step,Math.max(60,(performance.now()-t)*1.5))}
      p.el.remove();B.counted=true;const all=Object.entries(local.get('pn-'+B.id)?.all||{}).filter(([k])=>k!==key).slice(-4);local.set('pn-'+B.id,{all:Object.fromEntries([...all,[key,B.ch.map((_,c)=>B.pn[c].n)]])});this.heads();this.where()};setTimeout(step,1800)},
  pages(i){const B=this.book;if(B.pn?.[i])return B.pn[i].n;let ml=0,mn=0;for(const v of Object.values(B.pn||{})){ml+=v.len;mn+=v.n}return Math.max(1,Math.ceil(B.ch[i].n/Math.max(200,ml/Math.max(1,mn))))},
  before(c){let n=0;for(let i=0;i<c;i++)n+=this.pages(i);return n},
  total(){return this.book.pdf?this.book.total:this.before(this.book.ch.length)},
  // The line above the text and the page number below it
  folio(c,p,last){const n=this.before(c)+p+1;return last&&this.book&&!$('u-reader').classList.contains('u-hush')?`${n} of ${this.total()}`:String(n)},
  head(h,c,p){const B=this.book,s=el('span');if(this.msg)s.append(el('b',{textContent:this.msg[0]+': '}),this.msg[1]);else if(!$('u-reader').classList.contains('u-hush')){let n;if(B.pdf){const nx=B.toc.find(t=>t.d===0&&t.c>c);n=(nx?nx.c:B.total)-c-G.k}else n=this.pages(c)-p-G.k;s.textContent=n<=0?'Last page in chapter':`${n} page${n>1?'s':''} left in chapter`}else s.append(el('b',{textContent:B.b.title}));
    const k=s.innerHTML;if(h.dataset.k===k&&h.childElementCount)return;h.dataset.k=k;const old=[...h.children];h.append(s);if(old.length&&!calm()&&h.checkVisibility?.()!==false){s.style.opacity=0;s.offsetWidth;s.style.opacity=1;for(const o of old){o.style.opacity=0;setTimeout(()=>o.remove(),280)}}else for(const o of old)o.remove()},
  heads(){const B=this.book;if(!B||!this.cur||this.cur.c<0)return;const over=B.pdf||this.cur===Flow;$('r-hd').hidden=$('r-ft').hidden=!over;if(over){const c=this.cur.c,p=this.cur.p;this.head($('r-hd'),B.pdf?p:c,p);$('r-ft').textContent=B.pdf?($('u-reader').classList.contains('u-hush')?String(p+1):`${p+1}${G.k>1&&p+1<B.total?'–'+(p+2):''} of ${B.total}`):this.folio(c,p,true)}else for(const q of this.panes)if(q.c>=0)q.label();Screen.state()},
  tell(a,b){this.msg=[a,b];this.heads();clearTimeout(this.msgT);this.msgT=setTimeout(()=>{this.msg=null;this.heads()},3600)},
  role(){for(const p of this.panes){p.clear();const on=p===this.cur;p.el.classList.toggle('u-guided',on&&this.guided());p.el.classList.toggle('u-cur',on);p.el.classList.toggle('u-on',on);p.el.style.zIndex=on?2:0}this.blank.classList.remove('u-on')},
  guided(){return Prefs.guide&&!this.book?.pdf&&!this.flows()},
  others(){return this.panes.filter(p=>p!==this.cur)},

  // Moving about
  go(c,o,{quiet,flash,jump}={}){this.stop();const B=this.book;if(jump)this.back={...this.loc};
    if(this.cur===Flow){c=Math.max(0,Math.min(c,B.ch.length-1));Flow.goto(c,o)}else if(B.pdf)this.cur.show({p:Math.floor(c/G.k)*G.k});else{c=Math.max(0,Math.min(c,B.ch.length-1));this.cur.show({c,p:0});const p=o>0?this.cur.pageOf(Math.min(o,this.cur.len-1)):0;this.cur.show({c,p})}
    this.flash=flash?{c,o,e:flash}:null;this.settled(!quiet,(o||this.cur===Flow)&&!B.pdf?{c,o}:null);if(this.guided())this.cur.guide(0,true);if(flash){this.cur.marks(this.flash);clearTimeout(this.flT);this.flT=setTimeout(()=>{this.flash=null;this.cur?.marks()},2600)}},
  target(d){const p=this.cur,B=this.book;if(d>0){if(p.p+G.k<p.n)return{c:p.c,p:p.p+G.k};return!B.pdf&&p.c+1<B.ch.length?{c:p.c+1,p:0}:null}if(p.p-G.k>=0)return{c:p.c,p:p.p-G.k};return!B.pdf&&p.c>0?{c:p.c-1,p:-1}:null},
  settled(save=true,exact,turned){const p=this.cur,B=this.book,was=this.loc;this.loc=B.pdf?{c:p.p,o:0}:exact||{c:p.c,o:p.first(p.p)};
    if(p!==Flow&&!B.pdf&&B.pn&&!B.pn[p.c]?.x)B.pn[p.c]={n:p.n,len:p.len};this.edge=p.span();if(B.pdf)p.textLayer();this.ribbon();this.moved(save);this.heads();clearTimeout(this.prepT);if(p!==Flow)this.prepT=setTimeout(()=>{const t=this.book===B&&!this.turn&&this.target(1);if(t)for(const q of G.k>1?this.others():this.others().slice(0,1))q.show(t)},260);
    if(turned&&was&&!this.target(1)&&B.b.status!=='finished'){B.b={...B.b,status:'finished'};Store.update('books/'+B.id,{status:'finished'});toast('You reached the end of this book.',null,null,5000)}},
  moved(save){const B=this.book;if(!B||!this.loc)return;const{c,o}=this.loc,f=!this.target(1)?1:B.frac(c,o);$('r-slide').value=Math.round(f*1000);Screen.fill($('r-slide'));this.f=f;this.where();if(save){local.set('pos-'+B.id,{c,o,at:Date.now()});clearTimeout(this.saveT);this.saveT=setTimeout(()=>this.save(),900)}},
  save(){const B=this.book;if(!B||!this.loc||!Store.books.has(B.id))return;const l=local.get('pos-'+B.id);if(!l||l.sent===l.at)return;clearTimeout(this.saveT);l.sent=l.at;local.set('pos-'+B.id,l);this.mineAt=l.at;Store.save('pos/'+B.id,{c:l.c,o:l.o,f:this.f||0,at:l.at,dev:DEVICE,name:DEVICE_NAME,...B.stat})},
  // Pace comes from pages actually read. Until there is enough of it, 230 words a minute is assumed.
  where(){const B=this.book;if(!B||!this.loc)return;const{c,o}=this.loc;let left,known=B.stat.s>240,nx;
    if(B.pdf){nx=B.toc.find(t=>t.d===0&&t.c>c);left=((nx?nx.c:B.total)-c)/(known?B.stat.r/B.stat.s:1/110)}else{nx=B.toc.find(t=>(t.c>c||t.c===c&&t.o>o)&&t.t);left=Math.max(0,(nx?B.cum[nx.c]+nx.o:B.total)-B.cum[c]-o)/(known?B.stat.r/B.stat.s:230*5.7/60)}
    $('r-where').textContent=`${Math.round((this.f||0)*100)}% read, about ${spoken(Math.max(60,left))} left in this ${B.pdf&&!nx&&!B.toc.length?'book':'chapter'}`},
  pace(){const B=this.book,now=performance.now(),dt=(now-(this.turnAt||now))/1000;this.turnAt=now;if(dt<4||dt>400||!this.edge)return;B.stat.r+=B.pdf?G.k:Math.max(0,this.edge[1]-this.edge[0]);B.stat.s+=Math.round(dt)},

  // Turning. A backward turn is the same fold played the other way.
  begin(d,cy,y=G.H*.72){this.stop();const t=this.target(d);if(!t){if(d>0)toast('This is the last page.',null,null,1800);return null}
    this.unselect();Screen.tip(false);const[a,b]=this.others(),kind=Prefs.turn==='Scroll'?'Curl':Prefs.turn,turn={d,cy,y,kind:kind==='Curl'?(G.k>1?'fold':'roll'):kind,to:a,over:d>0?this.cur:a,under:d>0?a:this.cur,flap:b,f:d>0?1:0};
    a.show(t);const gd=this.guided();a.el.classList.toggle('u-guided',gd);if(gd)a.guide(d>0?0:1e6,true);
    if(turn.kind==='fold')b.show(d>0?t:{c:this.cur.c,p:this.cur.p});else if(turn.kind==='roll'){if(this.book.pdf||this.book.ch[turn.over.c].h.length<2e5)b.show({c:turn.over.c,p:turn.over.p});else b.empty();b.el.classList.remove('u-guided');for(const x of[...b.h,...b.f])x.replaceChildren()}
    for(const[p,z]of[[turn.under,1],[turn.over,2]]){p.el.classList.add('u-on');p.el.style.zIndex=z}
    if(turn.kind==='fold'||turn.kind==='roll'){turn.fel=b.el;b.el.classList.add('u-on');b.el.style.zIndex=3;turn.P={x:d>0?G.W:-G.W,y:cy}}
    this.turn=turn;$('u-stage').classList.add('u-drag');this.draw();return turn},
  draw(){const t=this.turn;if(t.kind==='fold'){Curl.hold(t.P,t.cy);Curl.draw(t.over,t.under,t.fel,t.P,t.cy)}else if(t.kind==='roll')Roll.draw(t);else if(t.kind==='Slide'){t.over.el.style.transform=`translateX(${-(1-t.f)*G.SW}px)`;t.under.el.style.transform=`translateX(${t.f*G.SW}px)`}else{t.to.el.style.zIndex=4;t.to.el.style.opacity=Math.min(.999,Math.max(.01,t.d>0?1-t.f:t.f))}},
  finish(done){const t=this.turn;if(!t)return;const fold=t.kind==='fold',end=done===(t.d>0)?-G.W:G.W,from=fold?{...t.P}:t.f,to=done===(t.d>0)?0:1,gone=fold?Math.abs(end-from.x)/(2*G.W):Math.abs(to-from),ms=calm()?0:t.kind==='Fast Fade'?160:Math.max(160,(t.kind==='Slide'?340:450)*gone),t0=performance.now(),dir=t.cy?-1:1;
    const land=()=>{cancelAnimationFrame(t.raf);if(this.turn!==t)return;this.turn=null;$('u-stage').classList.remove('u-drag');if(done){this.pace();this.cur=t.to}this.role();if(done){this.settled(true,null,true);this.hush(true)}else this.settled(false);if(this.guided())this.cur.guide(this.cur.gi||0,true)};t.land=land;if(!ms)return land();
    const step=n=>{const k=Math.min(1,(n-t0)/ms);if(fold){const e=k<.5?2*k*k:1-(2-2*k)**2/2;t.P={x:from.x+(end-from.x)*e,y:from.y+(t.cy-from.y)*e+dir*Math.sin(Math.PI*e)*G.H*.05}}else t.f=from+(to-from)*(1-(1-k)**2.6);this.draw();if(k<1)t.raf=requestAnimationFrame(step);else land()};t.raf=requestAnimationFrame(step)},
  stop(){const t=this.turn;if(t){if(t.land)t.land();else{this.turn=null;$('u-stage').classList.remove('u-drag');this.role()}}},
  step(d){this.touched=performance.now();if(this.cur===Flow){Flow.el.scrollBy({top:d*G.ph*.9,behavior:calm()?'auto':'smooth'});return}if(G.zoom>1.02)this.zoomTo(1,0,0);if(this.begin(d,G.H))this.finish(true)},

  // Zoom, for PDF pages
  zoomTo(z,x,y){G.zoom=z;this.px=z<=1?0:Math.min(0,Math.max(G.SW*(1-z)-40,x))+(0);this.py=z<=1?0:Math.min(0,Math.max(G.H*(1-z)-40,y));$('u-stage').style.transform=z<=1?'':`translate(${this.px}px,${this.py}px) scale(${z})`},
  sharpen(){if(this.book?.pdf){this.cur.showPdf();this.cur.textLayer()}},

  // Selecting and marking
  unselect(){const s=getSelection();if(s&&!s.isCollapsed)s.removeAllRanges();this.pop()},
  picked(){const s=getSelection();if(!s||s.isCollapsed||!s.rangeCount||!this.cur)return null;const r=s.getRangeAt(0),B=this.book;let root,c;
    if(B.pdf){const i=this.cur.pp.findIndex(o=>o.tl.contains(r.startContainer));if(i<0)return null;root=this.cur.pp[i].tl;c=this.cur.p+i}else{const q=this.cur===Flow&&(r.startContainer.nodeType===1?r.startContainer:r.startContainer.parentElement)?.closest('.u-blk')?.blk||this.cur;root=q.text;c=q.c;if(!root.contains(r.startContainer)&&!root.contains(r.endContainer))return null}
    const n=document.createRange();n.selectNodeContents(root);const whole=n.toString().length,off=(k,o)=>{if(!root.contains(k))return null;const q=document.createRange();q.selectNodeContents(root);q.setEnd(k,o);return q.toString().length};
    let a=off(r.startContainer,r.startOffset)??0,b=off(r.endContainer,r.endOffset)??whole;const text=r.toString();if(b<=a||!text.trim())return null;return{c,o:a,e:b,text:text.replace(/\s+/g,' ').trim().slice(0,1200),box:r.getBoundingClientRect()}},
  pop(box,...kids){const p=$('u-pop');if(!box){p.hidden=true;p.dataset.kind='';return}p.replaceChildren(...kids);p.hidden=false;p.dataset.kind=this.kind||'';this.kind='';if(p.dataset.kind==='mark'&&TOUCH){const w=p.offsetWidth,h=p.offsetHeight,low=box.top+box.height/2>innerHeight/2;p.style.left=Math.max(10,(innerWidth-w)/2)+'px';p.style.top=(low?14:innerHeight-h-28)+'px';return}const w=p.offsetWidth,h=p.offsetHeight,x=Math.min(innerWidth-w-10,Math.max(10,box.left+box.width/2-w/2));let y=box.bottom+18;if(y+h>innerHeight-10)y=box.top-h-54;if(y<10)y=innerHeight-h-10;p.style.left=x+'px';p.style.top=y+'px'},
  COLORS:{ye:'Yellow',gr:'Green',bl:'Blue',pk:'Pink'},
  swatches(now,act){return Object.entries(this.COLORS).map(([k,n])=>el('button',{type:'button',class:'u-c','aria-label':n+' highlight','aria-pressed':String(now===k),style:{background:`var(--${k})`},onclick:()=>act(k)}))},
  offerMark(){const s=this.picked();if(!s)return this.pop();const add=(color,note)=>{const id=uid(),m={book:this.book.id,k:'hl',c:s.c,o:s.o,e:s.e,color,note:'',text:s.text,at:Date.now()};this.put(id,m);getSelection().removeAllRanges();if(note)this.edit(id,s.box);else this.pop()};
    this.kind='mark';this.pop(s.box,...this.swatches('',c=>add(c)),el('button',{type:'button',class:'u-btn u-quiet',textContent:'Add note',onclick:()=>add('ye',true)}),el('button',{type:'button',class:'u-btn u-quiet',textContent:'Copy',onclick:()=>navigator.clipboard.writeText(s.text).then(()=>{this.unselect();toast('Copied.',null,null,1500)},()=>toast('Copying was blocked here.'))}))},
  edit(id,box){const m=this.book.marks.get(id);if(!m)return;const t=el('textarea',{class:'u-in',value:m.note||'',placeholder:'Write a note','aria-label':'Note',maxLength:4000,onchange(){const n=Reader.book?.marks.get(id);if(n)Reader.put(id,{...n,note:this.value.trim()})}});
    this.pop(box,...this.swatches(m.color,c=>{this.put(id,{...this.book.marks.get(id),color:c,note:t.value.trim()});this.edit(id,box)}),t,el('button',{type:'button',class:'u-btn u-quiet',textContent:'Delete',onclick:async()=>{if(!await this.sure(this.book?.marks.get(id)))return;this.del(id);this.pop()}}),el('button',{type:'button',class:'u-btn',textContent:'Done',onclick:()=>{this.put(id,{...this.book.marks.get(id),note:t.value.trim()});this.pop()}}))},
  put(id,m){const w=this.book.marks.get(id),bare=x=>{const{u,...d}=x||{};return JSON.stringify(Object.entries(d).sort())};m={...m,u:w&&bare(w)===bare(m)?w.u||w.at:Date.now()};this.book.marks.set(id,m);Store.save('marks/'+id,m);this.remark()},
  sure(m){if(!m)return Promise.resolve(false);const t=m.k==='bm'?'bookmark':m.note?'note':'highlight';return ask(`Delete this ${t}?`,m.k==='bm'?'The bookmark will be removed from this page.':m.note?'The highlight and the note written on it will both be removed.':'The highlight will be removed from this passage.','Delete','Keep it')},
  del(id){const m=this.book.marks.get(id);this.book.marks.delete(id);this.remark();Store.db.doc('gone/'+id).set({at:Date.now()}).then(()=>Store.db.doc('marks/'+id).delete()).then(()=>toast(m.k==='bm'?'Bookmark removed.':'Highlight deleted.','Undo',()=>{if(this.book?.id===m.book)this.put(id,m);else Store.save('marks/'+id,{...m,u:Date.now()})}),e=>toast('That could not be deleted. '+problem(e)))},
  remark(){if(this.cur===Flow)Flow.marks();else for(const p of this.panes)if(p===this.cur||!this.book.pdf)p.marks();this.ribbon()},
  here(){const B=this.book,p=this.cur,[a,b]=this.edge||[0,0];return[...B.marks].filter(([,m])=>m.k==='bm'&&(B.pdf?m.c>=p.p&&m.c<p.p+G.k:m.c===p.c&&m.o>=a&&(m.o<b||p.p+G.k>=p.n)))},
  ribbon(){if(!this.cur||!this.edge)return;const on=this.here().length>0;for(const p of this.panes)p.rib.hidden=!(on&&p===this.cur);$('r-rib').hidden=!(on&&this.cur===Flow);$('r-mark').setAttribute('aria-pressed',on);Screen.state()},
  bookmark(){const h=this.here();if(h.length)return h.forEach(([id])=>this.del(id));const B=this.book,{c}=this.loc,o=B.pdf?0:this.edge[0];this.put(uid(),{book:B.id,k:'bm',c,o,text:B.pdf?`Page ${c+1}`:this.cur.text.textContent.slice(o,o+140).replace(/\s+/g,' ').trim(),at:Date.now()});toast('Page bookmarked.',null,null,1500)},

  // Places on other devices
  remote(){const B=this.book;if(!B||$('u-reader').hidden)return;const p=Store.pos.get(B.id),mine=local.get('pos-'+B.id);if(p&&p.dev!==DEVICE&&p.at>(mine?.at||0)&&p.at!==this.asked)this.offer(p)},
  offer(p){this.asked=p.at;const b=$('u-ask-pos'),off=()=>{b.hidden=true};b.replaceChildren(el('p',{textContent:`You read to ${Math.round((p.f||0)*100)}% on your ${p.name}.`}),el('button',{class:'u-btn',type:'button',textContent:'Go there',onclick:()=>{off();this.go(p.c,p.o)}}),el('button',{class:'u-btn u-quiet',type:'button',textContent:'Stay here',onclick:()=>{off();this.moved(true)}}));b.hidden=false},

  // Links, contents, search, notes, display
  follow(a){const[c,id]=[+a.dataset.go.split('|')[0],a.dataset.go.split('|').slice(1).join('|')],t=document.createElement('template');t.innerHTML=this.book.ch[c].h;const e=id&&t.content.querySelector(`[data-id="${CSS.escape(id)}"]`);this.jump(c,e?Importer.before(t.content,e):0)},
  jump(c,o,flash){$('u-panel').close();Screen.shut();Screen.menu(false);const b={...this.loc};this.go(c,o,{flash});toast('Moved to a new place.','Go back',()=>this.go(b.c,b.o),7000)},
  // Text of one chapter or PDF page, for searching. m maps a position back to the text layer of a PDF.
  async words(c){const B=this.book;B.plain??=[];if(!B.pdf)return B.plain[c]??=(()=>{const x=document.createElement('template');x.innerHTML=B.ch[c].h;return{s:x.content.textContent}})();
    if(!B.plain[c]){const tc=await(await B.page(c)).getTextContent();let s='',m=[],n=0;for(const i of tc.items){if(i.str==null)continue;for(let k=0;k<i.str.length;k++)m.push(n++);s+=i.str;if(i.hasEOL){s+=' ';m.push(n)}}B.plain[c]={s,m}}return B.plain[c]},
  pageNo(c,o){const B=this.book;if(B.pdf)return c+1;const q=this.cur;let p;try{p=q!==Flow&&q.c===c&&q.len?q.pageOf(Math.min(o,q.len-1)):Math.min(this.pages(c)-1,Math.floor(o/Math.max(1,B.ch[c].n)*this.pages(c)))}catch{p=0}return this.before(c)+p+1},
  notes(){const B=this.book,all=[...B.marks].sort((a,b)=>a[1].c-b[1].c||a[1].o-b[1].o),groups=[];
    for(const[id,m]of all){const ch=(B.chapterName(m.c,B.pdf?0:m.o)||'Beginning').replace(/[.\s]+$/,'');let g=groups.at(-1);if(!g||g.t!==ch){g={t:ch,list:el('ul',{class:'u-list'})};g.box=el('section',{class:'u-ng'},el('h3',{class:'u-nh',textContent:ch}),g.list);groups.push(g)}const grp=g;
      const inner=el('span',{class:'u-sw',style:{borderColor:m.k==='bm'?'#8d2426':`var(--${m.color})`}},el('small',{textContent:`Page ${this.pageNo(m.c,m.o)}, ${m.k==='bm'?'bookmark':'highlight'}`}),m.text.length>260?m.text.slice(0,260)+'…':m.text,m.note?el('small',{textContent:'Note: '+m.note}):null);
      const li=el('li',{},el('button',{class:'u-go',type:'button',onclick:()=>this.jump(m.c,m.o,m.k==='hl'?m.e:0)},inner),m.k==='hl'?el('button',{class:'u-btn u-quiet',type:'button',textContent:'Edit',onclick:()=>{this.jump(m.c,m.o,m.e);setTimeout(()=>this.edit(id,{left:innerWidth/2,width:0,top:innerHeight*.4,bottom:innerHeight*.4}),80)}}):null,el('button',{class:'u-btn u-quiet',type:'button',textContent:'Delete',onclick:async()=>{if(!await this.sure(this.book?.marks.get(id)))return;this.del(id);li.remove();if(!grp.list.children.length)grp.box.remove()}}));grp.list.append(li)}
    panel('Bookmarks and highlights',all.length?el('div',{},...groups.map(g=>g.box)):el('p',{textContent:B.pdf&&this.cur.pp[0].ready&&!this.cur.pp[0].words?'Nothing marked yet. This page is a scan without selectable text, so it can be bookmarked but not highlighted.':'Nothing marked yet. Press and hold on a word to highlight it, or use Bookmark in the reading menu to keep a page.'}))},
  fontReady(){return Promise.race([document.fonts.load(`16px "${FONTS[opt().f].split(',')[0].replaceAll('"','')}"`).catch(()=>{}),sleep(2500)])}
};

// Reading time. It stops two minutes after the last touch, and whenever the page is hidden.
const Clock={id:null,last:0,own:null,wait:{},
  start(id){this.id=id;this.last=Date.now();this.tick=Date.now();Reader.turnAt=performance.now();clearInterval(this.t);this.t=setInterval(()=>this.beat(),5000);this.fl=setInterval(()=>this.flush(),30000)},
  beat(){const now=Date.now(),from=this.tick;this.tick=now;if(!this.id||document.hidden)return;const s=(Math.min(now,this.last+120000)-from)/1000;if(s>0&&s<30){this.wait[this.id]=(this.wait[this.id]||0)+s;this.dirty=true}},
  touch(){if(this.id){if(Date.now()-this.last>120000){this.tick=Date.now();Reader.turnAt=performance.now()}this.last=Date.now()}},
  stop(){if(this.id){this.beat();this.id=null;clearInterval(this.t);clearInterval(this.fl);this.flush()}},
  merge(){if(this.dirty&&Store.daysReady&&!this.id)this.flush()},
  flush(){if(!this.dirty||!Store.daysReady)return;const d=today(),k=d+'~'+DEVICE;if(!this.own||this.own.k!==k)this.own={k,b:{...(Store.days.get(k)?.b||{})}};for(const[b,s]of Object.entries(this.wait))this.own.b[b]=Math.round((this.own.b[b]||0)+s);this.wait={};this.dirty=false;Store.save('days/'+k,{d,dev:DEVICE,b:{...this.own.b}})}
};
document.addEventListener('visibilitychange',()=>{if(document.hidden){Clock.beat();Clock.flush();Reader.save()}else{Clock.tick=Date.now();Clock.touch();Reader.turnAt=performance.now()}});addEventListener('pagehide',()=>{Clock.beat();Clock.flush();Reader.save()});

// Touch, mouse and keys. A quick sideways move turns the page. Holding still selects text. One gesture is never both.
{const st=$('u-stage'),rd=$('u-reader'),pts=new Map;let g=null,pinch=null,quiet=0;
  const X=x=>x-parseFloat(st.style.left)-G.spine,Y=y=>y-parseFloat(st.style.top);
  const chosen=()=>{const s=getSelection();return s&&!s.isCollapsed};
  rd.addEventListener('selectstart',e=>{if(Reader.turn)e.preventDefault()});rd.addEventListener('pointerdown',e=>{Clock.touch();Reader.touched=performance.now();if(e.target.closest('.r-round,.r-sheet,#r-menu,#r-tip,#r-mveil,#r-veil,#r-pveil,#r-popm'))return;if(!e.target.closest('#u-stage')&&e.target!==rd)return;pts.set(e.pointerId,e);
    if(pts.size===2&&Reader.book?.pdf){if(Reader.turn&&!Reader.turn.land)Reader.finish(false);g=null;const[a,b]=[...pts.values()];pinch={d:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),z:G.zoom,mx:(a.clientX+b.clientX)/2,my:(a.clientY+b.clientY)/2,px:Reader.px||0,py:Reader.py||0};return}
    if(Reader.cur===Flow){g=null;return}Reader.down=true;if(pts.size>1||e.button)return;const r=st.getBoundingClientRect(),edge=e.pointerType!=='mouse'||e.clientX<r.left+Math.max(38,G.mx*.7)||e.clientX>r.right-Math.max(38,G.mx*.7);
    if(e.pointerType==='mouse'&&edge&&G.zoom<=1.02)e.preventDefault();g={id:e.pointerId,x:e.clientX,y:e.clientY,t:performance.now(),edge,sel:chosen(),px:Reader.px||0,py:Reader.py||0,trail:[]}});
  addEventListener('pointermove',e=>{if(Reader.book)Clock.touch();if(pts.has(e.pointerId))pts.set(e.pointerId,e);
    if(pinch&&pts.size===2){const[a,b]=[...pts.values()],z=Math.max(1,Math.min(5,pinch.z*Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)/pinch.d)),l=parseFloat(st.style.left),t=parseFloat(st.style.top),mx=(a.clientX+b.clientX)/2,my=(a.clientY+b.clientY)/2,k=z/pinch.z;Reader.zoomTo(z,mx-l-(pinch.mx-l-pinch.px)*k,my-t-(pinch.my-t-pinch.py)*k);return}
    if(!g||e.pointerId!==g.id||!Reader.book)return;const dx=e.clientX-g.x,dy=e.clientY-g.y;
    if(g.pan){Reader.zoomTo(G.zoom,g.px+dx,g.py+dy);return}if(g.gd){Screen.guideTo(e.clientX,e.clientY);return}
    if(!g.on){if(Math.hypot(dx,dy)<9||g.sel)return;
      if(G.zoom>1.02&&e.pointerType!=='mouse'){g.pan=true;st.classList.add('u-drag');return}
      if(!g.edge||chosen()||performance.now()-g.t>420){g.sel=true;return}if(Math.abs(dx)<Math.abs(dy)*.8){if(e.pointerType!=='mouse'&&Screen.onGuide(g.y)){g.gd=true;Screen.tip(false);st.classList.add('u-drag');return}g.sel=true;return}
      const d=dx<0?1:-1,cy=Y(g.y)<G.H*.5?0:G.H;g.d=d;if(!Reader.begin(d,cy,Y(g.y))){g.sel=true;quiet=performance.now();return}g.on=true;g.cy=cy;g.x0=G.k>1?X(g.x):0;g.from=e.clientX}
    const t=Reader.turn;if(!t||t.land)return;g.trail.push([performance.now(),e.clientX]);if(g.trail.length>6)g.trail.shift();
    // The held corner follows the finger. It starts from the page edge and catches up over the first part of the drag.
    if(t.kind!=='fold'){const m=e.clientX-g.from,s=g.from-parseFloat(st.style.left),W=G.SW;t.f=g.d>0?Math.max(0,Math.min(1,1+m/Math.max(s,W*.55))):Math.max(0,Math.min(1,m/Math.max(W-s,W*.55)));t.y=Y(g.y)+(e.clientY-g.y)*.6;Reader.draw();return}
    const w=G.W;let x;if(G.k>1){const start=g.d>0?w:-w,fx=X(e.clientX),c=Math.min(1,Math.abs(dx)/(w*.35));x=start+dx+(fx-(start+dx))*c}else x=g.d>0?w+dx*2:-w+dx*2;
    t.P={x:Math.max(-w,Math.min(w,x)),y:g.cy+(e.clientY-g.y)*.7};Reader.draw()});
  const up=e=>{pts.delete(e.pointerId);if(!pts.size)Reader.down=false;if(pinch){if(pts.size<2){pinch=null;quiet=performance.now();if(G.zoom<1.05)Reader.zoomTo(1,0,0);Reader.sharpen()}return}
    if(!g||e.pointerId!==g.id)return;const a=g;g=null;if(a.pan||a.gd){st.classList.remove('u-drag');quiet=performance.now();return}
    if(a.on){quiet=performance.now();const t=Reader.turn;if(!t)return;const f=a.trail[0],l=a.trail.at(-1),v=f&&l&&l[0]>f[0]?(l[1]-f[1])/(l[0]-f[0]):0,s=t.d>0?-v:v,far=t.kind==='fold'?(t.d>0?t.P.x<0:t.P.x>0):t.d>0?t.f<.55:t.f>.45;Reader.finish(e.type!=='pointercancel'&&(s>.35||far&&s>-.35))}
    else if(a.sel||performance.now()-a.t>420||Math.hypot(e.clientX-a.x,e.clientY-a.y)>9)quiet=performance.now()};
  addEventListener('pointerup',up);addEventListener('pointercancel',up);
  rd.addEventListener('click',e=>{if(!Reader.book||!(e.target.closest('#u-stage')||e.target===rd))return;const link=e.target.closest('a[href],[data-go]');if(link&&link.dataset.go)e.preventDefault();if(performance.now()-quiet<350){if(link)e.preventDefault();return}
    if(chosen())return;if(!$('u-pop').hidden){Reader.pop();return}if(link){if(link.dataset.go)Reader.follow(link);return}
    const hit=[...st.querySelectorAll('.u-cur .u-hls i[data-m]')].find(i=>{const r=i.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top-2&&e.clientY<=r.bottom+2});if(hit){Reader.edit(hit.dataset.m,hit.getBoundingClientRect());return}
    const r=st.getBoundingClientRect(),x=(e.clientX-r.left)/r.width;if(Reader.cur===Flow){Reader.hush(!rd.classList.contains('u-hush'));return}if(Screen.tapGuide(e.clientX,e.clientY))return;if(G.zoom<=1.02&&x<.2)Reader.step(-1);else if(G.zoom<=1.02&&x>.8)Reader.step(1);else{Reader.hush(!rd.classList.contains('u-hush'))}});
  let selT,fingers=0,lastSel='';
  const markLater=ms=>{clearTimeout(selT);selT=setTimeout(()=>{if(!Reader.book||fingers>0||!chosen()||$('u-pop').contains(document.activeElement))return;const s=String(getSelection());if(s===lastSel&&!$('u-pop').hidden)return;lastSel=s;Reader.offerMark()},ms)};
  // A finger on the glass means the selection is still being made, even when it is not moving.
  for(const k of['touchstart','touchend','touchcancel'])document.addEventListener(k,e=>{fingers=e.touches.length;if(!fingers&&Reader.book&&chosen())markLater(650)},{capture:true,passive:true});
  document.addEventListener('selectionchange',()=>{if(!Reader.book)return;const p=$('u-pop');
    // If the selection changes again after the bar appeared, put the bar away until the new selection is finished.
    if(!p.hidden&&p.dataset.kind==='mark'&&String(getSelection())!==lastSel){p.hidden=true;p.dataset.kind='';lastSel=''}
    markLater(TOUCH?1100:280)});
  let wheel=0;rd.addEventListener('wheel',e=>{Clock.touch();if(!e.target.closest('#u-stage')||Reader.cur===Flow)return;if(G.zoom>1.02){Reader.zoomTo(G.zoom,Reader.px-e.deltaX,Reader.py-e.deltaY);return}const d=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;if(Math.abs(d)<12||performance.now()-wheel<650)return;wheel=performance.now();Reader.step(d>0?1:-1)},{passive:true});
  addEventListener('keydown',e=>{if(!Reader.book||rd.hidden||$('u-panel').open||$('u-ask').open||Screen.key(e)||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)&&e.target.type!=='range')return;Clock.touch();if(e.target.type==='range')return;const k=e.key;if(k==='ArrowRight'||k==='PageDown'||k===' '&&e.target.tagName!=='BUTTON'){e.preventDefault();Reader.step(1)}else if(k==='ArrowLeft'||k==='PageUp'){e.preventDefault();Reader.step(-1)}else if(k==='Escape'){if(!$('u-pop').hidden)Reader.unselect();else Reader.close()}});
  let rs;addEventListener('resize',()=>{clearTimeout(rs);rs=setTimeout(()=>{if(Reader.book&&Reader.size!==innerWidth+'x'+innerHeight&&!/TEXTAREA|INPUT/.test(document.activeElement?.tagName))Reader.relayout()},200)});
  addEventListener('hashchange',()=>{if(Reader.book&&!location.hash.startsWith('#book-'))Reader.close()});
  addEventListener('popstate',()=>{if(Reader.book&&!location.hash.startsWith('#book-'))Reader.close()});
  $('r-close').onclick=()=>Reader.close();
  $('r-slide').oninput=()=>{const l=Reader.book.at($('r-slide').value/1000);Screen.fill($('r-slide'));$('r-where').textContent=`Page ${Reader.pageNo(l.c,l.o)} of ${Reader.total()}${Reader.book.chapterName(l.c,l.o)?', '+Reader.book.chapterName(l.c,l.o).replace(/[.\s]+$/,''):''}`};
  $('r-slide').onchange=()=>{const l=Reader.book.at($('r-slide').value/1000);Reader.jump(l.c,l.o)};
}
