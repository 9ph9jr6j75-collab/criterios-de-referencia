import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {compileGuideCatalog} from './guide-catalog.mjs';
import {auditSourcePages,assertSourcePages} from './check-source-pages.mjs';
const root=path.resolve(import.meta.dirname,'..'),dist=path.join(root,'dist');
await fs.mkdir(dist,{recursive:true});
async function copy(src,dst){
 const st=await fs.stat(src);
 if(st.isDirectory()){
  await fs.mkdir(dst,{recursive:true});
  for(const e of await fs.readdir(src))await copy(path.join(src,e),path.join(dst,e));
 }else{
  const old=await fs.stat(dst).catch(()=>null);
  if(!old||old.size!==st.size||old.mtimeMs<st.mtimeMs)await fs.copyFile(src,dst);
 }
}
for(const item of ['mobile.css','theme.css','theme.js','local-documents.js','source-picker.css','checklist.css','index.html','styles.css','app.js','referral-guide.js','review-content.js','edus-guidance.js','catalog.js','document-screen.js','share-card.js','print-session.js','print-session.css','pdf-actions.js','pdf-actions.css','printable-pdf.js','pwa.js','analytics.js','viewer.html','viewer.css','viewer.js','print.html','print.css','print.js','sw.js','manifest.webmanifest','icon.svg','icon-maskable.svg','data','assets']){
 const src=path.join(root,item);if(await fs.stat(src).catch(()=>null))await copy(src,path.join(dist,item));
}
// Las vistas de documentos usan el mismo inicio canónico de la app. El HTML de
// cada vista se mantiene en un solo archivo fuente, incluidos sus scripts.
const documentPages={};
for(const [screen,filename] of [['source','viewer.html'],['print','print.html']]){
 const html=await fs.readFile(path.join(root,filename),'utf8');
 const body=html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1];
 const title=html.match(/<title>([\s\S]*?)<\/title>/i)?.[1];
 if(!body||!title)throw Error('Vista documental incompleta: '+filename);
 const scripts=[...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)].map(match=>match[1]);
 const css=[...html.matchAll(/<link\b[^>]*\brel=["']stylesheet["'][^>]*\bhref=["']([^"']+)["'][^>]*>/gi)].map(match=>match[1]);
 documentPages[screen]={title,body:body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),css,scripts};
}
await fs.writeFile(path.join(dist,'document-pages.js'),'export const DOCUMENT_PAGES = '+JSON.stringify(documentPages)+';\n');
const {cards, topics, sources, release, toRender} = await compileGuideCatalog(root);
for (const [name, value] of Object.entries({cards,topics,sources,release})) {
  await fs.writeFile(path.join(dist,'data',name + '.json'),JSON.stringify(value) + '\n');
}
execFileSync('python3',[path.join(root,'scripts/render-guide-pages.py'),dist,...toRender],{stdio:'inherit'});
assertSourcePages(await auditSourcePages(dist,{sources,cards}));
if(!release.appVersion||!Number.isFinite(Date.parse(release.updatedAt)))throw Error('Falta fecha de actualización válida');
// El SW cambia aunque solo cambie un documento o un JSON. Se puede conservar
// la edición anterior completa hasta que la nueva supere las comprobaciones.
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const digestFile=async name=>hash(await fs.readFile(path.join(dist,name)));
const downloads={};
for(const source of sources){
  if(source.localPdf)downloads[source.localPdf]=await digestFile(source.localPdf);
  if(source.pageImageBase)for(let i=1;i<=source.pageCount;i++){
    const name=source.pageImageBase+i+'.webp';
    downloads[name]=await digestFile(name);
  }
}
await fs.writeFile(path.join(dist,'data/downloads.json'),JSON.stringify(downloads)+'\n');
const worker=await fs.readFile(path.join(root,'sw.js'),'utf8');
if(!worker.includes('const BUILD = null;')||!worker.includes('${CACHE_PREFIX}v'+release.appVersion+'`')){
  throw Error('El service worker no coincide con la versión de la aplicación');
}
const hashes={};
for(const name of (await fs.readdir(dist)).sort()){
  if(name!=='release.js'&&name!=='sw.js'&&/\.(js|css|html|svg|webmanifest)$/.test(name))hashes[name]=await digestFile(name);
}
for(const name of ['cards','topics','sources','release','downloads','config']){
  const file='data/'+name+'.json';
  hashes[file]=await digestFile(file);
}
for(const asset of (await fs.readdir(path.join(dist,'assets'))).sort()){
  if(/^icon-\d+-v\d+\.png$/.test(asset))hashes['assets/'+asset]=await digestFile('assets/'+asset);
}
const buildId=hash(JSON.stringify([hash(worker),hashes])).slice(0,24);
const info={version:release.appVersion,updatedAt:release.updatedAt,buildId};
await fs.writeFile(path.join(dist,'release.js'),'export const APP_RELEASE = Object.freeze('+JSON.stringify(info)+');\n');
hashes['release.js']=await digestFile('release.js');
// El flujo de Firebase adapta estas dos rutas al dominio de destino. Se
// conserva su validación de tipo, origen y estructura en safeResponse.
delete hashes['index.html'];
delete hashes['data/config.json'];
const builtWorker=worker.replace('const BUILD = null;', 'const BUILD = '+JSON.stringify({buildId,hashes})+';');
await fs.writeFile(path.join(dist,'sw.js'),builtWorker);
await fs.writeFile(path.join(dist,'.nojekyll'),'');
console.log('Aplicación estática preparada en dist/');
