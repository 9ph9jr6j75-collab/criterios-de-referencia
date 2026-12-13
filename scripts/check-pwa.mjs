import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

// Event-level checks. Layout, native dialogs and browser installation remain UI QA.
const source = await fs.readFile(new URL('../pwa.js', import.meta.url),'utf8');
function boot(options={}) {
  const ids=new Map(), entries=[], queries=[], copied=[];
  let doc;
  class Node {
    constructor(tag='div') { this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.attrs={};this.events={};this.hidden=false;this.disabled=false;this.isConnected=true;this.open=false;this.style={};const classes=new Set();this.classList={add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x)}; }
    set innerHTML(html) {
      for(const match of html.matchAll(/<(\w+)\b([^>]*)>/g)) {
        const node=new Node(match[1]), attrs=match[2];
        const id=attrs.match(/\bid="([^"]+)"/);if(id){node.id=id[1];ids.set(node.id,node);}
        for(const attr of attrs.matchAll(/\bdata-([\w-]+)="([^"]*)"/g))node.dataset[attr[1].replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=attr[2];
        node.hidden=/\shidden(?:\s|$)/.test(attrs);this.children.push(node);
      }
    }
    setAttribute(name,value) { this.attrs[name]=value;if(name==='open')this.open=true; }
    removeAttribute(name) { delete this.attrs[name];if(name==='open')this.open=false; }
    addEventListener(name,callback) { (this.events[name]??=[]).push(callback); }
    async fire(name,event={}) { await Promise.all((this.events[name]||[]).map(callback=>callback({target:this,preventDefault(){},...event}))); }
    closest(selector) { return selector==='[data-install-app]'&&'installApp' in this.dataset||selector==='[data-install-help]'&&'installHelp' in this.dataset||selector==='[data-install-device]'&&'installDevice' in this.dataset?this:null; }
    querySelector(selector) { return selector==='[data-install-label]'?this.label:null; }
    querySelectorAll(selector) { return this.children.filter(node=>selector==='[data-install-device]'?'installDevice' in node.dataset:selector==='[data-install-panel]'?'installPanel' in node.dataset:false); }
    append(node) { this.children.push(node);if(node.id)ids.set(node.id,node); }
    focus() { doc.activeElement=this; }
    showModal() { this.open=true; }
    close() { this.open=false;for(const callback of this.events.close||[])callback(); }
  }
  const header=new Node('button'), help=new Node('button');
  help.dataset.installHelp='';
  header.dataset={installApp:'',catalogOnly:''};header.hidden=true;
  if(!options.loading)header.dataset.catalogVisible=String(!options.outsideCatalog);
  header.label=new Node('span');header.children.push(header.label);entries.push(header);
  const brand=new Node('a'), body=new Node('body');
  doc=new Node('document');Object.assign(doc,{body,baseURI:'https://example.test/criterios/index.html?private=omit#ficha/n09-catarata',hidden:false});
  doc.getElementById=id=>ids.get(id)||null;doc.createElement=tag=>new Node(tag);
  doc.querySelectorAll=selector=>selector==='[data-install-app]'?entries:[];doc.querySelector=selector=>selector==='.brand'?brand:null;
  const win=new Node('window'), media=new Node('media');media.matches=Boolean(options.standalone);
  win.matchMedia=query=>{queries.push(query);if(query==='(display-mode: standalone)')return media;return {matches:Boolean(options.fullscreen),addEventListener(){}};};
  win.isSecureContext=true;
  const nav={userAgent:'Mozilla/5.0 Chrome/130.0',platform:'Linux',maxTouchPoints:0,standalone:options.iosStandalone,clipboard:{writeText:async value=>copied.push(value)}};
  vm.runInNewContext(source,{window:win,document:doc,navigator:nav,URL});
  return {doc,win,media,entries,header,brand,help,ids,queries,copied};
}

const loading=boot({loading:true});
assert.equal(loading.header.hidden,true,'Se espera a conocer la pantalla antes de ofrecer instalación.');
const info=boot({outsideCatalog:true});
await info.win.fire('pageshow');await info.doc.fire('visibilitychange');
assert.equal(info.header.hidden,true,'Un cambio de visibilidad no muestra el acceso fuera del catálogo.');
info.header.dataset.catalogVisible='true';await info.win.fire('pageshow');
assert.equal(info.header.hidden,false);
const env=boot({fullscreen:true});
assert.equal(env.header.disabled,false,'Browser fullscreen is not an installed app');
assert.equal(env.header.hidden,false);
assert.equal(env.header.attrs['aria-label'],'Instalar app');
assert.equal(env.header.attrs['aria-disabled'],'false');
assert.deepEqual(env.queries,['(display-mode: standalone)']);
assert.equal(env.ids.has('install-dialog'),false,'No unsolicited installation dialog');
await env.doc.fire('click',{target:env.header});
const dialog=env.ids.get('install-dialog'), native=env.ids.get('install-native');
assert.equal(dialog.open,true);assert.equal(native.hidden,true,'Manual guidance works without a native prompt');
let calls=0, prevented=false, resolveChoice;
const prompt={prompt:async()=>{calls++;},userChoice:new Promise(resolve=>{resolveChoice=resolve;})};
await env.win.fire('beforeinstallprompt',{...prompt,preventDefault(){prevented=true;}});
assert.equal(prevented,true);assert.equal(native.hidden,false);assert.equal(calls,0,'Advertising installation must not invoke the prompt');
const firstClick=native.fire('click');
await native.fire('click');
assert.equal(calls,1,'Double click cannot reuse the native event');
await env.win.fire('appinstalled');
assert(env.entries.every(entry=>!entry.disabled),'Android appinstalled can precede WebAPK installation');
assert.equal(dialog.open,true,'Acceptance keeps fallback instructions available');
resolveChoice({outcome:'accepted'});await firstClick;
assert.equal(env.header.disabled,false,'Accepted is not installation confirmation');
assert.match(env.ids.get('install-status').textContent,/Solicitud aceptada/);
assert.match(env.ids.get('install-status').textContent,/Si no aparece/,'Accepted requests explain how to recover when no icon appears');
await native.fire('click');assert.equal(calls,1,'A consumed event stays consumed');
await env.ids.get('install-copy-link').fire('click');
assert.deepEqual(env.copied,['https://example.test/criterios/index.html'],'Shared app link excludes query and diagnosis');
await env.win.fire('appinstalled');
await env.win.fire('pageshow');
await env.doc.fire('visibilitychange');
assert(env.entries.every(entry=>!entry.hidden&&!entry.disabled&&entry.label.textContent==='Instalar app'),'An install request must not latch an installed state in a browser tab');
assert.equal(dialog.open,true,'appinstalled also keeps instructions open after userChoice');
assert.equal(native.hidden,true,'A consumed native event remains hidden');
await env.ids.get('install-close').fire('click');
assert.equal(env.doc.activeElement,env.header,'El foco regresa a Instalar app cuando sigue visible.');
await env.doc.fire('click',{target:env.header});
assert.equal(dialog.open,true,'Installation help can be reopened after an incomplete request');
const choiceFirst=boot();
await choiceFirst.doc.fire('click',{target:choiceFirst.header});
await choiceFirst.win.fire('beforeinstallprompt',{prompt:async()=>{},userChoice:Promise.resolve({outcome:'accepted'})});
await choiceFirst.ids.get('install-native').fire('click');
const acceptedMessage=choiceFirst.ids.get('install-status').textContent;
await choiceFirst.win.fire('appinstalled');
assert.equal(choiceFirst.ids.get('install-status').textContent,acceptedMessage,'Event order must not change the request guidance');
assert(choiceFirst.entries.every(entry=>!entry.disabled&&entry.label.textContent==='Instalar app'));
assert.equal(choiceFirst.ids.get('install-dialog').open,true);
const unsolicited=boot();await unsolicited.win.fire('appinstalled');
assert.equal(unsolicited.ids.has('install-dialog'),false,'appinstalled does not open an unsolicited dialog');
assert(unsolicited.entries.every(entry=>!entry.disabled));
const standalone=boot({standalone:true});assert(standalone.entries.every(entry=>entry.disabled));
const ios=boot({iosStandalone:true});assert(ios.entries.every(entry=>entry.disabled));
const transitioned=boot();transitioned.header.focus();transitioned.media.matches=true;await transitioned.media.fire('change');assert(transitioned.entries.every(entry=>entry.disabled));
assert.equal(transitioned.doc.activeElement,transitioned.brand,'Si desaparece el botón con foco, el enlace de inicio recibe el foco.');
for(const app of [standalone,ios,transitioned]){
  await app.win.fire('pageshow');await app.doc.fire('visibilitychange');
  assert(app.header.hidden&&app.header.disabled);
  assert.equal(app.header.attrs['aria-disabled'],'true');
  assert.equal(app.header.dataset.installState,'installed');
  await app.doc.fire('click',{target:app.header});
  assert.equal(app.ids.has('install-dialog'),false,'El botón oculto no inicia instalación.');
  assert.equal(app.help.disabled,false,'La ayuda permanece disponible cuando la app está instalada.');
  await app.doc.fire('click',{target:app.help});
  const helpDialog=app.ids.get('install-dialog');
  assert.equal(helpDialog.open,true,'Las instrucciones se pueden consultar después de instalar.');
  assert(app.entries.every(entry=>entry.hidden&&entry.disabled&&entry.label.textContent==='Instalar app'),'Consultar la guía no reactiva el acceso ni muestra un rótulo de app instalada.');
  const nativeButton=app.ids.get('install-native');assert.equal(nativeButton.hidden,true,'La ayuda instalada no ofrece instalar de nuevo.');
  let unexpectedPrompts=0;
  await app.win.fire('beforeinstallprompt',{prompt:async()=>{unexpectedPrompts++;},preventDefault(){}});
  await nativeButton.fire('click');assert.equal(unexpectedPrompts,0,'La ayuda nunca dispara instalación en un dispositivo ya instalado.');
  const android=helpDialog.children.find(node=>node.dataset.installDevice==='android');
  await helpDialog.fire('click',{target:android});
  assert.equal(android.attrs['aria-pressed'],'true','Puede consultar las instrucciones de otro dispositivo.');
  assert.equal(helpDialog.children.find(node=>node.dataset.installPanel==='android').hidden,false);
  assert(helpDialog.children.filter(node=>'installPanel' in node.dataset&&node.dataset.installPanel!=='android').every(node=>node.hidden));
  await app.ids.get('install-copy-link').fire('click');assert.equal(app.copied.at(-1),'https://example.test/criterios/index.html','La ayuda conserva el enlace general para compartirlo con otra persona.');
  await app.ids.get('install-close').fire('click');assert.equal(helpDialog.open,false);assert.equal(app.doc.activeElement,app.help,'Cerrar devuelve el foco al acceso permanente de ayuda.');
}
transitioned.media.matches=false;await transitioned.media.fire('change');
assert(transitioned.entries.every(entry=>!entry.hidden&&!entry.disabled&&entry.label.textContent==='Instalar app'),'Returning to browser mode does not retain a stale installed state');
const switched=boot();await switched.doc.fire('click',{target:switched.header});
await switched.win.fire('beforeinstallprompt',{prompt:async()=>{}});
switched.media.matches=true;await switched.media.fire('change');
assert(switched.header.hidden&&switched.ids.get('install-native').hidden);
await switched.ids.get('install-close').fire('click');
assert.equal(switched.doc.activeElement,switched.brand,'Al cerrar se evita enfocar un botón que acaba de ocultarse.');
switched.media.matches=false;await switched.media.fire('change');
assert(switched.ids.get('install-native').hidden,'La solicitud nativa anterior no se reutiliza al cambiar de modo.');
const browserHelp=boot();await browserHelp.doc.fire('click',{target:browserHelp.help});assert.equal(browserHelp.ids.get('install-dialog').open,true,'La ayuda también funciona antes de instalar.');
assert(browserHelp.entries.every(entry=>!entry.disabled),'La ayuda no cambia el estado real de instalación.');
console.log(JSON.stringify({ok:true,checks:'PWA request event order, standalone confirmation, restored browser state, safe share URL and persistent installation help'}));
