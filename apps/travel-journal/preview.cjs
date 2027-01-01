const {chromium}=require('playwright'), path=require('node:path'), {pathToFileURL}=require('node:url');
const {fixture,login}=require('./test-fixture.cjs');
(async()=>{
 const {origin,temporary,password,stop}=await fixture();
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const page=await browser.newPage({offline:false});
 page.on('pageerror',e=>console.log(e));
 await page.goto(origin);await page.waitForSelector('#loginForm');
 for(const width of [1440,390]){
 await page.setViewportSize({width,height:width===1440?850:844});await page.screenshot({path:'login-'+width+'.png'});
 }
 await login(page,origin,'admin',temporary,password);
 await page.waitForSelector("#toast.show",{state:"hidden"});await page.evaluate(()=>Promise.all(["/journey.webp","/cities.jpg"].map(src=>{const image=new Image();image.src=src;return image.decode()})));
 for(const width of [1440,390,820]){
 await page.setViewportSize({width,height:width===1440?940:844});
 await page.screenshot({path:'preview-'+width+'.png',fullPage:width!==390});
 console.log(width,await page.locator('.card').count(),await page.evaluate(()=>document.body.scrollWidth));
 }
 }finally{await browser.close();await stop()}
})()
