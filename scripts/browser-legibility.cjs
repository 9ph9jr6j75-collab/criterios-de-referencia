// Tras npm run build, ejecutar node scripts/browser-legibility.cjs con Playwright y Chromium.
// CRITERIOS_FULL=1 añade anchos intermedios. Datos locales, sin conexión a servicios externos.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const dist=process.env.CRITERIOS_DIST||path.resolve(__dirname,'../dist');

function inspect({theme,reading,controls,top,bottom}){
  const root=document.documentElement;
  root.dataset.theme=theme;
  root.dataset.reading=reading;
  const faults=[];
  if(root.scrollWidth>innerWidth) faults.push('Desborde horizontal');
  const rgba=s=>s.match(/[\d.]+/g).map(Number);
  const blend=(a,b)=>a.slice(0,3).map((c,i)=>c*(a[3]??1)+b[i]*(1-(a[3]??1)));
  const lum=rgb=>.05+rgb.reduce((sum,c,i)=>{
    c/=255;
    return sum+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
  },0);
  // En estas vistas los fondos del texto son colores sólidos, a veces con transparencia.
  const cache=new Map();
  function background(el){
    if(!el)return [255,255,255];
    if(cache.has(el))return cache.get(el);
    const css=getComputedStyle(el), color=rgba(css.backgroundColor);
    if(css.backgroundImage!=='none')faults.push('Verificar manualmente el fondo de '+el.className);
    const result=color.length===3?color:blend(color,background(el.parentElement));
    cache.set(el,result);
    return result;
  }
  let size=Infinity,contrast=Infinity,footer=Infinity,texts=0,sourceTexts=0;
  for(const el of document.querySelectorAll('body *')){
    if(el.closest('svg,option,.sr-only,.skip-link')||![...el.childNodes].some(n=>n.nodeType===3&&n.data.trim()))continue;
    if(!el.checkVisibility({opacityProperty:true,visibilityProperty:true})||!el.getClientRects().length)continue;
    const css=getComputedStyle(el), px=parseFloat(css.fontSize);
    const name=el.localName+'#'+el.id+'.'+el.className;
    size=Math.min(size,px);
    texts++;
    if(el.closest('.source-card'))sourceTexts++;
    if(px<12)faults.push(name+' '+px+' px');
    const rect=el.getBoundingClientRect();
    if(rect.left<-.5||rect.right>innerWidth+.5||(el.clientWidth>1&&el.scrollWidth>el.clientWidth+1))faults.push(name+' recortado');
    if(el.matches(':disabled'))continue;
    if(css.opacity!=='1')faults.push('Verificar manualmente la opacidad de '+name);
    const bg=background(el), fg=blend(rgba(css.color),bg);
    const ratio=Math.max(lum(fg),lum(bg))/Math.min(lum(fg),lum(bg));
    contrast=Math.min(contrast,ratio);
    if(el.closest('footer'))footer=Math.min(footer,ratio);
    if(ratio<4.5)faults.push(name+' contraste '+ratio.toFixed(3));
  }
  for(const selector of controls){
    const el=document.querySelector(selector);
    if(!el){faults.push('Falta '+selector);continue;}
    el.scrollIntoView({block:'center',behavior:'instant'});
    const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
    if(y<top||y>innerHeight-bottom||!el.contains(document.elementFromPoint(x,y)))faults.push(selector+' centro no pulsable');
  }
  return {size,contrast,footer,texts,sourceTexts,controls:controls.length,faults:[...new Set(faults)]};
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CRITERIOS_CHROMIUM||undefined});
  try{
    const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'});
    const page=await context.newPage(), cdp=await context.newCDPSession(page), errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),name=url.pathname.slice(1)||'index.html';
      if(url.origin!=='https://test.invalid')return route.abort();
      if(name==='data/config.json')return route.fulfill({json:{}});
      if(!/^(?:data\/[a-z]+\.json|[\w.-]+\.(?:js|css|html|webmanifest|svg))$/.test(name)||!fs.existsSync(path.join(dist,name)))return route.abort();
      return route.fulfill({path:path.join(dist,name)});
    });
    await page.goto('https://test.invalid/');
    await page.locator('.card-main').first().waitFor();
    await page.locator('.stats-choice summary').click();
    const widths=process.env.CRITERIOS_FULL==='1'?[320,360,375,390,412,440]:[320,390,440];
    async function check(view,controls){
      const rows=[];
      for(const width of widths){
        const top=width===440?62:47,bottom=34;
        await page.setViewportSize({width,height:Math.round(width*2.16)});
        await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,bottom,left:0,right:0}});
        for(const theme of ['light','dark'])for(const reading of ['normal','large','larger']){
          const row=await page.evaluate(inspect,{theme,reading,controls:[...controls,'.app-footer a','#stats-switch'],top,bottom});
          assert.deepEqual(row.faults,[],[view,width,theme,reading,...row.faults].join(' '));
          assert(row.texts>0&&Number.isFinite(row.footer));
          if(view==='fuentes')assert(row.sourceTexts>400,'Faltan documentos de respaldo');
          rows.push({...row,width,theme,reading});
        }
      }
      const min=key=>Math.min(...rows.map(row=>row[key])),sum=key=>rows.reduce((a,row)=>a+row[key],0);
      console.log(view,rows.length,'escenarios,',sum('texts'),'textos,',sum('controls'),'centros pulsables, mínimos',min('size'),'px, contraste',min('contrast').toFixed(3),'y pie',min('footer').toFixed(3));
    }
    await check('catálogo',['.appearance-toggle','[data-nav=fuentes]','#filter-toggle']);
    await page.locator('#filter-toggle').click();
    await page.locator('#specialty-filter').selectOption({label:'Cardiología'});
    await page.locator('.specialty-general-source').first().waitFor();
    await check('filtros',['#specialty-filter','.specialty-general-source a']);
    async function navigate(hash,selector){
      await page.evaluate(h=>location.hash=h,hash);
      await page.locator(selector).first().waitFor();
    }
    await navigate('fuentes','.source-card');
    await check('fuentes',['.back-link','.source-card [data-source-action=pages]','.source-card [data-pdf-url]']);
    await navigate('ficha/n16-rinitis-alergica-referencia-desde-pediatria-a-alergologia','.source-panel .eyebrow');
    await check('ficha',['#back-to-results','#detail-favorite','.source-panel [data-source-action=pages]']);
    await navigate('ficha/n01-cardiopatia-isquemica','.source-choice-label');
    await check('selección',['#back-to-results','.source-pick']);
    await navigate('ficha/r01-cardiologia-arritmia-cardiaca-p18','.edus-guidance-label');
    await check('orientación',['#back-to-results','#detail-favorite','.source-panel [data-source-action=pages]']);
    assert.deepEqual(errors,[]);
  } finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
