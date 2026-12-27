// Pages: laying text out into pages, and folding a page along the line a finger drags it.
'use strict';
// Puts one chapter into a text element, with the reader's own type settings applied.
function fillChapter(text,ch,bare){const B=Reader.book,just=opt().just;text.className='u-text '+(ch.b||'')+' '+ch.s.map(i=>'zs'+i).join(' ');text.dataset.id=ch.i||'';if(B.b.lang)text.lang=B.b.lang;
  const t=document.createElement('template');t.innerHTML=ch.h;for(const i of t.content.querySelectorAll('img[data-im]')){if(bare)continue;const s=B.src(i.dataset.im);if(s)i.src=s;else i.remove()}
  text.replaceChildren(t.content);const cw=G.W-2*G.mx;for(const e of text.querySelectorAll('table,math[display=block]')){const w=e.scrollWidth||e.getBoundingClientRect().width;if(w>cw+2)e.style.fontSize=Math.max(.45,cw/w*.98)+'em'}
  // Only running text follows the Justify switch. Centred and right-aligned lines stay as the book set them.
  if(just!=null){const ps=[...text.querySelectorAll('p,li,blockquote,dd')].filter(e=>/^(justify|start|left|-webkit-auto)$/.test(getComputedStyle(e).textAlign));for(const e of ps)e.style.textAlign=just?'justify':'left'}}
function index(o){o.nodes=[];o.at=[];let n=0;const w=document.createTreeWalker(o.text,NodeFilter.SHOW_TEXT);for(let x;x=w.nextNode();){o.nodes.push(x);o.at.push(n);n+=x.length}o.len=n}
const G={W:0,H:0,k:1,SW:0,spine:0,top:0,ph:0,mx:0,zoom:1}; // page width and height, pages side by side, spread width, spine position, text area

class Pane{
  constructor(){
    this.text=el('div',{class:'u-text'});this.end=el('span',{});this.cols=el('div',{class:'u-cols'},this.text,this.end);this.hls=el('div',{class:'u-hls'});this.fillr=el('div',{style:{position:'absolute',top:0,height:'1px',width:'1px'}});
    this.box=el('div',{class:'u-scroll'},el('div',{class:'u-flow'},this.hls,this.cols,this.fillr));this.pdf=el('div',{class:'u-pdf'});
    this.pp=[0,1].map(()=>{const o={cv:el('canvas'),hls:el('div',{class:'u-hls'}),tl:el('div',{class:'u-tl'})};o.box=el('div',{class:'u-pp'},o.cv,o.hls,o.tl);this.pdf.append(o.box);return o});
    this.h=[0,1].map(()=>el('div',{class:'u-h'}));this.f=[0,1].map(()=>el('div',{class:'u-f'}));this.rib=el('div',{class:'u-rib',hidden:true});this.sh=el('div',{class:'u-sh'});this.gd=el('i',{});this.gc=el('div',{class:'u-gc'},this.gd);
    this.el=el('div',{class:'u-pane'},this.box,this.pdf,this.gc,...this.h,...this.f,this.rib,this.sh);this.c=-1;this.p=0;this.n=1}
  size(){const{W,H,k,SW,top,ph,mx}=G;this.c=-1;
    Object.assign(this.box.style,{top:top+'px',height:ph+'px'});Object.assign(this.cols.style,{padding:`0 ${mx}px`,columnWidth:W-2*mx+'px',columnGap:2*mx+'px',width:SW+'px'});
    [0,1].forEach(i=>{const x=i*W;for(const o of[this.h[i],this.f[i]]){Object.assign(o.style,{left:x+mx+'px',width:W-2*mx+'px'});o.hidden=i>=k}this.h[i].style.top=G.hy+'px';this.f[i].style.top=G.fy+'px';Object.assign(this.pp[i].box.style,{left:x+'px',top:0,width:W+'px',height:H+'px'});this.pp[i].box.hidden=i>=k});
    this.rib.style.left=SW-26+'px';Object.assign(this.gc.style,{top:top-7+'px',height:ph+14+'px'})}
  fill(c,bare){const ch=Reader.book.ch[c];this.c=c;fillChapter(this.text,ch,bare);this.box.scrollLeft=0;index(this);
    this.n=Math.max(1,this.pageAt(this.end.getBoundingClientRect())+1);this.fillr.style.left=(this.n+2)*G.W+'px';this.gl=null;if(!bare)this.marks()}
  pageAt(r){const b=this.box.getBoundingClientRect();return Math.floor(((r.left-b.left)/G.zoom+this.box.scrollLeft+1)/G.W)}
  show(l){this.p=l.p;if(Reader.book.pdf){this.c=l.p;this.n=Reader.book.b.pages;this.showPdf()}else{if(this.c!==l.c)this.fill(l.c);if(l.p<0)this.p=Math.floor((this.n-1)/G.k)*G.k;else this.p=Math.min(Math.floor(l.p/G.k)*G.k,Math.floor((this.n-1)/G.k)*G.k);this.box.scrollLeft=this.p*G.W}
    this.box.hidden=!!Reader.book.pdf;this.pdf.hidden=!Reader.book.pdf;this.label();return this}
  label(){if(Reader.book.pdf){for(const x of[...this.h,...this.f])x.replaceChildren();return}
    Reader.head(this.h[0],this.c,this.p);if(G.k>1)this.h[1].textContent=this.p+1<this.n?Reader.book.chapterName(this.c,this.first(this.p+1)):'';
    [0,1].forEach(i=>this.f[i].textContent=i<G.k&&this.p+i<this.n?Reader.folio(this.c,this.p+i,i===G.k-1):'')}
  // Line guide: the lines of text on this page, and the box that sits on one of them
  lines(){if(this.gl&&this.gl.p===this.p)return this.gl;const o=[],b=this.box.getBoundingClientRect(),[a,z]=this.span(),r=document.createRange(),i0=this.find(a),i1=this.find(Math.max(a,z-1));
    for(let i=i0;i<=i1&&i<this.nodes.length;i++){if(!this.nodes[i].data.trim())continue;r.selectNodeContents(this.nodes[i]);for(const q of r.getClientRects()){const pg=Math.floor((q.left-b.left+1)/G.W);if(q.width<1||q.height<4||pg<0||pg>=G.k)continue;const t=q.top-b.top,e=t+q.height,l=o.find(l=>l.pg===pg&&Math.min(e,l.e)-Math.max(t,l.t)>Math.min(q.height,l.e-l.t)*.4);if(l){l.t=Math.min(l.t,t);l.e=Math.max(l.e,e)}else o.push({pg,t,e})}}
    o.sort((x,y)=>x.pg-y.pg||x.t-y.t);o.p=this.p;return this.gl=o}
  guide(i,snap){const L=this.lines();if(!L.length){this.gd.style.height=0;return}this.gi=i=Math.max(0,Math.min(i,L.length-1));const l=L[i],lh=G.lh,m=(l.t+l.e)/2,h=Math.max(l.e-l.t,Math.min(lh,(l.e-l.t)*1.15))+6,in_=Math.max(6,G.mx-15);
    Object.assign(this.gd.style,{transition:snap?'none':'',left:l.pg*G.W+in_+'px',width:G.W-2*in_+'px',top:m-h/2+7+'px',height:h+'px'})}
  // Characters and pages
  find(o){let a=0,b=this.at.length-1;while(a<b){const m=a+b+1>>1;if(this.at[m]<=o)a=m;else b=m-1}return a}
  pageOf(o){const r=document.createRange();for(let i=this.find(o),k=0;i<this.nodes.length&&k<60;i++,k++){const n=this.nodes[i];let j=Math.max(0,o-this.at[i]);for(let q=0;j<n.length&&q<12;j++,q++){if(/\s/.test(n.data[j]))continue;r.setStart(n,j);r.setEnd(n,j+1);const c=r.getClientRects()[0];if(c&&c.width)return this.pageAt(c)}}return this.n-1}
  first(p){if(p<=0)return 0;if(p>=this.n)return this.len;let a=0,b=this.len;while(a<b){const m=a+b>>1;if(this.pageOf(m)<p)a=m+1;else b=m}return a}
  span(){return Reader.book.pdf?[0,1e9]:[this.first(this.p),this.first(this.p+G.k)]}
  range(a,b){const r=document.createRange(),i=this.find(a),j=this.find(Math.max(a,b-1));if(!this.nodes[i])return null;r.setStart(this.nodes[i],Math.min(a-this.at[i],this.nodes[i].length));r.setEnd(this.nodes[j],Math.min(b-this.at[j],this.nodes[j].length));return r}
  paint(layer,r,base,o){if(!r)return;const b=base.getBoundingClientRect(),z=G.zoom,seen=[];for(const c of r.getClientRects()){if(c.width<1||c.height<2)continue;const q={x:(c.left-b.left)/z+(base===this.box?this.box.scrollLeft:0),y:(c.top-b.top)/z,w:c.width/z,h:c.height/z};
      if(seen.some(s=>Math.abs(s.y-q.y)<s.h*.6&&q.x<s.x+s.w-1&&s.x<q.x+q.w-1))continue;seen.push(q);
      const i=el('i',{class:(o.note?'u-n ':'')+(o.flash?'u-flash':''),style:{left:q.x+'px',top:q.y+'px',width:q.w+'px',height:q.h+'px',background:`var(--${o.color||'ye'})`}});if(o.id)i.dataset.m=o.id;layer.append(i)}}
  marks(flash){const B=Reader.book;if(!B)return;
    if(B.pdf){this.pp.forEach((o,i)=>{o.hls.replaceChildren();if(!o.ready||i>=G.k)return;for(const[id,m]of B.marks)if(m.k==='hl'&&m.c===this.p+i)this.paint(o.hls,Pane.within(o.tl,m.o,m.e),o.box,{id,...m});if(flash&&flash.c===this.p+i)this.paint(o.hls,Pane.within(o.tl,flash.o,flash.e),o.box,{flash:1})})}
    else{this.hls.replaceChildren();if(this.c<0)return;for(const[id,m]of B.marks)if(m.k==='hl'&&m.c===this.c)this.paint(this.hls,this.range(m.o,m.e),this.box,{id,...m});if(flash&&flash.c===this.c)this.paint(this.hls,this.range(flash.o,flash.e),this.box,{flash:1})}}
  static within(root,a,b){const r=document.createRange(),w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n=0,on=false;for(let t;t=w.nextNode();n+=t.length){if(!on&&a<n+t.length){r.setStart(t,a-n);on=true}if(on&&b<=n+t.length){r.setEnd(t,b-n);return r}}return null}
  showPdf(){this.pp.forEach((o,i)=>{const p=this.p+i;if(i>=G.k)return;const ok=p<this.n;o.box.style.visibility=ok?'':'hidden';o.hls.replaceChildren();o.tl.replaceChildren();o.ready=false;if(!ok||o.shown===p+'@'+G.zoom)return;
      const draw=c=>{o.cv.width=c.width;o.cv.height=c.height;o.cv.getContext('2d').drawImage(c,0,0);Object.assign(o.box.style,c.at(i));o.shown=p+'@'+G.zoom};
      const hit=Reader.book.ready(p);if(hit)draw(hit);else{o.shown='';o.cv.width=o.cv.width;Reader.book.render(p).then(c=>{if(this.p+i===p)draw(c)}).catch(()=>{})}});this.pdf.classList.toggle('u-raw',!!Reader.book.b.raw)}
  async textLayer(){const B=Reader.book,p0=this.p;for(let i=0;i<G.k;i++){const o=this.pp[i],p=p0+i;if(p>=this.n)continue;try{const pg=await B.page(p),tc=await pg.getTextContent(),c=await B.render(p);if(this.p!==p0||Reader.book!==B||!this.el.classList.contains('u-cur'))return;
        const w=parseFloat(c.at(i).width),v=pg.getViewport({scale:w/pg.getViewport({scale:1}).width});o.tl.replaceChildren();o.tl.style.setProperty('--scale-factor',v.scale);await pdfjsLib.renderTextLayer({textContentSource:tc,container:o.tl,viewport:v}).promise;if(this.p!==p0)return;o.ready=true;o.words=tc.items.some(x=>x.str?.trim())}catch{}}
    if(this.p===p0)this.marks(Reader.flash)}
  empty(){this.c=-1;this.gl=null;this.text.replaceChildren();this.hls.replaceChildren();this.nodes=[];this.at=[];this.len=0;for(const x of[...this.h,...this.f])x.replaceChildren()}
  clear(){const s=this.el.style;s.transform=s.clipPath=s.opacity='';this.sh.style.background=''}
}

// Fold geometry. C is the corner being held, P is where the finger has taken it, both measured from the spine.
const Curl={
  hold(P,cy){const{W,H}=G,d=(ax,ay,max)=>{const x=P.x-ax,y=P.y-ay,l=Math.hypot(x,y);if(l>max){P.x=ax+x*max/l;P.y=ay+y*max/l}};d(0,cy,W);d(0,H-cy,Math.hypot(W,H));d(0,cy,W);return P},
  cut(poly,m,n,keep){const o=[],s=q=>((q[0]-m[0])*n[0]+(q[1]-m[1])*n[1])*(keep?1:-1);for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],x=s(a),y=s(b);if(x<=0)o.push(a);if(x*y<0){const t=x/(x-y);o.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])}}return o},
  css:p=>p.length>2?'polygon('+p.map(q=>q[0].toFixed(1)+'px '+q[1].toFixed(1)+'px').join(',')+')':'polygon(0 0,0 0,0 0)',
  shade(dir,at,w,h,stops){const L=Math.abs(w*dir[0])+Math.abs(h*dir[1])||1,t=.5+((at[0]-w/2)*dir[0]+(at[1]-h/2)*dir[1])/L;return`linear-gradient(${Math.atan2(dir[0],-dir[1])}rad,${stops.map(([c,d])=>`${c} ${((t+d*G.W/L)*100).toFixed(2)}%`).join(',')})`},
  draw(over,under,flap,P,cy){const{W,H,SW,spine}=G,C=[W,cy],dx=C[0]-P.x,dy=C[1]-P.y,l=Math.hypot(dx,dy);
    if(l<.5){over.el.style.clipPath='';flap.style.transform='translate3d(-300vw,0,0)';return}
    const n=[dx/l,dy/l],m=[(C[0]+P.x)/2,(C[1]+P.y)/2],ms=[m[0]+spine,m[1]],lift=Math.min(1,l/(W*.5));
    over.el.style.clipPath=this.css(this.cut([[0,0],[SW,0],[SW,H],[0,H]],ms,n,true));
    under.sh.style.background=this.shade(n,ms,SW,H,[[`rgba(0,0,0,${.42*lift})`,0],[`rgba(0,0,0,${.14*lift})`,.06],['transparent',.2]]);
    over.sh.style.background=this.shade([1-2*n[0]*n[0],-2*n[0]*n[1]],[P.x+spine,P.y],SW,H,[['transparent',-.012],[`rgba(0,0,0,${.34*lift})`,-.002],['transparent',.09]]);
    const k=2*(m[0]*n[0]+m[1]*n[1]),R=(x,y)=>{const s=2*(x*n[0]+y*n[1])-k;return[x-s*n[0],y-s*n[1]]},e=R(W,0),f=this.cut([[0,0],[W,0],[W,H],[0,H]],m,n,false);
    flap.style.transform=`matrix(${-(1-2*n[0]*n[0])},${2*n[0]*n[1]},${-2*n[0]*n[1]},${1-2*n[1]*n[1]},${e[0]+spine},${e[1]})`;flap.style.clipPath=this.css(f.map(q=>[W-q[0],q[1]]));
    const w=flap.offsetWidth;(flap.pane?.sh||flap.firstChild).style.background=this.shade([-n[0],n[1]],[W-m[0],m[1]],w,H,[[`rgba(0,0,0,${.3*lift})`,0],[`rgba(0,0,0,${.05*lift})`,.045],[`rgba(255,255,255,${(dark()?.06:.22)*lift})`,.1],[`rgba(0,0,0,${.05*lift})`,.17],['transparent',.36]])}
};

// A single page rolls away along a nearly upright line. f runs from 1, lying flat, to 0, turned over.
const Roll={draw({over:o,under:u,flap:k,f,y}){const{W,H}=G,X=f*W,lean=Math.sin(Math.PI*f)*.13*Math.max(-1,Math.min(1,(y-H*.42)/(H*.5))),n=[Math.cos(lean),-Math.sin(lean)],c=X*n[0]+y*n[1],at=v=>(c-v*n[1])/n[0],x0=at(0),x1=at(H),lift=Math.min(1,(1-f)*7)*Math.min(1,f*9+.15),night=dark();
  o.el.style.clipPath=`polygon(-1px 0,${x0}px 0,${x1}px ${H}px,-1px ${H}px)`;
  k.el.style.transform=`matrix(${1-2*n[0]*n[0]},${-2*n[0]*n[1]},${-2*n[0]*n[1]},${1-2*n[1]*n[1]},${2*c*n[0]},${2*c*n[1]})`;k.el.style.clipPath=`polygon(${x0-.6}px 0,${W}px 0,${W}px ${H}px,${x1-.6}px ${H}px)`;
  const ang=Math.atan2(n[0],-n[1]),L=Math.abs(W*n[0])+Math.abs(H*n[1]),p0=.5+(c-(W/2*n[0]+H/2*n[1]))/L,s=night?1:.5,g=a=>`linear-gradient(${ang}rad,${a.map(([q,w])=>`${q} ${((p0+w/L)*100).toFixed(2)}%`).join(',')})`;
  k.sh.style.background=g([[`rgba(0,0,0,${.45*lift*s})`,0],[`rgba(255,255,255,${(night?.1:.3)*lift})`,11],[`rgba(0,0,0,${.05*lift})`,30],[`rgba(0,0,0,${.16*lift*s})`,75]])+',color-mix(in srgb,var(--paper) 91%,transparent)';
  u.sh.style.background=g([[`rgba(0,0,0,${.5*lift*s})`,0],[`rgba(0,0,0,${.2*lift*s})`,16],['rgba(0,0,0,0)',60]]);
  o.sh.style.background=g([['rgba(0,0,0,0)',-46],[`rgba(0,0,0,${.28*lift*s})`,0]])}};

// Scrolling: the whole book in one column. Chapters are filled in as they come near the screen.
class Blk{constructor(c){this.c=c;this.text=el('div',{class:'u-text'});this.hls=el('div',{class:'u-hls'});this.el=el('div',{class:'u-blk'},this.hls,this.text);this.el.blk=this}
  mount(){if(this.up)return;this.up=true;const s=Flow.el,y=s.scrollTop,above=this.el.offsetTop<y,h=this.el.offsetHeight;fillChapter(this.text,Reader.book.ch[this.c]);this.el.style.minHeight='';index(this);if(above)s.scrollTop=y+this.el.offsetHeight-h;this.marks()}
  marks(flash){if(!this.up)return;this.hls.replaceChildren();for(const[id,m]of Reader.book.marks)if(m.k==='hl'&&m.c===this.c)this.paint(this.hls,this.range(m.o,m.e),this.el,{id,...m});if(flash?.c===this.c)this.paint(this.hls,this.range(flash.o,flash.e),this.el,{flash:1})}
  rect(o){const r=document.createRange();for(let i=this.find(o),k=0;i<this.nodes.length&&k<60;i++,k++){const n=this.nodes[i];let j=Math.max(0,o-this.at[i]);for(let q=0;j<n.length&&q<12;j++,q++){if(/\s/.test(n.data[j]))continue;r.setStart(n,j);r.setEnd(n,j+1);const c=r.getClientRects()[0];if(c&&c.width)return c}}return null}
  offset(y){let a=0,b=this.len;while(a<b){const m=a+b>>1,r=this.rect(m);if(r&&r.bottom<=y)a=m+1;else b=m}return a}}
for(const k of['find','range','paint'])Blk.prototype[k]=Pane.prototype[k];
const Flow={el:null,list:[],b:null,p:0,
  get c(){return this.b.c},get text(){return this.b.text},get len(){return this.b.len||1},get n(){return Reader.pages(this.b.c)},
  open(){this.shut();const B=Reader.book;this.el=el('div',{class:'u-sc u-cur',onscroll:()=>this.moved()});this.list=B.ch.map((_,c)=>new Blk(c));for(const b of this.list)b.el.style.minHeight=Reader.pages(b.c)*G.ph*.95+'px';this.el.append(...this.list.map(b=>b.el));$('u-stage').append(this.el);
    this.io=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){e.target.blk.mount();this.io.unobserve(e.target)}},{root:this.el,rootMargin:'1200px 0px'});for(const b of this.list)this.io.observe(b.el);this.b=this.list[0]},
  shut(){this.io?.disconnect();clearTimeout(this.t);this.el?.remove();this.el=null;this.list=[]},
  goto(c,o){this.b=this.list[c];this.b.mount();const aim=()=>{if(!this.el)return;this.quiet=performance.now();const r=o?this.b.rect(o):null,top=this.el.getBoundingClientRect().top+G.top;this.el.scrollTop+=r?r.top-top-2:this.b.el.getBoundingClientRect().top-top};aim();this.at();requestAnimationFrame(()=>{aim();if(this.el)this.at()})},
  // Which chapter and roughly which page is at the top of the screen
  at(){const y=this.el.scrollTop+G.top+4;let i=0,j=this.list.length-1;while(i<j){const m=i+j+1>>1;if(this.list[m].el.offsetTop<=y)i=m;else j=m-1}this.b=this.list[i];this.b.mount();const h=this.b.el.offsetHeight||1;this.p=Math.min(this.n-1,Math.max(0,Math.floor((y-this.b.el.offsetTop)/h*this.n)))},
  moved(){if(!Reader.book)return;this.at();Reader.heads();if(performance.now()-(this.quiet||0)>250&&!$('u-reader').classList.contains('u-hush'))Reader.hush(true);Clock.touch();clearTimeout(this.t);this.t=setTimeout(()=>{if(this.el&&Reader.book)Reader.settled(true,{c:this.c,o:this.span()[0]},'scroll')},170)},
  span(){const t=this.el.getBoundingClientRect().top;return[this.b.offset(t+G.top+3),this.b.offset(t+G.top+G.ph)]},
  pageOf(o){return Math.min(this.n-1,Math.floor(o/this.len*this.n))},marks(f){for(const b of this.list)b.marks(f)},label(){}};
