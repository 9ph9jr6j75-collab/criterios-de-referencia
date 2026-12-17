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
  IRC:[],SOP:['r04-procedimientos-pediatricos-sop'],STC:[],EVC:[],TVP:[],HDA:[],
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
test('La lista inicial conserva los 618 temas y suma 17 de Odontopediatría',()=>{
  const all=run('');
  assert.equal(all.filter(hit=>hit.sourceId!=='R04').length,618);
  assert.equal(all.filter(hit=>hit.sourceId==='R04').length,17);
  assert.equal(all.length,635);
  assert(all.every(hit=>!ctx.isReturnCard(hit)));
  assert.deepEqual(links(),[]);
  assert.deepEqual(prefixes(),[]);
});
test('R04 conserva el alcance del hospital y separa prioritarios, interconsultas y cupos',()=>{
  const find=(query='',options={})=>ctx.filterCards({mode:'all',source:'R04',preferred:'htfc',
    specialty:'Odontopediatría',scope:'regional',priority:'',query,...options});
  const priority=find('',{priority:'priority'}), routine=find('',{priority:'routine'});
  assert.equal(find().length,17);
  assert.equal(priority.length,5);
  assert.equal(routine.length,12);
  assert.equal(find('',{priority:'urgent'}).length,0);
  assert.equal(find('',{scope:'national'}).length,0);
  assert.equal(find('ortopedia funcional').length,12);
  assert.equal(find('caso comentado').length,5);
  assert.equal(find('referencia digital').length,12);
  assert.equal(find('Yuliana Jimenez').length,17);
  const source=state.sourceMap.get('R04');
  assert.equal(source.codigo,'ODONT-0045-09-2026');
  assert.equal(find('Carlomagno Santiesteban Avila').length,17);
  assert.equal(find('aval regional').length,17);
  assert.equal(source.approvalLabel,'Aval regional del protocolo');
  assert.match(source.approvalNote,/Dr\. Carlomagno Santiesteban Ávila, supervisor regional de Odontología de la Dirección de Red Integrada de Prestación de Servicios de Salud Huetar Atlántica, avala este protocolo/);
  assert.match(source.approvalNote,/titular del aplicativo.*17 de diciembre de 2026/);
  assert.doesNotMatch(source.provenance,/Santiesteban/);
  assert.equal(source.pageCount,5);
  assert.match(source.provenance,/Daniel Ramírez Acuña.*coordinador.*Yuliana Jiménez.*1395/);
  assert.equal(find('Odontopediatria Tony Facio').length,17);
  assert.equal(find('trauma dento-alveolar')[0].id,'r04-trauma-dentoalveolar-temporales');
  assert.equal(find('absceso periapical agudo')[0].id,'r04-abscesos-periapicales-agudos');
  assert.equal(find('recién nacido')[0].id,'r04-neonatos');
  assert.equal(find('compromiso sistémico')[0].id,'r04-compromiso-sistemico-pediatrico');
  assert.equal(find('SOP')[0].id,'r04-procedimientos-pediatricos-sop');
  for(const card of priority){
    assert.deepEqual(card.pages,[1,3,4,5]);
    const sections=card.referralGuide.routes[0].sections;
    assert.deepEqual(sections[0].pages,[1]);
    assert.match(card.referralGuide.notice,/Dra. Yuliana Jiménez/);
    assert.match(sections[1].notes.join(' '),/referencia impresa.*Caso comentado.*nombre de la especialista.*equipo radiográfico.*EBAIS/);
    assert.doesNotMatch(sections[1].notes.join(' '),/referencia digital/);
    assert.match(card.referralGuide.notice,/valoración inmediata.*teléfono.*sin excepción.*1395.*día y la hora/);
    assert.doesNotMatch(JSON.stringify(card.referralGuide),/14 años/);
  }
  for(const card of routine){
    assert.deepEqual(card.pages,[2,3,4,5]);
    const sections=card.referralGuide.routes[0].sections;
    assert.deepEqual(sections[0].pages,[2]);
    assert.match(sections[1].notes.join(' '),/Odontopediatría y Ortopedia Funcional.*referencia digital.*devolverá.*REDES asigna.*EBAIS de origen/);
    assert.doesNotMatch(sections[1].notes.join(' '),/Caso comentado/);
    assert.match(card.priority,/menores de 14 años/);
    assert.match(card.referralGuide.routes[0].sections[0].label,/menores de 14 años/);
    assert.match(card.referralGuide.notice,/no especifica el destino a los 14 años cumplidos/);
    assert.doesNotMatch(JSON.stringify(card.referralGuide),/1395/);
  }
  for(const code of ['K029','K028','K072','K074','K070','K075','K073','Z464','K000','K006','K100','K001']){
    const dotted=code.slice(0,3)+'.'+code[3];
    for(const query of [code,dotted,'CIE-10 '+dotted]){
      assert.deepEqual(Array.from(find(query),hit=>hit.id),['r04-'+code.toLowerCase()],query);
    }
  }
});

test('El enlace al documento R04 abre las 17 fichas y deja quitar el filtro',()=>{
  const location={hash:'#documento/R04',pathname:'/criterios-de-referencia/',search:''};
  const routeState={...state,query:'asma',mode:'favorites',specialty:'Pediatría',priority:'urgent',
    source:'N05',scope:'national',lastScreen:'',preferred:'htfc',visible:1};
  const route={...ctx,state:routeState,location,window:{scrollTo(){}},document:{},sessionStorage:{},
    history:{replaceState(_state,_title,path){assert.equal(path,location.pathname);location.hash='';}},
    requestAnimationFrame:callback=>callback(),showScreen(){},safeWrite(){},STORE:'prueba',
    saveCatalog(y){routeState.scroll=y;}};
  vm.runInNewContext(slice('  const esc =','  // Algunos navegadores')+
    slice('  const priorityType =','  function validURL(')+
    slice('  function buildIndex(','  function measureSearch(')+
    slice('  function renderCatalog(','  function updateFavoriteCounts(')+
    slice('  function handleRoute(','  function resetFilters('),route);
  route.handleRoute();
  assert.equal(routeState.source,'R04');
  assert.equal(routeState.filtered.length,17);
  assert(routeState.filtered.every(hit=>hit.sourceId==='R04'));
  assert.doesNotMatch($('#results-grid').innerHTML,/Sin fuente propia del Hospital Tony Facio/);
  assert.equal(location.hash,'');
  routeState.source='';
  route.handleRoute();
  assert.equal(routeState.filtered.length,635);
});
