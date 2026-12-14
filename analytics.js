/* Medición exclusiva de esta app. Nunca se envían búsquedas libres ni datos de pacientes. */
(() => {
 'use strict';
function optionalStats(){
 const key='criterios-referencia:sin-estadisticas';
 const button=document.getElementById?.('stats-switch');
 const feedback=document.getElementById?.('stats-feedback');
 let disabled=false;
 try{disabled=window.localStorage?.getItem(key)==='1';}catch{}
 if(button){
  button.textContent=disabled?'Permitir estadísticas':'Desactivar estadísticas';
  button.addEventListener('click',()=>{
   try{
    window.localStorage.setItem(key,disabled?'0':'1');
    location.reload();
   }catch{if(feedback)feedback.textContent='No se pudo guardar la preferencia. Revise los permisos de almacenamiento del navegador.';}
  });
 }
 return !disabled;
}
 if(!optionalStats())return;
 const allowed=new Set(['reference_open','source_page','source_open','source_download','reference_print','reference_template_copy','review_copy','favorite_change','catalog_search','reference_share','installation_help']);
 const modes=new Set(['pages','download','summary','full','all','favorites','recent']);
 const actions=new Set(['add','remove']);
 const pending=[];
 let active=false,loading=true,tagReady=false,canonical='',version='',cards=new Map(),topics=new Map(),sources=new Map();
 const currentCard=()=>{
  if(!location.hash.startsWith('#ficha/'))return '';
  try {const id=decodeURIComponent(location.hash.slice(7));return cards.has(id)?id:'';}catch{return '';}
 };
 // Solo la metadata del catálogo publicado puede identificar una ficha.
 // Las rutas virtuales de los eventos no generan vistas de página adicionales.
 function metricPage(item,preview=false){
  const title=[preview?'Catálogo':item.sourceId,item.specialty,item.name].join(' · ');
  return {page_title:title.slice(0,290),page_location:canonical+(preview?'tema/':'ficha/')+encodeURIComponent(item.id),page_referrer:''};
 }

 // Una fecha de calendario por aplicación, sin identificador local. Costa Rica
 // es UTC−6. La semana empieza el lunes, también en los cambios de año.
 function recordReturns(){
  try {
   const key='criterios-de-referencia:ga:last-day';
   const now=new Date(Date.now()-6*3600000).toISOString().slice(0,10);
   const prior=window.localStorage.getItem(key);
   if(prior===now)return;
   window.localStorage.setItem(key,now);
   if(!/^\d{4}-\d{2}-\d{2}$/.test(prior)||prior>=now)return;
   const week=date=>Math.floor((Date.parse(date)/86400000+3)/7);
   send('return_day');
   if(week(prior)!==week(now))send('return_week');
   if(prior.slice(0,7)!==now.slice(0,7))send('return_month');
  } catch { /* El bloqueo de almacenamiento no impide usar la aplicación. */ }
 }

 function observeUsage(){
  if(!document.querySelector)return;
  const catalog=document.querySelector('#catalog-screen'),grid=document.querySelector('#results-grid'),detail=document.querySelector('#detail-screen');
  let usable=false,suspended=false,opened='',start=0,observer;
  const exposed=new Map();
  function endExposure(node,skip='',end=performance.now()){
   const began=exposed.get(node);exposed.delete(node);
   if(began===undefined||end-began<5000)return;
   const id=node.querySelector('[data-card-link]')?.dataset.cardLink;
   if(id&&id!==skip)send('catalog_preview',{card_id:id});
  }
  function scanCatalog(){
   observer?.disconnect();observer=null;
   // No atribuir la consulta al documento que aparece por defecto en una
   // tarjeta de varias fuentes. El avance es por tema, no por documento.
   const skip=catalog?.hidden?currentCard():'';
   for(const node of exposed.keys())endExposure(node,skip);
   if(!usable||!grid||catalog.hidden||!window.IntersectionObserver)return;
   observer=new IntersectionObserver((entries,source)=>{
    if(source!==observer)return;
    for(const {target,intersectionRatio,time} of entries){
     if(intersectionRatio>=.5){if(!exposed.has(target))exposed.set(target,time);}
     else endExposure(target,'',time);
    }
   },{threshold:.5});
   for(const card of grid.querySelectorAll('.result-card'))observer.observe(card);
  }
  function measureDetail(){
   const next=usable&&detail&&!detail.hidden&&detail.dataset.visibleCard||'';
   if(next===opened)return;
   const now=performance.now();
   if(opened)send('detail_visible',{card_id:opened,value:(now-start)/1000});
   opened=next;start=now;
  }
  function refresh(){
   const visible=!suspended&&!document.hidden&&document.hasFocus()&&!document.querySelector('dialog[open]');
   if(visible===usable)return;
   usable=visible;
   if(usable&&tagReady)recordReturns();
   measureDetail();scanCatalog();
  }
  if(window.MutationObserver){
   const observer=new MutationObserver(changes=>{
    if(changes.some(c=>c.target===grid||c.target===catalog))scanCatalog();
    if(changes.some(c=>c.target===detail))measureDetail();
    if(changes.some(c=>c.target.tagName==='DIALOG'))refresh();
   });
   if(catalog&&grid&&detail){
    observer.observe(grid,{childList:true});
    observer.observe(catalog,{attributeFilter:['hidden']});
    observer.observe(detail,{attributeFilter:['hidden','data-visible-card']});
   }
   observer.observe(document.body,{subtree:true,attributeFilter:['open']});
  }
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('focus',refresh);
  window.addEventListener('blur',refresh);
  window.addEventListener('pagehide',()=>{suspended=true;refresh();});
  window.addEventListener('pageshow',()=>{suspended=false;refresh();});
  refresh();
 }

 const internal=new Set(['return_day','return_week','return_month','detail_visible','catalog_preview']);
 function send(event,params={}) {
  if(!active||(!allowed.has(event)&&!internal.has(event)))return;
  const card=cards.get(params.card_id),source=sources.get(params.source_id||card?.sourceId);
  if(['reference_open','reference_template_copy','review_copy','favorite_change','reference_share'].includes(event)&&!card)return;
  if(['source_page','source_open','source_download'].includes(event)&&!source)return;
  if(event==='reference_print'&&!card&&!source)return;
  const output={app_name:'criterios_de_referencia',app_version:version};
  if(event==='catalog_preview'){
   const topic=topics.get(card?.id);
   if(!topic)return;
   window.gtag('event',event,{...output,...metricPage(topic,true)});
   return;
  }
  if(event==='reference_open'||event==='detail_visible'){
   if(!card)return;
   Object.assign(output,metricPage(card));
   if(event==='detail_visible'){
    if(!Number.isFinite(params.value)||params.value<.001)return;
    output.value=Number(params.value.toFixed(3));
   }
  }
  if(card)output.card_id=card.id;
  if(source)output.source_id=source.id;
  if(modes.has(params.mode))output.mode=params.mode;
  if(actions.has(params.action))output.action=params.action;
  if(event==='source_page'&&Number.isInteger(params.page_number)&&params.page_number>=1&&params.page_number<=source.pageCount)output.page_number=params.page_number;
  if(event==='catalog_search'){
   if(!Number.isInteger(params.result_count)||params.result_count<0||params.result_count>cards.size)return;
   output.result_count=params.result_count;
  }
  window.gtag('event',event,output);
  if(event==='catalog_search'&&output.result_count===0)window.gtag('event','search_no_results',output);
 }
 window.trackReferenceEvent=(event,params={})=>{
  if(!allowed.has(event))return;
  if(loading){if(pending.length<30)pending.push([event,{...params}]);return;}
  send(event,params);
 };
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);
 const json=async path=>{const response=await fetch(path,{signal:controller.signal});if(!response.ok)throw Error('analytics resource');return response.json();};
 json('data/config.json').then(async config=>{
  const analytics=config?.analytics;
  if(config?.appId!=='criterios-de-referencia'||analytics?.enabled!==true||!/^G-[A-Z0-9]+$/.test(analytics.measurementId||'')||location.protocol!=='https:')return;
  const site=Array.isArray(analytics.allowedSites)&&analytics.allowedSites.find(entry=>
   entry&&typeof entry.host==='string'&&entry.host===location.hostname&&typeof entry.pathPrefix==='string'&&
   /^\/(?:[a-zA-Z0-9_\-/]*\/)?$/.test(entry.pathPrefix)&&location.pathname.startsWith(entry.pathPrefix));
  if(!site)return;
  let release,cardList,sourceList,definitions;
  if(document.querySelector?.('#catalog-screen') && !['source','print'].includes(new URL(location.href).searchParams.get('screen'))){
   // El catálogo ya está en curso. No volver a solicitar las mismas fichas.
   const shared=window.referenceCatalogData||await new Promise((resolve,reject)=>{
    const ready=()=>resolve(window.referenceCatalogData);
    if(controller.signal.aborted){reject(Error('timeout'));return;}
    window.addEventListener('reference-catalog-ready',ready,{once:true});
    controller.signal.addEventListener('abort',()=>{
     window.removeEventListener('reference-catalog-ready',ready);
     reject(Error('timeout'));
    },{once:true});
   });
   ({release,cards:cardList,sources:sourceList,topics:definitions}=shared);
  }else{
   // El visor independiente no carga el catálogo de la pantalla principal.
   [release,cardList,sourceList,definitions]=await Promise.all([json('data/release.json'),json('data/cards.json'),json('data/sources.json'),json('data/topics.json').catch(()=>null)]);
  }
  if(!/^\d+\.\d+\.\d+(?:[.-][a-zA-Z0-9]+)*$/.test(release?.appVersion||'')||!Array.isArray(cardList)||!Array.isArray(sourceList))return;
  version=release.appVersion;
  cards=new Map(cardList.filter(card=>card?.catalogStatus!=='withheld'&&typeof card?.id==='string').map(card=>[card.id,card]));
  sources=new Map(sourceList.filter(source=>typeof source?.id==='string').map(source=>[source.id,source]));
  for(const topic of definitions?.groups||[])for(const key of topic.cardIds)if(cards.has(key))topics.set(key,topic);
  canonical=location.origin+site.pathPrefix;
  const id=analytics.measurementId;
  window.dataLayer=window.dataLayer||[];window.gtag=function(){window.dataLayer.push(arguments);};
  window.gtag('js',new Date());
  window.gtag('config',id,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,page_title:'Criterios de referencia',page_location:canonical,page_referrer:''});
  const loader=document.createElement('script');loader.async=true;loader.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(id);
  loader.referrerPolicy='no-referrer';
  loader.onload=()=>{tagReady=true;if(!document.hidden&&document.hasFocus())recordReturns();};
  loader.onerror=()=>{active=false;};
  document.head.append(loader);
  active=true;loading=false;
  window.gtag('event','page_view',{page_title:'Criterios de referencia',page_location:canonical,page_referrer:''});
  pending.splice(0).forEach(([event,params])=>send(event,params));
  observeUsage();
  // La app confirma la apertura después de elegir documento. Un hash de ficha
  // también puede mostrar solo el selector y no acredita que se leyó la fuente.
  document.addEventListener('click',event=>{
   const element=event.target.closest?.('button,a,[data-favorite]');if(!element)return;
   const card_id=element.dataset?.favorite||currentCard();
   let source_id='';
   try {const candidate=new URL(element.href||location.href).searchParams.get('source');if(sources.has(candidate))source_id=candidate;}catch{}
   if(!source_id&&element.dataset?.pdfFilename){const candidate=element.dataset.pdfFilename.split('-')[0];if(sources.has(candidate))source_id=candidate;}
   const params={card_id,source_id};
   const events={'detail-print':'reference_print','copy-reference':'reference_template_copy','copy-missing':'review_copy','detail-favorite':'favorite_change','detail-share':'reference_share','print':'reference_print'};
   if(events[element.id])send(events[element.id],params);
   else if(element.dataset?.favorite)send('favorite_change',params);
   if(element.dataset?.sourceAction)send(element.dataset.sourceAction==='download'?'source_download':'source_open',{...params,mode:element.dataset.sourceAction});
   if(element.hasAttribute?.('data-install-help'))send('installation_help');
  });
 }).catch(()=>{}).finally(()=>{loading=false;pending.length=0;clearTimeout(timeout);});
})();
