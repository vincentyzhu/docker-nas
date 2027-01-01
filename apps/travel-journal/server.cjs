'use strict';
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const crypto=require('node:crypto');
const scrypt=require('node:util').promisify(crypto.scrypt);
const {seed,build}=require('./build.cjs');
const random=n=>crypto.randomBytes(n).toString('base64url');
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const hash=async(password,salt)=>scrypt(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});
const matches=async(user,password)=>crypto.timingSafeEqual(await hash(password,user.salt),Buffer.from(user.hash,'hex'));
const {normalizeTrip,planCopy}=require('./model.js');
const maxBytes=16*1024*1024;
const lifetime=12*3600;
const cookie='xinglvji_sid';
const initialFile='首次登录.txt';
const fail=(code,message)=>{throw Object.assign(new Error(message),{status:code})};
function checkTrips(items){
 const valid=Array.isArray(items)&&items.length<=5000&&items.every(t=>
  t&&typeof t.id==='string'&&/^[\w-]{1,80}$/.test(t.id)&&typeof t.city==='string'&&t.city.trim()&&t.city.length<=60&&
  typeof t.note==='string'&&typeof t.done==='boolean'&&typeof t.start==='string'&&/^[1-9]\d{3}-\d\d-\d\d$/.test(t.start)&&
  Number.isFinite(Date.parse(t.start))&&new Date(t.start).toISOString().slice(0,10)===t.start&&
  Array.isArray(t.days)&&t.days.length>0&&t.days.length<=366&&Date.parse(t.start)+(t.days.length-1)*86400000<=Date.parse('9999-12-31')&&
  t.days.every(day=>Array.isArray(day)&&day.length===3&&day.every(slot=>typeof slot==='string')));
 if(!valid||new Set(items.map(t=>t.id)).size!==items.length)fail(400,'行程格式或日期有误');
 try{return items.map(normalizeTrip)}catch{fail(400,'行程项目格式不正确')}
}
async function body(req,limit){
 if(req.headers['content-type']?.split(';')[0]!=='application/json')fail(415,'仅支持 JSON');
 const chunks=[];let size=0;
 for await(const part of req){size+=part.length;if(size>limit)fail(413,'请求过大，请精简数据');chunks.push(part)}
 let obj;
 try{obj=JSON.parse(Buffer.concat(chunks).toString())}catch{fail(400,'无法读取请求')}
 if(!obj||typeof obj!=='object'||Array.isArray(obj))fail(400,'无效请求');
 return obj;
}
function username(value){
 const name=typeof value==='string'?value.normalize('NFKC').trim().toLowerCase():'';
 if(!/^[\p{L}\p{N}_-]{2,32}$/u.test(name))fail(400,'账号需为 2–32 位，可使用中文、字母、数字、下划线或短横线');
 return name;
}
async function start({initialTrips,dir=path.join(__dirname,'data'),port=18743,backups=port!==0,external=port===0?null:process.env.PUBLIC_ORIGIN,host=external?'0.0.0.0':'127.0.0.1'}={}){
 if(external&&(!external.startsWith('https://')||new URL(external).origin!==external))throw Error('PUBLIC_ORIGIN 必须是无尾斜杠的 HTTPS 来源');
 const secure=external?'; Secure':'';
 const ui=build();
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const file=path.join(dir,initialFile);
 const db=new DatabaseSync(path.join(dir,'journal.sqlite'));
 db.exec(`PRAGMA foreign_keys=ON;
 PRAGMA busy_timeout=3000;
 CREATE TABLE IF NOT EXISTS users(
 id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, hash TEXT NOT NULL,
 admin INTEGER NOT NULL DEFAULT 0, temporary INTEGER NOT NULL DEFAULT 1,
 revision INTEGER NOT NULL DEFAULT 0, trips TEXT NOT NULL DEFAULT '[]'
 );
 CREATE TABLE IF NOT EXISTS sessions(
 token TEXT PRIMARY KEY, uid INTEGER NOT NULL REFERENCES users(id), marker TEXT NOT NULL, expires INTEGER NOT NULL
 );`);
 const one=(sql,...args)=>db.prepare(sql).get(...args);
 const run=(sql,...args)=>db.prepare(sql).run(...args);
 const transaction=f=>{
  db.exec('BEGIN IMMEDIATE');
  try{const result=f();db.exec('COMMIT');return result}
  catch(e){db.exec('ROLLBACK');throw e}
 };
 // Upgrade existing databases in place. A fresh tag also distinguishes reused usernames.
 transaction(()=>{
  const columns=db.prepare('PRAGMA table_info(users)').all().map(c=>c.name);
  if(!columns.includes('disabled'))db.exec('ALTER TABLE users ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0');
  if(!columns.includes('manage_tag'))db.exec('ALTER TABLE users ADD COLUMN manage_tag TEXT');
  run('UPDATE users SET manage_tag=hex(randomblob(16)) WHERE manage_tag IS NULL');
 });
 const store=require('./storage.cjs').storage({db,dir,run,one,transaction,fail,maxBytes,backups});
 const temp=async()=>{
  const password=random(16),salt=random(16);
  return {password,salt,value:(await hash(password,salt)).toString('hex')};
 };
 if(!one('SELECT id FROM users LIMIT 1')){
  const t=await temp(),original=JSON.stringify(checkTrips(initialTrips??seed()));
  transaction(()=>{
   if(one('SELECT id FROM users LIMIT 1'))return;
   run('INSERT INTO users(name,salt,hash,admin,trips,manage_tag) VALUES(?,?,?,1,?,?)','admin',t.salt,t.value,original,random(16));
   fs.writeFileSync(file,'管理员账号  admin\n一次性初始密码  '+t.password+'\n请在本机登录后立即修改，改密后本文件将自动移除。\n',{flag:'wx',mode:0o600});
  });
 }
 const dummy={salt:random(16),hash:'00'.repeat(64)};
 const attempts=new Map();
 function throttle(key){
  const now=Date.now();
  for(const [k,v] of attempts)if(v.until<=now)attempts.delete(k);
  const entry=attempts.get(key)||{count:0,until:now+5*60000};
  if(entry.count>=10||attempts.size>1000)fail(429,'尝试次数过多，请 5 分钟后再试');
  entry.count++;attempts.set(key,entry);
 }
 function issue(uid,res){
  const token=random(32);
  run('DELETE FROM sessions WHERE expires<=?',Date.now());
  run('INSERT INTO sessions VALUES(?,?,?,?)',digest(token),uid,random(18),Date.now()+lifetime*1000);
  res.setHeader('Set-Cookie',`${cookie}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${lifetime}${secure}`);
 }
 const session=token=>one(`SELECT u.id,u.name,u.admin,u.temporary,u.revision,s.marker
 FROM sessions s JOIN users u ON u.id=s.uid WHERE s.token=? AND s.expires>? AND u.disabled=0`,token,Date.now());
 function requireSession(req,token){
  const user=session(token);
  if(!user||user.marker!==req.headers['x-journal-session'])fail(401,'登录已失效或账号已切换，请重新登录');
  return user;
 }
 async function manageUser(req,token,admin,data){
  const {action,tag,current,confirmName}=data;
  const name=username(data.name);
  if(!['disable','enable','reset','delete'].includes(action))fail(400,'无效的管理操作');
  if(name===admin.name)fail(403,'不能对当前管理员执行此操作');
  if(action==='delete'&&confirmName!==name)fail(400,'请输入完全一致的账号名称');
  if(action==='reset'||action==='delete'){
   if(typeof current!=='string'||!current||current.length>256)fail(400,'请输入管理员当前密码');
   throttle('manage:'+admin.id);
   const record=one('SELECT salt,hash FROM users WHERE id=?',admin.id);
   if(!await matches(record,current))fail(400,'管理员密码不正确');
   attempts.delete('manage:'+admin.id);
  }
  const replacement=action==='reset'?await temp():null;
  return transaction(()=>{
   const actor=requireSession(req,token);
   if(!actor.admin||actor.temporary)fail(403,'仅管理员可以管理账号');
   const target=one('SELECT id,admin,disabled,manage_tag FROM users WHERE name=?',name);
   if(!target)fail(404,'账号已不存在，请刷新账号列表');
   if(target.admin||target.id===actor.id)fail(403,'不能对管理员执行此操作');
   if(tag!==target.manage_tag)fail(409,'账号状态已更新，请返回账号列表后重新操作');
   run('DELETE FROM sessions WHERE uid=?',target.id);
   if(action==='delete'){
    run('DELETE FROM users WHERE id=? AND admin=0',target.id);
   }else if(replacement){
    run('UPDATE users SET salt=?,hash=?,temporary=1,manage_tag=? WHERE id=?',replacement.salt,replacement.value,random(16),target.id);
   }else{
    run('UPDATE users SET disabled=?,manage_tag=? WHERE id=?',Number(action==='disable'),random(16),target.id);
   }
   store.log(actor,({enable:'启用账号',disable:'禁用账号',delete:'删除账号',reset:'重置密码'})[action],name);
   attempts.delete('login:'+name);
   attempts.delete('change:'+target.id);
   if(action==='delete')attempts.delete('share:'+target.id);
   return replacement?{name,password:replacement.password,disabled:target.disabled}:{ok:true};
  });
 }
 const assets=new Map();
 function asset(key,type,body){
  assets.set(key,{type,body,compressed:type.startsWith('image')?null:require('node:zlib').gzipSync(body)});
 }
 asset('/','text/html; charset=utf-8',ui.page);assets.set('/index.html',assets.get('/'));
 asset('/client.js','text/javascript; charset=utf-8',ui.client);
 for(const [key,type] of Object.entries({'favicon.ico':'image/x-icon','favicon.svg':'image/svg+xml','journey.webp':'image/webp','cities.jpg':'image/jpeg','sw.js':'text/javascript','app.webmanifest':'application/manifest+json','icon-192.png':'image/png','icon-512.png':'image/png','vendor/qrcode.js':'text/javascript','vendor/atlas.json':'application/json'}))asset('/'+key,type,fs.readFileSync(path.join(__dirname,key)));
 let origin,active=0;
 const server=http.createServer({requestTimeout:20000,headersTimeout:10000},async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'none'; img-src 'self' data: blob:; worker-src 'self'; manifest-src 'self'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  const send=(obj,code=200)=>{
   const body=JSON.stringify(obj),gzip=body.length>1500&&req.headers['accept-encoding']?.includes('gzip')&&['/api/trips','/api/draft','/api/original'].includes(req.url);
   res.writeHead(code,{'Content-Type':'application/json; charset=utf-8',Vary:'Accept-Encoding',...(gzip?{'Content-Encoding':'gzip'}:{})});
   res.end(gzip?require('node:zlib').gzipSync(body,{level:2}):body);
  };
  const {method,url}=req;
  try{
   if(req.headers.host!==new URL(origin).host||req.headers.origin&&req.headers.origin!==origin)fail(403,'来源不允许');
   if(method==='GET'&&assets.has(url)){
    const {type,body,compressed}=assets.get(url);
    if(type.startsWith('image/'))res.setHeader('Cache-Control','public, max-age=86400');
    const gzip=compressed&&req.headers['accept-encoding']?.includes('gzip');
    res.writeHead(200,{'Content-Type':type,Vary:'Accept-Encoding',...(gzip?{'Content-Encoding':'gzip'}:{})});
    return res.end(gzip?compressed:body);
   }
   if(!url.startsWith('/api/'))fail(404,'不存在');
   const token=digest((req.headers.cookie||'').split(/;\s*/).find(c=>c.startsWith(cookie+'='))?.slice(cookie.length+1)||'');
   const route=method+' '+url;
   if(route==='GET /api/session'){
    const user=session(token);
    if(user?.admin)user.hasOriginal=fs.existsSync(path.join(__dirname,'旅行轨迹总览.md'));
    return send({user:user||null});
   }
   const write=method!=='GET';
   if(write&&req.headers.origin!==origin)fail(403,'请从本站提交');
   const data=write?await body(req,['/api/trips','/api/draft'].includes(url)?maxBytes:url==='/api/settings'?65536:4096):{};
   if(route==='POST /api/login'){
    const name=username(data.name);
    if(typeof data.password!=='string'||data.password.length>256)fail(400,'请输入有效密码');
    throttle('login:'+name);
    if(active>=4)fail(429,'请稍后重试');
    const record=one('SELECT id,salt,hash,manage_tag FROM users WHERE name=? AND disabled=0',name);
    let ok;
    active++;
    try{ok=await matches(record||dummy,data.password)}finally{active--}
    if(!ok||!record||!one('SELECT id FROM users WHERE id=? AND manage_tag=? AND disabled=0',record.id,record.manage_tag))fail(401,'账号或密码不正确，或账号已禁用');
    attempts.delete('login:'+name);
    transaction(()=>{run('DELETE FROM sessions WHERE token=?',token);issue(record.id,res)});
    return send({ok:true});
   }
   const user=requireSession(req,token);
   if(route==='POST /api/logout'){
    run('DELETE FROM sessions WHERE token=?',token);
    res.setHeader('Set-Cookie',cookie+'=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'+secure);
    return send({ok:true});
   }
   if(route==='POST /api/password'){
    const {current,password}=data;
    if(typeof current!=='string'||current.length>256||typeof password!=='string'||password.length>128||[...password].length<12||!password.trim())fail(400,'新密码需为 12–128 位');
    if(current===password)fail(400,'新密码不能与当前密码相同');
    throttle('change:'+user.id);
    const record=one('SELECT salt,hash FROM users WHERE id=?',user.id);
    if(!await matches(record,current))fail(400,'当前密码不正确');
    const salt=random(16),value=(await hash(password,salt)).toString('hex');
    transaction(()=>{
     requireSession(req,token);
     run('UPDATE users SET salt=?,hash=?,temporary=0,manage_tag=? WHERE id=?',salt,value,random(16),user.id);
     run('DELETE FROM sessions WHERE uid=?',user.id);
     store.log(user,'修改密码');issue(user.id,res);
    });
    attempts.delete('change:'+user.id);
    if(user.admin&&user.temporary){
     if(backups)store.tick();
     try{fs.unlinkSync(file)}catch{console.warn('初始密码已失效，请检查首次登录文件。')}
    }
    return send({ok:true});
   }
   if(user.temporary)fail(403,'请先更换初始密码');
   if(url==='/api/users'||url==='/api/users/manage'){
    if(!user.admin)fail(403,'仅管理员可以管理账号');
    if(url==='/api/users/manage'){
     if(method!=='POST')fail(405,'不支持的操作');
     return send(await manageUser(req,token,user,data));
    }
    if(method==='GET')return send({users:db.prepare('SELECT name,admin,temporary,disabled,manage_tag AS tag FROM users ORDER BY id').all()});
    if(method==='POST'){
     const name=username(data.name);
     const t=await temp();
     requireSession(req,token);
     const result=run('INSERT INTO users(name,salt,hash,manage_tag) VALUES(?,?,?,?) ON CONFLICT(name) DO NOTHING',name,t.salt,t.value,random(16));
     if(!result.changes)fail(409,'这个账号已存在');
     store.log(user,'创建账号',name);return send({name,password:t.password},201);
    }
   }
   if(route==='GET /api/trips'){
    const row=one('SELECT revision,trips FROM users WHERE id=?',user.id);
    return send({revision:row.revision,trips:JSON.parse(row.trips)});
   }
   if(route==='GET /api/original'&&user.admin)return send({trips:checkTrips(seed())});
   if(route==='POST /api/share'){
    const name=username(data.name);
    if(name===user.name)fail(400,'请填写其他账号，自己的行程可使用复制功能');
    throttle('share:'+user.id);
    transaction(()=>{
     const source=one('SELECT trips,revision FROM users WHERE id=?',user.id);
     if(source.revision!==data.revision)fail(409,'行程已更新，请刷新后重新确认分享内容');
     const trip=JSON.parse(source.trips).find(item=>item.id===data.id);
     if(!trip)fail(404,'当前账号中找不到该行程');
     const target=one('SELECT id,trips FROM users WHERE name=? AND disabled=0',name);
     if(!target)fail(404,'接收账号不存在或已禁用，请核对账号');
     const list=JSON.parse(target.trips);
     const updated=JSON.stringify([{...planCopy(trip,data.options||{}),id:'trip-'+crypto.randomUUID()},...list]);
     store.shared(user,{...target,name},trip.city);
     if(list.length>=5000||Buffer.byteLength(updated)>maxBytes-1024)fail(409,'对方空间不足，未发送副本');
     run('UPDATE users SET trips=?,revision=revision+1 WHERE id=?',updated,target.id);
    });
    return send({name},201);
   }
   if(route==='PUT /api/trips'){
    if(!Number.isSafeInteger(data.revision))fail(400,'版本无效');
    return send(store.store(user,checkTrips(data.trips),data.revision));
   }
   const result=await store.handle(route,user,data);
   if(result!==null)return send(result);
   fail(404,'不存在');
  }catch(e){
   if(!e.status)console.error('请求处理失败',e.code||e.name);
   if(!res.headersSent)send({error:e.status?e.message:'服务暂时不可用'},e.status||500);
  }
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,resolve)});
 store.schedule();
 origin=external||'http://127.0.0.1:'+server.address().port;
 server.on('close',()=>{store.stop();db.close()});
 return {server,origin};
}
module.exports={start,initialFile,checkTrips};
if(require.main===module)start().then(({origin})=>console.log('行旅记 '+origin+'  初次登录请查看 data/首次登录.txt')).catch(e=>{console.error(e.message);process.exitCode=1});
