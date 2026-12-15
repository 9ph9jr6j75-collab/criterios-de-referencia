// Prueba el buscador real en un catálogo sintético sin documentos ni datos de personas.
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import * as catalog from '../catalog.js';

const app=await readFile(new URL('../app.js',import.meta.url),'utf8');
const slice=(start,end)=>{
  const a=app.indexOf(start), b=app.indexOf(end,a);
  assert(a>=0&&b>a);
  return app.slice(a,b);
};
const entries=[
 ['mama','Sospecha de CA de mama'],
 ['oncologia','Cáncer de mama'],
 ['examen','Cambios de la piel de la mama','Descartar cáncer de mama.'],
 ['ruido','Mastalgia','Causas de dolor de mama.'],
 ['calcio','Ca sérico','Cambios de la mama.'],
 ['derma','Melasma'],
 ['resp','Enfermedad pulmonar obstructiva crónica'],
 ['cefalea','Cefalea con signos de alarma'],
 ['tiroides','Nódulo único tiroideo'],
 ['prostata','Hiperplasia prostática benigna'],
 ['orina','Infección del tracto urinario'],
 ['cardio','Infarto agudo de miocardio'],
 ['virus','Virus de la inmunodeficiencia humana'],
 ['dental','Odontología general avanzada'],
 ['oido','Otorrinolaringología'],
 ['imagen','Tomografía axial computarizada'],
 ['eco','Electrocardiograma'],
 ['lumbar','Lumbalgia'],
 ['espalda','Dolor lumbar'],
 ['siglas','E.I.S.A.M. y R.M.C.'],
 ['retirada','Cáncer de mama','',true],
 ['asma','Crisis asmática'],
 ['renal','Enfermedad renal crónica'],
 ['diabetes','Diabetes mellitus tipo II'],
 ['presion','Hipertensión arterial']
];
const cards=entries.map(([id,name,fullText,withdrawn])=>({id,name,fullText,sourceId:'N01',specialty:'Prueba',catalogStatus:withdrawn?'withheld':'active'}));
const original=JSON.stringify(cards);
const topicIndex=catalog.createTopicIndex(cards,cards.map(card=>({id:card.id,cardIds:[card.id],name:card.name,specialty:card.specialty,direction:'I-II'})));
const state={cards,sourceMap:new Map(),topicIndex,index:new Map(),favorites:new Set(),recent:[],query:'',mode:'all',sort:'relevance'};
const context={...catalog,state,isReturnCard:()=>false};
vm.runInNewContext(slice('  const norm =','  // Algunos navegadores')+slice('  function buildIndex(','  function cardHTML('),context);
for(const card of cards)state.index.set(card.id,context.buildIndex(card));
const ids=query=>Array.from(context.filterCards({query}),result=>result.id).sort();
for(const [query,expected] of [
 ['HPB',['prostata']],['H.P.B.',['prostata']],['cefaleas',['cefalea']],['nódulos tiroideos',['tiroides']],
 ['Lumbalgia',['lumbar','espalda']],['dolor lumbar',['lumbar','espalda']],
 ['CA de mama',['mama','oncologia','examen']],['cáncer de mama',['mama','oncologia','examen']],
 ['cancer de mama',['mama','oncologia','examen']],
 ['ITU',['orina']],['EPOC',['resp']],['IAM',['cardio']],['VIH',['virus']],['OGA',['dental']],['ORL',['oido']],
 ['TAC',['imagen']],['ECG',['eco']],['EISAM',['siglas']],['RMC',['siglas']],
 ['asma',['asma']],['ERC',['renal']],['HTA',['presion']],['DM2',['diabetes']],['DM1',[]],
 ['dolor de cabeza',['cefalea']],['cefaleas incompatible',[]]
])test('Resultados de '+query,()=>assert.deepEqual(ids(query),expected.sort()));
test('La búsqueda conserva el texto de las fichas',()=>assert.equal(JSON.stringify(cards),original));
