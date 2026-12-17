import {APP_RELEASE} from './release.js';
import {mountDocumentScreen} from './document-screen.js';
import {DOCUMENT_PAGES} from './document-pages.js';
import {shareCard} from './share-card.js';
import {printCard} from './print-session.js';
import {checklistEntries} from './print.js';
import {mountReferralGuide} from './referral-guide.js';
import {edusGuidanceForCard} from './edus-guidance.js';
import {reviewBuckets,reviewSupplements} from './review-content.js';
import {createTopicIndex, orderDocuments, groupResults, uniqueTopicCount, isCatalogCard, specialtyGeneralRequirements, generalRequirementsForCard, specificRequirementsForCard, generalRequirementsCoverage, showSpecialtyGeneralAccess, includeGeneralSearchResult, orderCatalogTopics} from './catalog.js';
/* Criterios de referencia. La revisión se realiza en el navegador; no se envían datos clínicos. */
if (!mountDocumentScreen()) (() => {
  'use strict';
  const VERSION = APP_RELEASE.version;
  const UPDATED_LABEL = new Intl.DateTimeFormat('es-CR',{timeZone:'America/Costa_Rica',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(APP_RELEASE.updatedAt));
  const REPORT_EMAIL = 'msolanoc@ccss.sa.cr';
  const STORE = 'referencias-dipssha-v1';
  const PAGE_SIZE = 32;
  const $ = (selector, base = document) => base.querySelector(selector);
  const $$ = (selector, base = document) => [...base.querySelectorAll(selector)];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Una sola forma para el índice y la búsqueda. No se toca el texto de la fuente.
  const norm = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    // Retirar el prefijo únicamente ante un código completo. CIE-10 sin código conserva su significado.
    .replace(/\bcie ?10 ?(?=[a-z]\d{2}(?: ?\d)?\b)/g,'')
    .replace(/\b([a-z]\d\d) (\d)\b/g,'$1$2')
    .replace(/\bd m ?([12])\b/g,'dm$1');
  const arr = value => Array.isArray(value) ? value.filter(x => x !== null && x !== undefined) : value ? [value] : [];
  const textOf = value => typeof value === 'object' && value ? String(value.text ?? value.label ?? '') : String(value ?? '');
  // Algunos navegadores bloquean incluso el acceso a window.localStorage.
  // En ese caso la memoria solo dura mientras siga abierta esta página.
  const storageAccess = name => {
    const memory=new Map();
    return {
      getItem(key) {
        if(memory.has(key))return memory.get(key);
        try { return window[name].getItem(key); } catch { return null; }
      },
      setItem(key,value) {
        try { window[name].setItem(key,value); memory.delete(key); }
        catch { memory.set(key,value); }
      }
    };
  };
  const localStorage=storageAccess('localStorage'),sessionStorage=storageAccess('sessionStorage');
  const safeRead = (storage, key, fallback) => {
    try {
      const value=JSON.parse(storage.getItem(key));
      if(value===null||Array.isArray(fallback)&&!Array.isArray(value))return fallback;
      return value;
    } catch { return fallback; }
  };
  const safeWrite = (storage, key, value) => { try { storage.setItem(key, JSON.stringify(value)); } catch { /* Valor no serializable. */ } };
  const saved = safeRead(sessionStorage, `${STORE}:catalog`, {});
  const preferredSource = safeRead(localStorage,`${STORE}:source-order`,'');
  const state = {
    preferred: ['national','regional','htfc'].includes(preferredSource) ? preferredSource : '',
    directHash: window.ReferenceDocumentEntry?.kind==='card' ? location.hash : '',
    cards: [], topics: [], topicIndex: null, sources: [], sourceMap: new Map(), index: new Map(), filtered: [], visible: Math.max(PAGE_SIZE,Number(saved.visible)||PAGE_SIZE),
    favorites: new Set(safeRead(localStorage, `${STORE}:favorites`, [])),
    recent: safeRead(localStorage, `${STORE}:recent`, []),
    pendingDocumentChoice: '',
    review: null, previousReview: null, returnReview: null,
    query: typeof saved.query==='string' ? saved.query : '', specialty: saved.specialty || '', scope: saved.scope || '',
    titlesOnly:saved.titlesOnly===true, byText:saved.byText===true,
    priority: saved.priority || '', source: saved.source || '', mode: saved.mode || 'all',
    sort: saved.sort || (norm(saved.query)?'relevance':'name'), filtersOpen: saved.filtersOpen === true,
    scroll: Number(saved.scroll) || 0, ready: false, currentId: '', detailTab: 'summary',
    lastScreen: '', debounce: 0, toastTimer: 0, navigatingFromCatalog: false
  };
  const icons = {
    arrow:'<path d="M4 10h12m-5-5 5 5-5 5"/>', back:'<path d="M16 10H4m5-5-5 5 5 5"/>',
    star:'<path d="m10 2 2.35 4.76 5.25.76-3.8 3.7.9 5.23L10 14l-4.7 2.45.9-5.23-3.8-3.7 5.25-.76L10 2Z"/>',
    print:'<path d="M5 7V2h10v5M5 14H3V7h14v7h-2M5 11h10v7H5v-7Z"/><path d="M14 9h1"/>',
    copy:'<rect x="7" y="6" width="10" height="12" rx="1.5"/><path d="M4 14H3V2h10v1"/>',
    external:'<path d="M12 2h6v6m0-6L9 11M8 4H3v13h13v-5"/>',
    book:'<path d="M2 3.5c3-1 5.5-.5 8 1 2.5-1.5 5-2 8-1V17c-3-1-5.5-.5-8 1-2.5-1.5-5-2-8-1V3.5ZM10 5v13"/>',
    download:'<path d="M10 2v10m-4-4 4 4 4-4M3 13v4h14v-4"/>',
    clock:'<circle cx="10" cy="10" r="8"/><path d="M10 5v5l3 2"/>',
    check:'<path d="m4 10 4 4 8-9"/>',
    info:'<circle cx="10" cy="10" r="8"/><path d="M10 9v5m0-8v.2"/>',
    share:'<path d="M10 12V2m-4 4 4-4 4 4M5 8H3v10h14V8h-2"/>'
  };
  const icon = (name, cls = '') => `<svg class="${cls}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.info}</svg>`;
  const priorityType = (value,sourceId) => {
    const n = norm(String(value || '').replace(/,?\s*según este apartado de la fuente\.?/gi, ''));
    if (!n || /contradict|ver criterio|segun patologia/.test(n)) return '';
    // En la tabla odontológica, grado 3 «No Urgente» es consulta a cupo.
    if(sourceId==='R01'&&/^(?:3 )?(?:cita )?no urgente$/.test(n))return 'routine';
    // No convertir una negación en prioridad positiva por una subcadena.
    // Si el texto es ambiguo se mantiene la etiqueta documental sin inferir un nivel.
    if(/\b(?:no (?:es |se considera |requiere (?:atencion )?)?|sin )(?:urgentes?|urgencias?|prioridad|prioritari[oa]s?|preferentes?)\b/.test(n))return '';
    if(sourceId==='N19') {
      const urgent=/\burgente\b|\burgencia\b|emergencias/.test(n), grade3=/\bgrado 3\b/.test(n), grade12=/\bgrado [12]\b/.test(n);
      if((urgent&&(grade3||grade12||/consulta externa/.test(n)))||(grade3&&grade12)||(grade12&&/a cupo/.test(n)))return 'mixed';
      if(urgent)return 'urgent';
      if(grade3)return 'routine';
      if(grade12)return 'priority';
      if(/segun caso/.test(n))return 'mixed';
    }
    const outpatient = /consulta externa|consultas externas/.test(n);
    const acuteService = /urgencias|emergencias|servicio de emergencia|servicio emergencia/.test(n);
    const priority = /prioridad|prioritari|preferent/.test(n) || (!acuteService&&/\burgente\b/.test(n)) || (outpatient && /urgencia|urgente/.test(n));
    const routine = /cupo|ordinari|rutina|rutinari/.test(n);
    const conditional = /\bsi\b|segun|depend|cuando|en caso|en los casos|en aquellos|alternativa|\bo\b/.test(n);
    // El destino debe ser inequívoco: urgencia de consulta externa no significa Servicio de Urgencias.
    if (acuteService && (outpatient || routine || priority || conditional || n.length > 90)) return 'mixed';
    if (routine && priority) return 'mixed';
    if (acuteService) return 'urgent';
    if (priority) return 'priority';
    if (routine) return 'routine';
    return '';
  };
  function cardPriorityType(card) {
    const criteria=arr(card.criteria).map(textOf);
    const directUrgencies=criteria.length===1&&/^(?:referir|referencia|se refieren) (?:a|al) (?:servicio de )?(?:urgencias|emergencias)\.?$/.test(norm(criteria[0]));
    return priorityType([directUrgencies?'Servicio de Urgencias':card.route,card.priority].filter(Boolean).join('. '),card.sourceId);
  }
  const sourceFor = card => state.sourceMap.get(card.sourceId) || {id:card.sourceId || '', titulo:'Fuente documental', documentStatus:'unverified', alcance:card.scope || ''};
  function scopeType(card) {
    const source = sourceFor(card);
    if (/^N\d/.test(card.sourceId || '') || /nacional/i.test(source.alcance || card.scope || '')) return 'national';
    if (source.documentStatus === 'unverified' || /por documentar/i.test(card.scope || source.alcance || '')) return 'unverified';
    return 'regional';
  }
  function isReturnCard(card) { return /^(?:II\s*[-→a]\s*I|2\s*[-→a]\s*1)$/i.test(String(card.direction || '').trim()); }
  function statusBadge(source, card) {
    const status = source.documentStatus || (/^R/.test(source.id || '') ? 'regional' : 'review');
    const scope = card ? scopeType(card) : /^N/.test(source.id || '') ? 'national' : status === 'unverified' ? 'unverified' : 'regional';
    let html = `<span class="badge ${scope === 'regional' ? 'badge-regional' : scope === 'unverified' ? 'badge-unverified' : ''}">${scope === 'national' ? 'Nacional CCSS' : scope === 'unverified' ? 'Procedencia por documentar' : esc(source.shortLabel || 'Regional / servicio')}</span>`;
    if (status === 'review') html += '<span class="badge badge-review" title="Verifique la continuidad o actualización del documento antes de aplicar sus criterios.">Vigencia por confirmar</span>';
    if(!card&&source.indexingStatus==='documentOnly')html += '<span class="badge badge-review">PDF disponible · sin fichas clínicas todavía</span>';
    if (!card && source.indexingStatus === 'referenceOnly') html += '<span class="badge">Documento de consulta</span>';
    if (isReturnCard(card || {})) html += '<span class="badge badge-regional">Retorno a primer nivel</span>';
    return html;
  }
  const shortText = (value, max = 160) => { const v = String(value || '').replace(/\s+/g, ' ').trim(); return v.length > max ? v.slice(0, max - 1).trimEnd() + '…' : v; };
  const pageLabel = card => arr(card.pages).length ? `${arr(card.pages).length === 1 ? 'Pág.' : 'Págs.'} ${arr(card.pages).join(', ')}` : 'Ver sección en la fuente';
  function validURL(value) { try { const u = new URL(value, document.baseURI); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; } }
  function viewerURL(source, card) {
    const page = arr(card?.pages).find(p => Number.isInteger(Number(p)) && Number(p) > 0) || 1;
    return `./?screen=source&source=${encodeURIComponent(source.id)}&page=${encodeURIComponent(page)}&return=${encodeURIComponent(location.hash || '#fuentes')}`;
  }
  function saveCatalog(scroll = state.scroll) {
    state.scroll = scroll;
    safeWrite(sessionStorage, `${STORE}:catalog`, {
      query:state.query,titlesOnly:state.titlesOnly,byText:state.byText,specialty:state.specialty,scope:state.scope,priority:state.priority,source:state.source,
      mode:state.mode,sort:state.sort,filtersOpen:state.filtersOpen,scroll:state.scroll,visible:state.visible
    });
  }
  function announce(message) {
    const toast = $('#toast'); clearTimeout(state.toastTimer);
    toast.textContent = message; toast.hidden = false;
    state.toastTimer = setTimeout(() => { toast.hidden = true; }, 3700);
  }
  function syncTabs(mode) {
    const panel = $('#catalog-panel');
    for (const tab of $$('[data-list-mode]')) {
      const active = tab.dataset.listMode === mode;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      if (active && panel) panel.setAttribute('aria-labelledby',tab.id);
    }
  }
  function setMode(mode) {
    state.mode = mode; state.visible = PAGE_SIZE;
    syncTabs(mode);
    renderCatalog(); saveCatalog(0);
  }
  function populateFilters() {
    const searchable = state.cards.filter(card => isCatalogCard(card) && !isReturnCard(card));
    const specialties = new Set(searchable.flatMap(card => [card.specialty, ...(card.additionalSpecialties || [])]));
    const specialities = [...specialties].filter(Boolean).sort((a,b) => a.localeCompare(b, 'es'));
    $('#specialty-filter').innerHTML = '<option value="">Todas las especialidades</option>' + specialities.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    const usedSources = new Set(state.cards.filter(isCatalogCard).map(card => card.sourceId));
    const scopes = new Set(state.cards.filter(isCatalogCard).map(scopeType));
    $('#scope-filter').innerHTML = '<option value="">Todos los alcances</option>' + [['national','Nacional CCSS'],['regional','Regional y de servicio'],['unverified','Procedencia por documentar']].filter(([value])=>scopes.has(value)).map(([value,label])=>`<option value="${value}">${label}</option>`).join('');
    if(state.scope&&!scopes.has(state.scope))state.scope='';
    if(!specialties.has(state.specialty))state.specialty='';
    if(!['urgent','routine','priority'].includes(state.priority))state.priority='';
    if(!['favorites','recent','all'].includes(state.mode))state.mode='all';
    if(!['name','specialty','relevance'].includes(state.sort))state.sort='name';
    if(state.source&&!usedSources.has(state.source))state.source='';
    $('#source-filter').innerHTML = `<option value="">Todos (${usedSources.size} con fichas)</option>` + state.sources.filter(s => usedSources.has(s.id)).map(s => `<option value="${esc(s.id)}">${esc(s.id+' · '+(s.shortLabel || s.tema || shortText(s.titulo, 45)))}</option>`).join('');
    $('#source-coverage-label').textContent = `${usedSources.size} documentos tienen fichas en el buscador. El registro completo contiene ${state.sources.length}; los ${state.sources.length-usedSources.size} restantes no tienen fichas incorporadas.`;
    $('#source-registry-link').textContent = `Ver el registro de los ${state.sources.length} documentos y su disponibilidad`;
    $('#header-source-count').textContent = state.sources.length;
    $('#all-count').textContent = state.topics.filter(topic => topic.cards.some(c => isCatalogCard(c)&&!isReturnCard(c))).length;
    syncControls(); updateFavoriteCounts();
  }
  function syncControls() {
    syncSortOptions();
    $('#search').value = state.query; $('#specialty-filter').value = state.specialty;
    $('#scope-filter').value = state.scope; $('#priority-filter').value = state.priority;
    $('#source-filter').value = state.source; $('#sort-order').value = state.sort;
    $('#filter-toggle').setAttribute('aria-expanded', String(state.filtersOpen));
    $('#filter-fields').hidden = !state.filtersOpen;
    $('.source-coverage').hidden = !state.filtersOpen;
    $('#source-preference').value = state.preferred || '';
    $('#clear-search').hidden = !state.query;
    syncTabs(state.mode);
  }
  function syncSortOptions() {
    const search=Boolean(norm(state.query)), recent=state.mode==='recent';
    if(!recent&&((state.sort==='relevance'&&!search)||(state.sort==='specialty'&&state.specialty)))state.sort='name';
    $('#sort-order').innerHTML=(search?'<option value="relevance">Coincidencia</option>':'')+(!state.specialty?'<option value="specialty">Especialidad</option>':'')+'<option value="name">Patología A a Z</option>';
    $('#sort-order').value=state.sort;
    const fixed=recent||(!search&&Boolean(state.specialty));
    $('#sort-control').hidden=fixed;$('#sort-fixed').hidden=!fixed;
    $('#sort-fixed').textContent=recent?'Últimas consultadas':'Patología A a Z';
  }
  function buildIndex(card) {
    const title = norm(card.name);
    const specialty = norm([card.specialty, ...(card.additionalSpecialties || [])].join(' '));
    const topic=state.topicIndex.byCard.get(card.id);
    const aliasText = [...arr(card.aliases),topic?.name,...(topic?.cards||[]).map(member=>member.name)].join(' ');
    const aliases = norm(aliasText);
    const details = [card.priority,...arr(card.criteria).map(textOf),...arr(card.studies).map(textOf),...arr(card.prior).map(textOf),...arr(card.notes).map(textOf),card.fullText,card.context];
    const full = norm([card.name,specialty,aliases,...details].filter(Boolean).join(' '));
    const heading = norm(topic?.name || card.name);
    // Los alias solo existen en el índice. Nunca se sustituyen términos en la ficha.
    const words = new Set(full.split(' '));
    for(const word of searchForm(full).split(' '))words.add(word);
    // El pronombre «les» no acredita la presencia de la sigla LES en la fuente.
    if(words.has('les')&&![card.name,card.specialty,...(card.additionalSpecialties||[]),aliasText,...details]
      .some(value=>/\bL[.\s]*E[.\s]*S\b/.test(value)))words.delete('les');
    const codes=[...new Set(full.match(/\b[a-z]\d{3,4}\b/g)||[])];
    // Un alias del título pesa más que una mención incidental en el cuerpo.
    // Buscar «asma» también encuentra «asmática». Evitar que el final de
    // «melasma» o «cloasma» se interprete como una mención a asma.
    if(/\basmatic[ao]s?\b/.test(full))words.add('asma');
    const shortHeading=searchForm(heading).replace(/\basmatic[ao]s?\b/g,'asma');
    return {title,heading,shortHeading,specialty,aliases,full,words,codes,
      shortTitle:searchForm(title),shortSpecialty:searchForm(specialty),shortAliases:searchForm(aliases)};
  }
  // El mismo vocabulario de búsqueda se aplica al texto indexado y a la consulta.
  // Se conservan las palabras originales, las prioridades y el contenido de cada fuente.
  function searchForm(text) {
    return text
      .replace(/\b(?:d m|i r a|i c c|e a p|t e a|e p i|e i s a m|r m c|h p b|h b p|e p o c|i t u|i v u|i a m|v i h|h i v|o g a|o r l|t a c|e c g|e r c|h t a|a c v|t e p|t d a h|i r c|s o p|l e s|o m a|e r g e|s t c|e v c|t v p|h d a)\b/g,m=>m.replaceAll(' ',''))
      .replace(/\b(?:hbp|hiperplasia (?:prostatica benigna|benigna de (?:la )?prostata))\b/g,'hpb')
      .replace(/\benfermedad pulmonar obstructiva cronica\b/g,'epoc')
      .replace(/\b(?:ivu|infeccion(?:es)? (?:del tracto urinario|de (?:las )?vias urinarias|urinarias?))\b/g,'itu')
      .replace(/\binfarto agudo del? miocardio\b/g,'iam')
      .replace(/\b(?:hiv|virus de (?:la )?inmunodeficiencia humana)\b/g,'vih')
      .replace(/\b(?:evento|accidente) cerebrovascular(?:es)?\b/g,'acv')
      .replace(/\btromboembolismo pulmonar\b/g,'tep')
      .replace(/\b(?:trastorno (?:por |de )?)?deficit de atencion (?:con o sin|con|e) hiperactividad\b/g,'tdah')
      .replace(/\bodontologia general avanzada\b/g,'oga')
      .replace(/\botorrinolaringologia\b/g,'orl')
      .replace(/\btomografia axial computari[sz]ada\b/g,'tac')
      .replace(/\belectrocardiogramas?\b/g,'ecg')
      .replace(/\benfermedad renal cronica\b/g,'erc')
      .replace(/\bhipertension arterial\b/g,'hta')
      .replace(/\b(?:diabetes(?: mellit[ua]s)?|dm) (?:tipo )?(?:1|i) (?:y|o) (?:2|ii)\b/g,'dm1 dm2')
      .replace(/\b(?:diabetes(?: mellit[ua]s)? |dm ?)(?:tipo )?(?:ii|2)\b/g,'dm2')
      .replace(/\b(?:diabetes(?: mellit[ua]s)? |dm ?)(?:tipo )?(?:i|1)\b/g,'dm1')
      .replace(/\b(?:ca|c a)(?= (?:de )?mama\b)/g,'cancer')
      .replace(/\bcefaleas\b/g,'cefalea')
      .replace(/\bnodulos?\s+(?:de (?:la )?tiroides|tiroideos?)\b/g,'nodulo tiroideo')
      .replace(/\bnodulos\b/g,'nodulo').replace(/\btiroideos\b/g,'tiroideo')
      .replace(/\bcalculos? renal(?:es)?\b/g,'litiasis renal')
      .replace(/\b(?:dolor(?:es)? lumbar(?:es)?|lumbalgias?|lumbagos?)\b/g,'lumbalgia');
  }
  // Sugerencias de texto separadas de los códigos efectivamente transcritos.
  // Los identificadores de documento solo se consultan con el filtro de fuente.
  function topicHint(code) {
    return new Map([['n20','litiasis renal'],['n200','litiasis renal'],
      ['m545','lumbalgia'],['m542','dolor cervical'],['e11','diabetes']]).get(code)||'';
  }
  function filterCards(overrides = {}) {
    const selected = {...state,...overrides};
    selected.query=norm(selected.query);
    const query=searchForm(selected.query);
    if(query.length===1)return [];
    const expanded = query.replace(/\bdolor(?:es)? de espalda\b/g,'lumbalgia')
      .replace(/\burolitiasis\b/g,'litiasis renal')
      .replace(/\bsangre en (?:la )?orina\b/g,'hematuria')
      .replace(/\bdolor(?:es)? de cabeza\b/g,'cefalea')
      .replace(/\b(?:presion|tension) (?:arterial )?(?:alta|elevada)\b/g,'hipertension');
    const searches = [...new Set([expanded,query])].map(value=>({value,tokens:[...new Set(value.split(' ').filter(Boolean))]}));
    const exactWord = new Set(['ira','icc','eap','tea','epi','acv','tdah','tep','asma','erc','hta','dm1','dm2','vih','epoc','oga','itu','iam','rmc','eisam','orl','tac','ecg','hpb','ca','cancer','lumbalgia','irc','sop','les','oma','erge','stc','evc','tvp','hda']);
    const isWhole=t=>t.length<=2||exactWord.has(t)||/^[a-z]\d{2,4}$/.test(t);
    const matches=(idx,t)=>idx.words.has(t) || (!isWhole(t) && idx.full.includes(t));
    const scores = new Map();
    const scoreMatch=(index,search)=>{
      const {tokens,value}=search;
      if(!tokens.every(t=>matches(index,t)))return null;
      // Las etiquetas y el orden usan las mismas equivalencias y límites de palabra
      // que el filtro. Una sigla incluida en otra palabra no identifica el título.
      const contains=(text,t)=>isWhole(t)?text.split(' ').includes(t):text.includes(t);
      const inField=(original,short,t)=>contains(original,t)||contains(short,t);
      const inTitle=t=>inField(index.title,index.shortTitle,t);
      const inAlias=t=>inField(index.aliases,index.shortAliases,t);
      const inSpecialty=t=>inField(index.specialty,index.shortSpecialty,t);
      const headings=[index.heading,index.title,index.shortHeading,index.shortTitle];
      const exact=headings.includes(value);
      const direct=exact||headings.some(title=>tokens.every(t=>contains(title,t)));
      const titleScore=exact?1200:direct?(headings.some(title=>title.startsWith(value))?900:750):0;
      const kind=direct?'title':tokens.every(inSpecialty)?'specialty':tokens.every(inAlias)?'alias':'body';
      const score=titleScore+(kind==='alias'?400:kind==='specialty'?350:0)+tokens.reduce((n,t)=>n+(inTitle(t)?40:0)+(inAlias(t)?25:0)+(inSpecialty(t)?18:0),0);
      return {score,kind,expansion:value===query?'':value,tokens};
    };
    const pinnedIds=new Set(showSpecialtyGeneralAccess(selected)?specialtyGeneralRequirements(selected.cards,selected,selected.sourceMap).map(card=>card.id):[]);
    const recentOrder = new Map(selected.recent.map((id,i) => [id,i]));
    const favoriteTopics=new Set([...selected.favorites].filter(id=>selected.cards.some(card=>card.id===id&&isCatalogCard(card))).map(id=>selected.topicIndex.byCard.get(id)?.id));
    let cards = selected.cards.filter(card => {
      if (!isCatalogCard(card)) return false;
      if (!includeGeneralSearchResult(card,selected)) return false;
      if (pinnedIds.has(card.id)) return false;
      if (selected.returnsOnly ? !isReturnCard(card) : isReturnCard(card) && !selected.source && selected.mode==='all') return false;
      if (selected.mode === 'favorites' && !favoriteTopics.has(selected.topicIndex.byCard.get(card.id)?.id)) return false;
      if (selected.mode === 'recent' && !recentOrder.has(card.id)) return false;
      if (selected.specialty && card.specialty !== selected.specialty && !card.additionalSpecialties?.includes(selected.specialty)) return false;
      if (selected.scope && scopeType(card) !== selected.scope) return false;
      if (selected.source && card.sourceId !== selected.source) return false;
      if (selected.priority && cardPriorityType(card) !== selected.priority && !(cardPriorityType(card) === 'mixed' && (selected.priority === 'urgent' ? /urgenc|emergenc|inmediat/ : selected.priority === 'priority' ? /prioridad|prioritari|preferent/ : /cupo|ordinari|rutina|rutinari/).test(norm(card.priority)))) return false;
      const idx = selected.index.get(card.id);
      if(!query)return true;
      const best=searches.map(search=>scoreMatch(idx,search)).filter(Boolean).sort((a,b)=>b.score-a.score)[0];
      if(best)scores.set(card.id,best);
      return Boolean(best);
    });
    cards.sort((a,b) => {
      if (selected.mode === 'recent') return recentOrder.get(a.id) - recentOrder.get(b.id);
      if (selected.sort === 'relevance' && query) return (scores.get(b.id).score-scores.get(a.id).score) || a.name.localeCompare(b.name,'es');
      if (selected.sort === 'name') return a.name.localeCompare(b.name,'es') || a.specialty.localeCompare(b.specialty,'es');
      return a.specialty.localeCompare(b.specialty,'es') || a.name.localeCompare(b.name,'es') || a.sourceId.localeCompare(b.sourceId,'es');
    });
    const grouped=groupResults(cards,selected.topicIndex,selected.sourceMap,selected.mode==='recent');
    if(query)for(const hit of grouped){
      hit.match=hit.matchingCards.map(member=>scores.get(member.id)).sort((a,b)=>b.score-a.score)[0];
    }
    return orderCatalogTopics(grouped,selected);
  }
  function cardHTML(card) {
    const topic=card.topic;
    const members=state.source?card.matchingCards:state.scope?card.allCards.filter(item=>scopeType(item)===state.scope):card.allCards;
    const multiple=members.length>1;
    const matchLabel=({body:'Mención en el texto',specialty:'Coincide con la especialidad',alias:'Término asociado'})[card.match?.kind]||'';
    const preferred=state.preferred;
    const inOrder=member=>preferred==='htfc'?['R02','R03','R04'].includes(member.sourceId):scopeType(member)===preferred;
    const hasPreferred=!preferred||members.some(inOrder);
    const noPreferred=hasPreferred||state.source||state.scope?'':preferred==='national'?'Este tema solo tiene fuentes regionales o de servicio.':preferred==='regional'?'Este tema solo tiene fuentes nacionales.':'Sin fuente propia del Hospital Tony Facio para este tema.';
    const ids=[...new Set([...members].sort((a,b)=>Number(inOrder(b))-Number(inOrder(a))).map(m=>m.sourceId))];
    const origin=card.sharedName?multiple?ids.join(' · '):card.sourceId+' · '+pageLabel(card):'';
    const source = sourceFor(card), priority = cardPriorityType(card);
    const coverage=generalRequirementsCoverage(card.matchingCards,state.cards);
    const favoriteId=card.allCards.find(member=>state.favorites.has(member.id))?.id, favorite=Boolean(favoriteId);
    const excerpt = multiple ? [...new Set(ids.map(id=>id==='R01'?'Guía regional':['R02','R03','R04'].includes(id)?'Hospital Tony Facio':'Nacional CCSS'))].join(' · ') : card.context || textOf(arr(card.criteria)[0]) || textOf(arr(card.prior)[0]) || shortText(card.fullText);
    const sourceCount=new Set(members.map(member=>member.sourceId)).size;
    const matchedCount=card.matchingCards.length;
    const label=sourceCount>1?`${sourceCount} documentos`:`${members.length} apartados`;
    const outside=card.allCards.length-members.length;
    const extraSources=outside?`<p class="topic-source-summary">${outside===1?'Hay otro apartado':'Hay '+outside+' apartados'} fuera del filtro. ${state.source?'La ficha permite cambiar de documento.':'Puede ver todas las fuentes al abrir el tema.'}</p>`:'';

    const priorityLabel = priority === 'urgent' ? 'Urgencias' : priority === 'priority' ? 'Atención prioritaria' : priority === 'routine' ? 'A cupo' : priority === 'mixed' ? 'Ver prioridad según el caso' : '';
    const badges=multiple?`<span class="badge">${label}</span><span class="badge badge-choice">${sourceCount>1?'Elegir documento':'Elegir apartado'}</span>`:`${statusBadge(source,card)}${priorityLabel ? `<span class="badge badge-${priority}">${priorityLabel}</span>`:''}`;
    return `<article class="result-card"><a class="card-main" href="#ficha/${encodeURIComponent(card.id)}" data-card-link="${esc(card.id)}"><div class="card-specialty"><span class="specialty-dot"></span>${esc(topic.specialty)}</div><h3>${esc(topic.name)}</h3>${origin?`<span class="match-source">${esc(origin)}</span>`:''}${matchLabel?`<span class="match-label">${esc(matchLabel)}</span>`:''}${noPreferred?`<p class="other-scope">${esc(noPreferred)}</p>`:''}${excerpt ? `<p class="card-excerpt">${esc(shortText(excerpt,185))}</p>` : ''}<div class="card-badges">${badges}</div>${coverage.label?`<p class="requirements-included">${icon('check')}${esc(coverage.label)}</p>`:''}${multiple?`<p class="topic-source-summary">${matchedCount<members.length?`${matchedCount} de ${members.length} apartados coinciden con los filtros.`:'Cada apartado conserva sus propios criterios.'}</p>`:''}${extraSources}</a><button type="button" class="favorite-toggle${favorite?' is-favorite':''}" data-favorite="${esc(favoriteId||card.id)}" aria-label="${favorite?'Quitar de favoritas':'Guardar en favoritas'}: ${esc(topic.name)}" aria-pressed="${favorite}">${icon('star')}</button><div class="card-footer"><span>${multiple?esc(ids.join(' · ')):`${esc(card.sourceId)} · ${esc(pageLabel(card))}`}</span><a class="open-card" href="#ficha/${encodeURIComponent(card.id)}" data-card-link="${esc(card.id)}">${multiple?'Consultar criterios':'Revisar ficha'} ${icon('arrow')}</a></div></article>`;
  }
  function renderSpecialtyGeneral(cards) {
    const panel=$('#specialty-general');
    panel.hidden=!cards.length;
    if(!cards.length){panel.innerHTML='';return;}
    panel.innerHTML=`<div class="specialty-general-heading">${icon('book')}<div><p class="eyebrow">Antes de preparar la referencia</p><h3 id="specialty-general-title">Requisitos generales de ${esc(state.specialty)}</h3></div></div><p class="specialty-general-intro">Consulta adicional de la especialidad. Estos requisitos también se incluyen dentro de cada ficha que utiliza el mismo documento y la misma ruta de referencia.</p><div class="specialty-general-sources">${cards.map(card=>{
      const source=sourceFor(card);
      return `<article class="specialty-general-source"><div class="specialty-general-source-header"><h4>Fuente ${esc(source.id)}</h4><div class="card-badges">${statusBadge(source,card)}</div></div><p>${esc(shortText(source.titulo,180))}</p><p class="specialty-general-pages">${esc(pageLabel(card))}${card.direction&&card.direction!=='I-II'?` · Ruta ${esc(card.direction)}`:''}</p><a class="button button-secondary" href="#ficha/${encodeURIComponent(card.id)}" data-card-link="${esc(card.id)}">Revisar requisitos ${icon('arrow')}</a></article>`;
    }).join('')}</div>`;
  }
  // Solo se transmite el número de coincidencias. No se vuelve a contar
  // la búsqueda al redibujar las tarjetas o volver desde una referencia.
  function measureSearch(){
    clearTimeout(state.searchTimer);
    const key=norm(state.query);
    state.finalizeSearch=null;
    if(!key){state.countedQuery='';return;}
    if(key===state.countedQuery)return;
    state.finalizeSearch=()=>{
      state.finalizeSearch=null;
      if(!state.ready||state.lastScreen!=='catalog'||document.hidden||key!==state.renderedQuery||key!==norm(state.query))return;
      state.countedQuery=key;
      window.trackReferenceEvent?.('catalog_search',{result_count:state.filtered.length});
    };
    state.searchTimer=setTimeout(()=>state.finalizeSearch?.(),800);
  }
  function renderCatalog(append = false) {
    if(!norm(state.query)){state.finalizeSearch=null;state.countedQuery='';}
    if (!state.ready) return;
    syncSortOptions();
    if (!append) {
      const results=filterCards();
      state.renderedQuery=norm(state.query);
      // Aplicar la elección a los temas completos antes de paginar, sin alterar
      // las fuentes, el orden elegido ni la consulta escrita.
      const titles=results.filter(hit=>hit.match?.kind==='title');
      const others=results.length-titles.length;
      const mixed=titles.length>0&&others>0;
      if(!mixed)state.titlesOnly=false;
      state.filtered=state.titlesOnly?titles:results;
      $('#match-options').hidden=!mixed;
      $('#match-breakdown').textContent=titles.length+' en títulos · '+others+(others===1?' coincidencia adicional':' coincidencias adicionales');
      const button=$('#titles-only');
      button.hidden=!mixed;
      button.setAttribute('aria-pressed',String(state.titlesOnly));
      button.textContent=state.titlesOnly?'Ver todos ('+results.length+')':'Solo títulos ('+titles.length+')';
      const names=new Map();
      for(const hit of results){
        const key=norm(hit.topic.name),previous=names.get(key);
        if(previous)previous.sharedName=hit.sharedName=true;
        else names.set(key,hit);
      }
    }
    const grid = $('#results-grid'), visible = state.filtered.slice(0,state.visible);
    grid.innerHTML = visible.map(cardHTML).join('');
    state.reading?.mark(grid,visible);
    grid.setAttribute('aria-busy','false');
    const count = state.filtered.length, total = state.topics.filter(topic => topic.cards.some(c => isCatalogCard(c)&&!isReturnCard(c))).length;
    const name = state.mode === 'favorites' ? 'Sus fichas favoritas' : state.mode === 'recent' ? 'Consultadas recientemente' : state.specialty || 'Criterios de referencia';
    $('#results-title').textContent = name;
    const general=showSpecialtyGeneralAccess(state)?specialtyGeneralRequirements(state.cards,state,state.sourceMap):[];
    renderSpecialtyGeneral(general);
    $('#result-count').textContent = general.length?`${count.toLocaleString('es-CR')} ${count===1?'tema':'temas'} · ${general.length} ${general.length===1?'documento de requisitos generales':'documentos de requisitos generales'}`:count === 1 ? '1 tema disponible' : `${count.toLocaleString('es-CR')} temas${count !== total ? ' encontrados' : ' disponibles'}`;
    $('#empty-state').hidden = count > 0; grid.hidden = count === 0;
    const expansion=state.filtered.find(item=>item.match?.expansion)?.match?.expansion?.replace(/\bhipertension\b/g,'hipertensión');
    const notes=[];
    if(state.byText&&count)notes.push('Resultados por texto. La sugerencia temática no confirma una equivalencia clínica ni un código CIE-10.');
    if(expansion)notes.push('También se buscaron coincidencias con «'+expansion+'».');
    $('#match-note').hidden=!notes.length;
    $('#match-note').textContent=notes.join(' ');
    const otherScopes=!count && state.scope ? filterCards({scope:''}) : [];
    const otherSources=!count && state.source ? filterCards({source:''}) : [];
    const otherDocuments=!count&&state.source&&state.scope&&!otherScopes.length&&!otherSources.length
      ? filterCards({scope:'',source:''}) : [];
    const countText=n=>n+' '+(n===1?'tema':'temas');
    $('#empty-remove-limits').hidden=!otherDocuments.length;
    $('#empty-remove-limits').textContent='Quitar ambos filtros y ver '+countText(otherDocuments.length);
    $('#empty-remove-scope').hidden=!otherScopes.length;
    $('#empty-remove-scope').textContent='Ver '+countText(otherScopes.length)+(state.scope==='national'?(otherScopes.length===1?' regional o de servicio':' regionales o de servicio'):state.scope==='regional'?(otherScopes.length===1?' nacional':' nacionales'):' de otros alcances');
    $('#empty-remove-source').hidden=!otherSources.length;
    $('#empty-remove-source').textContent='Ver '+countText(otherSources.length)+' de otros documentos';
    // Una errata puede ser parte de un título compuesto. Solo proponer
    // correcciones presentes en el catálogo, sin modificar la consulta.
    const typed=norm(state.query);
    // Separar el retorno al primer nivel sin cambiar el número de referencias.
    // Con el filtro Documento, los retornos ya se incluyen con su distintivo.
    const returnsFor=query=>state.mode==='all'&&!state.source&&query.length>1
      ?filterCards({query,cards:state.cards.filter(isReturnCard),returnsOnly:true}):[];
    const returns=returnsFor(typed).filter(hit=>!count||hit.match.kind==='title');
    const returnPanel=$('#return-matches');
    returnPanel.hidden=!returns.length;
    returnPanel.innerHTML=returns.length?'<strong>Contrarreferencias al primer nivel</strong>'+returns.map(card=>{
      const name=shortText(card.name.replace(/^Contrarreferencia:\s*/i,''),82);
      return '<p><a class="button button-secondary" data-card-link="'+esc(card.id)+'" href="#ficha/'+encodeURIComponent(card.id)+'">'+esc(name)+' · '+esc(card.sourceId)+' · '+esc(pageLabel(card))+'</a></p>';
    }).join(''):'';
    const codes=typed.match(/\b[a-z]\d{2,4}\b/g)||[];
    const sugar=/^(?:azucar|glucosa|glicemia|glucemia) (?:alta|elevada)$/.test(typed);
    state.suggestByText=false;
    let suggestion='';
    if(!count&&!codes.length&&!sugar&&!otherScopes.length&&!otherSources.length&&!otherDocuments.length&&typed.length<=72&&/[a-z]{5}/.test(typed)){
      const oneEdit=(a,b)=>{
        if(Math.abs(a.length-b.length)>1||a===b)return false;
        if(a.length<b.length)[a,b]=[b,a];
        let i=0;
        while(i<b.length&&a[i]===b[i])i++;
        if(a.length>b.length)return a.slice(i+1)===b.slice(i);
        return a.slice(i+1)===b.slice(i+1)||(a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2));
      };
      const candidates=filterCards({query:''});
      const dictionary=new Map();
      for(const {topic} of candidates){
        for(const term of (topic.name+' '+topic.specialty).match(/[a-záéíóúñü]{4,25}/gi)||[]){
          dictionary.set(norm(term),term.toLocaleLowerCase('es'));
        }
      }
      const parts=typed.split(' ');
      const unknown=parts.filter(token=>token.length>=5&&!dictionary.has(token));
      if(unknown.length===1){
        const options=[...dictionary].filter(([word])=>oneEdit(unknown[0],word));
        if(options.length===1){
          const proposed=parts.map(word=>dictionary.get(word)||(word===unknown[0]?options[0][1]:word)).join(' ');
          if(filterCards({query:proposed}).length)suggestion=proposed;
        }
      }
    }
    $('#empty-suggestion').hidden=!suggestion;
    $('#empty-suggestion').value=suggestion;
    $('#empty-suggestion').textContent='Buscar «'+suggestion+'»';
    const priorityLabels={urgent:'Urgencias',priority:'Consulta prioritaria',routine:'Consulta a cupo'};
    const withoutPriority=!count&&state.priority?filterCards({priority:''}).length:0;
    $('#empty-remove-priority').hidden=!withoutPriority;
    $('#empty-remove-priority').textContent=`Quitar ${priorityLabels[state.priority]||'filtro de atención'} y ver ${withoutPriority} ${withoutPriority===1?'tema':'temas'}`;
    if (state.mode === 'favorites') {
      $('#empty-title').textContent = 'Sus favoritas, a un toque';
      $('#empty-copy').textContent = state.favorites.size ? 'No hay favoritas que coincidan con estos filtros.' : 'Marque la estrella de una ficha para encontrarla aquí cuando la necesite.';
    } else if (state.mode === 'recent') {
      $('#empty-title').textContent = 'Aquí verá sus últimas consultas';
      $('#empty-copy').textContent = state.recent.length ? 'Ninguna ficha reciente coincide con estos filtros.' : 'Abra una ficha y quedará disponible en esta sección.';
    } else {
      $('#empty-title').textContent = [state.specialty,state.scope,state.priority,state.source].some(Boolean)?'No hay temas con estos filtros':'No encontramos esa búsqueda';
      $('#empty-copy').textContent = withoutPriority?`El filtro ${priorityLabels[state.priority]} está activo. Al quitarlo ${withoutPriority===1?'aparece':'aparecen'} ${withoutPriority} ${withoutPriority===1?'tema':'temas'}; se conservan la búsqueda y los demás filtros. Las fichas sin prioridad explícita no aparecen al filtrar por tipo de atención.`:state.query.trim()?`La búsqueda requiere que coincidan todas las palabras${state.specialty?` dentro de ${state.specialty}`:''}. Escriba el nombre completo tal como figura en el documento o quite algún filtro.${general.length?' Los requisitos generales de la especialidad siguen disponibles arriba; el resultado de cero corresponde a las fichas específicas.':''} Una ausencia en el catálogo no determina que la referencia no corresponda.`:'Pruebe con otro término o quite algún filtro. Una ausencia en el catálogo no determina que la referencia no corresponda.';
    }
    if(otherDocuments.length){
      $('#empty-copy').textContent='Hay coincidencias al quitar los filtros de alcance y documento. La búsqueda y los demás filtros se conservan.';
    }else if(otherScopes.length||otherSources.length){
      $('#empty-copy').textContent=otherScopes.length
        ? 'El alcance seleccionado oculta resultados. Puede consultarlos sin perder su búsqueda ni los demás filtros.'
        : 'Hay resultados en otros documentos. Puede quitar solo el filtro de documento.';
    }
    // Si una combinación de filtros deja la búsqueda sin resultados, ofrecer
    // recuperarla sin borrar lo escrito ni modificar en silencio la selección.
    state.rescueSearch=false;
    if(!count&&typed&&!suggestion&&!otherScopes.length&&!otherSources.length&&!otherDocuments.length&&!withoutPriority&&
      (state.mode!=='all'||state.specialty||state.priority||state.scope||state.source)){
      const any=filterCards({mode:'all',specialty:'',priority:'',scope:'',source:''});
      if(any.length){
        state.rescueSearch=true;
        $('#empty-remove-limits').hidden=false;
        $('#empty-remove-limits').textContent='Buscar en todo el catálogo ('+countText(any.length)+')';
        $('#empty-copy').textContent='Hay coincidencias en el resto del catálogo. Puede consultarlas sin borrar su búsqueda.';
      }
    }
    if(!count && typed.length===1){
      $('#empty-title').textContent='Complete la búsqueda';
      $('#empty-copy').textContent='Escriba al menos dos caracteres para buscar un término o código.';
    }else if(!count && (codes.length===1||sugar) && !state.rescueSearch && !otherScopes.length && !otherSources.length && !otherDocuments.length && !withoutPriority){
      // Si se escribió un término junto al código, prevalece ese texto. No
      // sustituirlo por otro tema ni eliminar los filtros sin que se solicite.
      const term=typed.split(' ').filter(token=>token!==codes[0]).join(' ');
      const hint=sugar?'diabetes':term||topicHint(typed);
      const alternatives=hint&&hint.length<=72&&/[a-z]{2}/.test(hint)?filterCards({query:hint}).length:0;
      $('#empty-title').textContent=sugar?'Sin coincidencias para esta expresión':term?'No se encontró la combinación de código y texto':'No se encontró ese código en esta selección';
      $('#empty-copy').textContent=sugar?'Puede consultar temas relacionados. Esta sugerencia no establece un diagnóstico.':
        'La cobertura de CIE-10 es parcial. Los identificadores de documentos se consultan con el filtro Documento. La ausencia de resultados no descarta un criterio de referencia.';
      if(alternatives){
        state.suggestByText=true;
        $('#empty-suggestion').hidden=false;
        $('#empty-suggestion').value=hint;
        $('#empty-suggestion').textContent='Buscar por texto «'+hint+'» ('+countText(alternatives)+')';
        if(!sugar)$('#empty-copy').textContent+=' La sugerencia temática no acredita una asociación oficial con ese código.';
      }
    }
    // Ofrecer una búsqueda explícita, nunca contabilizar códigos más largos como el buscado.
    const choices=$('#code-prefixes');
    choices.hidden=true;
    choices.innerHTML='';
    if(!count&&!state.rescueSearch&&!otherScopes.length&&!otherSources.length&&!otherDocuments.length&&!withoutPriority){
      if(returns.length){
        $('#empty-title').textContent='Sin resultados para enviar una referencia';
        $('#empty-copy').textContent='Los enlaces de contrarreferencia corresponden al retorno al primer nivel.';
        $('#empty-suggestion').hidden=true;
      }else if(/^[a-z]\d{2}$/.test(typed)){
        const options=[];
        const candidates=state.cards.filter(card=>state.index.get(card.id).codes.some(code=>code.startsWith(typed)));
        const possible=new Set(candidates.flatMap(card=>state.index.get(card.id).codes).filter(code=>code.startsWith(typed)));
        for(const code of [...possible].sort()){
          const matches=filterCards({query:code,cards:candidates});
          if(!matches.length&&!returnsFor(code).length)continue;
          const label=matches.some(hit=>!isReturnCard(hit))?'':' · Contrarreferencia';
          options.push('<button type="button" class="button button-secondary" value="'+code.toUpperCase()+'">'+code.toUpperCase()+label+'</button>');
        }
        if(options.length){
          choices.hidden=false;
          choices.innerHTML='<p>Códigos del catálogo que empiezan por '+typed.toUpperCase()+'. Seleccione uno para buscarlo.</p><div class="empty-actions">'+options.join('')+'</div>';
        }
      }
    }
    $('#load-more').hidden = count <= state.visible;
    const more=Math.max(0,Math.min(PAGE_SIZE,count-state.visible));
    $('#load-more').textContent = `Mostrar ${countText(more)} más`;
    const filters = [state.specialty,state.scope,state.priority,state.source].filter(Boolean).length;
    $('#active-filters-count').textContent = filters; $('#active-filters-count').hidden = !filters;
    $('#reset-filters').hidden = !filters && !typed;
    const activeFilters=[['query','Búsqueda',typed?state.query:''],['specialty','Especialidad',state.specialty],['scope','Alcance',({national:'Nacional CCSS',regional:'Regional y de servicio',unverified:'Procedencia por documentar'})[state.scope]],['priority','Atención',priorityLabels[state.priority]],['source','Documento',state.source?`${state.source} · ${sourceFor({sourceId:state.source}).shortLabel||shortText(sourceFor({sourceId:state.source}).titulo,48)}`:'']].filter(([, ,value])=>value);
    $('#active-filter-list').hidden=!activeFilters.length;
    $('#active-filter-list').innerHTML=activeFilters.map(([key,label,value])=>`<button type="button" class="active-filter" data-remove-filter="${key}" aria-label="Quitar filtro de ${esc(label.toLowerCase())}: ${esc(value)}"><span>${esc(label)}: <strong>${esc(value)}</strong></span><span aria-hidden="true">×</span></button>`).join('');
    syncControls();
  }
  function updateFavoriteCounts() { $('#favorite-count').textContent = uniqueTopicCount(state.favorites,state.topicIndex) || ''; }
  function toggleFavorite(id) {
    const members=state.topicIndex.byCard.get(id)?.cards.filter(isCatalogCard) || [{id}];
    const wasFavorite=members.some(card=>state.favorites.has(card.id));
    if(wasFavorite)members.forEach(card=>state.favorites.delete(card.id));else state.favorites.add(id);
    safeWrite(localStorage, `${STORE}:favorites`, [...state.favorites]); updateFavoriteCounts();
    if (!$('#detail-screen').hidden) updateDetailFavorite();
    if (!$('#catalog-screen').hidden) {
      // Al repintar se pierde el botón que tenía el foco. Si se quitó el último
      // elemento de Favoritas, elegir el anterior o la pestaña ya activa.
      const selector='#results-grid [data-favorite]';
      const position=$$(selector).indexOf(document.activeElement);
      renderCatalog();
      if(position>=0){
        const buttons=$$(selector);
        (buttons[Math.min(position,buttons.length-1)]||$('#tab-favorites'))?.focus({preventScroll:buttons.length>0});
      }
    }
    announce(!wasFavorite ? 'Tema guardado en favoritas.' : 'Tema retirado de favoritas.');
  }
  function updateDetailFavorite() {
    const button = $('#detail-favorite'); if (!button) return;
    const favorite = state.topicIndex.byCard.get(state.currentId)?.cards.some(card=>isCatalogCard(card)&&state.favorites.has(card.id));
    button.classList.toggle('is-favorite',favorite);button.setAttribute('aria-pressed',String(favorite));
    button.setAttribute('aria-label',favorite?'Quitar de favoritas':'Guardar en favoritas');button.title=favorite?'Quitar de favoritas':'Guardar en favoritas';
  }
  // Los grupos de requisitos se reutilizan, pero una marca solo pertenece a
  // la ficha, fuente y revisión que el usuario abrió. No se leen las antiguas
  // claves compartidas de la especialidad, ni se recuperan marcas por defecto.
  function startReview(card,restoreReading) {
    const key = `${STORE}:review-v2:${VERSION}:${card.sourceId}:${card.id}`;
    const valid = item => item?.key===key && item.cardId===card.id &&
      item.groups && typeof item.groups==='object' && Object.values(item.groups).every(Array.isArray) &&
      item.guide && typeof item.guide==='object';
    const previous = safeRead(sessionStorage,key,null);
    const draft = valid(previous) ? previous : null;
    const snapshot = restoreReading && valid(state.returnReview) ? state.returnReview : null;
    state.returnReview = null;
    state.review = snapshot || {key,cardId:card.id,groups:{},guide:{}};
    state.previousReview = snapshot ? null : draft;
  }
  function saveReview() {
    const review = state.review;
    const changed = review.guide.route || review.guide.checked?.length ||
      Object.values(review.groups).some(ids=>ids.length);
    safeWrite(sessionStorage,review.key,changed ? review : null);
    state.previousReview = null;
    const notice = $('#previous-review');
    if(notice)notice.hidden = true;
  }
  function reviewControls(card) {
    const draft = state.previousReview;
    const hint = draft ? `<div id="previous-review" class="previous-review">
      <p>La ficha está en blanco. Hay una revisión anterior de ${esc(card.sourceId)} en esta pestaña. Si marca una casilla${card.referralGuide?.routes?.length>1 ? ' o elige una ruta' : ''}, la reemplazará.</p>
      <button type="button" class="button button-primary" id="resume-review">Continuar esta revisión</button></div>` : '';
    return `<div class="review-controls no-print">${hint}
      <button type="button" id="new-review" class="button button-secondary">Nueva referencia</button></div>`;
  }
  function getChecked(id,owner) {
    const card=state.cards.find(item=>item.id===id);
    if(!card || !state.review || state.review.cardId!==owner)return new Set();
    return new Set(checklistEntries(card,state.review.groups[id] || []).filter(entry=>entry.reviewed).map(entry=>entry.id));
  }
  function checklist(card) {
    return reviewBuckets(card).flatMap(bucket=>bucket.entries);
  }
  function reviewGroups(card) {
    return [...generalRequirementsForCard(card,state.cards).map(item=>({card:item,general:true})),{card:specificRequirementsForCard(card),general:false}].map(group=>({...group,entries:checklist(group.card),checked:getChecked(group.card.id,card.id)}));
  }
  function edusGuidanceHTML(card) {
    const guidance=edusGuidanceForCard(card,state.cards);
    if(!guidance)return '';
    return `<section class="edus-guidance" aria-label="Orientación operativa sobre estudios en EDUS"><p class="edus-guidance-label">Orientación operativa de la app</p><h3>${esc(guidance.title)}</h3><p class="edus-guidance-body">${esc(guidance.body)}</p><p class="edus-guidance-scope">${esc(guidance.scopeNote)}</p>${guidance.originalsNote?`<p class="edus-originals"><strong>Material original.</strong> ${esc(guidance.originalsNote)}</p>`:''}<details class="edus-guidance-sources"><summary>Consultar respaldo institucional</summary><ul>${guidance.sources.map(source=>`<li><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.label)} ${icon('external')}</a></li>`).join('')}</ul></details></section>`;
  }
  function reviewPageLinksHTML(card) {
    const source=sourceFor(card),pages=[...new Set(arr(card.pages).map(Number).filter(page=>Number.isInteger(page)&&page>0))];
    return `<div class="review-page-links"><span>Fuente ${esc(card.sourceId)}</span>${source.pageImageBase?pages.map(page=>`<a href="${esc(viewerURL(source,{...card,pages:[page]}))}" data-source-action="pages" aria-label="Pág. ${page} de la fuente ${esc(card.sourceId)}">${icon('book')}Pág. ${page}</a>`).join(''):`<span>${esc(pageLabel(card))}</span>`}</div>`;
  }
  function reviewSupplementsHTML(card,options={}) {
    const sections=reviewSupplements(card,options);
    if(!sections.length)return '';
    return `<section class="review-supplements" data-supplement-card="${esc(card.id)}" aria-label="Precisiones de la fuente ${esc(card.sourceId)}">${sections.map(section=>`<div class="review-supplement"><h4>${esc(section.title)}</h4><ul>${section.items.map(item=>`<li>${esc(item)}</li>`).join('')}</ul></div>`).join('')}</section>`;
  }
  function checklistHTML(card) {
    const groups=reviewGroups(card),total=groups.reduce((sum,group)=>sum+group.entries.length,0),hasGeneral=groups.some(group=>group.general);
    const representedTexts=groups.flatMap(group=>group.entries.map(entry=>entry.text));
    const itemHTML=(entry,group)=>{
      const type=entry.sourceRequirement||entry.requirement;
      const label=type==='required'?'Obligatorio en la fuente':type==='desirable'?'Deseable según la fuente':type==='conditional'?'Según el caso o la condición descrita':'';
      return `<label class="checklist-item"><input type="checkbox" data-check-card-id="${esc(group.card.id)}" data-check-id="${esc(entry.id)}" ${group.checked.has(entry.id)?'checked':''}><span class="checklist-text">${esc(entry.text)}${label?`<small class="checklist-tag">${esc(label)}</small>`:''}</span></label>`;
    };
    const groupHTML=group=>{
      const buckets=reviewBuckets(group.card),heading=group.general?(group.card.appliesToSpecialties?.length?'Requisitos generales de referencia odontológica':`Requisitos generales de ${group.card.specialty}`):'';
      const extraScope=group.general&&group.card.applicability&&String(group.card.applicability).trim()!==String(card.applicability||'').trim()?`<div class="document-status-note"><strong>Alcance de estos requisitos.</strong> ${esc(group.card.applicability)}</div>`:'';
      return `<section class="checklist-group" data-review-card="${esc(group.card.id)}">${heading?`<h3 class="checklist-group-title">${esc(heading)}</h3>${reviewPageLinksHTML(group.card)}`:''}${extraScope}${buckets.map(bucket=>`<div class="review-bucket">${group.general?(buckets.length>1?`<h4 class="review-subtitle">${esc(bucket.title)}</h4>`:''):`<h3 class="checklist-group-title">${esc(bucket.title)}</h3>${reviewPageLinksHTML(group.card)}`}${bucket.entries.map(entry=>itemHTML(entry,group)).join('')}</div>`).join('')}${!buckets.length&&!group.general?`<h3 class="checklist-group-title">Criterios de esta ficha</h3>${reviewPageLinksHTML(group.card)}`:''}${reviewSupplementsHTML(group.card,{representedTexts,hasGeneral})}</section>`;
    };
    return `<section class="checklist-panel" aria-labelledby="checklist-title"><div class="checklist-header"><p class="checklist-eyebrow">Antes de enviar</p><h2 id="checklist-title">Revise su referencia</h2><p>${hasGeneral?'Revise primero los requisitos generales y después los criterios de esta ficha.':'Compruebe los elementos de esta ficha.'} Las casillas indican aspectos revisados; los criterios se aplican según el caso. Fuente <strong>${esc(card.sourceId)}</strong>.</p>${reviewControls(card)}</div><div class="checklist-progress"><div class="progress-caption"><span id="check-progress-label"></span><strong id="check-pending-label"></strong></div><div class="progress-track" role="progressbar" aria-label="Casillas revisadas" aria-valuemin="0" aria-valuemax="${total || 1}" aria-valuenow="0"><span id="check-progress-bar"></span></div></div>${edusGuidanceHTML(card)}<div class="checklist-items">${groups.map(groupHTML).join('')}</div><div class="checklist-actions no-print"><button type="button" class="button button-primary" id="copy-reference">${icon('copy')}Copiar esquema de referencia</button><button type="button" class="button button-secondary" id="copy-missing">${icon('copy')}Copiar elementos por revisar</button><p class="checklist-footnote">${hasGeneral?'La revisión incluye los requisitos generales y los específicos de esta fuente. ':''}Las marcas indican qué revisó. Puede retomar la última revisión de esta ficha en la misma pestaña. La app no recibe datos de pacientes.</p><div class="checklist-reset"><button type="button" id="reset-checklist">Desmarcar todas las casillas</button></div></div></section>`;
  }
  function updateChecklist(card) {
    if (!$('#check-progress-label')) return;
    const groups=reviewGroups(card),total=groups.reduce((sum,group)=>sum+group.entries.length,0),count=groups.reduce((sum,group)=>sum+group.entries.filter(entry=>group.checked.has(entry.id)).length,0),generalWithoutChecks=groups.some(group=>group.general&&!group.entries.length);
    $('#check-progress-label').textContent = `${count} de ${total} casillas revisadas`;
    $('#check-pending-label').textContent = total-count ? `${total-count} por revisar` : generalWithoutChecks?'Revise también el texto general':total?'Casillas marcadas como revisadas':'';
    $('#check-progress-bar').style.width = `${total ? count/total*100 : 0}%`;
    $('.progress-track').setAttribute('aria-valuenow',count);
    $('#copy-missing').disabled = !total&&!generalWithoutChecks;
    $('#reset-checklist').disabled = !count;
  }
  function sourceStatusNote(source,card) {
    let html=card?.applicability?`<div class="document-status-note applicability-note"><strong>Alcance de este lineamiento.</strong> ${esc(card.applicability)}${card.referralGuide ? '' : ` <a href="./?screen=source&source=${esc(source.id)}&page=4&return=${encodeURIComponent(location.hash)}">Ver aplicación en la fuente</a>`}</div>`:'';
    if (source.documentStatus === 'review') html += `<div class="document-status-note"><strong>Verificación documental pendiente.</strong> ${esc(source.vigencia ? `Vigencia declarada: ${source.vigencia}. ` : '')}${esc(source.estado || 'Confirme la versión actual del documento.')}</div>`;
    if (source.documentStatus === 'unverified') html += '<div class="document-status-note unverified"><strong>Procedencia por documentar.</strong> El establecimiento o el acto de aprobación no están identificados en la copia disponible. Este documento requiere validación para su uso en la red.</div>';
    if(card?.requiresReview) html += `<div class="document-status-note"><strong>Discrepancia en el documento de origen.</strong> ${esc(arr(card.documentIssues).map(textOf).join(' ') || 'Revise las condiciones y la página original antes de definir el destino o los requisitos.')}</div>`;
    return html;
  }
  function documentChoiceRequired(card,topic,restoreReading=false) {
    // La elección sólo autoriza la apertura que sigue al clic o al cambio de fuente.
    // Una nueva visita al tema vuelve a pedir el documento, aunque ya se consultara.
    const explicitlyChosen=state.pendingDocumentChoice===card.id;
    state.pendingDocumentChoice='';
    const members=(topic?.cards||[card]).filter(isCatalogCard);
    if(new Set(members.map(item=>item.sourceId)).size<2)return false;
    if(explicitlyChosen||restoreReading)return false;
    // Un filtro de documento elegido desde el catálogo es una elección expresa.
    // El alcance, la búsqueda o una preferencia de orden no eligen el documento.
    const filtered=members.filter(item=>item.sourceId===state.source);
    if(state.navigatingFromCatalog&&state.source===card.sourceId&&filtered.length===1){
      return false;
    }
    return true;
  }
  function chooseDocument(id) {
    const card=state.cards.find(item=>item.id===id);
    if(!card||!isCatalogCard(card))return;
    state.pendingDocumentChoice=id;
    state.navigatingFromCatalog=false;
    const hash='#ficha/'+encodeURIComponent(id);
    if(location.hash===hash)handleRoute();else location.hash=hash;
  }
  function topicSourcesHTML(topic,card,choosing=false,fromCatalog=false,shared=false) {
    if(!topic)return '';
    const all=orderDocuments(topic.cards,state.sourceMap);
    if(all.length<2)return '';
    const scope=fromCatalog?state.scope:'',specific=fromCatalog?state.source:'';
    const matchesFilter=item=>(!scope||scopeType(item)===scope)&&(!specific||item.sourceId===specific);
    const byDestination=item=>state.preferred==='htfc'?['R02','R03','R04'].includes(item.sourceId):scopeType(item)===state.preferred;
    const labelById={
      R01:'Guía regional Huetar Atlántica',R02:'Neurología del Hospital Tony Facio',R03:'Oftalmología del Hospital Tony Facio',R04:'Odontopediatría del Hospital Tony Facio',
      N01:'Lineamiento de Cardiología',N05:'Criterios de Pediatría',N09:'Lineamiento de catarata',
      N12:'Protocolo de hipertensión',N14:'Lineamiento de Medicina Familiar',
      N16:'Rinitis alérgica en niños y niñas',N23:'Asma en la edad pediátrica'
    };
    const sourceLabel=item=>{
      const s=sourceFor(item);
      return labelById[s.id]||s.shortLabel||s.tema||s.titulo;
    };
    const scopeLabel=item=>scopeType(item)==='national'?'Nacional CCSS':scopeType(item)==='unverified'?'Procedencia por documentar':'Regional / servicio';
    const ordered=all.sort((a,b)=>
      (shared?Number(b.id===card.id)-Number(a.id===card.id):0)||
      Number(matchesFilter(b))-Number(matchesFilter(a))||
      Number(byDestination(b))-Number(byDestination(a))
    );
    const sourceCount=new Set(ordered.map(item=>item.sourceId)).size;
    const sections=ordered.length!==sourceCount;
    const summary=sourceCount+(sourceCount===1?' documento':' documentos')+(sections?' · '+ordered.length+' apartados':'');
    const option=item=>{
      const source=sourceFor(item),selected=!choosing&&item.id===card.id;
      const variant=topic.variantLabels?.[item.id]||item.name;
      const extra=norm(variant)!==norm(topic.name)&&norm(variant)!==norm(topic.name)+'s'&&norm(variant)!==norm(sourceLabel(item));
      const warning=source.documentStatus==='review'?'Vigencia por confirmar':source.id==='R01'?'Versión y aval por precisar':['R02','R03'].includes(source.id)?'La copia no indica vigencia ni oficio de aprobación.':'';
      const term=source.vigencia&&source.vigencia.length<=45?source.vigencia:'';
      const viaLink=shared&&card.id===item.id;
      const sameSource=topic.cards.filter(other=>isCatalogCard(other)&&other.sourceId===item.sourceId);
      const section=sameSource.length>1?sameSource.indexOf(item)+1:0;
      const action=selected?'Volver':section?'Abrir '+section:'Abrir '+source.id;
      return `<a class="source-choice source-pick${selected?' is-selected':''}${viaLink?' via-link':''}" href="#ficha/${encodeURIComponent(item.id)}" data-source-choice="${esc(item.id)}" ${selected?'aria-current="true"':''}>
        <span class="source-choice-label">${esc(source.id)} · ${esc(scopeLabel(item))}${section?' · Opción '+section+' de '+sameSource.length:''}</span>
        ${viaLink?'<span class="shared-document">Documento del enlace compartido</span>':''}
        <strong>${esc(sourceLabel(item))}</strong>
        ${extra?`<span class="source-variant">${esc(variant)}</span>`:''}
        <span class="pick-meta">${esc(pageLabel(item))}${warning?`<span class="pick-warning">${esc(warning)}</span>`:term?`<span class="pick-validity">Vigencia declarada · ${esc(term)}</span>`:''}</span>
        <span class="source-choice-action">${esc(action)} ${icon(selected?'back':'arrow')}</span></a>`;
    };
    const field=(name,value)=>value?`<div class="comparison-field"><b>${esc(name)}</b><div>${esc(value)}</div></div>`:'';
    const comparison=item=>{
      const source=sourceFor(item);
      const limits=[source.approvalNote,source.limites,source.derivativeNotice].filter(Boolean);
      const names=[...new Set((item.referralGuide?.routes||[]).map(route=>route.name).filter(Boolean))];
      const pageLinks=arr(item.pages).map(page=>{
        const url='./?screen=source&source='+encodeURIComponent(source.id)+'&page='+encodeURIComponent(page)+'&return='+encodeURIComponent(location.hash||'#fuentes');
        return `<a class="comparison-page" href="${esc(url)}" data-source-action="pages" aria-label="Pág. ${esc(page)} de ${esc(source.id)}">Pág. ${esc(page)}</a>`;
      }).join('');
      const list=(name,values)=>{
        const lines=arr(values).map(x=>{
          const qualifier=({conditional:'Según el caso',desirable:'Deseable',required:'Obligatorio en la fuente'})[x?.type||x?.requirement];
          return `<li>${qualifier?`<b>${qualifier}. </b>`:''}${esc(textOf(x))}</li>`;
        });
        return lines.length?`<details class="comparison-part"><summary>${esc(name)}</summary><ul>${lines.join('')}</ul></details>`:'';
      };
      const included=generalRequirementsCoverage([item],state.cards).label;
      return `<article class="comparison-column">
        <h3>${esc(source.id)} · ${esc(topic.variantLabels?.[item.id]||item.name)}</h3>
        ${field('Ámbito:',source.alcance||item.scope||'Por confirmar')}
        ${field('Prioridad y destino:',item.priority||item.route||'Consulte el apartado original.')}
        ${item.route&&item.priority&&!norm(item.priority).includes(norm(item.route))?field('Destino',item.route):''}
        ${field('Rutas del documento',names.join(' · '))}
        ${field('Aplicabilidad',textOf(item.applicability))}
        ${field('Vigencia declarada:',source.vigencia||'Sin plazo identificado')}
        ${included?`<p class="scope-general">${esc(included)}</p>`:''}
        <div class="comparison-pages">${pageLinks}</div>
        ${list('Criterios específicos',item.criteria)}
        ${list('Estudios',item.studies)}
        ${list('Manejo previo',item.prior)}
        ${list('Notas',item.notes)}
        <details class="comparison-part"><summary>Datos del documento</summary>
          ${field('Título',source.titulo)}${field('Fecha',source.fecha||'Por confirmar')}
          ${field('Estado',source.estado)}${field('Alcance del respaldo',limits.join(' '))}
        </details>
      </article>`;
    };
    const differences=`<div class="source-contrast">
      ${topic.note?`<p class="topic-note">${esc(topic.note)}</p>`:''}
      <p>El alcance de un documento no demuestra por sí mismo que sustituya a otro. La fecha tampoco establece esa prioridad. Revise por separado los requisitos y las páginas de cada fuente.</p>
      <div class="comparison-columns compare-${ordered.length}">${ordered.map(comparison).join('')}</div></div>`;
    if(!choosing){
      const selectedSource=sourceFor(card);
      return `<section class="topic-sources document-switcher" aria-label="Documento consultado"><label for="detail-source-select">Documento consultado</label><select id="detail-source-select" aria-label="Cambiar documento consultado">${ordered.map(item=>`<option value="${esc(item.id)}" ${item.id===card.id?'selected':''}>${esc(item.sourceId)} · ${esc(sourceLabel(item))} · ${esc(topic.variantLabels?.[item.id]||item.name)}</option>`).join('')}</select><p><strong>Ámbito:</strong> ${esc(selectedSource.alcance||card.scope||'No identificado en la copia')}</p><details class="document-comparison"><summary>Comparar los ${summary}</summary>${differences}<div class="source-options picks-${ordered.length}">${ordered.map(option).join('')}</div></details></section>`;
    }
    const filtered=ordered.filter(matchesFilter),others=ordered.filter(item=>!matchesFilter(item));
    const picks=items=>`<div class="source-options picks-${items.length}">${items.map(option).join('')}</div>`;
    const missing=state.preferred&&!scope&&!specific&&!shared&&!ordered.some(byDestination);
    const missingText=state.preferred==='national'?'una fuente nacional':state.preferred==='regional'?'una fuente regional o de servicio':'una fuente propia del Hospital Tony Facio';
    return `<section class="topic-sources source-choice-required" aria-labelledby="topic-sources-title">
      <div class="topic-intro"><h2 id="topic-sources-title">Elija el documento para esta referencia</h2>
      <p>${summary}. Cada lista se revisa por separado.</p>
      <p class="source-order-help">El orden no indica prioridad. Revise el ámbito de cada documento según el destino de la referencia.</p></div>
      ${missing?`<p class="preference-missing">Este tema no tiene ${missingText} en el catálogo. Puede consultar las fuentes disponibles.</p>`:''}
      ${others.length?`<p class="filter-summary">Solo se muestran coincidencias con el filtro de ${specific?'documento':'alcance'}.</p>`:''}
      ${picks(filtered)}
      ${others.length?`<details class="outside-filter"><summary>Ver otras fuentes fuera del filtro (${others.length})</summary>${picks(others)}</details>`:''}
      <details class="document-comparison"><summary>Comparar los ${summary}</summary>${differences}</details>
    </section>`;
  }

  function generalRequirementsHTML(card) {
    const general = generalRequirementsForCard(card,state.cards);
    if (!general.length) return '';
    return `<section class="general-requirements" id="general-requirements-text"><h3>Requisitos generales de ${esc(card.specialty)}</h3>${general.map(item=>`<section class="general-transcription"><h4>${esc(item.name)}</h4>${reviewPageLinksHTML(item)}<pre class="full-source-text">${esc(item.fullText||[...arr(item.criteria),...arr(item.prior),...arr(item.studies),...arr(item.notes)].map(textOf).join('\n\n'))}</pre></section>`).join('')}</section>`;
  }
  function sourceTranscriptionHTML(card) {
    const content=card.fullText||[...arr(card.criteria),...arr(card.prior),...arr(card.studies),...arr(card.notes)].map(textOf).join('\n\n');
    return `<details class="documentary-text" id="document-transcription"><summary>Consultar transcripción completa de la fuente</summary><div class="documentary-text-body"><p class="source-navigation-note">Transcripción de las secciones de respaldo. Consulte las páginas originales para verificar tablas, notas al pie y disposición del documento.</p>${generalRequirementsHTML(card)}<section class="specific-transcription"><h3>${esc(card.name)}</h3>${reviewPageLinksHTML(card)}<pre class="full-source-text">${esc(content)}</pre></section></div></details>`;
  }
  function sourceActions(source,card) {
    const viewer = source.pageImageBase ? viewerURL(source,card) : '';
    const download = source.localPdf ? validURL(source.localPdf) : '';
    let html = '';
    if (viewer) html += `<a class="button button-primary" href="${esc(viewer)}" data-source-action="pages">${icon('book')}Ver páginas de la fuente</a>`;
    if (download) html += `<button type="button" class="button button-secondary" data-pdf-url="${esc(download)}" data-pdf-name="${esc(source.titulo)}" data-pdf-filename="${esc(source.id)}-criterios-referencia.pdf" data-source-action="download">${icon('download')}Guardar o compartir PDF completo</button>`;
    if (source.originalDocx) html += `<a class="button button-subtle" href="${esc(validURL(source.originalDocx))}" download>${icon('download')}Documento Word original</a>`;
    return html;
  }
  function reportText(card) {
    const source=card?sourceFor(card):null;
    const url=new URL('index.html',document.baseURI);
    url.search='';url.hash=card?'ficha/'+encodeURIComponent(card.id):'acerca';
    return [
      'CRITERIOS DE REFERENCIA · OBSERVACIÓN O MEJORA',
      `Correo de contacto: ${REPORT_EMAIL}`,
      `Versión de la herramienta: ${VERSION}`,
      card?`Ficha: ${card.name}`:'Consulta general de la herramienta',
      card?`Identificador: ${card.id}`:'',
      card?`Especialidad: ${card.specialty}`:'',
      source?`Documento: ${source.id} · ${source.titulo}`:'',
      source?`Código documental: ${source.codigo || 'No identificado'}`:'',
      card?`Página de respaldo: ${pageLabel(card)}`:'',
      `Enlace consultado: ${url.href}`,
      '',
      'Observación, error detectado o propuesta de mejora:',
      '',
      'Describa el problema de la herramienta o del texto documental. No incluya nombres, cédulas, expedientes ni información clínica de pacientes.'
    ].filter(line=>line!==null&&line!==undefined).join('\n');
  }
  function reportHref(card) {
    const subject='Criterios de referencia · observación o mejora'+(card?` · ${card.sourceId}`:'');
    return `mailto:${REPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(reportText(card))}`;
  }
  function feedbackPanel(card) {
    return `<section class="info-panel feedback-panel no-print" aria-label="Reportar un error o sugerir una mejora"><p class="eyebrow">Observaciones y mejoras</p><h2>${card?'Reportar un error de esta ficha':'Reportar un error o sugerir una mejora'}</h2><p>${card?'El borrador identifica esta ficha, su documento y las páginas de respaldo.':'Indique la ficha, el documento o la función de la app que desea señalar.'} Escriba a <a href="${esc(reportHref(card))}" data-feedback>${REPORT_EMAIL}</a>.</p><div class="feedback-actions"><a class="button button-secondary" href="${esc(reportHref(card))}" data-feedback>${icon('external')}${card?'Reportar error de esta ficha':'Escribir una observación'}</a><button class="button button-subtle" type="button" data-copy-email>${icon('copy')}Copiar correo</button><button class="button button-subtle" type="button" data-copy-report>${icon('copy')}Copiar datos del reporte</button></div><p class="source-navigation-note">El enlace abre un borrador en su aplicación de correo. Usted lo revisa y decide si lo envía. Si no se abre, copie el correo y los datos del reporte. No incluya datos de pacientes.</p></section>`;
  }
  function relatedDocumentsHTML(card) {
    const links = arr(card.relatedCards).map(link => {
      const target = state.cards.find(item => item.id === link.id && item.sourceId === link.sourceId && isCatalogCard(item));
      if (!target) return '';
      return `<p><a href="#ficha/${encodeURIComponent(target.id)}" data-source-choice="${esc(target.id)}">${esc(link.label)} · Fuente ${esc(target.sourceId)} · ${esc(pageLabel({pages:link.pages}))}</a></p>`;
    }).filter(Boolean);
    return links.length ? `<section class="info-panel guide-related" aria-label="Documentos relacionados"><h2>Consultar otro documento</h2>${links.join('')}</section>` : '';
  }
  function sourcePanel(source,card) {
    return `<section class="source-panel" data-cited-pages="${esc(arr(card.pages).join(','))}" aria-label="Documento de respaldo"><p class="eyebrow">Fuente que respalda esta ficha · ${esc(source.id)}</p><h2>${esc(source.titulo)}</h2><div class="source-metadata"><span>${esc(source.codigo || 'Sin código identificado')}</span><span>${esc(source.fecha || 'Fecha no identificada')}</span><span>${esc(pageLabel(card))}</span></div>${source.provenance?`<p class="source-navigation-note"><strong>Procedencia:</strong> ${esc(source.provenance)}</p>`:''}${source.approvalNote?`<p class="source-navigation-note"><strong>${esc(source.approvalLabel || 'Aprobación documental')}:</strong> ${esc(source.approvalNote)}</p>`:''}${source.derivativeNotice?`<p class="source-navigation-note">${esc(source.derivativeNotice)}</p>`:''}<div class="source-actions no-print">${sourceActions(source,card)}</div><p class="source-navigation-note">Consulte las páginas en el visor para volver a esta ficha. El botón de PDF prepara ${source.derivativeNotice?'la versión de lectura del documento':'el documento original completo'}; después toque Abrir menú para guardar o compartir. En iPhone, elija Guardar en Archivos para seleccionar la carpeta.</p><p class="print-source-url" hidden>${esc(source.enlace || '')}</p></section>`;
  }
  function saveDetailReading() {
    if(!state.currentId || $('#detail-screen').hidden)return;
    const openSections=$$('#detail-screen details').flatMap((node,index)=>node.open?[index]:[]);
    safeWrite(sessionStorage,`${STORE}:detail:${state.currentId}`,{scrollY:Math.max(0,window.scrollY),openSections,detailTab:state.detailTab==='full'?'full':'summary'});
  }
  function detailReading(id) {
    const saved=safeRead(sessionStorage,`${STORE}:detail:${id}`,{})||{};
    return {scrollY:Math.max(0,Number(saved.scrollY)||0),openSections:Array.isArray(saved.openSections)?saved.openSections:[],detailTab:saved.detailTab==='full'?'full':'summary'};
  }
  function applyDetailTab(tabName) {
    const transcription=$('#document-transcription');
    if(!transcription)return;
    state.detailTab=tabName==='full'?'full':'summary';
    transcription.open=state.detailTab==='full';
  }
  function renderDetail(id,restoreReading=false,restarting=false) {
    const card = state.cards.find(c => c.id === id), panel = $('#detail-screen');
    delete panel.dataset?.visibleCard;
    if (!card) {
      panel.innerHTML = `<a class="back-link" href="#">${icon('back')}Volver al catálogo</a><div class="empty-state"><h1>Esta ficha no está disponible</h1><p>Busque nuevamente la patología en el catálogo.</p></div>`;return;
    }
    state.currentId = id; state.detailTab = restoreReading?detailReading(id).detailTab:'summary';
    if(!isCatalogCard(card)){
      const source=sourceFor(card),topic=state.topicIndex.byCard.get(id);
      const relatedIds=new Set([...arr(card.relatedCardIds),...(topic?.cards||[]).filter(other=>other.id!==id&&isCatalogCard(other)).map(other=>other.id)]);
      const related=[...relatedIds].map(id=>state.cards.find(item=>item.id===id)).filter(item=>item&&isCatalogCard(item));
      panel.innerHTML=`<a class="back-link" href="#">${icon('back')}Volver al catálogo</a><div class="detail-title-row"><p class="detail-specialty">${esc(card.specialty)}</p><h1 id="detail-title" tabindex="-1">${esc(topic?.name||card.name)}</h1><div class="card-badges">${statusBadge(source,card)}<span class="badge">${esc(card.sourceId)} · ${esc(pageLabel(card))}</span></div></div><section class="info-panel document-status-note"><h2>Este apartado no establece criterios de referencia</h2><p>${esc(card.catalogNote||'La fuente no define en este apartado las condiciones clínicas para referir. Consulte el documento y los criterios de la especialidad correspondiente.')}</p><p>No se utiliza como lista de revisión para preparar una referencia.</p></section>${related.length?`<section class="info-panel"><h2>Consultar criterios documentados</h2>${related.map(item=>`<p><a class="button button-secondary" href="#ficha/${encodeURIComponent(item.id)}">${esc(item.specialty)} · ${esc(item.name)} · ${esc(item.sourceId)} ${icon('arrow')}</a></p>`).join('')}<p class="source-navigation-note">Cada enlace conserva el alcance y la vigencia de su propia fuente.</p></section>`:''}${sourcePanel(source,card)}${feedbackPanel(card)}`;
      document.title=`${card.name} · Respaldo documental · Criterios de referencia`;
      return;
    }
    const choiceTopic=state.topicIndex.byCard.get(id);
    const linked=Boolean(state.directHash&&state.directHash===location.hash);
    // Al volver de una página abierta desde Comparar se recupera el selector,
    // sin convertir el enlace del tema en una elección de documento.
    const marker=safeRead(sessionStorage,`${STORE}:returnComparison`,null);
    if(marker)safeWrite(sessionStorage,`${STORE}:returnComparison`,null);
    const returning=linked&&marker?.hash===location.hash;
    const fromCatalog=returning?marker.fromCatalog:state.navigatingFromCatalog;
    const shared=returning?marker.shared:linked;
    state.directHash='';
    const choosing=documentChoiceRequired(card,choiceTopic,restoreReading);
    state.navigatingFromCatalog=false;
    if(choosing){
      state.currentId='';panel.onchange=null;
      panel.innerHTML=`<div class="detail-topbar no-print"><a class="back-link" href="#" id="back-to-results">${icon('back')}Volver a resultados</a></div><div class="detail-title-row"><p class="detail-specialty"><span class="specialty-dot"></span>${esc(card.specialty)}</p><h1 id="detail-title" tabindex="-1">${esc(choiceTopic?.name||card.name)}</h1></div>${topicSourcesHTML(choiceTopic,card,true,fromCatalog,shared)}`;
      const chooser=$('.source-choice-required');
      if(chooser?.dataset)chooser.dataset.fromCatalog=fromCatalog?'true':'false';
      if(returning){
        if(Array.isArray(marker.openSections))$$('#detail-screen details').forEach((node,i)=>{node.open=marker.openSections.includes(i);});
        const comparison=$('.source-choice-required .document-comparison');
        if(comparison)comparison.open=true;
        state.comparisonScroll=Math.max(0,Number(marker.scrollY)||0);
      }
      document.title=`${choiceTopic?.name||card.name} · Elegir documento · Criterios de referencia`;
      return;
    }
    state.recent = [id,...state.recent.filter(x => x !== id)].slice(0,30);
    safeWrite(localStorage, `${STORE}:recent`, state.recent);
    const source = sourceFor(card), ptype = cardPriorityType(card);
    const topic = state.topicIndex.byCard.get(id);
    startReview(card,restoreReading);
    const reading = card.referralGuide
      ? '<section class="checklist-panel referral-guide" id="referral-guide" aria-label="Revise su referencia"></section>'
      : checklistHTML(card) + sourceTranscriptionHTML(card);
    panel.innerHTML = `<div class="detail-topbar no-print"><a class="back-link" href="#" id="back-to-results">${icon('back')}Volver a resultados</a><div class="detail-tools"><button class="icon-button" id="detail-favorite" type="button" title="Guardar en favoritas" aria-label="Guardar en favoritas">${icon('star')}</button><button class="icon-button" id="detail-share" type="button" title="Compartir ficha" aria-label="Compartir ficha">${icon('share')}</button><button class="icon-button" id="detail-print" type="button" title="Imprimir ficha" aria-label="Imprimir ficha">${icon('print')}</button></div></div><div class="detail-title-row"><p class="detail-specialty"><span class="specialty-dot"></span>${esc(card.specialty)}</p><h1 id="detail-title" tabindex="-1">${esc(topic?.name||card.name)}</h1><div class="card-badges">${statusBadge(source,card)}<span class="badge">Fuente ${esc(card.sourceId)} · ${esc(pageLabel(card))}</span></div></div>${topicSourcesHTML(topic,card)}<div class="active-document-label"><strong>Documento elegido: ${esc(source.id)}</strong><span>${esc(card.name)} · ${esc(source.titulo)}</span><span><b>Ámbito:</b> ${esc(source.alcance||card.scope||'No identificado en la copia')}</span></div>${sourceStatusNote(source,card)}${card.priority ? `<section class="priority-panel ${ptype}">${icon(ptype === 'urgent' ? 'info' : 'clock')}<div><strong>Prioridad y destino según la fuente</strong><p>${esc(card.priority)}</p></div></section>` : ''}<div class="detail-layout single-reading">${reading}${sourcePanel(source,card)}</div>${card.relatedCards?.length ? relatedDocumentsHTML(card) : ''}${feedbackPanel(card)}`;
    $('#detail-source-select')?.addEventListener('change',event=>chooseDocument(event.target.value));
    let guide;
    if (card.referralGuide) {
      const saved = state.review.guide;
      guide = mountReferralGuide($('#referral-guide'), {
        card, source, saved, controls:reviewControls(card), save: value => {state.review.guide = value; saveReview();},
        pageLink: page => viewerURL(source, {pages:[page]}), guidanceHTML: edusGuidanceHTML,
        copyText, referenceTemplate, announce
      });
    }
    // Volver del visor recupera lo que se veía, aun si la lista estaba vacía.
    // Solo la acción expresa recupera el borrador de una visita distinta.
    function restart(resume) {
      if(resume && !state.previousReview)return;
      if(!resume)safeWrite(sessionStorage,state.review.key,null);
      state.returnReview = resume ? state.previousReview : null;
      saveDetailReading();
      renderDetail(card.id,true,true);
      state.reading?.mark(panel,state.filtered,card.id);
      $('#new-review')?.focus({preventScroll:true});
      announce(resume ? 'Se recuperó la revisión de esta ficha.' : 'Nueva referencia sin marcas.');
    }
    $('#new-review')?.addEventListener('click',()=>restart(false));
    $('#resume-review')?.addEventListener('click',()=>restart(true));
    updateDetailFavorite(); updateChecklist(card); applyDetailTab(state.detailTab);
    panel.dataset.visibleCard=card.id;
    if(!restarting)window.trackReferenceEvent?.('reference_open',{card_id:card.id});
    document.title = `${card.name} · Criterios de referencia`;
    $('#detail-print').addEventListener('click',() => {
      saveDetailReading();
      // La lista de Endodoncia incluye requisitos generales odontológicos.
      // Extraer las marcas de los mismos grupos visibles, incluso si el
      // documento compartido se clasificó bajo otra especialidad.
      const checkedByCard=guide ? {} : Object.fromEntries(reviewGroups(card).map(({card:item,checked})=>[item.id,[...checked]]));
      printCard({card,cards:state.cards,sources:state.sources,topics:state.topics,checkedByCard,guideState:guide?.snapshot(),button:$('#detail-print'),onStatus:announce});
    });
    $('#detail-favorite').addEventListener('click',() => toggleFavorite(id));
    $('#detail-share').addEventListener('click',() => shareCard({card,title:`${topic?.name||card.name} · ${card.sourceId} · ${pageLabel(card)}`,url:location.href,button:$('#detail-share'),onStatus:announce}));
    if (guide) { panel.onchange = null; return; }
    $('#copy-reference').addEventListener('click',() => copyText(referenceTemplate(card),'Esquema copiado. Complete los datos clínicos en el expediente.'));
    $('#copy-missing').addEventListener('click',() => copyText(missingTemplate(card),'Elementos por revisar copiados.'));
    $('#reset-checklist').addEventListener('click',() => {
      state.review.groups={};saveReview();
      $$('[data-check-id]',panel).forEach(input => input.checked=false);updateChecklist(card);announce('Se desmarcaron todas las casillas de esta ficha y de sus requisitos generales.');
    });
    panel.onchange = event => {
      if (!event.target.matches('[data-check-id]')) return;
      const reviewId=event.target.dataset.checkCardId;
      if(!reviewGroups(card).some(group=>group.card.id===reviewId))return;
      const checked = $$('[data-check-id]:checked',panel).filter(input=>input.dataset.checkCardId===reviewId).map(input => input.dataset.checkId);
      state.review.groups[reviewId]=checked;saveReview();updateChecklist(card);
    };
    $('#document-transcription')?.addEventListener('toggle',event=>{state.detailTab=event.target.open?'full':'summary';saveDetailReading();});
  }
  function referenceTemplate(card) {
    const source = sourceFor(card);
    const general=generalRequirementsForCard(card,state.cards);
    return [
      'ESQUEMA PARA COMPLETAR LA REFERENCIA',
      `Especialidad consultada: ${card.specialty}`,
      `Patología consultada en la guía: ${card.name}`,
      '',
      'Motivo de la referencia:\n',
      'Criterio aplicable documentado:\n',
      'Evolución, antecedentes y examen físico pertinentes:\n',
      'Estudios aportados y sus resultados:\n',
      edusGuidanceForCard(card,state.cards)?'Ubicación y fecha de los estudios en EDUS. Si se incorporaron documentos mediante Asistente EDUS, indicar expresamente cuáles están en sus adjuntos:\n':'',
      'Tratamiento previo y respuesta:\n',
      'Prioridad y destino sustentados en la valoración:\n',
      'Justificación clínica de la referencia:\n',
      'Completar únicamente con la información de la persona valorada y los criterios que correspondan a su caso.',
      general.length?`Revisar también los requisitos generales de ${card.specialty}, de esta misma fuente: ${general.map(item=>`${item.name} (${pageLabel(item)})`).join('; ')}.`:'',
      `Fuente consultada: ${source.titulo}`,
      `${source.codigo || source.id}. ${pageLabel(card)}.`,
      source.documentStatus==='review'?`Verificar continuidad del documento. Vigencia declarada: ${source.vigencia || 'no confirmada'}.`:''
    ].join('\n').trim();
  }
  function missingTemplate(card) {
    const source=sourceFor(card),groups=reviewGroups(card);
    const sections=groups.map(group=>{
      const pending=group.entries.filter(item=>!group.checked.has(item.id));
      const title=group.general?'REQUISITOS GENERALES':'CRITERIOS DE ESTA FICHA';
      const labels={required:'Obligatorio en la fuente',desirable:'Deseable según la fuente',conditional:'Según el caso o la condición descrita'};
      const body=pending.length?pending.map(item=>{
        const label=labels[item.sourceRequirement||item.requirement];
        return `- ${item.text}${label?' ('+label+')':''}`;
      }).join('\n'):group.entries.length?'Las casillas de este apartado están marcadas como revisadas.':'Este apartado no tiene casillas separadas. Revise el texto de la fuente antes de enviar.';
      return `${title}: ${group.card.name}\nFuente ${group.card.sourceId}. ${pageLabel(group.card)}.\n${body}`;
    });
    return [`ASPECTOS PENDIENTES DE REVISAR O DOCUMENTAR`,`${card.specialty}: ${card.name}`,'',sections.join('\n\n'),'',`Las casillas sin marcar indican aspectos pendientes de revisión en esta sesión. No prueban que falte información en una referencia ni que todos los criterios se apliquen al caso. Las marcas no certifican pertinencia clínica.`,edusGuidanceForCard(card,state.cards)?'ORIENTACIÓN OPERATIVA SOBRE ESTUDIOS EN EDUS\n'+edusGuidanceForCard(card,state.cards).body+'\n'+edusGuidanceForCard(card,state.cards).scopeNote+(edusGuidanceForCard(card,state.cards).originalsNote?'\n'+edusGuidanceForCard(card,state.cards).originalsNote:''):'',`Fuente: ${source.titulo}`].join('\n');
  }
  async function copyText(text,message) {
    try {
      if (navigator.clipboard?.writeText && window.isSecureContext) await navigator.clipboard.writeText(text);
      else {
        const area=document.createElement('textarea');area.value=text;area.setAttribute('readonly','');area.style.cssText='position:fixed;left:0;top:0;opacity:0;pointer-events:none';document.body.append(area);area.focus();area.select();
        const success=document.execCommand('copy');area.remove();if(!success) throw Error('clipboard');
      }
      announce(message);
    } catch { announce('El navegador no permitió copiar. Seleccione el texto de la ficha para copiarlo.'); }
  }
  function renderSources() {
    const groups = [{title:'Fuentes nacionales',items:state.sources.filter(s => /^N/.test(s.id))},{title:'Documentos regionales y de servicio',items:state.sources.filter(s => /^R/.test(s.id))},{title:'Documentos identificados por obtener',items:state.sources.filter(s => !/^[NR]/.test(s.id))}];
    return `<a class="back-link" href="#">${icon('back')}Volver al catálogo</a><div class="info-page-heading"><p class="eyebrow">Respaldo documental</p><h1>Fuentes y versiones</h1><p>Cada ficha conserva el documento y la página de origen. El alcance regional, los periodos impresos y los documentos por obtener se mantienen visibles. El manual de oferta institucional se consulta aquí. Cada ficha del buscador identifica el documento del que proceden sus criterios.</p></div>${groups.map(group => group.items.length ? `<h2 class="source-group-title">${esc(group.title)}</h2>${group.items.map(source => `<article class="source-card"><div class="source-card-header"><div><span class="source-card-id">${esc(source.id)}${source.tema?' · '+esc(source.tema):''}</span><h2>${esc(source.titulo)}</h2></div></div><div class="card-badges">${statusBadge(source)}</div><div class="source-metadata" style="margin-top:12px"><span>${esc(source.codigo || 'Sin código identificado')}</span><span>${esc(source.fecha || 'Sin fecha confirmada')}</span>${source.pageCount?`<span>${esc(source.pageCount)} páginas</span>`:''}</div><p><strong>Alcance:</strong> ${esc(source.alcance || 'Por documentar')}<br><strong>Vigencia declarada:</strong> ${esc(source.vigencia || 'No confirmada')}</p>${source.estado?`<p>${esc(source.estado)}</p>`:''}${source.limites?`<p>${esc(source.limites)}</p>`:''}<div class="source-actions">${source.localPdf||source.pageImageBase?sourceActions(source):source.enlace?`<a class="button button-secondary" href="${esc(validURL(source.enlace))}" target="_blank" rel="noopener noreferrer">${icon('external')}Ver respaldo de la identificación</a>`:''}</div></article>`).join('')}`:'').join('')}`;
  }
  function renderGuide() {
    const steps=[
      ['Busque la patología','Escriba el diagnóstico, un síntoma o una palabra del criterio. El control Mostrar primero ordena las fuentes por preferencia sin ocultar temas. En Filtros puede limitar el alcance o elegir una especialidad o un documento. El catálogo inicial reúne las referencias hacia atención especializada; los criterios de retorno se consultan desde su documento.'],
      ['Elija el documento aplicable','La ficha identifica si el criterio es nacional, regional o de un servicio. Si un tema reúne varias fuentes, elija el documento según el destino de la referencia y su ámbito antes de consultar las casillas. La fuente nacional o más reciente no sustituye automáticamente a las otras. Un filtro explícito por documento se respeta al abrir desde el catálogo. Las marcas permanecen separadas por documento.'],
      ['Compruebe los requisitos','Revise los criterios clínicos, el manejo previo y los estudios. La lista distingue los requisitos deseables o condicionados. Cada ficha abre en blanco. Para recuperar lo revisado en esta pestaña, toque “Continuar esta revisión”. Con “Nueva referencia” se eliminan las marcas y la ruta de esa ficha. Volver del visor conserva la revisión en curso.'],
      ['Consigne la información en el expediente','Puede copiar un esquema para completar la referencia en el sistema institucional. La app no recibe nombres ni información clínica de pacientes. El esquema no reemplaza la valoración ni la justificación del profesional.'],
      ['Disponga de los estudios en EDUS','Si los estudios ya están disponibles en EDUS, indique su fecha y ubicación. Si recibe resultados o informes impresos que no constan en el expediente, incorpórelos mediante Asistente EDUS conforme al procedimiento institucional e indique cuáles están en sus adjuntos. Conserve las exigencias de imágenes y materiales originales que establezca la fuente.'],
      ['Consulte la página original','“Ver páginas de la fuente” abre el documento con un botón para volver a la ficha. “Guardar o compartir PDF” prepara el archivo para el menú de su dispositivo. En iPhone, elija Guardar en Archivos o Imprimir. Los documentos completos se preparan únicamente cuando usted lo solicita.'],
      ['Use favoritas, impresión y revisión de filtro','La estrella guarda sus fichas frecuentes en este dispositivo. El botón de impresora prepara una copia legible. El médico filtrador puede copiar elementos por revisar; una casilla sin marcar no demuestra que una referencia esté incompleta.']
    ];
    return `<a class="back-link" href="#">${icon('back')}Volver al catálogo</a><div class="info-page-heading"><p class="eyebrow">Una consulta, una referencia mejor sustentada</p><h1>Cómo usarla</h1><p>Una herramienta de consulta para Medicina General y para la revisión de referencias, con acceso a los documentos que respaldan cada criterio.</p><button type="button" class="button button-secondary installation-help-button" data-install-help aria-haspopup="dialog">Cómo instalar la app</button></div><div class="guide-grid">${steps.map((step,i)=>`<section class="guide-card"><span class="section-number">${i+1}</span><h2>${esc(step[0])}</h2><p>${esc(step[1])}</p></section>`).join('')}</div>`;
  }
  function renderAbout() {
    return `<a class="back-link" href="#">${icon('back')}Volver al catálogo</a><div class="info-page-heading"><p class="eyebrow">Iniciativa de la DRIPSSHA · Huetar Atlántica</p><h1>Créditos y contacto</h1><p>Criterios de referencia: los documentos de respaldo disponibles en el momento de la consulta.</p></div><div class="credits-grid"><section class="info-panel about-panel"><h2>Iniciativa regional</h2><p><strong>Dirección de Red Integrada de Prestación de Servicios de Salud Huetar Atlántica</strong><br>DRIPSSHA · Caja Costarricense de Seguro Social</p><p>Iniciativa de la herramienta y organización del contenido para facilitar la consulta de los criterios de referencia.</p></section><section class="info-panel about-panel"><h2>Documentos de respaldo</h2><p>Los documentos institucionales corresponden a la CCSS y a los equipos autores identificados en cada fuente. La app organiza su consulta, conserva sus condiciones y enlaza las páginas de respaldo.</p><p>La autoría, el alcance, el aval identificado y la vigencia declarada se presentan en <a href="#fuentes">Fuentes y versiones</a>. Los documentos regionales, de servicio o de procedencia pendiente mantienen esa identificación.</p><p>La disponibilidad de un documento en esta app no confirma por sí misma su vigencia ni sustituye el aval institucional de sus criterios.</p></section></div><section class="info-panel about-panel"><h2>El propósito</h2><p>Facilitar la consulta de los criterios institucionales para preparar referencias completas desde el primer nivel y apoyar su revisión. Cada ficha reúne las condiciones documentadas para referir, con los requisitos y su fuente.</p><h2>Actualización del contenido</h2><p>Actualizada: <time datetime="${esc(APP_RELEASE.updatedAt)}">${esc(UPDATED_LABEL)}</time> · Costa Rica.</p><p>Corte documental: 28 de octubre de 2026. Las fichas se basan en las copias identificadas en Fuentes. Los documentos con periodos impresos concluidos o procedencia pendiente se identifican como tales.</p><p>Favoritas y consultas recientes se guardan en este dispositivo. Las marcas de revisión se conservan durante la sesión del navegador.</p><h2>Privacidad y estadísticas de uso</h2><p>La aplicación usa Google Analytics para medir el uso y las consultas de fichas. No envía a Analytics el texto que escribe en el buscador. Evite ingresar datos de pacientes.</p></section>${feedbackPanel()}`;
  }
  function renderUpdateDate() {
    $$('[data-app-updated]').forEach(item=>{
      item.dateTime=APP_RELEASE.updatedAt;
      item.textContent=UPDATED_LABEL;
    });
  }
  function showScreen(name) {
    $('#catalog-screen').hidden=name!=='catalog';$('#detail-screen').hidden=name!=='detail';$('#info-screen').hidden=name!=='info';
    $$('[data-catalog-only]').forEach(entry=>{
      entry.dataset.catalogVisible=String(name==='catalog');
      entry.hidden=name!=='catalog'||entry.dataset.installState!=='available';
    });
    $$('.utility-nav [data-nav]').forEach(link=>{ if(location.hash==='#'+link.dataset.nav) link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');});
    state.lastScreen=name;
  }
  function handleRoute() {
    if(!state.ready)return;
    const hash=location.hash.replace(/^#/,'');
    if(state.lastScreen==='catalog'&&!state.navigatingFromCatalog) saveCatalog(window.scrollY);
    if(state.lastScreen==='detail') saveDetailReading();
    if(!hash.startsWith('ficha/')){
      state.navigatingFromCatalog=false;
      safeWrite(sessionStorage,`${STORE}:returnDetail`,null);
      safeWrite(sessionStorage,`${STORE}:returnComparison`,null);
    }
    if(hash.startsWith('ficha/')){
      let id;try{id=decodeURIComponent(hash.slice(6));}catch{id='';}
      const returnMarker=safeRead(sessionStorage,`${STORE}:returnDetail`,null),restoreReading=returnMarker?.id===id;
      state.returnReview=restoreReading ? returnMarker.review : null;
      if(returnMarker)safeWrite(sessionStorage,`${STORE}:returnDetail`,null);
      showScreen('detail');renderDetail(id,restoreReading);
      const reading=restoreReading?detailReading(id):{scrollY:state.comparisonScroll||0};
      if(restoreReading)$$('#detail-screen details').forEach((node,i)=>{if(reading.openSections.includes(i))node.open=true;});
      if((restoreReading||reading.scrollY)&&state.query&&!state.filtered.length)state.filtered=filterCards();
      state.reading?.mark($('#detail-screen'),state.filtered,id);
      state.comparisonScroll=0;
      requestAnimationFrame(()=>{$('#detail-title')?.focus({preventScroll:true});window.scrollTo(0,reading.scrollY);});
    }else if(['guia','fuentes','acerca','cambios'].includes(hash)){
      state.currentId='';showScreen('info');$('#info-screen').innerHTML=hash==='fuentes'?renderSources():hash==='guia'?renderGuide():renderAbout();
      document.title=`${hash==='fuentes'?'Fuentes y versiones':hash==='guia'?'Cómo usarla':'Créditos y contacto'} · Criterios de referencia`;
      const marker=safeRead(sessionStorage,`${STORE}:returnInfo`,null);
      if(marker)safeWrite(sessionStorage,`${STORE}:returnInfo`,null);
      const y=marker?.hash===location.hash?Math.max(0,Number(marker.scrollY)||0):0;
      requestAnimationFrame(()=>{
        if(state.lastScreen!=='info'||location.hash!=='#'+hash)return;
        window.scrollTo(0,y);
        if(marker?.hash===location.hash)state.reading?.restoreSource(marker);
      });
    }else{
      if(state.refreshOnReturn&&state.lastScreen&&state.lastScreen!=='catalog'){
        saveCatalog();location.reload();return;
      }
      // El enlace al protocolo aplica una sola vez el filtro de documento.
      // Se puede quitar o cambiar al volver de la ficha sin reactivar la ruta.
      const requested = /^documento\/([NR]\d{2})$/.exec(hash)?.[1];
      if(requested && state.cards.some(c=>c.sourceId===requested&&isCatalogCard(c))){
        Object.assign(state,{query:'',titlesOnly:false,byText:false,specialty:'',scope:'',priority:'',
          source:requested,mode:'all',visible:PAGE_SIZE,returnCard:'',filtersOpen:false});
        syncControls();saveCatalog(0);
        history.replaceState(history.state,'',location.pathname+location.search);
      }
      state.currentId='';showScreen('catalog');renderCatalog();document.title='Criterios de referencia · DRIPSSHA';
      requestAnimationFrame(()=>{
        if(state.returnCard){
          const card=$$('#results-grid .card-main, #specialty-general [data-card-link], #return-matches [data-card-link]').find(link=>link.dataset.cardLink===state.returnCard);
          card?.focus({preventScroll:true});state.returnCard='';
        }
        window.scrollTo(0,state.scroll);
      });
    }
  }
  function resetFilters() {
    state.titlesOnly=false;state.byText=false;
    state.query='';state.specialty='';state.scope='';state.priority='';state.source='';state.visible=PAGE_SIZE;
    syncControls();renderCatalog();saveCatalog(0);
  }
  function removeFilter(key) {
    if(!['query','specialty','scope','priority','source'].includes(key))return;
    if(key==='query'){state.titlesOnly=false;state.byText=false;}
    state[key]='';state.visible=PAGE_SIZE;renderCatalog();saveCatalog(0);
  }
  function showSource(link) {
    if(activeSource)return;
    const panel=document.createElement('div');
    panel.id='source-screen';
    panel.innerHTML=DOCUMENT_PAGES.source.body;
    const style=sourceStyle;
    const styles=$$('link[rel="stylesheet"]').filter(item=>item!==style&&!item.disabled&&!/\/(?:theme|pdf-actions)\.css$/.test(item.href));
    const siblings=[...document.body.children].filter(node=>!node.hidden&&!node.matches('script,dialog'));
    const lifetime=new AbortController();
    activeSource={panel,style,styles,siblings,lifetime,title:document.title,scroll:scrollY,link};
    document.title=DOCUMENT_PAGES.source.title;
    siblings.forEach(node=>node.hidden=true);
    styles.forEach(item=>item.disabled=true);
    style.media='all';
    document.body.append(panel);
    const back=$('#return',panel);
    back.href='./'+(new URLSearchParams(location.search).get('return')||'');
    back.addEventListener('click',event=>{
      if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      event.preventDefault();
      history.go(-history.state.sourceDepth);
    });
    window.scrollTo(0,0);
    back.focus({preventScroll:true});
    import('./viewer.js').then(()=>{
      if(!lifetime.signal.aborted)window.ReferencePageViewer(state.sources,lifetime.signal);
    }).catch(()=>{
      if(lifetime.signal.aborted)return;
      $('#loading',panel).hidden=true;
      $('#error',panel).hidden=false;
      $('#title',panel).textContent='No se pudo iniciar el visor';
      $('#retry',panel).onclick=()=>location.reload();
    });
  }
  function closeSource() {
    const view=activeSource;
    activeSource=null;
    safeWrite(sessionStorage,`${STORE}:returnDetail`,null);
    view.lifetime.abort();
    $('#pdf-action-dialog[open]')?.close();
    view.panel.remove();
    view.style.media='not all';
    view.styles.forEach(item=>item.disabled=false);
    view.siblings.forEach(node=>node.hidden=false);
    document.title=view.title;
    view.link?.focus({preventScroll:true});
    window.scrollTo(0,view.scroll);
  }
  // popstate también se dispara al paginar o deshacer una navegación.
  // El montaje y el desmontaje deben ocurrir una sola vez por visita.
  window.addEventListener('popstate',event=>{
    if(event.state?.sourceDepth && new URLSearchParams(location.search).get('screen')==='source'){
      if(!activeSource)showSource();
    }else if(activeSource)closeSource();
  });
  function attachEvents() {
    $('#search').addEventListener('input',event=>{
      const hadQuery=Boolean(norm(state.query));
      state.titlesOnly=false;state.byText=false;
      state.query=event.target.value;measureSearch();
      if(!hadQuery&&norm(state.query))state.sort='relevance';
      state.visible=PAGE_SIZE;clearTimeout(state.debounce);
      state.debounce=setTimeout(()=>{renderCatalog();saveCatalog(0);},120);
    });
    $('#clear-search').addEventListener('click',()=>{removeFilter('query');$('#search').focus();});
    $('#titles-only').addEventListener('click',()=>{
      state.titlesOnly=!state.titlesOnly;state.visible=PAGE_SIZE;
      renderCatalog();saveCatalog(0);
    });
    for(const [id,key] of [['specialty-filter','specialty'],['scope-filter','scope'],['priority-filter','priority'],['source-filter','source'],['sort-order','sort']]) $('#'+id).addEventListener('change',event=>{state[key]=event.target.value;state.visible=PAGE_SIZE;renderCatalog();saveCatalog(0);});
    $('#source-preference').addEventListener('change',event=>{
      state.preferred=event.target.value;
      safeWrite(localStorage,`${STORE}:source-order`,state.preferred);
      renderCatalog();
      announce('Se actualizó el orden de las fuentes. La búsqueda se conserva.');
    });
    $('#empty-remove-scope').addEventListener('click',()=>removeFilter('scope'));
    $('#empty-remove-limits').addEventListener('click',()=>{
      if(state.rescueSearch){state.mode='all';state.specialty='';state.priority='';}
      state.source='';removeFilter('scope');
    });
    $('#empty-remove-source').addEventListener('click',()=>removeFilter('source'));
    const searchSuggestion=(value,byText)=>{
      state.byText=byText;state.titlesOnly=false;
      state.query=value;measureSearch();state.sort='relevance';state.visible=PAGE_SIZE;
      renderCatalog();saveCatalog(0);
    };
    $('#empty-suggestion').addEventListener('click',event=>searchSuggestion(event.currentTarget.value,state.suggestByText));
    $('#code-prefixes').addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(button){searchSuggestion(button.value,false);$('#search').focus();}
    });
    $('#filter-toggle').addEventListener('click',()=>{state.filtersOpen=!state.filtersOpen;syncControls();saveCatalog();});
    const tabs = $$('[data-list-mode]');
    tabs.forEach((button, index) => {
      button.addEventListener('click', () => setMode(button.dataset.listMode));
      button.addEventListener('keydown', event => {
        if (event.altKey || event.metaKey || event.ctrlKey) return;
        const next = {ArrowRight:(index+1)%tabs.length, ArrowLeft:(index+tabs.length-1)%tabs.length, Home:0, End:tabs.length-1}[event.key];
        if (!Number.isInteger(next)) return;
        event.preventDefault();
        setMode(tabs[next].dataset.listMode);
        tabs[next].focus();
      });
    });
    $('#reset-filters').addEventListener('click',resetFilters);
    $('#active-filter-list').addEventListener('click',event=>{const button=event.target.closest('[data-remove-filter]');if(button)removeFilter(button.dataset.removeFilter);});
    $('#empty-remove-priority').addEventListener('click',()=>removeFilter('priority'));
    $('#empty-reset').addEventListener('click',()=>{state.mode='all';resetFilters();});
    $('#load-more').addEventListener('click',()=>{
      const firstNew=state.visible;
      state.visible+=PAGE_SIZE;renderCatalog(true);saveCatalog(window.scrollY);
      const item=$$('#results-grid .card-main')[firstNew];
      if(item){item.focus({preventScroll:true});item.scrollIntoView({block:'nearest'});}
    });
    $('#catalog-screen').addEventListener('click',event=>{const favorite=event.target.closest('[data-favorite]');if(favorite){toggleFavorite(favorite.dataset.favorite);return;}if(event.target.closest('[data-card-link]')&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey&&!event.defaultPrevented){state.finalizeSearch?.();saveCatalog(window.scrollY);state.returnCard=event.target.closest('[data-card-link]').dataset?.cardLink;state.navigatingFromCatalog=true;}});
    document.addEventListener('click',event=>{
      const sourceChoice=event.target.closest('[data-source-choice]');
      const plainClick=!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey&&!event.defaultPrevented;
      if(sourceChoice&&plainClick){
        event.preventDefault();
        if(sourceChoice.dataset.sourceChoice===state.currentId){
          const comparison=sourceChoice.closest('.document-comparison');
          if(comparison)comparison.open=false;
          $('#detail-source-select')?.focus();
        }else chooseDocument(sourceChoice.dataset.sourceChoice);
        return;
      }
      const sourceLink=plainClick&&event.button===0&&event.target.closest('a[href^="./?screen=source&"]');
      if(sourceLink&&!activeSource&&!sourceLink.target&&!sourceStyle.dataset.failed){
        if(state.currentId){
          saveDetailReading();
          safeWrite(sessionStorage,`${STORE}:returnDetail`,{id:state.currentId,review:state.previousReview?null:state.review});
        }
        history.pushState({sourceDepth:1},'',sourceLink.href);
        event.preventDefault();
        showSource(sourceLink);
        return;
      }
      if(plainClick&&state.lastScreen==='info'&&event.target.closest('a[data-source-action="pages"]')){
        const link=event.target.closest('a[data-source-action="pages"]');
        safeWrite(sessionStorage,`${STORE}:returnInfo`,{hash:location.hash,scrollY:window.scrollY,href:link.href,top:link.getBoundingClientRect().top});
      }
      if(!state.currentId&&plainClick&&event.target.closest('.source-choice-required .comparison-page')){
        safeWrite(sessionStorage,`${STORE}:returnComparison`,{
          hash:location.hash,fromCatalog:$('.source-choice-required')?.dataset?.fromCatalog==='true',
          shared:Boolean($('.source-choice-required .shared-document')),scrollY:window.scrollY,
          openSections:$$('#detail-screen details').flatMap((node,i)=>node.open?[i]:[])
        });
      }
      if(state.currentId&&!$('#detail-screen').hidden&&plainClick&&event.target.closest('a[data-source-action="pages"],a[href^="./?screen=source"]')){
        saveDetailReading();
        safeWrite(sessionStorage,`${STORE}:returnDetail`,{id:state.currentId,review:state.previousReview ? null : state.review});
      }
      if(event.target.closest('[data-copy-email]')){copyText(REPORT_EMAIL,'Correo de contacto copiado.');return;}
      if(event.target.closest('[data-copy-report]')){const card=state.cards.find(item=>item.id===state.currentId);copyText(reportText(card),'Datos del reporte copiados. Complete su observación en el correo.');return;}
    });
    document.addEventListener('keydown',event=>{if(!activeSource&&event.key==='/'&&!document.querySelector('dialog[open]')&&!/INPUT|TEXTAREA|SELECT/.test(event.target.tagName)&&!event.metaKey&&!event.ctrlKey&&!event.altKey){event.preventDefault();if($('#catalog-screen').hidden)location.hash='';requestAnimationFrame(()=>$('#search').focus());}});
    window.addEventListener('hashchange',event=>{
      if(activeSource)return;
      const old=new URL(event.oldURL);
      if(old.searchParams.get('screen')==='source'&&old.searchParams.get('return')===location.hash)return;
      handleRoute();
    });
    window.addEventListener('pagehide',()=>{if(activeSource)return;if(!$('#catalog-screen').hidden)saveCatalog(window.scrollY);else saveDetailReading();});
    window.addEventListener('pageshow',event=>{if(event.persisted&&state.ready&&!activeSource){
      if(!$('#catalog-screen').hidden){syncControls();renderCatalog();}
      if(state.currentId){
        const card=state.cards.find(c=>c.id===state.currentId);if(card)updateChecklist(card);
        const marker=safeRead(sessionStorage,`${STORE}:returnDetail`,null);
        if(marker?.id===state.currentId){const reading=detailReading(state.currentId);safeWrite(sessionStorage,`${STORE}:returnDetail`,null);applyDetailTab(reading.detailTab);requestAnimationFrame(()=>window.scrollTo(0,reading.scrollY));}
      }
    }});
    window.addEventListener('online',updateNetwork);window.addEventListener('offline',updateNetwork);
    window.addEventListener('storage',event=>{if(event.key===`${STORE}:favorites`){state.favorites=new Set(safeRead(localStorage,`${STORE}:favorites`,[]).filter(id=>state.cards.some(card=>card.id===id&&isCatalogCard(card))));updateFavoriteCounts();if(!$('#catalog-screen').hidden)renderCatalog();if(state.currentId)updateDetailFavorite();}});
  }
  function updateNetwork(){ $('#offline-note').hidden=navigator.onLine; }
  async function fetchJSON(url) {
    // Una red lenta puede completar la descarga mientras siga entregando datos.
    const controller=new AbortController();
    let timer;
    const progress=()=>{ clearTimeout(timer); timer=setTimeout(()=>controller.abort(),30000); };
    progress();
    try {
      const response=await fetch(url,{signal:controller.signal,cache:'no-cache'});
      progress(); // La recepción de cabeceras inicia la espera del primer bloque.
      if(!response.ok)throw new Error(`HTTP ${response.status}`);
      let data;
      if(response.body?.getReader) {
        const reader=response.body.getReader(),decoder=new TextDecoder();
        let text='';
        try {
          for (;;) {
            const {value,done}=await reader.read();
            if(done)break;
            if(value.byteLength)progress();
            text+=decoder.decode(value,{stream:true});
          }
        } finally {reader.releaseLock();}
        data=JSON.parse(text+decoder.decode());
      } else data=await response.json();
      if(!data||typeof data!=='object')throw new Error('Formato de datos incorrecto');
      return data;
    } finally {clearTimeout(timer);}
  }
  async function loadData() {
    $('#results-grid').setAttribute('aria-busy','true');
    try{
      const [cards,sources,topics]=await Promise.all([fetchJSON('data/cards.json'),fetchJSON('data/sources.json'),fetchJSON('data/topics.json')]);
      if(!Array.isArray(cards)||!Array.isArray(sources)||!Array.isArray(topics.groups))throw new Error('Formato de datos incorrecto');
      state.sources=sources;state.sourceMap=new Map(sources.map(source=>[source.id,source]));
      state.cards=cards.filter(card=>card&&card.id&&card.name&&card.specialty).map(card=>({...card,aliases:arr(card.aliases),criteria:arr(card.criteria),studies:arr(card.studies),prior:arr(card.prior),notes:arr(card.notes),pages:arr(card.pages)}));
      state.topicIndex=createTopicIndex(state.cards,topics.groups);state.topics=state.topicIndex.topics;
      state.index=new Map(state.cards.map(card=>[card.id,buildIndex(card)]));state.ready=true;
      const activeIds=new Set(state.cards.filter(isCatalogCard).map(card=>card.id));
      state.favorites=new Set([...state.favorites].filter(id=>activeIds.has(id)));state.recent=state.recent.filter(id=>activeIds.has(id));
      // Se reutilizan solo los datos públicos que ya superaron createTopicIndex.
      // La medición no interviene en la carga ni recibe el estado de la consulta.
      window.referenceCatalogData = {cards,sources,topics,release:{appVersion:VERSION}};
      window.dispatchEvent(new Event('reference-catalog-ready'));
      populateFilters();handleRoute();window.ReferenceDocumentEntry?.ready();
    }catch(error){
      window.ReferenceDocumentEntry?.fail();
      $('#results-grid').innerHTML=`<div class="data-error" style="grid-column:1/-1"><strong>No se pudo cargar el catálogo.</strong><br>${error.name==='AbortError'?'La conexión tardó más de lo previsto.':'Compruebe su conexión e inténtelo de nuevo.'}<br><button id="retry-data" class="button button-secondary" type="button" style="margin-top:12px">Reintentar carga</button></div>`;
      $('#results-grid').setAttribute('aria-busy','false');$('#result-count').textContent='Catálogo pendiente de carga';$('#retry-data').addEventListener('click',loadData);
    }
  }
  async function installServiceWorker() {
    if(!('serviceWorker' in navigator)||!/^https?:$/.test(location.protocol))return;
    const warning=$('#edition-warning');
    const warn=()=>{
      const edition='Edición abierta '+VERSION+' ('+UPDATED_LABEL+').';
      warning.textContent='No se pudo verificar la actualización del catálogo. '+edition+' Vuelva a abrir la aplicación con conexión antes de usar la ficha.';
      warning.hidden=false;
    };
    try{
      const hadController=Boolean(navigator.serviceWorker.controller);
      let refreshed=false;
      navigator.serviceWorker.addEventListener('controllerchange',()=>{
        warning.hidden=true;
        if(!hadController||refreshed)return;
        refreshed=true;
        if(!state.ready||state.lastScreen!=='catalog'||document.querySelector('dialog[open]')||document.activeElement?.id==='search'){
          announce('Actualización disponible. Se aplicará al volver a abrir el catálogo.');
          state.refreshOnReturn=true;
          return;
        }
        saveCatalog(window.scrollY);
        location.reload();
      });
      const registration=await navigator.serviceWorker.register('sw.js',{scope:'./',updateViaCache:'none'});
      // La edición nueva puede quedar en espera mientras haya pestañas de la anterior.
      const showWaiting=(worker=registration.waiting)=>{
        const instruction='Cuando termine la consulta, cierre todas las pestañas y ventanas de Criterios de referencia y vuelva a abrir la aplicación.';
        const initial='Actualización lista. Versión abierta '+VERSION+'. '+instruction;
        warning.textContent=initial;
        warning.hidden=false;
        if(typeof MessageChannel!=='function'||!worker?.postMessage)return;
        // La descarga podría cambiar mientras consultamos la edición en espera.
        const {port1,port2}=new MessageChannel();
        const timeout=setTimeout(()=>port1.close(),3000);
        port1.onmessage=({data})=>{
          clearTimeout(timeout);
          port1.close();
          if(registration.waiting!==worker||worker.state!=='installed'||warning.hidden||warning.textContent!==initial)return;
          if(data?.type!=='EDITION'||typeof data.version!=='string'||!/^\d+\.\d+\.\d+$/.test(data.version)||data.version===VERSION)return;
          warning.textContent='Actualización lista. Versión abierta '+VERSION+'. Nueva versión '+data.version+'. '+instruction;
        };
        try{worker.postMessage({type:'GET_EDITION'},[port2]);}
        catch{clearTimeout(timeout);port1.close();port2.close();}
      };
      if(registration.active&&registration.waiting?.state==='installed')showWaiting();
      const watch=()=>{
        const worker=registration.installing;
        if(!worker)return;
        const inspect=()=>{
          if(worker.state==='redundant'&&!registration.waiting&&(!registration.installing||registration.installing===worker))warn();
          if(worker.state==='installed'||worker.state==='activated'){
            worker.removeEventListener('statechange',inspect);
            if(worker.state==='installed'&&registration.active&&registration.active!==worker)showWaiting(worker);
            else warning.hidden=true;
          }
        };
        worker.addEventListener('statechange',inspect);
        inspect();
      };
      registration.addEventListener('updatefound',watch);
      watch();
      window.addEventListener('online',()=>registration.update().catch(warn));
    }catch{warn();}
  }
  function readingTools(){
    const top=document.createElement('button');
    top.title='Volver al inicio';top.type='button';top.className='reading-top button button-secondary no-print';
    top.innerHTML=icon('back')+'<span>Volver al inicio</span>';
    top.addEventListener('click',()=>{
      const target=state.lastScreen==='detail'?$('#detail-title'):state.lastScreen==='catalog'?$('#main'):$('#info-screen h1');
      if(target)target.tabIndex=-1;
      target?.focus({preventScroll:true});
      window.scrollTo({top:0,behavior:'instant'});
    });
    const bar=document.createElement('div');
    bar.className='reading-meter no-print';
    bar.setAttribute('aria-hidden','true');
    $('main').append(top,bar);
    let scheduled=false;
    function refresh(){
      scheduled=false;
      const detail=$('#detail-screen'),height=window.innerHeight;
      const end=detail.offsetTop+detail.offsetHeight-height;
      bar.hidden=detail.hidden||end<height*.5;
      if(!bar.hidden)bar.style.transform='scaleX('+Math.max(0,Math.min(1,window.scrollY/end))+')';
      top.classList.toggle('scrolled',window.scrollY>height*.7);
      top.hidden=($('#catalog-screen').offsetHeight+detail.offsetHeight+$('#info-screen').offsetHeight)<height;
    }
    const schedule=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(refresh);}};
    window.addEventListener('scroll',schedule,{passive:true});
    window.addEventListener('resize',schedule);
    if(window.ResizeObserver)new ResizeObserver(schedule).observe($('main'));
    schedule();
    // Se resaltan nodos de texto, sin insertar la consulta como código HTML,
    // cambiar las casillas o alterar los documentos y los textos para copiar.
    function mark(panel,hits,id){
      schedule();
      if(!state.query||!hits?.length)return;
      const hit=id?hits.find(result=>result.allCards.some(item=>item.id===id)):null;
      const tokens=id?hit?.match?.tokens:hits.flatMap(item=>item.match?.tokens||[]);
      if(!tokens?.length)return;
      const phrases={
        hta:['hipertension arterial'],epoc:['enfermedad pulmonar obstructiva cronica'],acv:['evento cerebrovascular','accidente cerebrovascular'],
        hpb:['hbp','hiperplasia prostatica benigna','hiperplasia benigna de prostata'],itu:['ivu','infeccion del tracto urinario'],
        vih:['hiv','virus de inmunodeficiencia humana','virus de la inmunodeficiencia humana'],iam:['infarto agudo de miocardio','infarto agudo del miocardio'],
        tdah:['deficit de atencion con o sin hiperactividad'],tep:['tromboembolismo pulmonar'],lumbalgia:['lumbago','lumbalgias','dolor lumbar'],
        dm1:['dm 1','dm tipo 1','diabetes tipo i','diabetes tipo 1','diabetes mellitus tipo i','diabetes mellitus tipo 1','diabetes mellitas tipo 1'],
        dm2:['dm 2','dm tipo 2','diabetes tipo ii','diabetes tipo 2','diabetes mellitus tipo ii','diabetes mellitus tipo 2','diabetes mellitus tipo 1 o 2','dm 1 y 2'],
        erc:['enfermedad renal cronica'],asma:['asmaticos','asmaticas','asmatico','asmatica']
      };
      const terms=new Set(tokens.filter(word=>word.length>=3&&!['con','los','las','por','del','para','una','sin','que','tipo'].includes(word)));
      if(!terms.size||terms.size>24||[...terms].some(term=>term.length>80))return;
      for(const word of terms)if(Object.hasOwn(phrases,word))for(const phrase of phrases[word])terms.add(phrase);
      const expressions=[...terms].sort((a,b)=>b.length-a.length).map(value=>{
        const text=value.replace(/ /g,'\\s+');
        return value.length<=3||value.includes(' ')||['asma','epoc','erge'].includes(value)?'\\b'+text+'\\b':text;
      });
      const pattern=new RegExp(expressions.join('|'),'g');
      const selector=id?'#detail-title,.detail-specialty,.checklist-text,.guide-original,.guide-note,.full-source-text,.source-variant,.review-supplement li':'.card-main h3,.card-specialty,.card-excerpt';
      for(const block of $$(selector,panel)){
        const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
        const nodes=[];
        while(walker.nextNode())if(!walker.currentNode.parentElement.closest('mark,small'))nodes.push(walker.currentNode);
        for(const node of nodes){
          const text=node.nodeValue;
          const folded=text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
          if(folded.length!==text.length)continue;
          let start=0;
          const fragment=document.createDocumentFragment();
          for(const match of folded.matchAll(pattern)){
            if(match[0]==='les'&&text.slice(match.index,match.index+3)!=='LES')continue;
            const mark=document.createElement('mark');mark.className='search-hit';
            mark.textContent=text.slice(match.index,match.index+match[0].length);
            fragment.append(text.slice(start,match.index),mark);
            start=match.index+match[0].length;
          }
          if(start){fragment.append(text.slice(start));node.replaceWith(fragment);}
        }
      }
    }
    // Al cargar el registro, las etiquetas de conexión de los PDF pueden
    // cambiar de alto. Mantener el enlace consultado en su posición.
    function restoreSource(marker){
      const panel=$('#info-screen');
      const link=$$('a[data-source-action="pages"]',panel).find(a=>a.href===marker.href);
      if(!link||!Number.isFinite(marker.top))return;
      const align=()=>{
        if(!link.isConnected||panel.hidden)return;
        const delta=link.getBoundingClientRect().top-marker.top;
        if(Math.abs(delta)>1)window.scrollBy(0,delta);
      };
      align();
      if(!window.ResizeObserver)return;
      const observer=new ResizeObserver(align);
      const gestures=['wheel','pointerdown','touchstart','keydown'];
      const stop=()=>{
        observer.disconnect();
        for(const event of gestures)window.removeEventListener(event,stop);
      };
      for(const event of gestures)window.addEventListener(event,stop,{passive:true});
      observer.observe(panel);setTimeout(stop,1200);
    }
    return {mark,restoreSource};
  }
  // El visor abierto desde el catálogo usa los nodos de la misma pestaña.
  // Una dirección externa directa sigue entrando por mountDocumentScreen.
  const sourceStyle=document.createElement('link');
  sourceStyle.rel='stylesheet';
  sourceStyle.href='viewer.css';
  sourceStyle.media='not all';
  sourceStyle.addEventListener('error',()=>{sourceStyle.dataset.failed='1';},{once:true});
  document.head.append(sourceStyle);
  let activeSource=null;
  state.reading=readingTools();
  renderUpdateDate();attachEvents();updateNetwork();loadData();installServiceWorker();
})();
