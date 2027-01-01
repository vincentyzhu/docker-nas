'use strict';
const {DatabaseSync,backup}=require('node:sqlite');
const fs=require('node:fs'),path=require('node:path');
const day=86400000;
function storage({db,dir,run,one,transaction,fail,maxBytes,backups}){
 db.exec(`CREATE TABLE IF NOT EXISTS trash(id INTEGER PRIMARY KEY AUTOINCREMENT, uid INTEGER REFERENCES users(id) ON DELETE CASCADE, deleted INTEGER, payload TEXT);
 CREATE TABLE IF NOT EXISTS drafts(uid INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, edited INTEGER, payload TEXT);
 CREATE TABLE IF NOT EXISTS settings(uid INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, payload TEXT);
 CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY, uid INTEGER REFERENCES users(id) ON DELETE SET NULL, actor TEXT, kind TEXT, target TEXT, at INTEGER);
 CREATE TABLE IF NOT EXISTS shares(id INTEGER PRIMARY KEY,uid INTEGER REFERENCES users(id) ON DELETE CASCADE, direction TEXT, peer TEXT, city TEXT, at INTEGER);
 CREATE INDEX IF NOT EXISTS trash_owner ON trash(uid,deleted);
 CREATE INDEX IF NOT EXISTS share_owner ON shares(uid,at);`);
 const log=(u,kind,target='')=>run('INSERT INTO activity(uid,actor,kind,target,at) VALUES(?,?,?,?,?)',u.id,u.name,kind,target,Date.now());
 function shared(from,to,city){
  const when=Date.now();
  for(const [id,way,name] of [[from.id,'发送',to.name],[to.id,'收到',from.name]]){
   run('INSERT INTO shares(uid,direction,peer,city,at) VALUES(?,?,?,?,?)',id,way,name,city,when);
  }
  log(from,'分享行程',to.name);
 }
 function store(user,items,revision){
  return transaction(()=>{
   const old=one('SELECT trips,revision FROM users WHERE id=?',user.id);
   if(old.revision!==revision)fail(409,'其他页面已保存修改，请刷新后重试');
   const next=new Set(items.map(t=>t.id));
   for(const t of JSON.parse(old.trips))if(!next.has(t.id)){
    run('INSERT INTO trash(uid,deleted,payload) VALUES(?,?,?)',user.id,Date.now(),JSON.stringify(t));
    log(user,'移入回收站');
   }
   const text=JSON.stringify(items);
   if(Buffer.byteLength(text)>maxBytes-1024)fail(413,'行程空间不足，请减少自定义图片');
   run('UPDATE users SET trips=?,revision=revision+1 WHERE id=?',text,user.id);
   return {revision:revision+1};
  });
 }
 const clean=()=>{
  run('DELETE FROM trash WHERE deleted<=?',Date.now()-30*day);
  run('DELETE FROM drafts WHERE edited<=?',Date.now()-30*day);
  run('DELETE FROM activity WHERE at<?',Date.now()-180*day);
 };
 let pending;
 const folder=process.env.BACKUP_DIR&&backups?path.resolve(process.env.BACKUP_DIR):path.join(dir,'backups');
 const retention=Math.max(7,Math.min(30,Number.parseInt(process.env.BACKUP_DAYS,10)||14));
 const filenames=()=>fs.existsSync(folder)?fs.readdirSync(folder).filter(f=>/^journal-\d{4}-\d\d-\d\d-\d+\.sqlite$/.test(f)).sort():[];
 async function snapshot(force=false){
  if(pending)return pending;
  if(!one('SELECT id FROM users WHERE admin=1 AND temporary=0'))return;
  clean();
  const stamp=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  if(!force&&filenames().at(-1)?.includes(stamp))return;
  fs.mkdirSync(folder,{recursive:true,mode:0o700});
  const file=path.join(folder,'journal-'+stamp+'-'+Date.now()+'.sqlite');
  pending=(async()=>{
   await backup(db,file+'.part');
   const copy=new DatabaseSync(file+'.part');
   try{
    copy.exec('PRAGMA secure_delete=ON;DELETE FROM sessions;');
    if(copy.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('备份校验失败');
   }finally{copy.close()}
   fs.renameSync(file+'.part',file);
   for(const name of filenames())if(name.slice(8,18)<new Date(Date.now()+8*3600000-(retention-1)*day).toISOString().slice(0,10))fs.unlinkSync(path.join(folder,name));
  })();
  try{await pending}finally{pending=null}
 }
 let timer;
 const tick=()=>snapshot().catch(e=>console.error('自动备份失败',e.message));
 function schedule(){
  clean();
  if(!backups)return;
  tick();timer=setInterval(tick,1800000);timer.unref();
 }
 const stop=()=>clearInterval(timer);
 async function handle(route,u,data){
  const list=(sql,...args)=>db.prepare(sql).all(...args);
  switch(route){
   case 'GET /api/settings':return JSON.parse(one('SELECT payload FROM settings WHERE uid=?',u.id)?.payload||'{}');
   case 'PUT /api/settings':{
    const settings={map:data.map==='baidu'?'baidu':'amap',rules:{}};
    for(const [key,value] of Object.entries(data.rules||{}))if(key.length<140&&typeof value==='string'&&/^[A-Z][a-zA-Z]{0,38}$/.test(value))settings.rules[key]=value;
    run('INSERT OR REPLACE INTO settings VALUES(?,?)',u.id,JSON.stringify(settings));return settings;
   }
   case 'GET /api/draft':{
    const row=one('SELECT edited,payload FROM drafts WHERE uid=?',u.id);
    return row?{edited:row.edited,content:JSON.parse(row.payload)}:{};
   }
   case 'PUT /api/draft':
    run('INSERT OR REPLACE INTO drafts VALUES(?,?,?)',u.id,Date.now(),JSON.stringify(data));return {ok:true};
   case 'DELETE /api/draft':run('DELETE FROM drafts WHERE uid=?',u.id);return {ok:true};
   case 'GET /api/shares':return {rows:list('SELECT direction,peer,city,at FROM shares WHERE uid=? ORDER BY id DESC LIMIT 200',u.id)};
   case 'GET /api/trash':
    clean();return {rows:list("SELECT id,deleted,json_extract(payload,'$.city') city,json_array_length(payload,'$.days') days FROM trash WHERE uid=? ORDER BY id DESC",u.id)};
   case 'POST /api/trash':return transaction(()=>{
    if(!Number.isSafeInteger(data.id))fail(400,'无效记录');
    const row=one('SELECT payload FROM trash WHERE uid=? AND id=? AND deleted>?',u.id,data.id,Date.now()-30*day);
    if(!row)fail(404,'记录已过期或不存在');
    if(data.action==='restore'){
     const items=JSON.parse(one('SELECT trips FROM users WHERE id=?',u.id).trips);
     const t=JSON.parse(row.payload);
     if(items.some(x=>x.id===t.id))t.id='trip-'+require('node:crypto').randomUUID();
     const updated=JSON.stringify([t,...items]);
     if(items.length>=5000||Buffer.byteLength(updated)>maxBytes-1024)fail(409,'行程空间不足');
     run('UPDATE users SET trips=?,revision=revision+1 WHERE id=?',updated,u.id);
     log(u,'恢复行程');
    }else if(data.action==='purge')log(u,'彻底删除行程');else fail(400,'未知操作');
    run('DELETE FROM trash WHERE id=? AND uid=?',data.id,u.id);return {ok:true};
   });
   case 'GET /api/admin/log':
   case 'POST /api/admin/backup':
    if(!u.admin)fail(403,'仅管理员可用');
    if(route.startsWith('POST')){
     if(!backups)fail(403,'当前环境未启用备份');
     const last=one("SELECT max(at) last FROM activity WHERE kind='手动备份'").last;
     if(last&&Date.now()-last<60000)fail(429,'请在一分钟后再试');
     await snapshot(true);log(u,'手动备份');
    }
    return {rows:list('SELECT actor,kind,target,at FROM activity ORDER BY id DESC LIMIT 200'),last:filenames().at(-1)||'',retention};
   default:return null;
  }
 }
 return {log,store,shared,handle,schedule,tick,stop};
}
module.exports={storage};
