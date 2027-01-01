'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite'),assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const location=path.resolve(process.argv[2]||'.');
const root=fs.mkdtempSync(path.join(__dirname,'.test-journal-'));
const data=path.join(root,'one'),copy=path.join(root,'two');
const external='https://travel.example.com',host=new URL(external).host;
const {start,initialFile}=require(path.join(location,'server.cjs'));
const restore=require(path.join(location,'restore.cjs'));
const password=require('node:crypto').randomBytes(18).toString('hex');
delete process.env.BACKUP_DIR;
const serve=dir=>start({dir,port:0,host:'127.0.0.1',external,backups:dir===data});
let server,cookie='',marker='';
const close=()=>new Promise(r=>server.close(r));
async function request(route,body,overrides={},expected=200){
 const options={hostname:'127.0.0.1',port:server.address().port,path:route,method:body?'POST':'GET',headers:{Host:host,Origin:external,'Content-Type':'application/json',Cookie:cookie,'X-Journal-Session':marker,...overrides}};
 return new Promise((resolve,reject)=>{
  const req=http.request(options,res=>{
   let value='';res.setEncoding('utf8');res.on('data',chunk=>value+=chunk);res.on('end',()=>{
    try{
     assert.equal(res.statusCode,expected,route);
     if(res.headers['set-cookie']){
      const line=res.headers['set-cookie'][0];assert(line.includes('; Secure'));cookie=line.split(';')[0];
     }
     const result=route.startsWith('/api/')?JSON.parse(value):value;
     if(result.user)marker=result.user.marker;
     resolve(result);
    }catch(err){reject(err)}
   })
  });req.on('error',reject);req.end(body?JSON.stringify(body):undefined);
 });
}
(async()=>{
 try{
  assert.equal(require(path.join(location,'build.cjs')).seed().length,0);
  ({server}=await serve(data));
  const current=fs.readFileSync(path.join(data,initialFile),'utf8').split('\n')[1].trim().split(/\s+/).at(-1);
  await request('/',null,{Host:'invalid.example.org'},403);
  await request('/',null,{Origin:'http://travel.example.com'},403);
  for(const asset of ['/','/favicon.ico','/favicon.svg','/client.js','/sw.js','/app.webmanifest','/vendor/atlas.json','/vendor/qrcode.js','/journey.webp','/cities.jpg','/icon-192.png','/icon-512.png'])assert((await request(asset)).length>10);
  await request('/api/login',{name:'admin',password:current});await request('/api/session');await request('/api/password',{current,password});
  assert.equal((await request('/api/session')).user.hasOriginal,false);
  assert.deepEqual((await request('/api/trips')).trips,[]);
  let log;
  for(let i=0;i<50;i++){log=await request('/api/admin/log');if(log.last)break;await delay(100)}
  assert(log.last);const daily=log.last;
  await delay(30);
  const manual=await request('/api/admin/backup',{});assert.notEqual(manual.last,daily);
  await close();
  const file=path.join(data,'backups',manual.last);
  const db=new DatabaseSync(file,{readOnly:true});
  assert.equal(db.prepare('SELECT count(*) AS n FROM sessions').get().n,0);db.close();
  await restore(copy,fs.createReadStream(file));
  await assert.rejects(restore(copy,null),/非空/);
  ({server}=await serve(copy));assert.equal((await request('/api/session')).user,null);
  await request('/api/login',{name:'admin',password});assert((await request('/api/session')).user.admin);
  console.log('PASS release: empty admin, all assets, host + origin checks, Secure cookies, auto + manual backups, restore, old sessions revoked');
 }finally{
  if(server?.listening)await close();
  if(path.dirname(root)!==__dirname||!path.basename(root).startsWith('.test-journal-'))throw Error('Unexpected temp folder');
  for(const dir of [data,copy])if(fs.existsSync(dir)){
   const folder=path.join(dir,'backups');
   if(fs.existsSync(folder)){
    for(const f of fs.readdirSync(folder))if(/^journal-[\d-]+\.sqlite$/.test(f))fs.unlinkSync(path.join(folder,f));
    fs.rmdirSync(folder);
   }
   for(const f of [initialFile,'journal.sqlite'])if(fs.existsSync(path.join(dir,f)))fs.unlinkSync(path.join(dir,f));
   fs.rmdirSync(dir);
  }
  fs.rmdirSync(root);
 }
})()
