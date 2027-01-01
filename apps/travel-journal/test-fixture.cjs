const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {start,initialFile}=require('./server.cjs');
const secret=()=>crypto.randomBytes(18).toString('base64url');
// Generated demo data is independent of the private travel records.
function demoTrips(){
 return [['成都','2024-04-01',7],['北京','2024-05-04',7],['广州','2024-06-01',8]].map(([city,start,n],k)=>({
  city,id:'demo-'+k,done:true,start,note:'',days:Array.from({length:n},(_,i)=>[k===2&&i<2?'水牛奶':city+'公园'+(i+1),city+'博物馆'+(i+1),''])
 }));
}
async function fixture(){
 const dir=fs.mkdtempSync(path.join(__dirname,'.test-journal-'));
 const {server,origin}=await start({port:0,dir,initialTrips:demoTrips()});
 const temporary=fs.readFileSync(path.join(dir,initialFile),'utf8').split('\n')[1].trim().split(/\s+/).at(-1);
 const password=secret();
 const stop=async()=>{
  await new Promise(r=>server.close(r));
  if(path.dirname(dir)!==__dirname||!path.basename(dir).startsWith('.test-journal-'))throw Error('Invalid test path');
  for(const f of ['journal.sqlite',initialFile])if(fs.existsSync(path.join(dir,f)))fs.unlinkSync(path.join(dir,f));
  fs.rmdirSync(dir);
 };
 return {origin,temporary,password,stop,dir};
}
async function login(p,origin,name,password,next){
 await p.goto(origin);
 await p.fill('#loginForm [name=name]',name);
 await p.fill('#loginForm [name=password]',password);
 await p.click('#loginForm [type=submit]');
 if(next){
  await p.fill('#changeForm [name=password]',next);
  await p.fill('#changeForm [name=again]',next);
  await p.click('#changeForm [type=submit]');
 }
 await p.waitForSelector('#cards');
}
module.exports={fixture,login,secret,demoTrips};
