function dateMode(){
 const t=draft.trip,undated=$('undated'),fixed=['done','live'].includes($('done').value);
 if(fixed)undated.checked=false;
 undated.disabled=fixed;
 t.undated=undated.checked;
 $('start').closest('label').hidden=$('end').closest('label').hidden=t.undated;
 $('num').closest('label').hidden=!t.undated;
 drawDays();
}
let queued=Promise.resolve();
function queueDraft(){
 clearTimeout(draftTimer);
 const original=draft,owner=account;
 draftTimer=setTimeout(()=>{
  if(!original||original!==draft||owner!==account)return;
  const trip={...draft.trip,city:$('city').value,note:$('note').value,stage:$('done').value,done:$('done').value==='done',days:draft.trip.days.slice(0,draft.length)};
  const content=structuredClone({trip,day:dayIndex,revision});
  queued=queued.then(async()=>{
   if(draft!==original||account!==owner)return;
   await api('/draft','PUT',content);
   if(draft!==original||account!==owner)return;
   draftSummary={content,edited:Date.now()};
   if($('numDays'))$('numDays').textContent='每日安排 · '+draft.length+' 天 · 草稿已存';
  }).catch(()=>{if(account===owner)toast('草稿暂未保存，请检查连接')});
 },650);
}
function clearDraft(){
 clearTimeout(draftTimer);draftSummary=null;
 const owner=account;
 queued=queued.then(()=>account===owner&&api('/draft','DELETE',{})).catch(()=>{});
}
function resumeDraft(){
 try{
  const {trip,day,revision:base}=draftSummary.content;
  const normalized=validate([{...trip,id:trip.id||'new',city:trip.city?.trim()||'未命名'}])[0];
  if(!trip.id||base!==revision)delete normalized.id;
  if(!trip.city?.trim())normalized.city='';
  editor(normalized,false,Math.max(0,Math.min(Number(day)||0,normalized.days.length-1)));
  draft.changed=true;
  if(base!==revision)toast('行程已变化，草稿将另存为新行程');
 }catch{toast('此草稿无法恢复')}
}
function homeExtras(){
 const filters=page===1?`<div class="modes filtersPlan">${[['','全部'],['live','旅行中'],['plan','计划中'],['wish','想去']].map(([id,text])=>button('stageFilter',text,null,filterStage===id?'on':'',id)).join('')}</div>`:'';
 const reminder=trips.filter(t=>!t.done).flatMap(t=>stopList(t).filter(p=>!p.checked&&p.booking!=='已预约'&&(p.booking==='待预约'||p.remind)).map(p=>({t,p}))).sort((a,b)=>(a.p.remind||'z').localeCompare(b.p.remind||'z'));
 const due=reminder[0];
 return filters+(page!==2&&draftSummary?`<div class="alertbar">${button('resume','继续草稿 · '+esc(draftSummary.content.trip?.city||'未命名'),'NotebookPen','bare')}${tiny('discard','丢弃草稿','Trash2')}</div>`:'')+
 (page!==2&&due?`<div class="alertbar amber">${button('allBookings',esc(due.t.city)+' · '+esc(cleanPlace(due.p.name))+' '+esc(due.p.remind?.replace('T',' ')||'待预约'),'Bell','bare')}<small>共 ${reminder.length} 项</small></div>`:'');
}
const when=ts=>new Date(ts).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',year:'numeric'});
async function logs(which){
 const admin=which==='audit',trash=which==='trash';
 const data=await api(admin?'/admin/log':'/'+which);
 const rows=data.rows.map(row=>{
  if(admin)return `<div class="log"><b>${esc(row.actor)} · ${esc(row.kind)} ${esc(row.target)}</b><small>${when(row.at)}</small></div>`;
  if(trash)return `<div class="log"><div><b>${esc(row.city)} · ${row.days} 天</b><small>${when(row.deleted+30*86400000)} 前可恢复</small></div><div>${button('recover','恢复','RotateCcw','bare',row.id)}${tiny('purge','永久删除','Trash2',row.id,'danger')}</div></div>`;
  return `<div class="log"><b>${esc(row.city)} · ${row.direction==='收到'?'来自':'发给'} ${esc(row.peer)}</b><small>${when(row.at)}</small></div>`;
 }).join('');
 dialog(admin?'操作日志与备份':trash?'回收站':'分享记录',`<div class="usersBody">${admin?`<div class="sharedTrip">每天自动备份 · 保留 ${data.retention} 天<small>最近备份 ${esc(data.last||'暂无')}</small>${button('snapshot','立即备份','Database','outline')}</div>`:''}${rows||'<p>暂无记录</p>'}</div>`,'usersModal');
}
function preferencesPanel(){
 dialog('地图与离线设置',`<div class="menu"><p>默认地图 · 仅在主动打开时传递地点信息</p>${['amap','baidu'].map((v,i)=>button('setMap',i?'百度地图':'高德地图',(preferences.map||'amap')===v?'CircleCheck':'CircleDashed','',v)).join('')}
 <p>可在行程的更多菜单保存一份加密离线副本。请在个人手机上使用，退出账号后仍需用离线口令解锁。</p>
 ${button('offlineOpen','查看离线副本','BookOpen') }${button('offlineClear','清除本机离线副本','Trash2','danger')}
 <p>手机浏览器的分享或菜单中可选择“添加到主屏幕”。</p></div>`);
}
function mapPlatform(){
 const ua=navigator.userAgent;
 if(/iPhone|iPad|iPod/i.test(ua)||(/Macintosh/i.test(ua)&&navigator.maxTouchPoints>1))return 'ios';
 return /Android/i.test(ua)?'android':'';
}
function amapAppURL(t,p,platform,mode,previous){
 const ios=platform==='ios',scheme=ios?'iosamap://':'androidamap://';
 const link=(path,params)=>path+'?'+new URLSearchParams({sourceApplication:'xinglvji',dev:0,...params}).toString().replace(/\+/g,'%20');
 const name=cleanPlace(p.name);
 if(!p.lng||!p.lat){
  const city=p.city||t.city,term=p.address||name;
  const query=city&&!term.includes(city)?city+' '+term:term;
  return link(scheme+'poi',ios?{name:query}:{keywords:query});
 }
 if(!mode)return link(scheme+'viewMap',{poiname:name,lat:p.lat,lon:p.lng});
 const start=previous?{slat:previous.lat,slon:previous.lng,sname:cleanPlace(previous.name)}:{};
 return link(ios?'iosamap://path':'amapuri://route/plan/',{
  ...start,dlat:p.lat,dlon:p.lng,dname:name,t:({car:0,bus:1,walk:2})[mode],m:0
 });
}
function mapURL(t,p,provider,mode='',previous,{platform='',webOnly=false}={}){
 const city=p.city||t.city,name=p.address||cleanPlace(p.name),coords=p.lng&&p.lat;
 if(provider==='amap'){
  if(platform&&!webOnly)return amapAppURL(t,p,platform,mode,previous);
  const callnative=webOnly?0:1;
  const start=previous?.lng?previous.lng+','+previous.lat+','+cleanPlace(previous.name):'';
  if(coords&&mode)return 'https://uri.amap.com/navigation?'+new URLSearchParams({to:p.lng+','+p.lat+','+cleanPlace(p.name),...(start?{from:start}:{}),mode,src:'xinglvji',callnative});
  if(coords)return 'https://uri.amap.com/marker?position='+p.lng+','+p.lat+'&name='+encodeURIComponent(cleanPlace(p.name))+'&src=xinglvji&callnative='+callnative;
  return 'https://uri.amap.com/search?'+new URLSearchParams({keyword:name,city,view:'map',src:'xinglvji',callnative});
 }
 const app=platform&&!webOnly,ios=platform==='ios';
 // 百度的 Android 网页使用 bdapp，iOS 网页使用 baidumap。
 const base=app?(ios?'baidumap://map/':'bdapp://map/'):'https://api.map.baidu.com/';
 const args=app?{src:(ios?'ios':'andr')+'.xinglvji.travel'}:{output:'html',src:'webapp.xinglvji.travel'};
 const link=(path,params)=>base+path+'?'+new URLSearchParams({region:city,...args,...params}).toString().replace(/\+/g,'%20');
 const bd=q=>q.lng?'name:'+cleanPlace(q.name)+'|latlng:'+q.lat+','+q.lng:(q.city||city)+(q.address||cleanPlace(q.name));
 if(mode)return link('direction',{origin:previous?bd(previous):'我的位置',destination:bd(p),coord_type:'gcj02',mode:({car:'driving',bus:'transit',walk:'walking'})[mode]});
 if(coords)return link('marker',{location:p.lat+','+p.lng,title:cleanPlace(p.name),content:name,coord_type:'gcj02'});
 return link('place/search',{query:name});
}
async function navDialog(t,p,provider=preferences.map||'amap',webOnly=false){
 const list=stopList(t,p.d).filter(mapReady),prev=list[list.findIndex(x=>x.key===p.key)-1],precise=!!p.lng;
 const url=mapURL(t,p,provider);
 const platform=mapPlatform(),useApp=platform&&!webOnly;
 const appName=provider==='baidu'?'百度地图':'高德地图';
 const link=(name,symbol,mode,prior)=>{
  const href=mapURL(t,p,provider,mode,prior,{platform,webOnly});
  return `<a href="${esc(href)}" ${useApp?'':'target="_blank"'} rel="noreferrer noopener">${ico(symbol)}${name}${ico('ArrowUpRight',16)}</a>`;
 };
 const routes=prior=>['walk','bus','car'].map((m,i)=>link(['步行','公交','驾车'][i],['Footprints','Bus','Car'][i],m,prior)).join('');
 dialog('地图导航',`<div class="usersBody maps"><h3>${esc(cleanPlace(p.name))}</h3><p>${esc(p.city||t.city)}　${esc(p.address||'')} ${precise?' · 已设坐标':' · 请在地图中确认具体位置'}</p>
 <div class="modes">${['amap','baidu'].map((v,i)=>button('provider',i?'百度地图':'高德地图',null,provider===v?'on':'',v)).join('')}</div>
 ${link(precise?'查看位置':'搜索地点','MapPin')}
 ${precise?'<h4>从当前位置出发</h4><div class="ways">'+routes()+'</div>':''}
 ${prev&&(provider==='baidu'||precise&&prev.lng)?'<h4>从上一站 · '+esc(cleanPlace(prev.name))+'</h4><div class="ways">'+routes(prev)+'</div>':''}
 ${platform?button('toggleMapWeb',useApp?'未打开'+appName+' App？切换到网页版':'当前使用网页版，切换到'+appName+' App',null,'bare'):''}
 <details><summary>手机扫码打开地图</summary><div id="qr"></div></details></div>`);
 modal.querySelectorAll('[data-act=provider]').forEach(b=>b.onclick=()=>navDialog(t,p,b.dataset.id));
 if(platform)modal.querySelector('[data-act=toggleMapWeb]').onclick=()=>navDialog(t,p,provider,!webOnly);
 const target=$('qr');
 try{
  if(!window.qrcode)await new Promise((ok,no)=>{const s=document.createElement('script');s.src='/vendor/qrcode.js';s.onload=ok;s.onerror=no;document.head.append(s)});
  const q=qrcode(0,'M');q.addData(url);q.make();target.innerHTML=q.createSvgTag(4,16);
 }catch{target.textContent='二维码不可用，请直接打开地图'}
}
function report(t,fees){
 const rows=(t?[t]:trips.filter(x=>!x.done)).flatMap(x=>stopList(x).map(p=>({x,p}))).filter(({p})=>fees?p.cost:p.booking||p.remind);
 const items=rows.map(({x,p},i)=>`<div class="log"><div><b>${esc(x.city)} · D${pad(p.d+1)} · ${esc(cleanPlace(p.name))}</b>
 <small>${fees?money(+p.cost):esc([p.booking,p.remind?.replace('T',' ')].filter(Boolean).join(' · '))}</small></div>
 <div>${!fees&&p.remind?tiny('ics','添加到手机日历','CalendarPlus',i):''}${tiny('reportEdit','编辑地点','SquarePen',i)}</div></div>`).join('');
 dialog(fees?'行程费用':'预约与提醒',`<div class="usersBody">${fees?`<h3>总计 ${money(total(rows.map(r=>r.p)))}</h3>`:'<p>时间按设备本地时间显示。点击日历图标导出提醒，导入手机日历后由日历通知。</p>'}${items||'<p>点击行程中的地点即可添加记录。</p>'}</div>`);
 modal.querySelectorAll('[data-act=ics],[data-act=reportEdit]').forEach(b=>b.onclick=()=>{
  const {x,p}=rows[+b.dataset.id];
  if(b.dataset.act==='reportEdit'){pointDialog(x,p);return}
  const escapeICS=s=>s.replace(/[\\;,]/g,m=>'\\'+m).replace(/[\r\n]/g,' ');
  const stamp=new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z';
  download('旅行提醒.ics',['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Xinglvji//Travel//ZH','BEGIN:VEVENT','UID:'+newKey()+'@xinglvji','DTSTAMP:'+stamp,'DTSTART:'+p.remind.replace(/[-:]/g,'')+'00','DURATION:PT15M','SUMMARY:'+escapeICS('预约提醒 '+p.name),'BEGIN:VALARM','TRIGGER:PT0S','ACTION:DISPLAY','DESCRIPTION:预约提醒','END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n'),'text/calendar');
 });
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-act]');
 if(!b||saving||!account||account.temporary)return;
 const {act,id}=b.dataset,t=get(detail),p=t&&['point','checkin','navigate','up','down','movePoint'].includes(act)?getPoint(t,id):null;
 try{
 switch(act){
 case 'prefs':preferencesPanel();break;
 case 'setMap':preferences=await api('/settings','PUT',{...preferences,map:id});preferencesPanel();break;
 case 'audit':case 'shares':case 'trash':await logs(act);break;
 case 'snapshot':await api('/admin/backup','POST',{});await logs('audit');toast('备份已完成');break;
 case 'recover':case 'purge':
  if(act==='purge'&&!confirm('永久删除这份行程？无法从回收站恢复。'))return;
  await api('/trash','POST',{action:act==='purge'?'purge':'restore',id:+id});
  if(act==='recover'){closeDialog();await loadSession();toast('行程已恢复')}else await logs('trash');
  break;
 case 'checkin':await transfer(t,p,{...p,checked:!p.checked},p.d,p.s);break;
 case 'navigate':await navDialog(t,p);break;
 case 'point':pointDialog(t,p);break;
 case 'addPoint':pointDialog(t,null,+id);break;
 case 'movePoint':orderDialog(t,p);break;
 case 'up':case 'down':await transfer(t,p,p,p.d,p.s,'move',p.i+(act==='up'?-1:1));break;
 case 'expenses':case 'bookings':case 'allBookings':report(act==='allBookings'?null:t,act==='expenses');break;
 case 'mode':routeView=id;render();break;
 case 'stageFilter':filterStage=id;render();break;
 case 'cover':coverPanel(get(id));break;
 case 'resume':resumeDraft();break;
 case 'discard':if(confirm('删除暂存的草稿？')){clearDraft();render()}break;
 case 'offline':saveOffline(get(id));break;
 case 'offlineOpen':openOffline();break;
 case 'offlineClear':if(confirm('清除本机保存的离线副本？')){localStorage.removeItem('travel.offline.v1');toast('离线副本已清除')}break;
 }
 }catch(err){toast(err.message)}
});
