/* La instalación solo conserva la app y su catálogo. Los documentos se guardan por elección expresa. */
const CACHE_PREFIX = 'referencias-dripssha-shell-';
const CACHE = `${CACHE_PREFIX}v1.7.0`;
// build.mjs inyecta las huellas de la edición publicada. Una edición nueva
// jamás escribe en la caché que todavía usan las pestañas de la anterior.
const BUILD = null;
const ACTIVE = BUILD ? CACHE+'-'+BUILD.buildId : CACHE;
const BASE = new URL('./', self.location.href);
const SHELL = ['mobile.css','theme.css','theme.js','local-documents.js','source-picker.css','checklist.css','index.html','styles.css','app.js','referral-guide.js','review-content.js','edus-guidance.js','release.js','catalog.js','pwa.js','analytics.js','icon.svg','manifest.webmanifest','viewer.html','viewer.js','viewer.css','print.html','print.js','print.css','document-screen.js','share-card.js','print-session.js','print-session.css','document-pages.js','pdf-actions.js','pdf-actions.css','printable-pdf.js'];
const ICONS = ['assets/icon-180-v12.png','assets/icon-192-v12.png','assets/icon-512-v12.png'];
const DATA_PATHS = ['data/topics.json','data/cards.json','data/sources.json','data/config.json','data/release.json','data/downloads.json'];
const RESOURCES = [...SHELL,...ICONS,...DATA_PATHS];
const TIMEOUT = 30000;
const DOCUMENT = /^assets\/(?:documents\/[NR]\d{2}\.pdf|pages\/[NR]\d{2}\/\d+\.webp)$/;
const keyFor = name => new URL(name,BASE).href;
// El alojamiento puede normalizar .html a una URL sin extensión. Solo estas
// tres páginas tienen alias; nunca se admite un destino arbitrario o de acceso.
const HTML_ROUTES = {
  'index.html':['', 'index.html'],
  'viewer.html':['viewer.html', 'viewer'],
  'print.html':['print.html', 'print']
};
function resourceName(relative) {
  return Object.keys(HTML_ROUTES).find(name=>HTML_ROUTES[name].includes(relative))||relative;
}

async function openCache() {
  try { return await caches.open(ACTIVE); } catch { return null; }
}
async function legacyCaches() {
  try { return (await caches.keys()).filter(key=>key.startsWith(CACHE_PREFIX)&&key!==ACTIVE); }
  catch { return []; }
}
// Una copia abandonada o una instalación en espera no decide qué se guardó.
const RECORD='referencias-dripssha-estado', SLOT=keyFor('.edicion-activa');
async function previousEdition(keys){
  const marker=await (await caches.open(RECORD)).match(SLOT);
  if(marker){
    const key=await marker.text();
    return keys.includes(key)?key:null;
  }
  // Antes de 1.7 la caché solo llevaba el número de versión.
  return keys.filter(key=>/^v\d+\.\d+\.\d+$/.test(key.slice(CACHE_PREFIX.length)))
    .sort((a,b)=>a.localeCompare(b,'en',{numeric:true})).at(-1);
}
async function store(cache,name,response) {
  if(!cache||/\b(?:no-store|private)\b/i.test(response.headers.get('Cache-Control')||''))return;
  try { await cache.put(keyFor(name),response.clone()); } catch { /* El límite de almacenamiento no impide abrir la app. */ }
}

function expectedType(name,type) {
  if(name.endsWith('.html'))return type==='text/html';
  if(name.endsWith('.js'))return /^(?:text|application)\/(?:java|ecma)script$/.test(type);
  if(name.endsWith('.css'))return type==='text/css';
  if(name.endsWith('.svg'))return type==='image/svg+xml';
  if(name.endsWith('.png'))return type==='image/png';
  return type==='application/json'||type==='application/manifest+json';
}

/* Safari rechaza una Response redirigida al responder a una navegación.
   Se reconstruye únicamente un recurso permitido, del mismo origen y tipo.
   No se convierte una redirección a inicio de sesión en una página sin conexión. */
async function sha256(bytes) {
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');
}

// El plazo mide inactividad, no la duración total de la transferencia.
async function readBody(response,progress) {
  if(!progress||!response.body?.getReader)return response.arrayBuffer();
  const reader=response.body.getReader(),chunks=[];
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      if(value.byteLength){progress();chunks.push(value);}
    }
    return await new Blob(chunks).arrayBuffer();
  }finally{reader.releaseLock();}
}

async function safeResponse(response,name,progress) {
  if(!response||response.status!==200||!['basic','default'].includes(response.type))return null;
  if(response.headers.has('WWW-Authenticate'))return null;
  if(response.url){
    const finalURL=new URL(response.url);
    const expected=new URL(name,BASE);
    const allowed=HTML_ROUTES[name]?.map(relative=>new URL(relative,BASE).pathname)||[expected.pathname];
    if(finalURL.origin!==BASE.origin||finalURL.username||finalURL.password||!allowed.includes(finalURL.pathname))return null;
  }
  const type=(response.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase();
  if(!expectedType(name,type))return null;
  const body=await readBody(response,progress);
  if(BUILD&&name!=='index.html'&&name!=='data/config.json'&&
      await sha256(body)!==BUILD.hashes[name])return null;
  if(name.endsWith('.html')){
    const script=name==='index.html'?'app':name==='viewer.html'?'viewer':'print';
    const html=new TextDecoder().decode(body);
    const ownScript=new RegExp(`<script\\b[^>]*\\bsrc\\s*=\\s*(["'])(?:\\./)?${script}\\.js(?:\\?[^"']*)?\\1`,'i');
    if(!ownScript.test(html)||!/<title>[^<]*Criterios de referencia/i.test(html))return null;
  } else if(name.endsWith('.json')||name.endsWith('.webmanifest')){
    try { const value=JSON.parse(new TextDecoder().decode(body));if(!value||typeof value!=='object')return null; }
    catch { return null; }
  }
  const headers=new Headers(response.headers);
  // Fetch ya entregó el cuerpo decodificado: no conservar metadatos de transporte.
  headers.delete('Content-Encoding');headers.delete('Content-Length');headers.delete('Location');
  return new Response(body,{status:200,statusText:response.statusText,headers});
}

async function cachedResponse(cache,name) {
  if(!cache)return null;
  try {
    const cached=await cache.match(keyFor(name));
    if(!cached)return null;
    if(/\b(?:no-store|private)\b/i.test(cached.headers.get('Cache-Control')||'')){
      await cache.delete(keyFor(name));return null;
    }
    const safe=await safeResponse(cached,name);
    if(!safe){await cache.delete(keyFor(name));return null;}
    if(cached.redirected||cached.url)await store(cache,name,safe);
    return safe;
  } catch { return null; }
}

async function fromNetwork(name,reload,validate) {
  const controller=new AbortController();
  let timer;
  const progress=()=>{clearTimeout(timer);timer=setTimeout(()=>controller.abort(),TIMEOUT);};
  progress();
  try {
    // Pedir la URL canónica evita index.html -> ./; no reutilizar redirect=manual de la navegación.
    const url=name==='index.html'?BASE:new URL(name,BASE);
    const request=new Request(url,{credentials:'same-origin',mode:'same-origin',redirect:'follow',cache:reload?'reload':'no-cache'});
    const response=await fetch(request,{signal:controller.signal});
    progress();
    const safe=await validate(response,name,progress);
    if(!safe)throw new Error('Respuesta ajena al recurso esperado');
    return safe;
  } finally { clearTimeout(timer); }
}
const networkResponse=(name,reload=false)=>fromNetwork(name,reload,safeResponse);

function unavailable(name,requestURL) {
  const text='No se pudo cargar este contenido. Compruebe la conexión e intente de nuevo.';
  if(DATA_PATHS.includes(name))return new Response(JSON.stringify({error:text}),{status:503,headers:{'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store'}});
  if(name.endsWith('.html')){
    // Una pérdida de red nunca debe sustituir la app por texto sin salida.
    // Esta página no depende de CSS ni JavaScript externos para poder volver.
    const requested=new URL(requestURL||keyFor(name));
    const params=requested.searchParams, back=new URL(BASE);
    const hash=params.get('return')||'';
    if(/^#(?:ficha\/(?:[a-zA-Z0-9_-]|%[a-fA-F0-9]{2})+|fuentes|creditos)$/.test(hash))back.hash=hash;
    else if((name==='print.html'||name==='index.html'&&params.get('screen')==='print')&&/^[a-zA-Z0-9_-]+$/.test(params.get('id')||''))back.hash='#ficha/'+params.get('id');
    else if(name==='viewer.html'||name==='index.html'&&params.get('screen')==='source')back.hash='#fuentes';
    const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
    const retry=new URL(name==='index.html'?'':name,BASE);retry.search=requested.search;
    const body=`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#245477"><title>Contenido no disponible · Criterios de referencia</title><style>body{margin:0;background:#f3f6fa;color:#244e6c;font:18px/1.6 system-ui,sans-serif}main{max-width:38rem;margin:8vh auto;padding:1.5rem}h1{font-size:1.6rem}nav{display:flex;gap:1rem;flex-wrap:wrap}a{display:inline-block;background:#245477;color:white;padding:.8rem 1rem;border-radius:.6rem;font-weight:650;text-decoration:none}a:focus{outline:3px solid #dfac52;outline-offset:4px}</style><main><p>Criterios de referencia</p><h1>No se pudo cargar esta página</h1><p>${escape(text)}</p><p>Puede volver a la ficha y continuar la revisión.</p><nav aria-label="Recuperar la navegación"><a href="${escape(back.href)}">← Volver a la app</a><a href="${escape(retry.href)}">Reintentar</a></nav></main></html>`;
    return new Response(body,{status:503,headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}});
  }
  const type=name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/plain';
  return new Response(type==='text/plain'?text:`/* ${text} */`,{status:503,headers:{'Content-Type':`${type};charset=utf-8`,'Cache-Control':'no-store'}});
}

async function serve(name,requestURL) {
  const cache=await openCache();
  // Una consulta usa los archivos de su edición, incluso con red. Solo se
  // repara una entrada ausente si su contenido coincide con la huella fijada.
  const cached=await cachedResponse(cache,name);
  if(cached)return cached;
  try { const response=await networkResponse(name);await store(cache,name,response);return response; }
  catch { return unavailable(name,requestURL); }
}

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    // Cada versión es un conjunto inseparable: app.js importa otros módulos.
    // No se activa una app nueva con dependencias heredadas o faltantes.
    // Validar toda la red antes de tocar la caché de esta versión.
    const responses=await Promise.all(RESOURCES.map(name=>networkResponse(name,true)));
    const cache=await openCache();
    if(!cache)throw new Error('No se pudo conservar la actualización completa');
    try{
      for(let i=0;i<RESOURCES.length;i++){
        const response=responses[i];
        if(/\b(?:no-store|private)\b/i.test(response.headers.get('Cache-Control')||''))throw new Error('La actualización no se puede conservar sin conexión');
        await cache.put(keyFor(RESOURCES[i]),response.clone());
      }
      if(BUILD){
        const expected=await (await cache.match(keyFor('data/downloads.json'))).json();
        const key=await previousEdition(await legacyCaches());
        if(key)await transferDownloads(key,cache,expected);
      }
    }catch(error){
      // Liberar el espacio de la edición fallida sin tocar la activa.
      if(BUILD)await caches.delete(ACTIVE).catch(()=>{});
      throw error;
    }
    // No cambiar el controlador en mitad de las lecturas de una pestaña.
    if(!self.registration?.active)await self.skipWaiting();
  })());
});
// La clave de reserva nunca es una ruta de lectura. Retirar la fuente en
// local-documents.js también borra todas sus reservas en assets/pages/<id>/.
const reserve=name=>keyFor('assets/pages/'+name.split('/')[2].slice(0,3)+'/.pendiente?archivo='+name);
const documentType=name=>name.endsWith('.pdf')?'application/pdf':'image/webp';
async function renew(name,hash){
  const type=documentType(name);
  return fromNetwork(name,true,async(response,_,progress)=>{
    if(response.status!==200||response.redirected||response.url!==keyFor(name)||
      response.headers.get('Content-Type')?.split(';')[0]!==type||
      /\b(?:no-store|private)\b/i.test(response.headers.get('Cache-Control')||''))return null;
    const body=await readBody(response,progress);
    if(await sha256(body)!==hash)return null;
    return new Response(body,{headers:{'Content-Type':type,'Content-Length':String(body.byteLength),'X-Saved-At':String(Date.now())}});
  });
}
// Solo se trasladan descargas voluntarias de la edición en uso.
async function transferDownloads(key,cache,expected,selected=null) {
  const prior=await caches.open(key);
  for(const request of await prior.keys()){
    if(!request.url.startsWith(BASE.href))continue;
    const pending=new URL(request.url).searchParams.get('archivo');
    const name=pending||request.url.slice(BASE.href.length);
    if(!DOCUMENT.test(name)||!expected[name])continue;
    if(pending&&(request.url!==reserve(name)||await prior.match(keyFor(name))))continue;
    const file=await prior.match(request);
    if(file?.status!==200||!(Number(file.headers.get('X-Saved-At'))>0))continue;
    if(/\b(?:no-store|private)\b/i.test(file.headers.get('Cache-Control')||''))continue;
    if(file.headers.get('Content-Type')!==documentType(name))continue;
    if(selected){
      selected.add(name);
      if(await cache.match(keyFor(name)))continue;
    }
    if(await sha256(await file.clone().arrayBuffer())===expected[name]){
      await cache.put(keyFor(name),file);
      continue;
    }
    try{await cache.put(keyFor(name),await renew(name,expected[name]));}
    catch(error){
      if(!selected)throw error; // Al instalar, aún se puede mantener la edición anterior.
      // Se guardó mientras esperábamos el cierre de la última pestaña.
      // Si ahora no hay red, conservarla aparte hasta validar su reemplazo.
      await cache.put(reserve(name),file);
    }
  }
}
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const cache=await openCache();
    const complete=cache&&(await Promise.all(RESOURCES.map(name=>cachedResponse(cache,name)))).every(Boolean);
    if(!complete)throw new Error('La actualización está incompleta; se conserva la versión anterior');
    const previous=await legacyCaches();
    if(BUILD&&previous.length){
      // La persona pudo retirar o guardar un documento mientras seguía
      // usando la pestaña anterior. Respetar su selección al cerrar la app.
      const selected=new Set();
      const expected=await (await cache.match(keyFor('data/downloads.json'))).json();
      const key=await previousEdition(previous);
      if(key)await transferDownloads(key,cache,expected,selected);
      for(const request of await cache.keys()){
        const name=request.url.slice(BASE.href.length);
        if(DOCUMENT.test(name)&&!selected.has(name))await cache.delete(request);
      }
    }
    if(BUILD)await (await caches.open(RECORD)).put(SLOT,new Response(ACTIVE));
    await Promise.all(previous.map(async key=>{try{await caches.delete(key);}catch{/* Reintentar la limpieza en la próxima activación. */}}));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==BASE.origin||!url.pathname.startsWith(BASE.pathname))return;
  const relative=url.pathname.slice(BASE.pathname.length);
  const name=resourceName(relative);
  // Solo se consulta el material que la persona optó por guardar para esta edición.
  if(DOCUMENT.test(relative)){
    event.respondWith((async()=>{
      try {
        const cache=await openCache();
        const stored=await cache?.match(keyFor(relative));
        if(stored)return stored;
        if(BUILD&&await cache?.match(reserve(relative))){
          try{
            const inventory=await cachedResponse(cache,'data/downloads.json');
            const hash=(await inventory.json())[relative];
            const fresh=await renew(relative,hash);
            if(await cache.match(reserve(relative))){
              await cache.put(keyFor(relative),fresh.clone());
              await cache.delete(reserve(relative));
            }
            return fresh;
          }catch{return unavailable(relative,request.url);}
        }
      } catch {}
      return fetch(request);
    })());
    return;
  }
  if(!RESOURCES.includes(name))return;
  if(request.mode==='navigate'&&!name.endsWith('.html'))return;
  event.respondWith(serve(name,url.href));
});
