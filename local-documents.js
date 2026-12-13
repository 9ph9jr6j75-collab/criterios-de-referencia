/* Conserva únicamente fuentes que el usuario elige, nunca texto del formulario. */
(() => {
 'use strict';
 if (new URLSearchParams(location.search).has('screen')) return;
 const pending=new Set();
 const base=new URL('./',document.baseURI);
 const path=file=>new URL(file,base).href;
 const label=stamp=>new Intl.DateTimeFormat('es-CR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Costa_Rica'}).format(stamp);
 const cacheReady=async()=>{
   if (!('caches' in window) || !('serviceWorker' in navigator)) throw Error('Este navegador no permite el guardado sin conexión.');
   const {APP_RELEASE}=await import('./release.js');
   const key='referencias-dripssha-shell-v'+APP_RELEASE.version;
   if(!navigator.serviceWorker.controller||!await caches.has(key))throw Error('Espere a que finalice la instalación de esta versión. Si persiste, vuelva a abrir la aplicación con conexión.');
   return await caches.open(key);
 };
 function targets(btn,id) {
   const doc=btn.closest('.source-panel')?.closest('#detail-screen');
   const pages=new Set();
   if(doc){
     for(const p of (btn.closest('.source-panel')?.dataset.citedPages||'').split(',')){
       if(/^\d+$/.test(p))pages.add('assets/pages/'+id+'/'+p+'.webp');
     }
     for(const a of doc.querySelectorAll('a[data-source-action="pages"],.guide-review a[href*="page="],a[href*="screen=source"]')){
       const params=new URL(a.href,document.baseURI).searchParams,p=params.get('page');
       if(params.get('source')===id && /^\d+$/.test(p))pages.add('assets/pages/'+id+'/'+p+'.webp');
     }
   }
   return ['assets/documents/'+id+'.pdf',...pages];
 }
 async function sync(el) {
   if(!el.isConnected||el.dataset.busy)return;
   const files=targets(el,el.dataset.doc);
   const btn=el.querySelector('button'),msg=el.querySelector('small'),remove=el.querySelector('[data-unsave]');
   btn.disabled=pending.has(el.dataset.doc);
   try{
     const cache=await cacheReady();
     const saved=await cache.match(path(files[0]));
     if(!el.isConnected||el.dataset.busy)return;
     const stamp=Number(saved?.headers.get('X-Saved-At')||0);
     const pages=files.length-1;
     const all=saved&&(!pages||(await Promise.all(files.slice(1).map(f=>cache.match(path(f))))).every(Boolean));
     remove.hidden=!saved;
     btn.hidden=!!all;
     btn.textContent=saved?'Guardar páginas citadas':'Guardar para usar sin conexión';
     msg.textContent=saved?'PDF disponible sin conexión'+(stamp?' · '+label(stamp):'')+(pages?(all?' · Incluye las páginas citadas.':' · Las páginas del visor requieren conexión.'):''):'El PDF'+(pages?' y las páginas citadas requieren':' requiere')+' conexión.';
     el.classList.toggle('available',!!saved);
   }catch{
     msg.textContent=navigator.onLine?'Se guarda solo en este dispositivo.':'Sin conexión. Consulte los documentos guardados.';
   }
 }
 async function handle(el,remove){
   const id=el.dataset.doc;
   if(pending.has(id))return;
   const files=targets(el,id),msg=el.querySelector('small');
   el.dataset.busy='1';pending.add(id);
   el.querySelectorAll('button').forEach(b=>b.disabled=true);
   let reason='';
   try{
     const cache=await cacheReady();
     if(remove){
       const saved=await cache.keys();
       await Promise.all(saved.filter(k=>k.url===path(files[0])||k.url.startsWith(path('assets/pages/'+id+'/'))).map(k=>cache.delete(k)));
     }else{
       for(const [i,f] of files.entries()){
         if(await cache.match(path(f)))continue;
         msg.textContent=i?'Guardando página '+i+' de '+(files.length-1)+'…':'Guardando el documento original…';
         const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),45000);
         try{
           const r=await fetch(path(f),{cache:'no-cache',signal:ctrl.signal});
           const kind=i?'image/webp':'application/pdf';
           if(!r.ok||!r.headers.get('Content-Type')?.toLowerCase().includes(kind))throw Error('No se recibió el documento solicitado.');
           const blob=await r.blob();if(!blob.size)throw Error('Se recibió un archivo vacío.');
           const current=await cacheReady();
           await current.put(path(f),new Response(blob,{headers:{'Content-Type':kind,'Content-Length':String(blob.size),'X-Saved-At':String(Date.now())}}));
         }finally{clearTimeout(timer)}
       }
     }
   }catch(err){
     reason=err.name==='QuotaExceededError'?'No hay espacio disponible. Retire un documento guardado antes de intentar de nuevo.':err.name==='TypeError'||err.name==='AbortError'?'No se completó el guardado. Verifique la conexión y vuelva a intentarlo.':err.message;
   }finally{
     pending.delete(id);delete el.dataset.busy;
     el.querySelectorAll('button').forEach(b=>b.disabled=false);
     await Promise.all([...document.querySelectorAll('.local-doc[data-doc="'+id+'"]')].map(sync));
     if(reason)msg.textContent=reason;
   }
 }
 function attach(){
   for(const btn of document.querySelectorAll('.source-actions [data-pdf-url]')){
     const host=btn.closest('.source-actions');if(host.querySelector('.local-doc'))continue;
     const url=new URL(btn.dataset.pdfUrl,document.baseURI);
     const id=url.pathname.match(/\/assets\/documents\/([RN]\d{2})\.pdf$/)?.[1];
     if(!id||url.origin!==location.origin)continue;
     const el=document.createElement('div');el.className='local-doc no-print';el.dataset.doc=id;
     el.innerHTML='<button class="button button-secondary" type="button">Guardar para usar sin conexión</button><small role="status"></small><button type="button" data-unsave class="button button-subtle" hidden>Retirar copia local</button>';
     host.append(el);
     el.addEventListener('click',evt=>{const b=evt.target.closest('button');if(b)handle(el,b.hasAttribute('data-unsave'))});
     sync(el);
   }
 }
 const changed=()=>document.querySelectorAll('.local-doc').forEach(sync);
 const observer=new MutationObserver(records=>{
   if(records.some(x=>[...x.addedNodes].some(n=>n.nodeType===1&&(n.matches('.source-actions')||n.querySelector('.source-actions')))))attach();
 });
 for(const id of ['detail-screen','info-screen']){const root=document.getElementById(id);if(root)observer.observe(root,{childList:true,subtree:true})}
 navigator.serviceWorker?.addEventListener('controllerchange',changed);
 for(const e of ['pageshow','online','offline'])window.addEventListener(e,changed);
 attach();
})();
