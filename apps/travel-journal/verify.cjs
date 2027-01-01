const {chromium}=require('playwright'),path=require('node:path'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict'),fs=require('node:fs');
const {fixture,login}=require('./test-fixture.cjs');
(async()=>{
 const {origin,temporary,password,stop}=await fixture();
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const p=await browser.newPage({offline:false,viewport:{width:1280,height:880}});
 p.setDefaultTimeout(4000);
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('dialog',d=>d.accept());
 p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin+"/"))errors.push('Unexpected HTTP request')});
 const loc=s=>p.locator(s), click=s=>loc(s).first().click(), act=(a,sub='')=>click(sub+'[data-act="'+a+'"]'),fill=(s,x)=>loc(s).fill(x),number=async(s,n)=>{await p.waitForSelector('#cards,.days');await p.waitForFunction(([s,n])=>document.querySelectorAll(s).length===n,[s,n]);assert.equal(await loc(s).count(),n)};
 const shot=path=>p.screenshot({path:path+'.png'});
 const exported=async a=>{const [d]=await Promise.all([p.waitForEvent('download'),act(a)]);return fs.readFileSync(await d.path())};
 await login(p,origin,'admin',temporary,password);
 await number('.card',3);
 const original=JSON.parse(await exported('backup')).trips;
 assert.deepEqual(original,require('./test-fixture.cjs').demoTrips());
 console.log('All demo trips match');
 await click('nav button:nth-child(3)');
 await fill('#query','水牛奶');
 await number('.card',1);
 await loc('.card').click({position:{x:115,y:66}});
 await number('.day',8);await number('.day mark',2);
 await act('back');await fill('#query','');await click('[data-id="list"]');await number('.list .card',3);
 await click('.open:text("北京")');await number('.day',7);await shot('detail');
 await act('copy');await fill('#start','2028-02-27');assert.equal(await loc('#end').inputValue(),'2028-03-04');
 await click('#tabs button:nth-child(3)');await fill('[data-slot="2"]','什刹海夜游');
 await shot('editor');
 await click('[data-act=swap]:last-child');
 assert.equal(await loc('#tabs .selected').textContent(),'D04 03/01');
 await act('swap');
 assert.equal(await loc('[data-slot="2"]').inputValue(),'什刹海夜游');
 await act('save');await p.waitForSelector('#modal',{state:'hidden'});await number('.day',7);await act('back');
 await number('.card',1);
 await p.reload();await number('.card',4);await loc('#year').selectOption('2028');await number('.card',1);
 await fill('#query','什刹海');await act('detail');await number('mark',1);
 await act('more');await act('toggle');await p.waitForSelector('#modal',{state:'hidden'});await act('back');await number('.card',1);
 console.log('Search, list, archive, leap-year copy and persistence passed');
 await p.setViewportSize({width:390,height:844});
 await click('nav button:nth-child(2)');await act('new');
 await fill('#city','杭州');await fill('#start','2029-05-01');await fill('#end','2029-05-03');
 await fill('[data-slot="0"]','西湖\n游船');await act('extend');await fill('[data-slot="1"]','返程');
 await fill('#note','酒店 <test>');await shot('mobile-edit');
 await act('save');await p.waitForSelector('#modal',{state:'hidden'});await number('.day',4);await shot('mobile-detail');
 await click('.daytitle button');await fill('[data-slot="2"]','夜市');await act('save');await p.waitForSelector('#modal',{state:'hidden'});
 const md=(await exported('export')).toString();
 assert(md.includes('夜市')&&md.includes('西湖<br>游船')&&md.includes('返程'));
 await act('back');const data=await exported('backup');
 assert.equal(JSON.parse(data).trips.length,5);
 await act('more');await act('delete');await p.waitForSelector('#modal',{state:'hidden'});await number('.card',0);
 await act('data');await loc('#restore').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:data});await number('.card',5);
 await p.reload();await number('.card',5);
 assert.deepEqual(JSON.parse(await exported('backup')),JSON.parse(data));
 for(const width of [320,375,390,580,720,768,1024,1440]){
 await p.setViewportSize({width,height:800});
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+width);
 }
 assert.deepEqual(errors,[]);console.log('Mobile create/edit/delete, Markdown, JSON roundtrip, responsive widths, no external requests or JS errors passed');
 }finally{await browser.close();await stop()}
})()
