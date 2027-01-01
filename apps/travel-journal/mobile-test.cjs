const {fixture,login,secret}=require('./test-fixture.cjs');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const fixtureData=await fixture();
 const {origin,temporary,password,stop}=fixtureData;
 const browser=await chromium.launch({channel:'msedge',headless:true});
 const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 try{
 p.setDefaultTimeout(5000);
 const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
 p.on('dialog',d=>d.accept());
 const el=s=>p.locator(s).first(),click=s=>el(s).click(),a=(act,id)=>click('[data-act="'+act+'"]'+(id!=null?'[data-id="'+id+'"]':'')),wait=s=>el(s).waitFor(),fill=(s,v)=>el(s).fill(v),shot=name=>p.screenshot({path:name+'.png'});
 const closed=()=>p.waitForSelector('dialog[open]',{state:'hidden'});
 await login(p,origin,'admin',temporary,password);
 await p.waitForSelector('#toast.show',{state:'hidden'});await a('nav',3);await wait('#atlas');await shot('footprints-mobile');
 await click('[data-region="四川"]');await wait('.placeList .bare');
 await a('nav',0);await click('.open:text("北京")');await a('jump',1);
 await shot('timeline-mobile');await a('mode','art');await a('jump',1);await shot('route-mobile');
 await a('mode','timeline');await a('navigate','1:0:0');await click('.maps summary');await wait('#qr svg');await shot('nav-mobile');
 assert((await el('.maps a').getAttribute('href')).includes('uri.amap.com/search'));
 await a('provider','baidu');assert((await el('.maps a').getAttribute('href')).includes('api.map.baidu.com'));
 await a('close');await a('back');await a('new');await fill('#city','杭州');
 await click('#undated');await fill('#num','3');await fill('[data-slot="0"]','西湖\n灵隐寺\n湖畔酒店');await fill('#note','私人行程');
 await p.waitForResponse(r=>r.url().endsWith('/api/draft')&&r.request().method()==='PUT');
 await p.reload();await a('resume');await wait('#slots');
 assert.equal(await el('#num').inputValue(),'3');await a('save');await closed();
 await wait('.detail .date:text("日期待定")');
 await a('point','0:0:0');await wait('#pointForm');await shot('point-mobile');
 const input=(name,v)=>fill('#pointForm [name='+name+']',v);
 await input('time','10:00');await input('cost','25.50');await input('memo','私密信息');await input('duration','60');
 await el('#pointForm [name=booking]').selectOption('待预约');await input('remind','2029-05-01T09:30');
 await click('#pointForm details summary');await input('lng','120.15');await input('lat','30.23');
 await click('#pointForm [type=submit]');await closed();await wait('.point:has-text("私密信息")');
 await a('navigate','0:0:0');assert.equal(await p.locator('.ways a').count(),3);await a('close');
 await a('checkin','0:0:0');await wait('.visited');await a('movePoint','0:0:0');await a('down');await closed();
 assert((await el('[data-key="0:0:1"]').innerText()).includes('私密信息'));
 await a('point','0:0:1');await el('#pointForm [name=d]').selectOption('1');await click('#pointForm [type=submit]');await closed();
 await wait('#day1 .visited');await a('point','1:0:0');await click('#duplicate');await click('#pointForm [type=submit]');await closed();
 assert.equal(await p.locator('#day1 .point').count(),2);
 await a('expenses');await wait('#modal h3:text("51")');await a('close');
 await a('bookings');const [ics]=await Promise.all([p.waitForEvent('download'),a('ics')]);assert(ics.suggestedFilename().endsWith('.ics'));await a('close');
 await a('more');await a('cover');await el('#coverFile').setInputFiles('icon-512.png');await closed();await wait('.personalCover');
 await a('more');await a('offline');
 const code=secret();await fill('#vault [name=pass]',code);await fill('#vault [name=again]',code);
 await click('#vault [type=submit]');await closed();
 await a('more');await a('delete');await closed();await a('data');await a('trash');await a('recover');await closed();await wait('.open:text("杭州")');
 await a('account');await a('audit');await wait('.log:has-text("恢复行程")');await a('close');
 await p.context().setOffline(true);
 await p.reload();await wait('.offlineLink');await click('.offlineLink');await fill('#vault [name=pass]',code);
 await click('#vault [type=submit]');await wait('#modalTitle:text("杭州")');
 assert((await p.locator('#modal').innerText()).includes('私密信息'));
 assert.deepEqual(errors,[]);console.log('PASS mobile: map, station metadata, draft, undated, QR, booking ICS, check-in, reordering and cross-day copy, fees, custom cover, trash, log, offline encrypted read');
 }catch(e){await p.screenshot({path:'mobile-error.png'});throw e}
 finally{await browser.close();await stop()}
})()
