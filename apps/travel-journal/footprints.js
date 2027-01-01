let atlas,atlasYear='',region='';
const cityKey=t=>t.city.trim().replace(/市$/,'');
const coverTypes={gz:'广州',bj:'北京',cd:'成都',lake:'湖畔',forest:'山林',sunset:'夕照',sea:'海岸'};
function coverClass(t){
 const city=cityKey(t);
 const custom=Object.hasOwn(coverTypes,t.cover)?t.cover:null;
 const choice=custom||cities.get(city)?.[1]||(/杭州|湖|苏州|扬州|无锡|大理/.test(city)?'lake':/青岛|厦门|三亚|海口|珠海|威海|大连|汕头|海|深圳/.test(city)?'sea':/山|桂林|贵阳|西宁|丽江|张家界/.test(city)?'forest':'sunset');
 return ['gz','bj','cd'].includes(choice)?choice:'other '+choice;
}
const coverImage=t=>t.cover?.startsWith('data:image/')?`<img class="personalCover" src="${esc(t.cover)}" alt="">`:'';
function coverPanel(t){
 dialog('更换行程封面',`<div class="usersBody"><div class="coverGrid">${Object.entries({auto:'自动匹配',...coverTypes}).map(([v,name])=>`<button data-cover="${v}"><span class="cover ${coverClass({...t,cover:v})}"></span>${name}</button>`).join('')}</div>
 <label class="uploadCover">${ico('Upload')} 上传照片<input hidden type="file" id="coverFile" accept="image/png,image/webp,image/jpeg"></label>
 <small>图片在设备上裁剪压缩，再保存到当前行程。</small></div>`);
 modal.querySelectorAll('[data-cover]').forEach(b=>b.onclick=()=>updateTrip({...t,cover:b.dataset.cover==='auto'?'':b.dataset.cover}));
 $('coverFile').onchange=async e=>{try{const owner=account,cover=await imageData(e.target.files[0],960);if(account===owner&&modal.open)await updateTrip({...t,cover})}catch{toast('请使用 15 MB 以内的 JPG、PNG 或 WebP 图片')}};
}
async function footprints(){
 const main=$('main');
 if(!atlas){
  main.innerHTML='<p class="waiting">正在展开足迹地图…</p>';
  try{atlas=await (await fetch('/vendor/atlas.json')).json()}catch{main.innerHTML=button('nav','重新加载地图','RefreshCw','outline',3);return}
 }
 if(page!==3||!account||detail)return;
 const known=t=>Object.hasOwn(atlas.cities,cityKey(t))?atlas.cities[cityKey(t)]:null;
 const years=[...new Set(trips.filter(t=>!t.undated).map(t=>t.start.slice(0,4)))].sort().reverse();
 if(!years.includes(atlasYear))atlasYear='';
 const all=trips.filter(t=>!atlasYear||!t.undated&&t.start.startsWith(atlasYear));
 const places=[...new Set(all.map(cityKey))].map(city=>({city,list:all.filter(t=>cityKey(t)===city),pos:known({city})}));
 const visited=all.filter(t=>t.done);
 const finishedAreas=new Set(visited.map(t=>known(t)?.[0]).filter(Boolean));
 const plannedAreas=new Set(all.filter(t=>!t.done).map(t=>known(t)?.[0]).filter(Boolean));
 const regions=Object.entries(atlas.paths).map(([name,d])=>`<path d="${d}" class="${finishedAreas.has(name)?'been':plannedAreas.has(name)?'soon':''} ${region===name?'chosen':''}" data-region="${name}"><title>${name}</title></path>`).join('');
 const dots=places.filter(p=>p.pos).map(p=>{
  const [place,x,y]=p.pos;
  const cx=(x-73)*10,cy=(54.5-y)*12;
  return `<g data-region="${place}"><circle cx="${cx}" cy="${cy}" r="7" class="${p.list.some(t=>t.done)?'dot':'future'}"><title>${esc(p.city)}</title></circle>
  ${places.length<=5?`<text x="${cx+10}" y="${cy-9}">${esc(p.city)}</text>`:''}</g>`;
 }).join('');
 const counts=new Map();
 for(const t of visited)for(const p of new Map(stopList(t).map(p=>[p.name,p])).values()){
  const name=kind(p);counts.set(name,(counts.get(name)||0)+1);
 }
 const sorted=[...counts].sort((a,b)=>b[1]-a[1]);
 const provinceList=places.filter(p=>!region||p.pos?.[0]===region);
 main.innerHTML=`<div class="atlasTop"><h1>旅行足迹</h1><label class="select">${ico('CalendarDays',16)}<select id="mapYear" aria-label="足迹年份">${selectOpts([['','全部年份'],...years.map(y=>[y,y+' 年'])],atlasYear)}</select>${ico('ChevronDown',15)}</label></div>
 <div class="atlasLayout"><section class="atlasCard"><div class="atlasStats"><b>${finishedAreas.size}</b> 省级地区 <b>${count(visited)[1]}</b> 座城市 <b>${count(visited)[2]}</b> 天</div>
 <svg id="atlas" role="img" aria-label="中国旅行足迹示意图" viewBox="0 0 640 474">${regions}${dots}</svg>
 <div class="legend"><span>● 已完成</span><span>● 计划中</span><small>区域示意 · 城市中心点</small></div></section>
 <div><section class="atlasCard"><div class="daytitle"><h3>${esc(region)||'目的地'} · ${provinceList.length}</h3>${region?button('resetRegion','全部城市','RotateCcw','bare'):''}</div>
 ${provinceList.map(({city,list,pos})=>`<details class="placeList" ${region?'open':''}><summary>${ico('MapPin',16)} ${esc(city)} <small>${pos?.[0]||'未定位'} · ${list.length} 次</small></summary>${list.map(t=>button('detail',range(t)+' · '+stageText(t),'ChevronRight','bare',t.id)).join('')}</details>`).join('')||'<p class="waiting">暂无对应行程</p>'}</section>
 <section class="atlasCard"><h3>旅行偏好</h3>${sorted.map(([name,n])=>`<div class="preference"><span>${name}</span><progress max="${sorted[0][1]}" value="${n}"></progress>${n}</div>`).join('')||'<p class="waiting">暂无已完成旅行</p>'}<small>已完成行程中，同一趟内同名地点计一次。</small></section></div></div>`;
 $('mapYear').onchange=e=>{atlasYear=e.target.value;region='';footprints()};
 $('atlas').onclick=e=>{const a=e.target.closest('[data-region]')?.dataset.region;if(a){region=a===region?'':a;footprints()}};
 const reset=main.querySelector('[data-act=resetRegion]');if(reset)reset.onclick=()=>{region='';footprints()};
}
const offlineKey='travel.offline.v1';
const utf=new TextEncoder();
async function derive(pass,salt){
 const material=await crypto.subtle.importKey('raw',utf.encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',iterations:600000,salt,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
function to64(bytes){let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(s)}
const from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function offlineAccess(){
 if(!localStorage.getItem(offlineKey))return;
 const b=document.createElement('button');b.textContent='解锁离线行程';b.className='bare offlineLink';b.onclick=openOffline;
 document.querySelector('.authPane')?.append(b);
}
function saveOffline(t){
 dialog('保存离线行程',`<div class="usersBody"><p>仅本机保存一份行程快照。新副本会替换旧副本，退出或账号停用后仍可用口令查看。请使用独立口令，勿与账号密码相同。</p><form id="vault" method="post">${field('pass','离线口令','至少 12 位','new-password')}${field('again','确认口令','再次输入','new-password')}${formError}${submitButton('加密保存')}</form></div>`);
 bindForm($('vault'),async({pass,again})=>{
  if(pass.length<12||pass!==again)throw Error('请填写两次一致的口令，至少 12 位');
  if(!('serviceWorker' in navigator)||!crypto.subtle)throw Error('请通过 HTTPS 或本机地址使用');
  const owner=account;
  await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('离线资源未就绪，请联网刷新后重试')),10000))]);
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await derive(pass,salt);
  const sealed=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,utf.encode(JSON.stringify({...t,cover:''})));
  if(owner!==account)return;
  localStorage.setItem(offlineKey,JSON.stringify([to64(salt),to64(iv),to64(new Uint8Array(sealed))]));
  closeDialog(true);toast('已保存本机离线副本');
 });
}
function openOffline(){
 if(!localStorage.getItem(offlineKey)){toast('暂无离线行程');return}
 dialog('解锁离线行程',`<div class="usersBody"><form id="vault" method="post">${field('pass','离线口令','输入保存时设置的口令','current-password')}${formError}${submitButton('解锁查看')}</form></div>`);
 modal.querySelector('[data-act=close]').onclick=()=>closeDialog(true);
 bindForm($('vault'),async({pass})=>{
  try{
   const [s,v,c]=JSON.parse(localStorage.getItem(offlineKey)),key=await derive(pass,from64(s));
   const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(v)},key,from64(c));
   const t=validate([JSON.parse(new TextDecoder().decode(raw))])[0];
   dialog(t.city+' · 离线副本',`<div class="usersBody"><p>${range(t)}　${esc(t.note)}</p>${t.days.map((_,d)=>`<h3>第 ${d+1} 天 ${t.undated?'':md(shift(t.start,d))}</h3>${stopList(t,d).map(p=>`<div class="log"><div><b>${fields[p.s]}　${esc(p.time||'')} ${esc(p.name)}</b><small>${esc([p.address,p.memo,p.booking,p.cost&&money(+p.cost),p.remind].filter(Boolean).join(' · '))}</small></div></div>`).join('')}`).join('')}</div>`);
   modal.querySelector('[data-act=close]').onclick=()=>closeDialog(true);
  }catch{throw Error('口令错误或离线副本不可读')}
 });
}
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
