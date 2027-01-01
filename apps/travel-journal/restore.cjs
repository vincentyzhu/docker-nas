'use strict';
// For an empty, stopped instance only. Input must be a trusted 行旅记 snapshot.
const fs=require('node:fs'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {pipeline}=require('node:stream/promises');
async function restore(dir,source){
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const dest=path.join(dir,'journal.sqlite'),tmp=dest+'.import-'+require('node:crypto').randomUUID();
 if(fs.readdirSync(dir).some(name=>name.startsWith('journal.sqlite')||name==='首次登录.txt'))throw Error('目标数据卷非空，已停止导入。请使用新卷并保留原卷。');
 try{
  await pipeline(source,fs.createWriteStream(tmp,{flags:'wx',mode:0o600}));
  const db=new DatabaseSync(tmp);
  try{
   if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||db.prepare('PRAGMA foreign_key_check').get())throw Error('快照校验失败');
   if(!db.prepare('SELECT id FROM users WHERE admin=1 AND disabled=0 AND temporary=0').get())throw Error('快照中没有已完成首次改密的管理员');
   db.exec('PRAGMA secure_delete=ON;DELETE FROM sessions;');
  }finally{db.close()}
  fs.copyFileSync(tmp,dest,fs.constants.COPYFILE_EXCL);
  console.log('数据库已导入，旧会话已清除。');
 }finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
}
module.exports=restore;
if(require.main===module)restore(path.join(__dirname,'data'),process.stdin).catch(e=>{console.error(e.message);process.exitCode=1});
