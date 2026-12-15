// Ejecutar con Playwright tras compilar. Solo se admite el catálogo local y su interfaz.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=process.env.CRITERIOS_DIST||path.resolve(__dirname,'../dist');
async function check(browser,width) {
  const context=await browser.newContext({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600,serviceWorkers:'block'});
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(5000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{
    const url=new URL(route.request().url()),name=url.pathname.slice(1)||'index.html';
    if(url.origin!=='https://test.invalid')return route.abort();
    if(name==='data/config.json')return route.fulfill({json:{}});
    if(!/^(?:data\/[a-z]+\.json|[\w.-]+\.(?:js|css|html|webmanifest|svg))$/.test(name)||!fs.existsSync(path.join(root,name)))return route.abort();
    return route.fulfill({path:path.join(root,name)});
  });
  await page.goto('https://test.invalid/');
  const rows=page.locator('#results-grid .card-main'),search=page.locator('#search');
  const suggestion=page.locator('#empty-suggestion'),titles=page.locator('#titles-only');
  await rows.first().waitFor();
  const fit=async name=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' excede el ancho de '+width+' px');
  async function query(q){
    await search.fill(q);
    await page.waitForFunction(value=>document.querySelector('[data-remove-filter="query"] strong')?.textContent===value,q);
    assert.equal(await search.inputValue(),q);
    await fit(q);
  }
  for(const [q,term] of [['CIE-10 E11 diabetes','diabetes'],['diabetes CIE10 E11','diabetes'],['azúcar alta','diabetes'],['N20','litiasis renal'],['M54.5','lumbalgia']]){
    await query(q);
    assert.equal(await rows.count(),0);
    assert.equal(await suggestion.getAttribute('value'),term);
    const count=Number((await suggestion.textContent()).match(/\((\d+) temas?\)/)[1]);
    assert(count>0);
    await suggestion.click();
    assert.equal(await search.inputValue(),term);
    assert.equal(await rows.count(),count);
    assert.match(await page.locator('#match-note').textContent(),/Resultados por texto/);
    await fit(term);
  }
  const origins=await page.locator('.result-card').filter({has:page.getByRole('heading',{name:'Lumbalgias',exact:true})}).locator('.match-source').allTextContents();
  assert.deepEqual(origins.map(s=>s.split(' ')[0]).sort(),['N14','R01']);
  await query('cefaleas');
  assert.equal(await rows.count(),14);
  assert.equal(await page.locator('.match-label').count(),7);
  await titles.click();
  assert.equal(await rows.count(),7);
  assert.equal(await page.locator('.match-label').count(),0);
  assert.equal(await titles.getAttribute('aria-pressed'),'true');
  await fit('Solo títulos');
  await rows.first().click();
  await page.waitForURL(/#ficha\//);
  await page.goBack();
  await titles.waitFor();
  assert.equal(await rows.count(),7);
  await titles.click();
  assert.equal(await rows.count(),14);
  await query('cauda CIE-10 G83.4');
  assert.equal(await rows.count(),1);
  assert.equal(await titles.isVisible(),false);
  await page.locator('#clear-search').click();
  assert.equal(await search.inputValue(),'');
  assert.deepEqual(errors,[]);
  console.log(width+' px. Sugerencias, fuentes, títulos, regreso y limpieza correctos.');
  await context.close();
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CRITERIOS_CHROMIUM||undefined});
  try{for(const width of [320,390,1280])await check(browser,width);}
  finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
