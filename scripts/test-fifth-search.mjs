// Catálogo compilado por la propia aplicación, sin cuentas ni documentos.
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {resolve} from 'node:path';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as catalog from '../catalog.js';
import {edusGuidanceForCard} from '../edus-guidance.js';
import {compileGuideCatalog} from './guide-catalog.mjs';
const root=resolve(import.meta.dirname,'..');
const {cards,topics,sources}=await compileGuideCatalog(root);
const app=await readFile(resolve(root,'app.js'),'utf8');
const slice=(a,b)=>{
 const start=app.indexOf(a),end=app.indexOf(b,start);
 assert(start>=0&&end>start,a);return app.slice(start,end);
};
const state={cards,topicIndex:catalog.createTopicIndex(cards,topics.groups),sourceMap:new Map(sources.map(s=>[s.id,s])),index:new Map(),favorites:new Set(),recent:[],mode:'all',sort:'relevance'};
const ctx={...catalog,state};
vm.runInNewContext(slice('  const norm =','  // Algunos navegadores')+slice('  const priorityType =','  const sourceFor =')+
 slice('  function isReturnCard(', '  function statusBadge(')+slice('  function buildIndex(','  function cardHTML(')+';globalThis.priority=priorityType;',ctx);
for(const c of cards)state.index.set(c.id,ctx.buildIndex(c));
const find=(query,options={})=>ctx.filterCards({query,...options});
const ids=q=>Array.from(find(q),h=>h.topic.id).sort();
for(const [primary,...others] of [
 ['lumbalgia','lumbago','dolor lumbar'],['nódulo tiroideo','nódulo de tiroides','nódulos tiroideos'],
 ['HPB','HBP','H.B.P.'],['EPOC','enfermedad pulmonar obstructiva crónica'],['HTA','hipertensión arterial','H.T.A.'],
 ['ITU','IVU','I.V.U.'],['evento cerebrovascular','A.C.V.','ACV','accidente cerebrovascular'],
 ['tromboembolismo pulmonar','TEP'],['TDAH','T.D.A.H.'],['VIH','HIV','H.I.V.','virus de inmunodeficiencia humana'],
 ['IAM','infarto agudo de miocardio'],['G83.4 cauda','CIE-10 G83.4 cauda'],['M54.3 ciática','CIE-10: M54.3 ciatica'],
 ['litiasis renal','cálculo renal','cálculos renales'],['','!!!','...','¿?','🩺']
])for(const q of others)test('Mismos temas · '+primary+' / '+q,()=>{
 const expected=ids(primary);assert(expected.length>0);assert.deepEqual(ids(q),expected);
});
test('Las siglas se buscan completas y admiten puntos sin cambiar los términos clínicos',()=>{
 for(const q of ['DM','IRA','ICC','EAP','TEA','EPI']){
  const base=ids(q);
  assert(base.length>0,q);
  assert.deepEqual(ids(q.split('').join('.')+'.'),base,q);
  for(const hit of find(q))for(const card of hit.matchingCards)
   assert(state.index.get(card.id).words.has(q.toLowerCase()),q+' dentro de otra palabra en '+card.id);
 }
});
test('La consulta por ORL reconoce la especialidad al clasificar las coincidencias',()=>{
 const specialty=find('O.R.L.').filter(h=>h.specialty==='Otorrinolaringología');
 assert(specialty.length>0);
 assert(specialty.every(h=>['title','specialty'].includes(h.match.kind)));
 assert.deepEqual(ids('O.R.L.'),ids('Otorrinolaringología'));
});
test('ACV prioriza el título de Neurología',()=>assert.match(find('ACV')[0].topic.name,/evento cerebrovascular/i));
test('TDAH incluye el tema explícito',()=>assert(find('TDAH').some(r=>r.topic.name.includes('Déficit de atención con o sin hiperactividad'))));
test('Dolor de espalda incluye Lumbalgias sin perder coincidencias propias',()=>assert(find('dolor de espalda').filter(r=>r.topic.name==='Lumbalgias').length>=2));
test('Urolitiasis recupera orientación temática',()=>assert(find('urolitiasis').length>0));
test('Una letra requiere ampliar la consulta',()=>{for(const q of ['a','e','y'])assert.equal(find(q).length,0)});
test('N20 documental se elige con el filtro y no se confunde con CIE',()=>{
 assert(find('',{source:'N20'}).length>0);assert(!find('N20').some(h=>h.sourceId==='N20'));
 for(const code of ['n20','n200','m545','m542']){
  const word=ctx.topicHint(code);assert(word&&find(word).length,code);
 }
 assert.equal(ctx.topicHint('z999'),'');
});
test('Prioridades negadas y explícitas',()=>{
 for(const phrase of ['No urgente','No es prioritario','Sin urgencia','Consulta externa, no prioritaria','No requiere atención urgente']){
   assert.equal(ctx.priority(phrase,''),'',phrase);
 }
 assert.equal(ctx.priority('No urgente','R01'),'routine');
 assert.equal(ctx.priority('Consulta prioritaria',''),'priority');
 assert.equal(ctx.priority('Servicio de Urgencias',''),'urgent');
});
const notice=text=>edusGuidanceForCard({criteria:[text]});
for(const text of ['Incontinencia de orina que debe valorarse por Urología','Paciente con heces con moco y sangre documentadas'])
 test('EDUS evita un hallazgo aislado · '+text,()=>assert.equal(notice(text),null));
for(const text of ['Aportar examen general de orina','Adjuntar estudio de heces','Enviar placas originales de radiografía'])
 test('EDUS mantiene estudios solicitados · '+text,()=>assert(notice(text)));
test('Cada tema recuperable por su título, sin fichas retiradas',()=>{
 const all=find('');assert(all.length>0);
 const missed=all.filter(hit=>!find(hit.topic.name).slice(0,4).some(r=>r.topic.id===hit.topic.id));
 assert.deepEqual(Array.from(missed,h=>h.topic.name),[]);
 for(const c of cards.filter(c=>!catalog.isCatalogCard(c))){
  assert(!find(c.name).some(h=>h.allCards.some(r=>r.id===c.id)));
 }
 console.log('Temas por título',all.length);
});
