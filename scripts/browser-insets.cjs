// Ensayo local de la cabecera, la ficha y el visor con márgenes de pantalla simulados.
// Requiere Chromium de Playwright y una compilación de dist/.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const dist=process.env.CRITERIOS_DIST||path.resolve(__dirname,'../dist');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CRITERIOS_CHROMIUM||undefined});
 try {
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'});
  const page=await ctx.newPage();
  await page.route('**/*',route=>{
   const url=new URL(route.request().url()),name=url.pathname.slice(1)||'index.html';
   if(url.origin!=='https://test.invalid')return route.abort();
   if(name==='data/config.json')return route.fulfill({json:{}});
   if(name.startsWith('assets/pages/'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"/>'});
   if(!/^(?:data\/[a-z]+\.json|[\w.-]+\.(?:js|css|html|webmanifest|svg))$/.test(name)||!fs.existsSync(path.join(dist,name)))return route.abort();
   return route.fulfill({path:path.join(dist,name)});
  });
  const cdp=await ctx.newCDPSession(page);
  const inspect=async selectors=>{
   for(const [width,height,top,side] of [[390,844,47,0],[844,390,0,47],[440,956,62,0],[956,440,0,62]]){
    await page.setViewportSize({width,height});
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,bottom:top?34:21,left:side,right:side}});
    await page.evaluate(()=>window.scrollTo(0,0));
    for(const selector of selectors){
     const b=await page.locator(selector).boundingBox();
     assert(b&&b.y>=top&&b.x>=side&&b.x+b.width<=width-side&&b.width>=44&&b.height>=44,selector+' fuera del área segura a '+width+' px');
    }
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Desbordamiento a '+width+' px');
   }
  };
  await page.goto('https://test.invalid/');
  await page.locator('.card-main').first().waitFor();
  await inspect(['.appearance-toggle','a[data-nav=fuentes]']);
  await page.evaluate(()=>{location.hash='ficha/n16-rinitis-alergica-referencia-desde-pediatria-a-alergologia'});
  await page.locator('#detail-favorite').waitFor();
  await inspect(['#back-to-results','#detail-favorite']);
  await page.locator('.source-panel a[data-source-action=pages]').first().click();
  await page.locator('#page-image:visible').waitFor();
  await inspect(['#return']);
  await page.locator('#return').click();
  await page.locator('#back-to-results').waitFor();
  console.log('Márgenes comprobados en catálogo, ficha y visor con cuatro orientaciones y tamaños.');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
