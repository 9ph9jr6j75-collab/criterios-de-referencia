const {chromium}=require('playwright'),http=require('node:http'),vm=require('node:vm'),crypto=require('node:crypto'),assert=require('node:assert/strict'),fs=require('node:fs');
// Ensayo opcional con Playwright disponible. El servidor solo escucha en este equipo.
const path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const app=read('app.js'),source=read('sw.js'),template=read('index.html');
const install=app.slice(app.indexOf('  async function installServiceWorker('),app.indexOf('  function readingTools()'));
const notice=template.slice(template.indexOf('    <div id="edition-warning"'),template.indexOf('    <section id="catalog-screen"'));
const html='<!doctype html><html lang="es"><meta charset="UTF-8"><title>Criterios de referencia</title><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="mobile.css"><link rel="stylesheet" href="theme.css"><body><header class="app-header"><div class="header-support"><button class="installation-help-header">Instalar aplicación</button></div></header><main id="main">'+notice+'<div id="catalog-screen"><button class="clear-search">x</button></div></main><script src="app.js" type="module"></script><script defer src="local-documents.js"></script></body></html>';
const url='http://127.0.0.1/',base=vm.runInNewContext(source+'\n;RESOURCES',{URL,self:{location:{href:url+'sw.js'},addEventListener(){}}});
const mime=name=>({html:'text/html',js:'text/javascript',css:'text/css',svg:'image/svg+xml',png:'image/png',webmanifest:'application/manifest+json',webp:'image/webp'}[name.split('.').at(-1)]||'application/json');
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const version=JSON.parse(read('package.json')).version;
const pageName='assets/pages/N01/1.webp',key='referencias-dripssha-shell-v'+version+'-simulada';
const body=name=>{
 if(name==='index.html')return html;
 if(name.endsWith('.html'))return '<title>Criterios de referencia</title><script src="'+name.replace('.html','.js')+'"></script>';
 if(name==='app.js')return 'const $=s=>document.querySelector(s),VERSION='+JSON.stringify(version)+',UPDATED_LABEL="prueba";\n'+install+'\ninstallServiceWorker();';
 if(name==='release.js')return 'export const APP_RELEASE={version:'+JSON.stringify(version)+',buildId:"simulada"};';
 if(['styles.css','mobile.css','theme.css','local-documents.js','icon-maskable.svg','manifest.webmanifest'].includes(name))return read(name);
 if(name==='data/cards.json')return JSON.stringify([{id:'ficha-de-prueba'}]);
 if(name==='data/downloads.json')return JSON.stringify({[pageName]:digest('nueva')});
 if(name.endsWith('.json'))return '{}';
 return '/* recurso de prueba */';
};
const worker=source.replace('const BUILD = null;', 'const BUILD = '+JSON.stringify({buildId:'simulada',hashes:Object.fromEntries(base.map(n=>[n,digest(body(n))]))})+';');
let ok=false,returns=0,broken=false,later=false;
const nextRelease=body('release.js').replace('simulada','segunda');
const nextCards=JSON.stringify([{id:'segunda-ficha'}]);
const nextVersion='99.99.99';
const nextWorker=worker.replace('simulada','segunda').replace('v'+version,'v'+nextVersion).replace(digest(body('release.js')),digest(nextRelease))
  .replace(digest(body('data/cards.json')),digest(nextCards));
const server=http.createServer((req,res)=>{
 const name=req.url.slice(1)||'index.html';res.setHeader('Content-Type',mime(name));res.setHeader('Cache-Control','no-cache');
 if(name==='setup'){res.setHeader('Content-Type','text/html');return res.end('<title>Inicio</title>');}
 if(name==='sw.js')return res.end(later?nextWorker:worker);
 if(later&&name==='data/cards.json')return res.end(nextCards);
 if(later&&name==='release.js')return res.end(nextRelease);
 if(name===pageName){returns++;return res.end(ok?'nueva':'fallo');}
 if(broken&&name==='catalog.js'){res.destroy();return;}
 if(!base.includes(name)){res.statusCode=404;return res.end('sin recurso');}
 return res.end(body(name));
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port+'/';
 const browser=await chromium.launch({executablePath:process.env.CRITERIOS_CHROMIUM||undefined,headless:true});
 try{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const page=await context.newPage();page.setDefaultTimeout(12000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'setup');
 await page.evaluate(async name=>{const cache=await caches.open('referencias-dripssha-shell-v1.6.9');await cache.put(name,new Response('anterior',{headers:{'Content-Type':'image/webp','X-Saved-At':'123'}}))},pageName);
 await page.goto(origin);
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await page.waitForFunction(()=>document.querySelector('#renewal-message').textContent.includes('Queda un archivo')&&!document.querySelector('#renewal-message').textContent.includes('Verificando'));
 assert(returns>0);
 assert.deepEqual(await page.evaluate(async()=>await (await fetch('data/cards.json')).json()),[{id:'ficha-de-prueba'}]);
 assert.equal(await page.evaluate(async name=>(await fetch(name)).status,pageName),503);
 const original=await page.evaluate(async key=>{const cache=await caches.open(key);const saved=(await cache.keys()).find(req=>req.url.includes('.pendiente?'));return (await cache.match(saved)).text()},key);
 assert.equal(original,'anterior');
 for(const width of [320,390,768]){
  await page.setViewportSize({width,height:800});
  const data=await page.evaluate(()=>({buttons:[...document.querySelectorAll('button')].map(b=>b.getBoundingClientRect().height),overflow:document.documentElement.scrollWidth-innerWidth}));
  console.log(width,data);
  assert.equal(data.overflow,0);assert(data.buttons.every(h=>h>=44));
 }
 console.log('✓ Respaldo separado, nueva app activa, aviso visible, sin servir copia obsoleta.');
 ok=true;await page.locator('#retry-downloads').click();
 await page.waitForFunction(()=>document.querySelector('#renewal-warning').hidden);
 assert.equal(await page.evaluate(async name=>(await fetch(name)).text(),pageName),'nueva');
 await context.setOffline(true);
 assert.equal(await page.evaluate(async name=>(await fetch(name)).text(),pageName),'nueva');
 console.log('✓ Reintento y lectura posterior sin conexión.');
 // M12. Cortar una descarga indispensable durante el cambio de catálogo.
 later=true;broken=true;
 await context.setOffline(false);
 await page.waitForFunction(()=>!document.querySelector('#edition-warning').hidden);
 assert(await page.evaluate(async name=>await caches.has(name),key));
 assert.equal(await page.evaluate(async()=>navigator.serviceWorker.controller.state),'activated');
 assert.deepEqual(await page.evaluate(async()=>await (await fetch('data/cards.json')).json()),[{id:'ficha-de-prueba'}]);
 console.log('✓ Falla del núcleo visible con la edición previa activa.');
 // El navegador conserva el controlador previo hasta que se cierra su pestaña.
 // Simular la expulsión de un componente justo antes de activar la nueva versión.
 broken=false;
 await page.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();await reg.update();window.reg=reg;});
 await page.waitForFunction(()=>window.reg.waiting?.state==='installed');
 await page.waitForFunction(()=>!document.querySelector('#edition-warning').hidden &&
   /actualización lista/i.test(document.querySelector('#edition-warning').textContent));
 await page.waitForFunction(v=>document.querySelector('#edition-warning').textContent.includes('Nueva versión '+v),nextVersion);
 assert((await page.locator('#edition-warning').textContent()).includes('Versión abierta '+version));
 assert(await page.evaluate(()=>window.reg.active===navigator.serviceWorker.controller));
 const second=await context.newPage();
 second.setDefaultTimeout(5000);
 await second.goto(origin);
 await second.waitForFunction(()=>!document.querySelector('#edition-warning').hidden &&
   /cierre todas las pestañas/i.test(document.querySelector('#edition-warning').textContent));
 await second.waitForFunction(v=>document.querySelector('#edition-warning').textContent.includes('Nueva versión '+v),nextVersion);
 assert.deepEqual(await second.evaluate(async()=>await (await fetch('data/cards.json')).json()),[{id:'ficha-de-prueba'}]);
 await second.close();
 console.log('✓ Se avisa en la pestaña inicial y al abrir otra. El controlador activo se conserva.');
 assert(await page.evaluate(async name=>await (await caches.open(name)).delete(new URL('catalog.js',location.href)),key.replace('simulada','segunda').replace('v'+version,'v'+nextVersion)));
 broken=true;
 await page.close();
 const next=await context.newPage();
 next.setDefaultTimeout(6500);
 const response=await next.goto(origin);
 const state=await next.evaluate(async cacheKey=>({
   status:navigator.serviceWorker.controller?.state,
   previous:(await caches.keys()).includes(cacheKey),
   message:document.body.innerText.slice(0,130)
 }),key);
 assert.equal(response.status(),503);
 assert.equal(state.status,'activated');
 assert(state.previous);
 assert.match(state.message,/No se completó la activación/);
 broken=false;
 const [retry]=await Promise.all([next.waitForNavigation(),next.getByText('Reintentar',{exact:true}).click()]);
 assert.equal(retry.status(),200);
 assert.deepEqual(await next.evaluate(async()=>await (await fetch('data/cards.json')).json()),[{id:'segunda-ficha'}]);
 console.log('✓ M12. Tras el reintento solo se consulta el nuevo catálogo.');
 assert(!await next.evaluate(async name=>(await caches.keys()).includes(name),key));
 await context.setOffline(true);
 assert.equal(await next.evaluate(async name=>(await fetch(name)).text(),pageName),'nueva');
 console.log('✓ Activación interrumpida con aviso, conservación inicial y recuperación sin perder la descarga.');
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>server.close());
