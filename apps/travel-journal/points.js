let routeView='timeline',preferences={},filterStage='',draftTimer,draftSummary;
const stage=t=>t.done?'done':t.stage||'plan';
const stageText=t=>({done:'已完成',wish:'想去',live:'旅行中',plan:'计划中'})[stage(t)];
const rank=t=>({live:0,plan:t.undated?2:1,wish:3,done:4})[stage(t)];
const kind=p=>p.kind||infer(p.name);
const cleanPlace=s=>s.replace(/^\((.*)\)$/,'$1').trim();
const types=['MapPin','Landmark','Castle','TreePine','Mountain','PawPrint','Store','Utensils','Cake','ShoppingBag','TrainFront','Hotel','Flag'];
const artwork=[/^天安门/,/熊猫|动物园/,/^前门大街$/,/^(北京)?大栅栏|古街$|宽窄巷子$/,/三元梅园|蛋糕|甜品/,/炸酱面|拉面|粉面/];
const suggestions=[[/飞机|机场|航班/,'Plane'],[/火车|动车|高铁|—/,'TrainFront'],[/地铁/,'TramFront'],[/咖啡/,'Coffee'],[/奶茶|水牛奶/,'Milk'],[/冰淇淋/,'IceCreamCone'],[/火锅|粥|汤/,'Soup'],[/船|游轮|码头/,'Ship'],[/湖泊|海边|海滩/,'Waves'],[/植物园/,'Flower2'],[/教堂/,'Church'],[/露营/,'Tent'],[/电影院/,'Theater'],[/乐园/,'FerrisWheel'],[/甜品|雪糕/,'Dessert'],[/图书馆/,'BookOpen'],[/美术|画廊/,'Palette'],[/山峰|雪山/,'MountainSnow'],[/夜景/,'Moon'],[/日出|升旗/,'Sunrise'],[/骑行/,'Bike'],[/公路|驾车/,'Car']];
const namedIcon=p=>p.icon||preferences.rules?.[cleanPlace(p.name)]||suggestions.find(([re])=>re.test(p.name))?.[1]||types[categories.indexOf(kind(p))]||'MapPin';
const placeArt=(p,size=26)=>{
 const art=artwork.findIndex(re=>re.test(p.name));
 if(p.custom)return `<img alt="" class="userArt" src="${esc(p.custom)}">`;
 if(art>=0&&!p.icon&&!preferences.rules?.[cleanPlace(p.name)])return `<svg class="miniature" viewBox="0 0 100 78" aria-hidden="true"><use href="#bj-${'abcdef'[art]}"/></svg>`;
 const name=namedIcon(p);
 return ico(Object.hasOwn(icons,name)?name:'MapPin',size);
};
const mapReady=p=>!['去程','返程','回程','待定'].includes(p.name)&&!p.name.includes('—');
const money=n=>'¥'+(Math.round(n*100)/100).toLocaleString('zh-CN',{maximumFractionDigits:2});
const total=ps=>ps.reduce((a,p)=>a+Number(p.cost||0),0);
function detailControls(t){
 const all=stopList(t),book=all.filter(p=>p.booking==='待预约'||p.booking==='已预约'||p.remind).length;
 return `<div class="routeTools"><div class="modes">${button('mode','分时站点','ListChecks',routeView==='timeline'?'on':'','timeline')}${button('mode','插画路线','Route',routeView==='art'?'on':'','art')}</div>${button('expenses',money(total(all))+' · 费用','Wallet','bare')}</div>
 <div class="progressLine"><span>已打卡 ${all.filter(p=>p.checked).length} / ${all.length}</span><progress max="${all.length||1}" value="${all.filter(p=>p.checked).length}"></progress>${book?button('bookings',book+' 项预约','Bell','bare'):''}</div>`;
}
function routeDay(t,d){
 const ps=stopList(t,d);
 const phases=fields.map((label,s)=>{
  const group=ps.filter(p=>p.s===s);
  if(!group.length)return '';
  return `<div class="phase"><div class="part">${ico(symbols[s],16)}${label}</div><div class="lanes" data-day="${d}" data-slotid="${s}">
  ${group.map(p=>`<div class="point ${p.checked?'visited':''}" data-key="${p.key}">
   <button class="handle" aria-label="拖动或调整顺序" data-act="movePoint" data-id="${p.key}">${ico('GripVertical',16)}</button>
   <button class="pointMain" data-act="point" data-id="${p.key}"><span class="pointPic">${placeArt(p,20)}</span><span><b>${highlight(cleanPlace(p.name))}</b><small>${[p.time,p.duration&&p.duration+' 分钟',kind(p),p.cost&&money(+p.cost),p.booking].filter(Boolean).map(esc).join(' · ')}</small>${[p.address,p.memo].filter(Boolean).map(x=>`<small>${highlight(x)}</small>`).join('')}${p.remind?`<small>提醒 ${esc(p.remind.replace('T',' '))}</small>`:''}</span></button>
   ${mapReady(p)?tiny('navigate','地图导航','Navigation',p.key):''}
   ${tiny('checkin',p.checked?'取消打卡':'打卡',p.checked?'CircleCheck':'CircleDashed',p.key,'checkin')}
  </div>`).join('')}</div></div>`;
 }).join('');
 const illustration=`<div class="illustration">${ps.map((p,i)=>`<button data-act="point" data-id="${p.key}"><span class="artCircle">${placeArt(p,34)}</span><strong>${i+1}. ${highlight(cleanPlace(p.name))}</strong><small>${fields[p.s]} ${esc(p.time||'')} ${p.checked?'✓':''}</small></button>`).join('')}</div>`;
 return `${ps.length?(routeView==='art'?illustration:phases):'<div class="noStops">还没有安排</div>'}<div class="dayFoot">${button('addPoint','添加地点','Plus','bare',d)}${ps.some(p=>p.cost)?`<small>当日 ${money(total(ps))}</small>`:''}</div>`;
}
function jumpToday(t){
 if(stage(t)==='live'&&!query&&!t.undated){
  const d=(Date.parse(today())-Date.parse(t.start))/86400000;
  $('day'+d)?.scrollIntoView({block:'start'});
 }
}
const selected=(a,b)=>a===b?' selected':'';
const selectOpts=(choices,val)=>choices.map(([value,label])=>`<option value="${esc(value)}"${selected(value,val)}>${esc(label)}</option>`).join('');
const inputField=(label,name,val='',type='text',extra='')=>`<label>${label}<input type="${type}" name="${name}" value="${esc(val)}" ${extra}></label>`;
const getPoint=(t,key)=>stopList(t).find(p=>p.key===key);
async function updateTrip(t,close=true){
 let next;
 try{next=normalizeTrip(t)}catch{toast('请检查时间、金额或坐标格式');return false}
 if(!await save(trips.map(x=>x.id===t.id?next:x)))return false;
 if(close&&modal.open)closeDialog(true);
 const scroll=document.querySelector('aside')?.scrollLeft||0;
 render();
 if(document.querySelector('aside'))document.querySelector('aside').scrollLeft=scroll;
 return true;
}
async function transfer(t,p,value,d,s,mode='move',index){
 const copy=structuredClone(t);
 if(p&&mode!=='copy'){
  const list=slotList(copy,p.d,p.s);
  list.splice(p.i,1);setSlot(copy,p.d,p.s,list);
 }
 if(mode!=='remove'){
  const dest=slotList(copy,d,s);
  const at=index??(p&&p.d===d&&p.s===s&&mode!=='copy'?p.i:dest.length);
  dest.splice(at,0,value);setSlot(copy,d,s,dest);
 }
 return updateTrip(copy);
}
function pointDialog(t,p,d=0){
 const v=p||{d,s:0,name:''};
 const showDate=i=>t.undated?'':md(shift(t.start,i));
 const keys=Object.keys(icons);
 dialog(p?'编辑地点':'添加地点',`<form id="pointForm" class="stopForm" method="post">
 <div class="stopBody">
 ${inputField('地点名称','name',v.name,'text','required maxlength="400" placeholder="例如 故宫博物院"')}
 <div class="formGrid"><label>第几天<select name="d">${selectOpts(t.days.map((_,i)=>[i,'D'+pad(i+1)+' '+showDate(i)]),v.d)}</select></label>
 <label>时段<select name="s">${selectOpts(fields.map((x,i)=>[i,x]),v.s)}</select></label>
 <label>分类<select name="kind">${selectOpts([['','自动识别'],...categories.map(x=>[x,x])],v.kind||'')}</select></label>
 ${inputField('费用（元）','cost',v.cost,'number','step="0.01" min="0" max="99999999.99" inputmode="decimal"')}
 ${inputField('开始时间','time',v.time,'time')}${inputField('停留分钟','duration',v.duration,'number','min="0" max="99999" inputmode="numeric"')}
 <label>预约<select name="booking">${selectOpts(['','待预约','已预约','无需预约'].map(x=>[x,x||'未设置']),v.booking||'')}</select></label>
 ${inputField('提醒时间（本地）','remind',v.remind,'datetime-local')}</div>
 ${inputField('备注','memo',v.memo,'text','maxlength="1024"')}
 <details><summary>地图位置 · 地址与坐标</summary>
 ${inputField('所在城市','city',v.city,'text','placeholder="'+esc(t.city)+'" maxlength="60"')}
 ${inputField('准确地址或分店名','address',v.address,'text','maxlength="256"')}
 <div class="formGrid">${inputField('高德经度','lng',v.lng,'number','step="any" min="-180" max="180"')}${inputField('高德纬度','lat',v.lat,'number','step="any" min="-90" max="90"')}</div>
 <small>使用 GCJ-02 坐标。留空时按城市和地点名称搜索。</small></details>
 <details><summary>选择图标 · 自动匹配或上传</summary>
 <div class="iconShelf"><button type="button" data-icon="" aria-label="自动识别">自动</button>${keys.map(k=>`<button type="button" data-icon="${k}" aria-label="${k}">${ico(k,21)}</button>`).join('')}</div>
 <input type="file" id="iconFile" accept="image/png,image/jpeg,image/webp,image/svg+xml"><div id="customPreview"></div>
 <label class="inlineCheck"><input type="checkbox" name="remember">记住同名地点的内置图标选择</label></details>
 ${p?`<div class="pointChoices"><button type="button" id="duplicate">${ico('Copy')}复制地点</button><button type="button" id="removePoint" class="danger">${ico('Trash2')}删除地点</button></div>`:''}
 ${formError}</div><div class="modalFooter">${p&&mapReady(p)?`<button type="button" class="bare" data-act="navigate" data-id="${p.key}">${ico('Navigation')}导航</button>`:''}<button type="submit" class="primary">保存地点</button></div></form>`,'pointModal');
 const form=$('pointForm');let icon=v.icon||'',custom=v.custom||'',copying=false;
 const mark=()=>{
  form.querySelectorAll('[data-icon]').forEach(el=>el.setAttribute('aria-pressed',!custom&&el.dataset.icon===icon));
  $('customPreview').innerHTML=custom?`<img src="${esc(custom)}" width="45" alt="自定义图标">`:'';
 };
 mark();
 form.querySelectorAll('[data-icon]').forEach(el=>el.onclick=()=>{icon=el.dataset.icon;custom='';mark()});
 $('iconFile').onchange=async e=>{try{custom=await imageData(e.target.files[0],86,true);icon='';mark()}catch{toast('无法读取图标，请换用较小的图片')}};
 if(p){
  $('removePoint').onclick=()=>{if(confirm('删除这个地点及其安排？'))transfer(t,p,null,0,0,'remove')};
  $('duplicate').onclick=()=>{copying=!copying;$('duplicate').textContent=copying?'取消复制':'复制地点';form.querySelector('[type=submit]').textContent=copying?'保存为副本':'保存地点';if(copying)toast('请选择副本所在天数和时段')};
 }
 bindForm(form,async values=>{
  values.name=values.name.trim();if(!values.name)throw Error('请填写地点名称');
  if(Boolean(values.lng)!==Boolean(values.lat))throw Error('请同时填写经度和纬度');
  if(values.remember&&!custom){
   const rules={...preferences.rules};
   const key=cleanPlace(values.name);
   if(icon)rules[key]=icon;else delete rules[key];
   preferences=await api('/settings','PUT',{...preferences,rules});
  }
  const next={...values,icon,custom,checked:copying?false:v.checked};
  if(await transfer(t,p,next,+values.d,+values.s,copying?'copy':'move'))toast('地点已保存');
 });
}
function orderDialog(t,p){
 const list=slotList(t,p.d,p.s);
 dialog('调整顺序',`<div class="menu"><p>${esc(p.name)}</p>${p.i?button('up','上移一位','ArrowUp','',p.key):''}${p.i<list.length-1?button('down','下移一位','ArrowDown','',p.key):''}${button('point','跨天移动或复制','CalendarDays','',p.key)}</div>`);
}
function wireDrag(){
 const box=document.querySelector('.days');if(!box)return;
 box.onpointerdown=e=>{
  const grip=e.target.closest('.handle');if(!grip||!e.isPrimary)return;
  const row=grip.closest('.point'),start=e.clientY,id=e.pointerId;
  grip.setPointerCapture(id);
  let moved=false,over;
  const finish=async drop=>{
   grip.onpointermove=grip.onpointerup=grip.onpointercancel=null;
   row.classList.remove('moving');over?.classList.remove('over');
   if(!moved)return;
   grip.onclick=ev=>ev.stopPropagation();setTimeout(()=>grip.onclick=null,400);
   if(!drop||!over||over===row)return;
   const t=get(detail),p=getPoint(t,row.dataset.key),dest=getPoint(t,over.dataset.key);
   await transfer(t,p,p,dest.d,dest.s,'move',dest.i);
  };
  grip.onpointermove=event=>{
   if(!moved&&Math.abs(event.clientY-start)<7)return;
   moved=true;row.classList.add('moving');over?.classList.remove('over');
   over=document.elementFromPoint(event.clientX,event.clientY)?.closest('.point');over?.classList.add('over');
   if(event.clientY<90||event.clientY>innerHeight-70)window.scrollBy(0,event.clientY<90?-16:16);
  };
  grip.onpointerup=()=>finish(true);grip.onpointercancel=()=>finish(false);
 };
}
async function imageData(file,width,small=false){
 if(!file||file.size>15*1024*1024||!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type))throw Error();
 const img=new Image(),url=URL.createObjectURL(file);
 try{
  img.src=url;await img.decode();const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=small?width:Math.round(width/2);
  const ctx=canvas.getContext('2d');
  const ratio=(small?Math.min:Math.max)(width/img.width,canvas.height/img.height);
  ctx.drawImage(img,(width-img.width*ratio)/2,(canvas.height-img.height*ratio)/2,img.width*ratio,img.height*ratio);
  let data=canvas.toDataURL('image/webp',.78);
  if(!data.startsWith('data:image/webp;')&&(!small||data.length>32000))data=canvas.toDataURL('image/jpeg',.78);
  if(data.length>(small?32000:240000))throw Error();
  return data;
 }finally{URL.revokeObjectURL(url)}
}
