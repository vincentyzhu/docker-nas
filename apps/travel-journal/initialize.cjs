'use strict';
// Only initialize an empty volume. The input is an array of trips, never the source database.
const fs=require('node:fs'),path=require('node:path'),{isDeepStrictEqual}=require('node:util');
const {start,checkTrips,initialFile}=require('./server.cjs');
async function initialize(input,dir=path.join(__dirname,'data')){
 if(fs.existsSync(dir)&&fs.readdirSync(dir).some(f=>f.startsWith('journal.sqlite')||f===initialFile))throw Error('数据卷已有数据库或初始化文件，已停止');
 const rows=JSON.parse(input);
 const trips=checkTrips(rows);
 if(!trips.length||!trips.every(t=>t.done)||!isDeepStrictEqual(rows,trips))throw Error('只接受已完成的标准行程列表');
 const {server}=await start({initialTrips:trips,dir,port:0,backups:false,host:'127.0.0.1'});
 await new Promise(resolve=>server.close(resolve));
 console.log('已初始化新的管理员，导入历史行程 '+trips.length+' 次，共 '+trips.reduce((n,t)=>n+t.days.length,0)+' 天。');
}
module.exports=initialize;
if(require.main===module)initialize(fs.readFileSync(0,'utf8')).catch(()=>{console.error('初始化失败。请核对行程格式和目标卷是否为空。');process.exitCode=1});
