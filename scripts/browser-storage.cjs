// Ensayo local de M09, M10 y C08. Ejecutar después de compilar, con Playwright.
// No se leen documentos ni fichas reales. Chromium crea el PDF y las dos láminas.
'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const http=require('node:http'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const dist=process.env.CRITERIOS_DIST||path.join(root,'dist');
const worker=fs.readFileSync(path.join(root,'sw.js'),'utf8');
const files=vm.runInNewContext(worker+'\n;RESOURCES',{URL,self:{location:{href:'http://127.0.0.1/sw.js'},addEventListener(){}}});
const hash=b=>createHash('sha256').update(b).digest('hex');
const mime=name=>({js:'text/javascript',html:'text/html',css:'text/css',json:'application/json',
  svg:'image/svg+xml',png:'image/png',webmanifest:'application/manifest+json',pdf:'application/pdf',webp:'image/webp'}[name.split('.').at(-1)]);
const doc='assets/documents/R01.pdf',first='assets/pages/R01/1.webp',second='assets/pages/R01/2.webp';
const data=new Map(),release={version:require('../package.json').version,updatedAt:'2026-12-14T05:00:00Z',buildId:'prueba-local'};
const card={id:'prueba-local',name:'Control de prueba',specialty:'Simulación',direction:'I-II',
  criteria:['Texto ficticio de la edición de prueba'],sourceId:'R01',pages:[1,2],checklist:[]};
const json=(name,x)=>data.set('data/'+name+'.json',Buffer.from(JSON.stringify(x)));
async function fixture(p){
  await p.setContent('<p>Folio de prueba 1</p><p style="break-before:page">Folio de prueba 2</p>');
  data.set(doc,await p.pdf());
  for(const [i,name] of [first,second].entries()){
    const image=await p.evaluate(n=>{
      const canvas=document.createElement('canvas');canvas.width=300;canvas.height=500;
      canvas.getContext('2d').fillText('Simulación '+n+' de 2',40,80);
      return canvas.toDataURL('image/webp').split(',')[1];
    },i+1);
    data.set(name,Buffer.from(image,'base64'));
  }
  json('downloads',Object.fromEntries([doc,first,second].map(name=>[name,hash(data.get(name))])));
  json('config',{analytics:{enabled:false,allowedSites:[]}});
  json('release',release);
  json('cards',[card]);
  json('topics',{version:1,groups:[{id:'tema-prueba',name:card.name,cardIds:[card.id],specialty:card.specialty,direction:card.direction}]});
  json('sources',[{id:'R01',tema:card.name,titulo:'Fuente ficticia',pageCount:2,localPdf:doc,pageImageBase:'assets/pages/R01/'}]);
  data.set('release.js',Buffer.from('export const APP_RELEASE='+JSON.stringify(release)+';'));
  for(const name of files){
    if(data.has(name))continue;
    assert(/^[\w.-]+\.(html|js|css|webmanifest|svg)$/.test(name)||/^assets\/icon-[\w.-]+\.png$/.test(name),name);
    data.set(name,name.endsWith('.png')?await p.screenshot():fs.readFileSync(path.join(name==='document-pages.js'?dist:root,name)));
  }
  const hashes=Object.fromEntries(files.map(name=>[name,hash(data.get(name))]));
  data.set('sw.js',Buffer.from(worker.replace('const BUILD = null;', 'const BUILD = '+JSON.stringify({buildId:release.buildId,hashes})+';')));
}
let truncate=true;
const server=http.createServer((req,res)=>{
  const name=req.url.slice(1).split('?')[0]||'index.html',bytes=data.get(name);
  if(!bytes){res.writeHead(404);return res.end();}
  if(truncate&&name===second)res.setHeader('Connection','close');
  res.writeHead(200,{'Cache-Control':'no-cache','Content-Type':mime(name),'Content-Length':bytes.length});
  res.end(truncate&&name===second?bytes.subarray(0,Math.floor(bytes.length/2)):bytes);
});
async function run(){
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'criterios-prueba-'));
  const launch=()=>chromium.launchPersistentContext(profile,{
    executablePath:process.env.CRITERIOS_CHROMIUM||undefined,headless:true,
    viewport:{width:320,height:600},hasTouch:true,isMobile:true,acceptDownloads:false,
    args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--no-proxy-server']
  });
  let ctx;
  try{
    ctx=await launch();
    const p=await ctx.newPage();p.setDefaultTimeout(10000);
    await fixture(p);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port+'/';
    await p.goto(origin);
    await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await p.locator('#results-grid a[href*="#ficha/"]').first().click();
    await p.waitForFunction(()=>document.querySelector('.local-doc small')?.textContent.includes('requiere'));
    const url=p.url(),button=p.locator('.local-doc button').first();
    // Se simula la excepción de cuota al intentar escribir el archivo, no un disco físicamente lleno.
    await p.evaluate(()=>{
      const put=Cache.prototype.put;
      window.quotaSuffix='.pdf';
      Cache.prototype.put=async function(name,value,...args){
        if(String(name).endsWith(window.quotaSuffix))throw new DOMException('Límite de la prueba','QuotaExceededError');
        return put.call(this,name,value,...args);
      };
      window.restoreQuota=()=>{Cache.prototype.put=put;};
    });
    await button.tap();
    await p.waitForFunction(()=>document.querySelector('.local-doc small').textContent.includes('No hay espacio'));
    assert.equal(await p.locator('.local-doc.available').count(),0);
    assert(await button.isEnabled());
    assert(!await p.evaluate(async name=>!!await caches.match(name),doc));
    const status=p.locator('.local-doc small');
    assert.doesNotMatch(await status.innerText(),/PDF disponible/);
    await p.evaluate(()=>{window.quotaSuffix='.webp';});
    await button.tap();
    await p.waitForFunction(()=>document.querySelector('.local-doc small').textContent.includes('Faltan las 2 páginas citadas'));
    assert.match(await status.innerText(),/PDF disponible sin conexión.*No hay espacio/);
    const savedAt=name=>p.evaluate(async n=>(await caches.match(n)).headers.get('X-Saved-At'),name);
    const pdfTime=await savedAt(doc);
    assert.ok(pdfTime);
    await p.evaluate(()=>window.restoreQuota());
    await button.tap();
    await p.waitForFunction(()=>document.querySelector('.local-doc small').textContent.includes('No se completó el guardado'));
    assert.equal(await p.locator('.local-doc.available').count(),0);
    const partial=/PDF disponible sin conexión.*Se guardó 1 de 2 páginas citadas\. Falta 1\./;
    assert.match(await status.innerText(),partial);
    assert.equal(await button.innerText(),'Guardar páginas citadas');
    assert(await button.isEnabled());
    assert.deepEqual(await p.evaluate(names=>Promise.all(names.map(async name=>!!await caches.match(name))),[doc,first,second]),[true,true,false]);
    const firstTime=await savedAt(first);
    assert.ok(firstTime);
    await p.reload();
    await p.waitForFunction(()=>document.querySelector('.local-doc small')?.textContent.includes('Falta 1.'));
    assert.match(await status.innerText(),partial);
    console.log('M09. El corte de la segunda página deja una copia parcial identificada incluso al volver.');
    truncate=false;
    await button.tap();
    await p.waitForSelector('.local-doc.available');
    assert(await p.evaluate(async name=>!!await caches.match(name),second));
    assert.equal(await savedAt(doc),pdfTime);
    assert.equal(await savedAt(first),firstTime);
    assert.match(await status.innerText(),/Incluye las páginas citadas/);
    console.log('C08. Aviso de cuota sin éxito falso. Se guardó el documento completo al reintentar.');
    await ctx.close();ctx=null;
    await new Promise(resolve=>server.close(resolve));
    ctx=await launch();
    const q=await ctx.newPage();q.setDefaultTimeout(10000);
    await ctx.setOffline(true);
    await q.goto(url);
    await q.waitForSelector('.local-doc.available');
    assert.equal(await q.evaluate(async()=>{try{await fetch('sin-cache-de-prueba');return true;}catch{return false;}}),false);
    assert((await q.locator('body').innerText()).includes('Texto ficticio de la edición de prueba'));
    for(const name of [doc,first,second]){
      const actual=await q.evaluate(async n=>{
        const bytes=await (await fetch(n)).arrayBuffer();
        return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
      },name);
      assert.equal(actual,hash(data.get(name)));
    }
    await q.locator('#detail-screen [data-source-action=pages]:visible').first().click();
    await q.waitForFunction(()=>document.getElementById('page-image')?.naturalWidth===300);
    await q.locator('#next').click();
    await q.waitForFunction(()=>document.getElementById('page-image')?.src.includes('/R01/2.webp')&&document.getElementById('page-image').naturalWidth===300);
    console.log('M10. Con navegador reiniciado y servidor apagado coinciden las tres huellas y se ven ambas páginas.');
  }finally{
    if(ctx)await ctx.close();
    if(server.listening)server.close();
    fs.rmSync(profile,{force:true,recursive:true});
  }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
