// Compila solo el catálogo. La prueba no solicita documentos ni se conecta a servicios.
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
for(const [term,expected] of [
  ['E11 diabetes','diabetes'],['diabetes E11','diabetes'],['CIE-10: E11 diabetes','diabetes'],
  ['diabetes CIE 10 E11','diabetes'],['diabetes CIE10E11','diabetes'],['E11.9 diabetes','diabetes'],
  ['N20','litiasis renal'],['N20.0','litiasis renal'],['CIE-10 M54.5','lumbalgia'],
  ['M54.2','dolor cervical'],['azúcar alta','diabetes'],['azucar alta','diabetes']
])test('Sugerencia opcional · '+term,()=>{
  assert.equal(run(term).length,0);
  assert.equal(action(),expected);
  assert.equal(state.query,term);
  assert(ctx.filterCards({query:expected}).length>0);
  if(/\d/.test(term))assert.match($('#empty-copy').textContent,/parcial/);
});
test('Un código presente prevalece en ambos órdenes',()=>{
  for(const q of ['G83.4 cauda','cauda CIE-10 G83.4']){
    assert.equal(run(q).length,1);
    assert.equal(action(),'');
  }
});
test('El documento N20 se consulta con el filtro de fuente',()=>{
  assert.equal(run('',{source:'N20'}).length,5);
  assert.equal(run('N20',{source:'N20'}).length,0);
  assert.equal(action(),'');
});
test('Evita sugerencias sin respaldo o con varios códigos',()=>{
  for(const q of ['Z99.9','E11 K40 diabetes','E11 12','E11 inexistentezz']){
    assert.equal(run(q).length,0);
    assert.equal(action(),'');
  }
});
test('Solo títulos conserva la lista completa al desactivarse',()=>{
  const initial=run('cefaleas');
  const titles=initial.filter(t=>t.match.kind==='title');
  assert.equal(titles.length,7);
  assert.equal(initial.length,14);
  assert(titles.every((t,n)=>initial[n]===t));
  assert.equal($('#titles-only').hidden,false);
  const subset=run('cefaleas',{titlesOnly:true});
  assert.deepEqual(subset.map(t=>t.id),titles.map(t=>t.id));
  assert.deepEqual(run('cefaleas').map(t=>t.id),initial.map(t=>t.id));
  assert.equal(run('G83.4',{titlesOnly:true}).length,1);
  assert.equal($('#titles-only').hidden,true);
});
test('Los dos resultados Lumbalgias identifican la fuente junto al título',()=>{
  const rows=run('lumbalgia').filter(t=>t.topic.name==='Lumbalgias');
  assert.deepEqual(Array.from(rows,t=>t.sourceId).sort(),['N14','R01']);
  for(const t of rows)assert(ctx.cardHTML(t).includes('class="match-source">'+t.sourceId));
});
