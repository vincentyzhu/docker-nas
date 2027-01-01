'use strict';
// Keep the original three text slots as a lossless quick-entry format.
// Optional details are keyed by day / slot / nonempty line, including duplicates.
const lines=s=>s.split('\n').map(x=>x.trim()).filter(Boolean);
const pointKey=(d,s,i)=>[d,s,i].join(':');
const stopList=(t,day)=>t.days.flatMap((slots,d)=>day!=null&&day!==d?[]:slots.flatMap((text,s)=>lines(text).map((name,i)=>{
 const key=pointKey(d,s,i);
 return {...t.points?.[key],d,s,i,key,name};
})));
const newKey=()=>crypto.randomUUID();
function pointData(p){
 const v={};
 for(const key of ['kind','icon','address','time','memo','booking','remind','lng','lat','duration','cost','city','custom']){
  if(p[key]!==undefined&&p[key]!==''&&p[key]!==null)v[key]=String(p[key]);
 }
 if(p.checked)v.checked=true;
 return v;
}
function setSlot(t,d,s,list){
 t.points??={};
 for(const k of Object.keys(t.points))if(k.startsWith(d+':'+s+':'))delete t.points[k];
 t.days[d][s]=list.map(p=>p.name).join('\n');
 list.forEach((p,i)=>{const v=pointData(p);if(Object.keys(v).length)t.points[pointKey(d,s,i)]=v});
}
const slotList=(t,d,s)=>stopList(t,d).filter(p=>p.s===s);
function syncSlot(t,d,s,text){
 const old=slotList(t,d,s), names=lines(text);
 const matched=names.map(name=>{const i=old.findIndex(p=>p?.name===name);if(i<0)return null;const hit=old[i];old[i]=null;return hit});
 setSlot(t,d,s,names.map((name,i)=>matched[i]||{...(old.length===names.length?old[i]:{}),name}));
 t.days[d][s]=text;
}
function exchangeDays(t,a,b){
 const before=[a,b].map(d=>[0,1,2].map(s=>slotList(t,d,s)));
 [a,b].forEach((d,i)=>before[1-i].forEach((slot,s)=>setSlot(t,d,s,slot)));
}
const categories=['景点','博物馆','古建筑','公园','自然','动物','街区','餐饮','甜品','购物','交通','住宿','其他'];
function infer(name){
 if(/去程|回程|返程|机场|车站|地铁$|—|航班|动车|高铁/.test(name))return '交通';
 if(/酒店|住宿|民宿|客栈|青旅/.test(name))return '住宿';
 if(/动物|熊猫|海洋馆/.test(name))return '动物';
 if(/奶|冰淇淋|梅园|甜|蛋糕|雪冰|咖啡|cake|dessert/i.test(name))return '甜品';
 if(/面|粥|餐|肠粉|炸酱|火锅|茶居|饭|吃|卤煮|肉饼|豆汁|炒肝|稻香村|冰室|凉茶|烧烤|粉[（(]|^\(/.test(name))return '餐饮';
 if(/博物|遗址|美术|科技馆|纪念馆|三星堆/.test(name))return '博物馆';
 if(/寺|故宫|天安门|王府|祠|草堂|长城|庙|大教堂|古塔|古城|天后宫/.test(name))return '古建筑';
 if(/公园|植物园|花园|圆明园|颐和园/.test(name))return '公园';
 if(/街|巷|大栅栏|永庆坊|胡同|古镇/.test(name))return '街区';
 if(/广场|商城|商场|购物|太古里|天河城/.test(name))return '购物';
 if(/山|海|湖|岛|瀑|峡|峰|溪|江|沙滩/.test(name))return '自然';
 return '景点';
}
function normalizeTrip(t){
 const bad=()=>{throw Error('行程项目格式不正确')};
 const result={id:t.id,city:t.city,start:t.start,days:t.days,done:t.done,note:t.note};
 if(t.undated&&!t.done)result.undated=true;
 if(!t.done&&['wish','live'].includes(t.stage))result.stage=t.stage;
 if(result.undated&&result.stage==='live')bad();
 if(t.cover){
  if(typeof t.cover!=='string'||(!['lake','sunset','forest','sea','gz','bj','cd'].includes(t.cover)&&!/^data:image\/(?:jpeg|webp);base64,[a-zA-Z0-9+/=]{1,240000}$/.test(t.cover)))bad();
  result.cover=t.cover;
 }
 if(t.points){
  if(typeof t.points!=='object'||Array.isArray(t.points))bad();
  const points={};
  for(const {key} of stopList({...t,points:null})){
   const p=t.points[key];if(!p)continue;
   const v=pointData(p);
   if(Object.values(v).some(s=>typeof s==='string'&&s.length>4096&&s!==v.custom))bad();
   if(v.custom&&!/^data:image\/(?:jpeg|webp|png);base64,[a-zA-Z0-9+/=]{1,32000}$/.test(v.custom))bad();
   if(v.kind&&!categories.includes(v.kind))bad();
   if(v.icon&&!/^[A-Za-z]{1,40}$/.test(v.icon))bad();
   if(v.booking&&!['待预约','已预约','无需预约'].includes(v.booking))bad();
   if(v.time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.time))bad();
   if(v.remind&&!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v.remind))bad();
   if(v.cost&&!/^\d{1,8}(\.\d{1,2})?$/.test(v.cost))bad();
   if(v.duration&&!/^\d{1,5}$/.test(v.duration))bad();
   if(Boolean(v.lng)!==Boolean(v.lat)||v.lng&&(![v.lng,v.lat].every(n=>/^-?\d{1,3}(\.\d{1,9})?$/.test(n))||Math.abs(+v.lng)>180||Math.abs(+v.lat)>90))bad();
   if(Object.keys(v).length)points[key]=v;
  }
  if(Object.keys(points).length)result.points=points;
 }
 return result;
}
function planCopy(source,opts){
 const t=structuredClone(source);
 t.done=false;delete t.stage;
 if(opts.undated||t.undated){t.undated=true;t.start='2000-01-01'}
 if(opts.notes===false)t.note='';
 for(let d=0;d<t.days.length;d++)for(let s=0;s<3;s++){
  const slot=slotList(t,d,s).filter(p=>opts.lodging!==false||(p.kind||infer(p.name))!=='住宿');
  for(const p of slot){
   delete p.checked;delete p.remind;
   if(opts.notes===false)delete p.memo;
   if(opts.fees===false)delete p.cost;
   if(p.booking==='已预约')p.booking='待预约';
  }
  setSlot(t,d,s,slot);
 }
 return normalizeTrip(t);
}
if(typeof module!=='undefined')module.exports={normalizeTrip,planCopy};
