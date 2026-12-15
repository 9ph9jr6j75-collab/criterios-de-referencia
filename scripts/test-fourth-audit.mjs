// Misma compilación que build.mjs, sin abrir los documentos institucionales.
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
import {compileGuideCatalog} from './guide-catalog.mjs';
import * as catalog from '../catalog.js';
import {reviewBuckets} from '../review-content.js';
import {guideClinicalCard,guideReview} from '../referral-guide.js';

const root=resolve(import.meta.dirname,'..');
const {cards,topics,sources}=await compileGuideCatalog(root);
const sourceMap=new Map(sources.map(source=>[source.id,source]));
const state={cards,sourceMap,topicIndex:catalog.createTopicIndex(cards,topics.groups),
  index:new Map(),favorites:new Set(),recent:[],mode:'all',sort:'relevance'};
const app=await readFile(resolve(root,'app.js'),'utf8');
const part=(a,b)=>{
  const start=app.indexOf(a),end=app.indexOf(b,start);
  assert(start>=0&&end>start,a);
  return app.slice(start,end);
};
const context={state,...catalog,reviewBuckets,isReturnCard:card=>card.direction==='II-I',
  sourceFor:c=>sourceMap.get(c.sourceId),getChecked:()=>new Set(),edusGuidanceForCard:()=>null,
  pageLabel:c=>c.pages.join(', ')};
vm.runInNewContext(part('  const norm =','  // Algunos navegadores')+
  part('  function buildIndex(','  function cardHTML(')+part('  function checklist(','  function edusGuidanceHTML(')+
  part('  function missingTemplate(','  async function copyText('),context);
for(const card of cards)state.index.set(card.id,context.buildIndex(card));
const find=query=>context.filterCards({query});
const ids=query=>Array.from(find(query),hit=>hit.topic.id).sort();
for (const [code,id] of Object.entries({
 'G83.4':'n20-cauda-equina','M54.3':'n20-ciatica-y-lumbago','M54.4':'n20-ciatica-y-lumbago',
 'M43.9':'n20-curvatura-columna-sintomatica','M47.2':'n20-trastornos-discales','M54.1':'n20-trastornos-discales'
}))test('N20 · '+code,()=>{
  for(const key of [code,code.replace('.',''),code.replace('.',' ')]){
    assert(find(key).some(row=>row.matchingCards.some(card=>card.id===id)),key+' debe encontrar '+id);
    assert.deepEqual(ids(key),ids(code));
  }
});
test('K11.6 conserva las coincidencias de K116',()=>{
  assert(ids('K116').length>0);
  assert.deepEqual(ids('K116'),ids('K11.6'));
});
for(const code of ['G83.4','M54.3','M54.4','M43.9','M47.2','M54.1','K11.6']){
  test('Conservar los temas cuando el código lleva el prefijo CIE-10 · '+code,()=>{
    const base=ids(code);
    assert(base.length>0);
    for(const prefix of ['CIE-10 ','CIE-10: ','CIE-10:','cie 10  ','CIE10','CIE10\u00a0']){
      for(const key of [code,code.replace('.',''),code.replace('.',' ')])
        assert.deepEqual(ids(prefix+key),base,prefix+key);
    }
  });
}
test('El prefijo CIE-10 sin código no equivale a una búsqueda vacía',()=>{
  assert(ids('CIE-10').length<ids('').length);
});
for (const key of ['DM1','DM2'])test('Variantes de '+key,()=>{
  const n=key.at(-1),base=ids(key);
  if(key==='DM2')assert(base.length>0);
  for(const other of ['D.M.'+n,'D M '+n,'DM '+n,'diabetes tipo '+n]){
    assert.deepEqual(ids(other),base,other+' y '+key+' no coinciden');
  }
});
test('Las palabras cortas no coinciden como fragmentos',()=>{
  for (const t of ['z','xz']) for(const hit of find(t))for(const card of hit.matchingCards)assert(state.index.get(card.id).words.has(t),t);
});
test('Lumbalgia y dolor lumbar',()=>{
  const base=ids('lumbalgia');
  assert(base.length>0);
  for(const phrase of ['dolor lumbar','dolores lumbares','lumbalgias'])assert.deepEqual(ids(phrase),base);
});
const labels={required:'Obligatorio en la fuente',conditional:'Según el caso o la condición descrita',desirable:'Deseable según la fuente'};
const clinical=cards.filter(c=>catalog.isCatalogCard(c)&&!c.referralGuide);
test('La copia conserva las condiciones del documento visibles en todas las fichas',()=>{
  let checked=0;
  for(const c of clinical){
    const text=context.missingTemplate(c);
    for(const group of context.reviewGroups(c)){
      for(const item of reviewBuckets(group.card).flatMap(bucket=>bucket.entries)){
        const tag=labels[item.sourceRequirement||item.requirement];
        if(tag){assert(text.includes('- '+item.text+' ('+tag+')'),c.id+' '+item.id+' '+tag);checked++;}
      }
    }
  }
  console.log('Copias cotejadas',clinical.length,'etiquetas',checked);
});
test('La impresión conserva la condición visible de cada elemento',async()=>{
  const src=await readFile(resolve(root,'print.js'),'utf8');
  const code=src.replace("import { APP_RELEASE } from './release.js';","const APP_RELEASE = {};")
    .replace(/from '(\.\/[^']+)'/g,(_,file)=>'from '+JSON.stringify(new URL('../'+file,import.meta.url).href));
  const {checklistEntries}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
  for(const c of clinical){
    const printed=checklistEntries(c);
    for(const item of reviewBuckets(c).flatMap(bucket=>bucket.entries)){
      assert.equal(printed.find(e=>e.id===item.id)?.requirement,item.sourceRequirement||item.requirement,c.id+' '+item.id);
    }
  }
});
test('Citar solo las páginas generales y de la ruta elegida',()=>{
 let n=0;
 for(const card of cards.filter(c=>c.referralGuide))for(const route of card.referralGuide.routes){
   const review=guideReview(card,{route:route.name});
   const pages=[...new Set([...review.general,...review.specific].flatMap(s=>s.pages))].sort((a,b)=>a-b);
   assert.deepEqual(guideClinicalCard(card,review).pages,pages,card.id+' '+route.name);n++;
 }
 console.log('Rutas cotejadas',n);
});
test('No presentar una vigencia sin confirmar como vigente',()=>{
 for(const source of sources.filter(s=>/^no confirmada/i.test(s.vigencia)))assert.notEqual(source.documentStatus,'current',source.id);
});
console.log('Catálogo compilado',cards.length,'fichas',clinical.length,'sin guía por ruta');
