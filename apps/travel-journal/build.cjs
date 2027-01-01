const fs = require('node:fs');
const path = require('node:path');

const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
function seed(){
if(!fs.existsSync(path.join(__dirname,'旅行轨迹总览.md')))return [];
const groups=read('旅行轨迹总览.md').split(/^##\s+(.+?)\s*$/gm);
const trips=[];
for(let i=1;i<groups.length;i+=2){
  const city=groups[i].trim();
  const rows=groups[i+1].split(/\r?\n/).filter(l=>/^\|\s*\d{4}-/.test(l)).map(l=>l.split('|').slice(1,-1).map(s=>s.trim()));
  const parse=s=>s==='—'?'':s.replace(/<br\s*\/?>/gi,'\n');
  const start=rows[0][0];
  const days=rows.map(([date,week,am,pm],idx)=>{
    if(Date.parse(date)!==Date.parse(start)+idx*86400000||week!=='星期'+'日一二三四五六'[new Date(date).getUTCDay()])throw Error('日期不匹配 '+date);
    return [parse(am),parse(pm),''];
  });
  trips.push({id:'original-'+start,city,start,days,done:true,note:''});
}
if(!trips.length)throw Error('未识别到行程');
return trips;
}
function build(){
 const page=read('template.html').replace('<!--ART-->',()=>read('art.svg')).replace('/*STYLE*/',()=>read('base.css')+read('style.css')+read('account.css')+read('mobile.css'))
  .replace('HERO_URL','/journey.webp').replace('CITIES_URL','/cities.jpg')
  .replace('<!--LICENSE-->',()=>'<!--\n'+read('lucide-LICENSE.txt')+'\n-->');
 const client="'use strict';\nconst icons="+JSON.stringify(JSON.parse(read('icons.json')))+";\n"+['model.js','app.js','points.js','mobile.js','footprints.js'].map(read).join('\n')+'\n'+read('account.js');
 return {page,client};
}
module.exports={seed,build};
