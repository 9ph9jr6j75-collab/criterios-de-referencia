// El catálogo compilado delimita la prueba. No se agregan equivalencias clínicas.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import vm from 'node:vm';
import * as catalog from '../catalog.js';
import {compileGuideCatalog} from './guide-catalog.mjs';

const root=resolve(import.meta.dirname,'..');
const app=await readFile(resolve(root,'app.js'),'utf8');
const {cards,topics,sources}=await compileGuideCatalog(root);
const state={cards,topics:catalog.createTopicIndex(cards,topics.groups).topics,
  topicIndex:catalog.createTopicIndex(cards,topics.groups),sourceMap:new Map(sources.map(s=>[s.id,s])),
  index:new Map(),favorites:new Set(),recent:[],mode:'all',sort:'relevance',visible:32,ready:true};
const nodes=new Map();
const $=id=>{
  if(!nodes.has(id))nodes.set(id,{setAttribute(k,v){this[k]=v;}});
  return nodes.get(id);
};
const ctx={...catalog,state,$,PAGE_SIZE:32,icon:()=>'',syncControls(){},syncSortOptions(){}};
const slice=(a,b)=>{
  const start=app.indexOf(a),end=app.indexOf(b,start);
  assert(start>=0&&end>start,a);
  return app.slice(start,end);
};
vm.runInNewContext(slice('  const esc =','  // Algunos navegadores')+
  slice('  const priorityType =','  function validURL(')+
  slice('  function buildIndex(','  function measureSearch(')+
  slice('  function renderCatalog(','  function updateFavoriteCounts('),ctx);
for(const card of cards)state.index.set(card.id,ctx.buildIndex(card));
function run(query,options={}){
  Object.assign(state,{query,source:'',titlesOnly:false},options);
  ctx.renderCatalog();
  return state.filtered;
}
const action=()=>$('#empty-suggestion').hidden?'':$('#empty-suggestion').value;
const prefixes=()=>[...$('#code-prefixes').innerHTML.matchAll(/value="([A-Z]\d+)"/g)].map(m=>m[1]);
const links=()=>[...$('#return-matches').innerHTML.matchAll(/data-card-link="([^"]+)"/g)].map(m=>m[1]);
const plain=q=>Array.from(run(q).flatMap(x=>x.matchingCards),c=>c.id).sort();
const expected={
  IRC:[],SOP:[],STC:[],EVC:[],TVP:[],HDA:[],
  LES:['r02-neurologia-isquemia-cerebral-transitoria-y-ecv-isquemico'],
  OMA:['n05-infecciones-de-vias-respiratorias-superiores'],
  ERGE:['n19-hernia-hiatal-indicacion-de-gastroscopia','n19-pirosis-o-reflujo-indicacion-de-gastroscopia-de-rutina']
};
for(const [q,ids] of Object.entries(expected))test('Sigla completa sin fragmentos · '+q,()=>{
  for(const key of [q,q.toLowerCase(),[...q].join('.')+'.',[...q].join('. ').toLowerCase()]){
    assert.deepEqual(plain(key),ids,key);
    if(!ids.length)assert.match($('#empty-copy').textContent,/nombre completo/);
    assert.equal(action(),'');
    assert.deepEqual(links(),[]);
  }
});
test('No suponer equivalencias clínicas para expresiones ausentes del índice',()=>{
  assert.deepEqual(plain('derrame cerebral'),[]);
  assert.match($('#empty-copy').textContent,/nombre completo/);
  assert.equal(action(),'');
});
test('K04 ofrece códigos existentes y mantiene la consulta sin resultados exactos',()=>{
  for(const key of ['K04','k04','CIE-10: K04']){
    assert.equal(run(key).length,0);
    assert.equal(state.query,key);
    assert.match($('#code-prefixes').innerHTML,/empiezan por K04/);
    assert.deepEqual(prefixes(),['K040','K045','K046','K047']);
    assert.equal($('#code-prefixes').hidden,false);
    for(const code of prefixes()){
      const hits=run(code);
      assert(hits.length);
      assert(hits.every(hit=>hit.matchingCards.every(card=>state.index.get(card.id).words.has(code.toLowerCase()))));
      assert.equal($('#code-prefixes').hidden,true);
    }
  }
});
test('Los prefijos respetan el documento, el modo y la prioridad de los códigos exactos',()=>{
  run('K04',{source:'N09'});assert.deepEqual(prefixes(),[]);
  run('K04',{source:'R01'});assert.deepEqual(prefixes(),['K040','K045','K046','K047']);
  run('K04',{mode:'favorites'});assert.deepEqual(prefixes(),[]);
  for(const term of ['M51','Z99.9','K04 texto','K04 K07','K046','K04.6','']){
    run(term,{mode:'all'});assert.deepEqual(prefixes(),[],term);
  }
  run('Z72');assert.deepEqual(prefixes(),['Z725']);assert.match($('#code-prefixes').innerHTML,/Contrarreferencia/);
});
for(const [q,n,normal] of [['T740',2,0],['T74.0',2,0],['Z63',1,0],['Z725',1,0],['Z736',1,0],['Antecedente de CA de mama',1,2]]){
  test('Acceso separado a las contrarreferencias · '+q,()=>{
    const rows=run(q);
    assert.equal(rows.length,normal);
    assert(rows.every(row=>!ctx.isReturnCard(row)));
    assert.equal(links().length,n);
    assert(links().every(id=>cards.some(c=>c.id===id&&ctx.isReturnCard(c)&&catalog.isCatalogCard(c))));
    assert.match($('#return-matches').innerHTML,/Contrarreferencias al primer nivel/);
    assert.deepEqual(prefixes(),[]);
    run(q,{source:'R01'});assert.deepEqual(links(),[]);
    assert(state.filtered.some(r=>ctx.isReturnCard(r)));
    run(q,{source:'N09'});assert.deepEqual(links(),[]);
    run(q,{scope:'national'});assert.deepEqual(links(),[]);
    run(q,{scope:'',mode:'favorites'});assert.deepEqual(links(),[]);
    run('',{mode:'all'});assert.deepEqual(links(),[]);
  });
}
test('La lista inicial conserva 618 temas de referencia',()=>{
  const all=run('');
  assert.equal(all.length,618);
  assert(all.every(hit=>!ctx.isReturnCard(hit)));
  assert.deepEqual(links(),[]);
  assert.deepEqual(prefixes(),[]);
});