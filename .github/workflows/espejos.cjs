'use strict';
// Compara lo que se sirve por HTTP, sin credenciales de publicación ni Google Analytics.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {gzipSync} = require('node:zlib');
const {setTimeout: pause} = require('node:timers/promises');
const {GITHUB_SHA: commit, GITHUB_REPOSITORY: repo, FIREBASE_SITE: site,
  GITHUB_STEP_SUMMARY: summary, GITHUB_OUTPUT: output, EXPECTED_MARKER: expected} = process.env;
const [owner, slug] = repo.split('/');
const gh = 'https://' + owner + '.github.io/' + slug + '/';
const fb = 'https://' + site + '.web.app/';
const marker = 'estado-espejo.json', inventory = 'inventario-espejo.json';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const check = (ok, why) => { if (!ok) throw Error(why); };
const encode = value => JSON.stringify(value) + '\n';
const validPath = f => /^[a-zA-Z0-9_][a-zA-Z0-9_. /@()+-]*$/.test(f) &&
  f.split('/').every(s => s && !s.startsWith('.'));

function adapted(file, bytes) {
  if (file === 'index.html') {
    check(bytes.toString().includes(gh), 'Falta la URL de Pages');
    return Buffer.from(bytes.toString().replaceAll(gh, fb));
  }
  if (file === 'data/config.json' && slug === 'criterios-de-referencia') {
    const config = JSON.parse(bytes), allowed = config.analytics.allowedSites;
    for (const domain of ['web.app','firebaseapp.com']) {
      const host = site + '.' + domain;
      if (!allowed.some(x => x.host === host && x.pathPrefix === '/'))
        allowed.push({host, pathPrefix:'/'});
    }
    return Buffer.from(JSON.stringify(config, null, 2) + '\n');
  }
  return bytes;
}

function prepare(dir) {
  const files = {};
  for (const name of fs.readdirSync(dir,{recursive:true}).sort()) {
    const absolute = path.join(dir,name);
    if (name.split('/').some(s => s.startsWith('.')) || name === inventory || name === marker ||
        !fs.statSync(absolute).isFile()) continue;
    check(validPath(name), 'Ruta no admitida en el inventario: ' + name);
    const bytes = fs.readFileSync(absolute), other = adapted(name, bytes);
    const entry = {sha256:digest(bytes), bytes:bytes.length};
    if (other !== bytes) entry.firebase = digest(other);
    // Firebase Hosting etiqueta los objetos con la huella del gzip. Si cambia
    // la compresión, se valida el contenido completo antes de dar una alerta.
    if (name.endsWith('.pdf') || bytes.length > 100000)
      entry.etag = digest(gzipSync(other, {level:9}));
    files[name] = entry;
  }
  const table = encode(files), names = Object.keys(files);
  const pdf = names.filter(f => f.endsWith('.pdf')).length;
  check(pdf > 0 && files['index.html'] && files['sw.js'], 'Paquete incompleto');
  const state = encode({repo, commit, sha256:digest(table), archivos:names.length, pdf,
    inicio:files['index.html'].sha256, inicioFirebase:files['index.html'].firebase,
    sw:files['sw.js'].sha256});
  fs.writeFileSync(path.join(dir,inventory),table);
  fs.writeFileSync(path.join(dir,marker),state);
  if (output) fs.appendFileSync(output,'marker=' + digest(state) + '\n');
  console.log('Inventario generado:', names.length, 'archivos,',pdf,'PDF');
  return {files, state};
}

async function read(base, file, head=false, cap=5000000) {
  const p = file === 'index.html' ? '' : file.split('/').map(encodeURIComponent).join('/');
  const url = base + p + '?control=' + commit.slice(0,12) + '-' + Date.now();
  const response = await fetch(url, {redirect:'error', method:head?'HEAD':'GET',
    headers:{'cache-control':'no-cache'},signal:AbortSignal.timeout(22000)});
  check(response.status === 200,'HTTP ' + response.status);
  if (head) return response.headers.get('etag')?.replace(/^W\//,'').replaceAll('"','');
  const parts = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    check(size <= cap, 'Tamaño superior al previsto');
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

async function retry(tasks, probe, waits=[0,15,35,65]) {
  let errors = [];
  for (const delay of waits) {
    if (delay) await pause(delay * 1000);
    errors = [];
    let cursor = 0;
    await Promise.all(Array.from({length:Math.min(6,tasks.length)}, async () => {
      while (cursor < tasks.length) {
        const item = tasks[cursor++];
        try { await probe(item); }
        catch (e) { errors.push({item,why:e.message}); }
      }
    }));
    if (!errors.length) return;
    tasks = errors.map(e => e.item);
    console.log('Comprobaciones pendientes:',tasks.length,errors.slice(0,3));
  }
  throw Error(errors.slice(0,5).map(({item,why}) => item.join(' ') + ' (' + why + ')').join(', '));
}

async function verify() {
  const sites = {Pages:gh, Firebase:fb};
  let files, state;
  await retry([['Pages','Firebase','versión']], async () => {
    const [a,b] = await Promise.all([read(gh,marker),read(fb,marker)]);
    check(a.equals(b),'Las versiones publicadas difieren');
    state = JSON.parse(a);
    check(state.commit === commit && state.repo === repo, 'Versión distinta de main');
    if (expected) check(digest(a) === expected, 'La versión no coincide con la compilación');
    const [p,q] = await Promise.all([read(gh,inventory), read(fb,inventory)]);
    check(p.equals(q) && digest(p) === state.sha256, 'Inventarios distintos o incompletos');
    files = JSON.parse(p);
    const keys = Object.keys(files);
    check(keys.length === state.archivos && keys.length < 15000 && keys.every(validPath) &&
      state.pdf > 0 && keys.filter(f=>f.endsWith('.pdf')).length === state.pdf,
      'Inventario no válido');
    const catalog = slug === 'criterios-de-referencia' ? 'data/cards.json' : 'assets/catalogo.json';
    check(files[catalog] && files['index.html'] && files['sw.js'], 'Falta el catálogo o el inicio');
  });
  const names = Object.keys(files);
  // El visor tiene miles de imágenes. El inventario incluye todas las imágenes. En la
  // red se rota una muestra, y se comprueban en cada ejecución todos los PDF.
  const page = Math.floor(Date.now()/21600000) % 32;
  const selected = names.filter((f,i) => !f.startsWith('assets/pages/') || i%32 === page);
  const requests = selected.flatMap(f => Object.keys(sites).map(key => [key,f]));
  await retry(requests, async ([key, f]) => {
    const target = sites[key], item = files[f];
    if (target === fb && item.etag) {
      const tag = await read(target, f, true).catch(() => null);
      if (tag && tag === item.etag) return;
    }
    const bytes = await read(target, f, false, Math.min(64000000, item.bytes + 16384));
    const ref = target === fb && item.firebase ? item.firebase : item.sha256;
    check(digest(bytes) === ref, 'Contenido distinto al publicado');
  });
  const message = 'Espejos sincronizados. Versión ' + commit.slice(0,12) + '. ' +
    names.length + ' archivos inventariados. Verificación directa de ' + selected.length +
    ' por sitio, incluidos los ' + state.pdf + ' PDF y el catálogo.';
  console.log(message);
  if (summary) fs.appendFileSync(summary, message + '\n');
}

module.exports = {prepare,verify,retry,adapted};
if (require.main === module) {
  if (process.argv[2] === 'preparar') prepare('dist');
  else if (process.argv[2] === 'verificar') verify().catch(error => {
    console.error('::error::No se pudo confirmar la sincronización. ' + error.message);
    process.exitCode = 1;
  });
  else throw Error('Indique preparar o verificar');
}
