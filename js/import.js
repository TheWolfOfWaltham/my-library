// Turns an EPUB or PDF into the pieces the library stores.
'use strict';
const Importer={LIMIT:30*MB,PART:12*MB,
  async add(file,step){
    const kind=/\.pdf$/i.test(file.name)||file.type==='application/pdf'?'pdf':/\.epub$/i.test(file.name)||file.type==='application/epub+zip'?'epub':null;
    if(!kind)throw{message:'Only EPUB and PDF files can be added.'};
    step('Reading the file',.02);
    const buf=await file.arrayBuffer(),sum=[...new Uint8Array(await crypto.subtle.digest('SHA-256',buf))].map(x=>x.toString(16).padStart(2,'0')).join('');
    const books=[...Store.books.values()],twin=books.find(b=>b.sum===sum);
    if(twin)throw{message:`This exact file is already on your shelf as “${twin.title}”.`};
    const use=(await Store.assets.list()).usage;
    if(use.bytes+file.size>use.maxBytes)throw{message:`There isn't enough space. The library has ${mb(use.maxBytes-use.bytes)} left and this file is ${mb(file.size)}.`};
    const ids=[],put=async(b,t)=>{const id=await Store.upload(b,t);ids.push(id);return id};
    try{
      const made=kind==='pdf'?await this.pdf(buf,file,put,step):await this.epub(buf,file,put,step,async m=>this.sameTitle(m,books));
      const id=uid();
      await Store.db.doc('files/'+id).set({ids});
      await Store.db.doc('books/'+id).set({...made,kind,sum,size:file.size,stored:0,added:Date.now(),status:'unread'});
      return made.title;
    }catch(e){step('Clearing up',.99);await Store.drop(ids);throw e}
  },
  async sameTitle(m,books){const k=s=>(s||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');const t=books.find(b=>k(b.title)===k(m.title)&&k(b.author)===k(m.author));
    if(t&&!await ask('You may already have this book',`“${t.title}” is on your shelf. This file is different, so it could be another edition.`,'Add it anyway'))throw{message:'Not added, because a book with this title is already on your shelf.'}},
  nameOf(file){return file.name.replace(/\.(epub|pdf)$/i,'').replace(/^_?OceanofPDF\.com_?/i,'').replace(/_+/g,' ').replace(/\s+/g,' ').trim()||'Untitled'},
  async cover(src){try{const c=document.createElement('canvas'),k=Math.min(1,420/src.width);c.width=Math.max(1,Math.round(src.width*k));c.height=Math.max(1,Math.round(src.height*k));const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(src,0,0,c.width,c.height);return await new Promise(r=>c.toBlob(r,'image/jpeg',.82))}catch{return null}},

  // ---------- PDF ----------
  async pdf(buf,file,put,step){
    let doc;try{doc=await pdfjsLib.getDocument({data:buf.slice(0),isEvalSupported:false}).promise}
    catch(e){throw{message:e.name==='PasswordException'?'This PDF is protected with a password, so it can’t be added.':'This PDF is damaged or incomplete.'}}
    try{
      const info=(await doc.getMetadata().catch(()=>({}))).info||{},first=await doc.getPage(1),v0=first.getViewport({scale:1});
      const good=s=>s&&s.trim()&&!/^(untitled|microsoft word|.*\.(docx?|indd|qxd|tex|dvi|pdf)$)/i.test(s.trim());
      const meta={title:good(info.Title)?info.Title.trim():this.nameOf(file),author:(info.Author||'').trim()};
      await this.sameTitle(meta,[...Store.books.values()]);
      step('Making the cover',.1);
      const v=first.getViewport({scale:420/v0.width}),c=document.createElement('canvas');c.width=v.width;c.height=v.height;await first.render({canvasContext:c.getContext('2d'),viewport:v}).promise;
      const cover=await put(await this.cover(c),'image/jpeg');
      const toc=[];const walk=async(items,d)=>{for(const it of items||[]){try{let dest=it.dest;if(typeof dest==='string')dest=await doc.getDestination(dest);if(dest?.[0]!=null){const p=typeof dest[0]==='number'?dest[0]:await doc.getPageIndex(dest[0]);toc.push({t:it.title.trim()||'Untitled',d,c:p,o:0})}}catch{}if(d<3)await walk(it.items,d+1)}};
      await walk(await doc.getOutline().catch(()=>[]),0);
      const pages=doc.numPages,parts=[];
      if(buf.byteLength<=this.LIMIT){step('Saving',.2);parts.push({id:await put(new Blob([buf]),'application/pdf'),first:0,count:pages,size:buf.byteLength})}
      else{
        await this.script('lib/pdf-lib.min.js');step('Splitting a large PDF',.15);
        let src;try{src=await PDFLib.PDFDocument.load(buf,{updateMetadata:false})}catch{throw{message:'This PDF is too large to store in one piece, and it could not be split.'}}
        let at=0,n=Math.max(1,Math.floor(pages*this.LIMIT*.85/buf.byteLength));
        while(at<pages){const count=Math.min(n,pages-at),out=await PDFLib.PDFDocument.create();for(const p of await out.copyPages(src,Array.from({length:count},(_,i)=>at+i)))out.addPage(p);
          const b=await out.save();if(b.length>this.LIMIT){if(count===1)throw{message:`Page ${at+1} is too large to store on its own.`};n=Math.max(1,count>>1);continue}
          parts.push({id:await put(new Blob([b]),'application/pdf'),first:at,count,size:b.length});at+=count;step(`Saving pages ${at} of ${pages}`,.15+.8*at/pages);await sleep(0)}
      }
      const rec=[{k:'toc',v:toc}],blob=new Blob([JSON.stringify(rec)]);
      return{...meta,cover,chars:pages*1800,pages,ratio:v0.width/v0.height,pdf:parts,parts:[{id:await put(blob,'application/json'),size:blob.size}]};
    }finally{doc.destroy()}
  },
  script(src){return new Promise((ok,no)=>document.head.append(el('script',{src,onload:ok,onerror:()=>no({message:'A part of the app did not load. Check your connection.'})})))},

  // ---------- EPUB ----------
  async epub(buf,file,put,step,check){
    let zip;try{zip=await JSZip.loadAsync(buf)}catch{throw{message:'This EPUB is damaged or incomplete.'}}
    const names=new Map(Object.keys(zip.files).map(n=>[n.toLowerCase(),n]));
    const get=p=>zip.file(p)||zip.file(names.get(p.toLowerCase())||'\0');
    const text=async p=>{const f=get(p);return f?await f.async('string'):null};
    const xml=s=>new DOMParser().parseFromString(s,'application/xml');
    const tag=(n,t)=>[...n.getElementsByTagNameNS('*',t)];
    const join=(base,href)=>{try{const u=new URL(href,'http://x/'+base.split('/').map(encodeURIComponent).join('/'));return u.host==='x'?{path:decodeURIComponent(u.pathname.slice(1)),frag:decodeURIComponent(u.hash.slice(1))}:null}catch{return null}};
    const enc=await text('META-INF/encryption.xml');
    if(get('META-INF/sinf.xml')||enc&&tag(xml(enc),'EncryptionMethod').some(m=>!/idpf\.org\/2008\/embedding|ns\.adobe\.com\/pdf\/enc#RC/.test(m.getAttribute('Algorithm')||'')))throw{message:'This book is copy-protected, so it can’t be opened here.'};
    const box=await text('META-INF/container.xml'),opfPath=box&&tag(xml(box),'rootfile')[0]?.getAttribute('full-path'),opfText=opfPath&&await text(opfPath);
    if(!opfText)throw{message:'This EPUB is damaged: its contents page is missing.'};
    const opf=xml(opfText),man=new Map;
    for(const i of tag(opf,'item'))man.set(i.getAttribute('id'),{path:join(opfPath,i.getAttribute('href')||'')?.path,type:i.getAttribute('media-type')||'',props:i.getAttribute('properties')||''});
    const meta={title:tag(opf,'title')[0]?.textContent.trim()||this.nameOf(file),author:tag(opf,'creator').map(c=>c.textContent.trim()).filter(Boolean).slice(0,3).join(', '),lang:tag(opf,'language')[0]?.textContent.trim()||''};
    await check(meta);
    // Styles: keep the layout, drop colours, fonts and anything that loads a file.
    const css=[],cssAt=new Map;
    const style=async(path,seen=new Set)=>{if(seen.has(path))return'';seen.add(path);let s=await text(path)||'';for(const m of[...s.matchAll(/@import\s+(?:url\()?["']?([^"')\s;]+)["']?\)?[^;]*;/g)]){const p=join(path,m[1])?.path;s=s.replace(m[0],()=>'');if(p)s=await style(p,seen)+s}return s};
    const styleIndex=async(key,load)=>{if(!cssAt.has(key)){cssAt.set(key,css.length);css.push('');const i=css.length-1;css[i]=this.css(await load(),`.u-text.zs${i}`)}return cssAt.get(key)};
    // Chapters
    const spine=tag(opf,'itemref').map(r=>man.get(r.getAttribute('idref'))).filter(m=>m?.path&&/xhtml|html|svg/.test(m.type));
    if(!spine.length)throw{message:'This EPUB has no readable chapters.'};
    const pics=new Map,pic=p=>{if(!pics.has(p))pics.set(p,{k:'i'+pics.size});return pics.get(p).k};
    const segs=[],where=new Map;
    for(let n=0;n<spine.length;n++){
      const it=spine[n];step(`Reading chapter ${n+1} of ${spine.length}`,.05+.3*n/spine.length);if(n%4===0)await sleep(0);
      let src=await text(it.path);if(src==null)continue;
      let d=new DOMParser().parseFromString(src,/svg/.test(it.type)?'image/svg+xml':'application/xhtml+xml');
      if(d.querySelector('parsererror'))d=new DOMParser().parseFromString(src,'text/html');
      const s=[];for(const l of tag(d,'link'))if(/stylesheet/i.test(l.getAttribute('rel')||'')&&!/alternate/i.test(l.getAttribute('rel'))){const p=join(it.path,l.getAttribute('href')||'')?.path;if(p)s.push(await styleIndex(p,()=>style(p)))}
      for(const t of tag(d,'style')){const c=t.textContent;s.push(await styleIndex('inline'+hash(c),async()=>c))}
      const root=document.implementation.createHTMLDocument('').createElement('div'),body=tag(d,'body')[0];
      root.className=body?.getAttribute('class')||'';if(body?.getAttribute('id'))root.setAttribute('data-id',body.getAttribute('id'));
      for(const k of[...(body||d).childNodes])if(k.nodeType===1||k.nodeType===3)root.append(root.ownerDocument.importNode(k,true));
      this.rewrite(root,it.path,join,pic);
      let list=[root];
      if(root.innerHTML.length>320000){let h=root;while(h.children.length===1&&h.firstElementChild.children.length)h=h.firstElementChild;
        if(h.children.length>8){list=[];let cur=null,size=0;for(const k of[...h.childNodes]){const l=(k.outerHTML||k.data||'').length;if(!cur||size+l>200000&&size>0){cur=root.cloneNode(false);list.push(cur);size=0}cur.append(k);size+=l}}}
      for(const r of list){if(!r.textContent.trim()&&!r.querySelector('img,svg,math'))continue;
        const at=segs.length;segs.push({r,s,path:it.path});if(!where.has(it.path))where.set(it.path,{first:at,ids:new Map});for(const e of r.querySelectorAll('[data-id]'))if(!where.get(it.path).ids.has(e.dataset.id))where.get(it.path).ids.set(e.dataset.id,at)}
    }
    if(!segs.length)throw{message:'This EPUB has no readable chapters.'};
    const spot=(path,frag)=>{const w=where.get(path);return w?(w.ids.get(frag)??w.first):null};
    // Contents page
    const toc=[],nav=[...man.values()].find(m=>/\bnav\b/.test(m.props)),ncx=man.get(tag(opf,'spine')[0]?.getAttribute('toc'))||[...man.values()].find(m=>/ncx/.test(m.type));
    const entry=(t,d,base,href)=>{const j=href&&join(base,href),c=j&&spot(j.path,j.frag);t=t.replace(/\s+/g,' ').trim();if(c!=null&&t)toc.push({t,d,c,id:j.frag})};
    if(nav){const s=await text(nav.path);if(s){let d=new DOMParser().parseFromString(s,'application/xhtml+xml');if(d.querySelector('parsererror'))d=new DOMParser().parseFromString(s,'text/html');
      const navs=tag(d,'nav'),n=navs.find(x=>/toc/.test(x.getAttribute('epub:type')||x.getAttributeNS('http://www.idpf.org/2007/ops','type')||''))||navs[0];
      const walk=(ol,dep)=>{for(const li of ol.children){const a=[...li.children].find(x=>x.localName==='a');if(a)entry(a.textContent,dep,nav.path,a.getAttribute('href'));const sub=[...li.children].find(x=>x.localName==='ol');if(sub&&dep<4)walk(sub,dep+1)}};const ol=n&&tag(n,'ol')[0];if(ol)walk(ol,0)}}
    if(!toc.length&&ncx?.path){const s=await text(ncx.path);if(s){const walk=(p,dep)=>{for(const n of p.children)if(n.localName==='navPoint'){entry([...n.children].find(x=>x.localName==='navLabel')?.textContent||'',dep,ncx.path,[...n.children].find(x=>x.localName==='content')?.getAttribute('src'));if(dep<4)walk(n,dep+1)}};const m=tag(xml(s),'navMap')[0];if(m)walk(m,0)}}
    // Pictures: larger ones are stored on their own, small ones travel with the text.
    const coverId=tag(opf,'meta').find(m=>m.getAttribute('name')==='cover')?.getAttribute('content');
    let coverPath=[...man.values()].find(m=>/cover-image/.test(m.props))?.path||(man.get(coverId)?.type.startsWith('image')?man.get(coverId).path:null)||[...man.values()].find(m=>m.type.startsWith('image/')&&/cover/i.test(m.path||''))?.path||[...pics.keys()][0];
    const ims=[],types={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',svg:'image/svg+xml',avif:'image/avif',bmp:'image/bmp'},typeOf=p=>types[(p.split('.').pop()||'').toLowerCase()];
    const todo=[...pics];let done=0;const size=new Map;
    const work=async()=>{for(let x;x=todo.shift();){const[p,{k}]=x,f=get(p),type=typeOf(p);done++;step(`Saving picture ${done} of ${pics.size}`,.35+.45*done/pics.size);if(!f||!type)continue;
      const blob=new Blob([await f.async('arraybuffer')],{type}),im={};
      const pix=await this.look(blob);if(pix){im.w=pix.w;im.h=pix.h;if(pix.alpha||type==='image/svg+xml')im.al=1;size.set(k,im)}
      if(blob.size>=40960&&/png|jpeg|gif|webp/.test(type))im.a=await put(blob,type);
      else im.d=await new Promise(r=>{const fr=new FileReader;fr.onload=()=>r(fr.result);fr.readAsDataURL(blob)});
      ims.push({k:'im',i:k,v:im})}};
    await Promise.all([work(),work(),work()]);
    let cover='';if(coverPath&&get(coverPath)&&typeOf(coverPath)){const b=new Blob([await get(coverPath).async('arraybuffer')],{type:typeOf(coverPath)}),im=await this.load(b),c=im&&im.width>40&&await this.cover(im);if(c)cover=await put(c,'image/jpeg')}
    // Finish the chapters now that every link target and picture size is known.
    step('Binding the book',.85);
    const chapters=[];let chars=0;const tpl=document.createElement('template');
    for(let i=0;i<segs.length;i++){const{r,s,path}=segs[i];if(i%6===0)await sleep(0);
      for(const a of r.querySelectorAll('[data-go]')){const[p,frag]=JSON.parse(a.dataset.go),c=spot(p,frag);if(c==null)a.removeAttribute('data-go');else{a.dataset.go=c+'|'+frag;a.setAttribute('role','link')}}
      for(const im of r.querySelectorAll('img[data-im]')){const z=size.get(im.dataset.im);if(!z)continue;if(z.al)im.classList.add('u-al');const w=+im.getAttribute('width');if(!(w>0)){im.setAttribute('width',z.w);im.setAttribute('height',z.h)}else im.setAttribute('height',Math.round(w*z.h/z.w));im.style.aspectRatio=z.w+' / '+z.h}
      const h=DOMPurify.sanitize(r.innerHTML,{USE_PROFILES:{html:true,mathMl:true,svg:true},FORBID_TAGS:['style','form','input','button','select','textarea','audio','video','source','track','iframe','object','embed','link','meta','base','dialog'],FORBID_ATTR:['autofocus','tabindex','contenteditable','popover','srcset'],ADD_ATTR:['target']});
      tpl.innerHTML=h;const n=tpl.content.textContent.length;chars+=n;
      const mine=toc.filter(t=>t.c===i);for(const t of mine){const e=t.id&&tpl.content.querySelector(`[data-id="${CSS.escape(t.id)}"]`);t.o=e?this.before(tpl.content,e):0;delete t.id}
      chapters.push({k:'ch',i,v:{h,n,s,b:r.className,i:r.dataset.id||''}})}
    const recs=[{k:'toc',v:toc},{k:'css',v:css},...chapters,...ims],parts=[];let bits=[],len=0;
    const flush=async()=>{if(!bits.length)return;const b=new Blob(['[',bits.join(','),']']);parts.push({id:await put(b,'application/json'),size:b.size});bits=[];len=0};
    for(const r of recs){const j=JSON.stringify(r);if(len+j.length>this.PART)await flush();bits.push(j);len+=j.length}
    step('Saving the text',.93);await flush();
    return{...meta,cover,chars:Math.max(chars,1),parts};
  },
  before(root,e){let n=0;const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);for(let t;t=w.nextNode();){if(e.contains(t)||e.compareDocumentPosition(t)&Node.DOCUMENT_POSITION_FOLLOWING)break;n+=t.length}return n},
  load(blob){return new Promise(ok=>{const u=URL.createObjectURL(blob),i=new Image;i.onload=()=>{ok(i);setTimeout(()=>URL.revokeObjectURL(u),4000)};i.onerror=()=>{ok(null);URL.revokeObjectURL(u)};i.src=u})},
  async look(blob){const i=await this.load(blob);if(!i)return null;const w=i.naturalWidth||300,h=i.naturalHeight||200;let alpha=false;if(/png|gif|webp/.test(blob.type))try{const c=document.createElement('canvas');c.width=c.height=48;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(i,0,0,48,48);const d=x.getImageData(0,0,48,48).data;for(let k=3;k<d.length;k+=4)if(d[k]<240){alpha=true;break}}catch{}return{w,h,alpha}},
  rewrite(root,path,join,pic){
    for(const e of root.querySelectorAll('script,style,link,iframe,object,embed,audio,video,form,annotation,annotation-xml'))e.remove();
    {const w=root.ownerDocument.createTreeWalker(root,NodeFilter.SHOW_TEXT);for(let t;t=w.nextNode();)if(/[ \t\r\n]{2,}/.test(t.data)&&!t.parentElement?.closest('pre,textarea'))t.data=t.data.replace(/[ \t\r\n]+/g,' ')}
    for(const s of root.querySelectorAll('svg')){const im=s.querySelectorAll('image'),href=im[0]&&(im[0].getAttribute('href')||im[0].getAttributeNS('http://www.w3.org/1999/xlink','href')||im[0].getAttribute('xlink:href'));if(im.length===1&&href&&!s.querySelector('text,path')){const g=root.ownerDocument.createElement('img');g.setAttribute('src',href);g.setAttribute('alt',s.querySelector('title')?.textContent||'');s.replaceWith(g)}else for(const x of im)x.remove()}
    for(const e of root.querySelectorAll('*')){
      if(e.closest('svg'))continue;
      const id=e.getAttribute('id')||(e.localName==='a'&&e.getAttribute('name'));if(id){e.setAttribute('data-id',id);e.removeAttribute('id');e.removeAttribute('name')}
      for(const a of[...e.attributes])if(/^(on|epub:|xmlns)/.test(a.name)||['bgcolor','color','background','face','hidden'].includes(a.name))e.removeAttribute(a.name);
      if(e.getAttribute('style')&&e.style){this.declare(e.style);if(!e.getAttribute('style'))e.removeAttribute('style')}
      if(e.localName==='img'){const p=join(path,e.getAttribute('src')||'')?.path;e.removeAttribute('src');e.removeAttribute('srcset');if(p)e.setAttribute('data-im',pic(p));e.setAttribute('decoding','async')}
      if(e.localName==='a'&&e.hasAttribute('href')){const h=e.getAttribute('href');if(/^https?:/i.test(h)){e.setAttribute('target','_blank');e.setAttribute('rel','noopener noreferrer')}else{e.removeAttribute('href');const j=join(path,h);if(j)e.setAttribute('data-go',JSON.stringify([j.path,j.frag]))}}
    }
  },
  DROP:/^(color|background|line-height|position|top|left|right|bottom|inset|z-index|height|min-|max-|block-size|column|overflow|transform|translate|rotate|scale|animation|transition|cursor|writing-mode|opacity|filter|mix-blend|pointer|user-select|visibility|content-vis|contain|clip|mask|fill|stroke|src|-webkit-(text|user|tap|column|mask|writing))/,
  declare(st,bodyRule){
    for(const p of[...st]){const v=st.getPropertyValue(p);
      if(this.DROP.test(p)||/url\(/i.test(v)||bodyRule&&!/^(text-align|text-indent|hyphens)/.test(p)){st.removeProperty(p);continue}
      if(p==='font-family'){if(/mono|courier|consol|menlo/i.test(v))st.setProperty(p,'ui-monospace, Menlo, Consolas, monospace');else st.removeProperty(p);continue}
      if(p==='font-size'){const m=/^([\d.]+)(px|pt)$/.exec(v);if(m)st.setProperty(p,(m[1]*(m[2]==='pt'?4/3:1)/16).toFixed(3)+'em');else if(/rem$/.test(v))st.setProperty(p,parseFloat(v)+'em')}
    }},
  css(src,scope){let sheet;try{sheet=new CSSStyleSheet;sheet.replaceSync(src)}catch{return''}
    const split=s=>{const o=[];let d=0,b='';for(const c of s){if(c==='('||c==='[')d++;if(c===')'||c===']')d--;if(c===','&&!d){o.push(b);b=''}else b+=c}o.push(b);return o.map(x=>x.trim())};
    // The page body becomes the text area, and keeps any class or id that a rule asks for.
    const ids=s=>s.replace(/#([\w-]+)/g,'[data-id="$1"]'),into=s=>{const m=/^(?:html|body|:root)(?![\w-])([^\s>+~]*)([^]*)$/.exec(s.replace(/^html[^\s>]*\s*>?\s*(?=body(?![\w-]))/,''));return m?scope+ids(m[1])+ids(m[2]):scope+' '+ids(s)};
    const out=rules=>[...rules].map(r=>{
      if(r instanceof CSSStyleRule){const sels=split(r.selectorText),body=/^(html|body|:root)([.#:[][^\s>+~]*)?$/;const a=sels.filter(s=>body.test(s)),b=sels.filter(s=>!body.test(s)),txt=r.style.cssText,res=[];
        const make=(list,isBody)=>{if(!list.length)return;const e=document.createElement('div');e.style.cssText=txt;this.declare(e.style,isBody);if(e.style.cssText)res.push(list.map(s=>into(s)).join(',')+'{'+e.style.cssText+'}')};
        make(a,true);make(b,false);return res.join('')}
      if(r instanceof CSSMediaRule)return/print|kf8|mobi|amzn|speech|prefers-color/i.test(r.conditionText)?'':`@media ${r.conditionText}{${out(r.cssRules)}}`;
      if(typeof CSSSupportsRule!=='undefined'&&r instanceof CSSSupportsRule)return`@supports ${r.conditionText}{${out(r.cssRules)}}`;
      return''}).join('');
    return out(sheet.cssRules)}
};
