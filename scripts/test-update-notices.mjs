// Las notificaciones de edición y de descargas son independientes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const app=await readFile(new URL('../app.js',import.meta.url),'utf8');
const start=app.indexOf('  async function installServiceWorker(');
const end=app.indexOf('  function readingTools()',start);
assert(start>0&&end>start);
async function install({fails=false,first=false,waiting=false,postMessage=null}={}){
  const warning={hidden:true};
  const registration=Object.assign(new EventTarget(),{installing:null,update:async()=>{throw Error('sin conexión');}});
  const worker=Object.assign(new EventTarget(),{state:'installing',postMessage});
  const serviceWorker=Object.assign(new EventTarget(),{controller:{},register:async()=>{
    if(fails)throw Error('fallo del registro');
    if(first)registration.installing=worker;
    if(waiting){
      registration.active={};
      registration.waiting=worker;
      worker.state='installed';
    }
    return registration;
  }});
  const window=new EventTarget();
  const context={navigator:{serviceWorker},location:{protocol:'https:'},window,
    VERSION:'prueba',UPDATED_LABEL:'01/12/2099',$:selector=>{assert.equal(selector,'#edition-warning');return warning;}};
  if(postMessage)Object.assign(context,{MessageChannel,setTimeout,clearTimeout});
  await vm.runInNewContext(app.slice(start,end)+'\ninstallServiceWorker()',context);
  const change=state=>{worker.state=state;worker.dispatchEvent(new Event('statechange'));};
  return {warning,registration,worker,change,window};
}
test('La instalación de una edición no verificable avisa y conserva la fecha visible',async()=>{
  const {warning,change}=await install({first:true});
  change('redundant');
  assert.equal(warning.hidden,false);
  assert.match(warning.textContent,/No se pudo verificar/);
  assert.match(warning.textContent,/01\/12\/2099/);
});
test('Una edición sustituida tras la instalación correcta no informa un error de instalación',async()=>{
  const {warning,change,worker,registration}=await install();
  registration.installing=worker;
  registration.dispatchEvent(new Event('updatefound'));
  change('installed');
  change('redundant');
  assert.equal(warning.hidden,true);
});
test('Se avisa del fallo de registro al abrir la app',async()=>{
  const {warning}=await install({fails:true});
  assert.equal(warning.hidden,false);
});
test('Se avisa del fallo al buscar actualizaciones después de recuperar la conexión',async()=>{
  const {warning,window}=await install();
  window.dispatchEvent(new Event('online'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(warning.hidden,false);
});

test('Una actualización que ya espera otras ventanas se anuncia al entrar',async()=>{
  const {warning}=await install({waiting:true});
  assert.equal(warning.hidden,false);
  assert.match(warning.textContent,/cierre todas las pestañas/i);
});
test('Una pestaña abierta ve el aviso al terminar la descarga de otra edición',async()=>{
  const {warning,registration,worker,change}=await install();
  registration.active={};
  registration.installing=worker;
  registration.dispatchEvent(new Event('updatefound'));
  registration.installing=null;
  registration.waiting=worker;
  change('installed');
  assert.equal(warning.hidden,false);
  assert.match(warning.textContent,/actualización lista/i);
});

test('El aviso identifica la edición abierta y la que espera sin recargar',async()=>{
  let resolve;
  const sent=new Promise(r=>{resolve=r;});
  const {warning}=await install({waiting:true,postMessage:(message,[port])=>resolve({message,port})});
  const {message,port}=await sent;
  assert.equal(message.type,'GET_EDITION');
  assert.match(warning.textContent,/Versión abierta prueba/);
  port.postMessage({type:'EDITION',version:'9.2.1'});
  await new Promise(r=>port.on('close',r));
  assert.match(warning.textContent,/Nueva versión 9\.2\.1\./);
  assert.match(warning.textContent,/cierre todas las pestañas/);
});
test('Una respuesta tardía o inesperada no sustituye el aviso vigente',async()=>{
  for(const fault of ['otro','fallo','dato','tipo']){
    let reply;
    const {warning,registration}=await install({waiting:true,postMessage:(_,[port])=>{reply=port;}});
    if(fault==='otro')registration.waiting={};
    if(fault==='fallo')warning.textContent='Fallo de red';
    const initial=warning.textContent;
    reply.postMessage({type:fault==='tipo'?'SAVED_STATE':'EDITION',version:fault==='dato'?'texto':'9.2.1'});
    await new Promise(r=>reply.on('close',r));
    assert.equal(warning.textContent,initial);
  }
});
