// Ejecutar tras compilar. Solo se sirven scripts, estilos, catálogo y páginas ficticias.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=process.env.CRITERIOS_DIST||path.resolve(__dirname,'../dist');
const tracking=/\/data\/(cards|sources|topics)\.json$/;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CRITERIOS_CHROMIUM||undefined});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const page=await context.newPage(),errors=[],requests=[];
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!=='https://test.invalid')return route.abort();
    const name=url.pathname.slice(1)||'index.html';
    if(tracking.test(url.pathname))requests.push(name);
    if(name.startsWith('assets/pages/'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="700" height="900"><rect width="700" height="900" fill="#ddd"/></svg>'});
    if(name==='data/config.json')return route.fulfill({json:{}});
    if(!/^(?:data\/[a-z]+\.json|[\w.-]+\.(?:js|css|html|webmanifest|svg))$/.test(name)||!fs.existsSync(path.join(root,name)))return route.abort();
    return route.fulfill({path:path.join(root,name)});
  });
  await page.goto('https://test.invalid/');
  await page.locator('#results-grid a[href*="#ficha/"]').first().waitFor();
  await page.locator('#load-more').click();
  const favorite=page.locator('#results-grid [data-favorite]').nth(35);
  await favorite.focus();
  await page.keyboard.press('Enter');
  assert.equal(await favorite.getAttribute('aria-pressed'),'true');
  assert(await favorite.evaluate(button=>button===document.activeElement),'El botón 36 debe conservar el foco');
  await page.keyboard.press('Enter');
  assert.equal(await favorite.getAttribute('aria-pressed'),'false');
  console.log('El foco se conserva al agregar y retirar la favorita 36.');
  await page.locator('#search').fill('K134');
  await page.locator('#results-grid a[href*="k134" i]').first().click();
  const card=page.url(),link=page.locator('#detail-screen [data-source-action=pages]:visible').first();
  await link.waitFor();
  const check=page.locator('#detail-screen [data-check-id]:visible').first();
  if(await check.count())await check.check();
  console.log('Catálogo inicial',requests.splice(0));
  for(const mode of ['enlace','atrás']){
    await link.click();await page.locator('#page-image:visible').waitFor();
    const first=await page.locator('#page').inputValue();
    await page.locator('#next').click();
    await page.locator('#page-image:visible').waitFor();
    assert.equal(Number(await page.locator('#page').inputValue()),Number(first)+1);
    if(mode==='enlace')await page.locator('#return').click();
    else{
      await page.goBack();
      await page.waitForFunction(n=>document.getElementById('page')?.value===n,first);
      await page.goBack();
    }
    await link.waitFor();
    assert.equal(page.url(),card);
    console.log('Solicitudes al abrir, paginar y regresar por '+mode,requests);
    assert.deepEqual(requests,[]);
    if(await check.count())assert(await check.isChecked());
  }
  await page.locator('#back-to-results').click();
  await page.locator('#search:visible').waitFor();
  assert.equal(await page.locator('#search').inputValue(),'K134');
  // La ruta directa también debe abrir la fuente si no hay catálogo en memoria.
  await page.goto('https://test.invalid/?screen=source&source=R01&page=154&return='+encodeURIComponent(new URL(card).hash));
  await page.locator('#page-image:visible').waitFor();
  assert.equal(await page.locator('#page').inputValue(),'154');
  assert.equal(await page.locator('#return').evaluate(a=>a.href),card);
  assert.equal(await page.locator('.viewer-header').evaluate(el=>getComputedStyle(el).position),'sticky');
  assert.deepEqual(errors,[]);
  console.log('M08 aprobado en Chromium',browser.version());
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
