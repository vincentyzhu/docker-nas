const $=id=>document.getElementById(id);
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ico=(name,size=18)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const button=(act,label,icon,cls='',id='',text=true)=>`<button class="${cls}" data-act="${act}" data-id="${esc(id)}" ${text?'':`aria-label="${label}" title="${label}"`}>${icon?ico(icon):''}${text?label:''}</button>`;
const tiny=(act,label,icon,id='',cls='')=>button(act,label,icon,'tiny '+cls,id,false);
const pad=n=>String(n).padStart(2,'0');
const today=()=>{const d=new Date();return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};
const shift=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
const end=t=>shift(t.start,t.days.length-1);
const week=d=>'周'+'日一二三四五六'[new Date(d).getUTCDay()];
const md=d=>+d.slice(5,7)+'月'+ +d.slice(8)+'日';
function range(t){
 if(t.undated)return '日期待定';
 const e=end(t), f=d=>d.replaceAll('-','.');
 return f(t.start)+(t.days.length>1?' – '+f(e).slice(e.slice(0,4)===t.start.slice(0,4)?5:0):'');
}
const validDate=d=>typeof d==='string'&&/^[1-9]\d{3}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&shift(d,0)===d;

function validate(data){
 if(!Array.isArray(data)||new Set(data.map(t=>t.id)).size!==data.length||!data.every(t=>
  t&&typeof t.id==='string'&&/^[\w-]{1,80}$/.test(t.id)&&typeof t.city==='string'&&t.city.trim()&&t.city.length<=60&&validDate(t.start)&&
  typeof t.done==='boolean'&&typeof t.note==='string'&&Array.isArray(t.days)&&t.days.length>=1&&t.days.length<=366&&validDate(end(t))&&
  t.days.every(day=>Array.isArray(day)&&day.length===3&&day.every(x=>typeof x==='string'))))throw Error('行程数据格式不正确');
 return data.map(normalizeTrip);
}
let trips=[],stale=false;
let timer;
function toast(msg){
 const el=$('toast');
 (modal.open?modal:document.body).appendChild(el);
 el.textContent=msg;el.className='show';clearTimeout(timer);
 timer=setTimeout(()=>{el.className='';document.body.appendChild(el)},2700);
}
const cities=new Map([
 ['广州',['GUANGZHOU','gz']],
 ['北京',['BEIJING','bj']],
 ['成都',['CHENGDU','cd']]
]);
const profile=t=>[cities.get(cityKey(t))?.[0]||'',coverClass(t)];
const fields=['上午','下午','晚上'], symbols=['Sunrise','Sun','Moon'];
const navs=['旅行总览','行程规划','历史记录','足迹地图'];
let page=0,view='grid',query='',year='',detail='',draft=null,dayIndex=0;
const get=id=>trips.find(t=>t.id===id);
const finished=()=>trips.filter(t=>t.done);
const count=ts=>[ts.length,new Set(ts.map(t=>t.city.replace(/市$/,''))).size,ts.reduce((a,t)=>a+t.days.length,0)];
const stats=ts=>`<div class="stats">${count(ts).map((n,i)=>`<span><b>${n}</b>${['次旅行','座城市','天在路上'][i]}</span>`).join('')}</div>`;
const status=t=>`<span class="status ${t.done?'':'upcoming'}">${ico(t.done?'CircleCheck':'Clock',14)}${stageText(t)}</span>`;
const add=()=>button('new','新建行程','Plus','primary');
const hero=()=>`<section class="hero"><div><h1>我的旅行足迹<svg class="flight" viewBox="0 0 110 60" fill="none" aria-hidden="true">
<path d="M3 42c23 13 52 5 44-13-5-10-24 1-10 10 15 10 35-8 42-16" stroke="#bc7844" stroke-width="1.8" stroke-dasharray="4 5" stroke-linecap="round"/>
<path d="m69 14 36-11-15 32-6-13L100 7 80 19Z" fill="#e68140" stroke="#e68140" stroke-width="1.6" stroke-linejoin="round"/><path d="m80 19 1 8 4-5 15-15Z" fill="#f2b17b"/></svg></h1>
${stats(finished())}${add()}</div></section>`;
function footer(){
 $('foot').innerHTML=stale?'<span class="danger">数据已更新，请刷新</span>':'<span>'+ico('Database',14)+'行程已保存至当前账号 · V1.4.1</span>';
 $('foot').innerHTML+=button('backup','导出备份','Download','bare');
}
function render(){
 document.body.classList.toggle('insideTrip',!!detail);
 $('nav').innerHTML=navs.map((name,i)=>button('nav',name,['Compass','CalendarDays','BookOpen','Map'][i],i===page?'active':'',i)).join('');
 $('nav').children[page].setAttribute('aria-current','page');
 $('dataBtn').innerHTML=ico('Database',17)+'<span>数据管理</span>';
 $('dataBtn').setAttribute('aria-label','数据管理');
 footer();
 if(detail&&get(detail))return renderDetail(get(detail));
 if(page===3)return footprints();
 detail='';
 const scope=trips.filter(relevant);
 const years=[...new Set(scope.filter(t=>!t.undated).map(t=>t.start.slice(0,4)))].sort().reverse();
 if(!years.includes(year))year='';
 $('main').innerHTML=(page===0?hero():`<section class="subhead"><div><h1>${navs[page]}</h1><p>${page===1?'先收藏想去的地方，定好日期再出发。':'在已完成的旅程中查找城市、景点和店名。'}</p></div>${page===1?add():button('archive','导出记录','FileText','outline')}</section>`)+
 `<section class="toolbar"><h2>${['我的行程','我的计划','旅行档案'][page]}<small id="counter"></small></h2>
 <div class="filters"><label class="search">${ico('Search',17)}<input type="search" placeholder="城市、景点、美食" aria-label="搜索城市、景点、美食" id="query" value="${esc(query)}"></label>
 <label class="select">${ico('CalendarDays',16)}<select id="year" aria-label="按出发年份筛选"><option value="">全部年份</option>${years.map(y=>`<option value="${y}" ${year===y?'selected':''}>${y} 年</option>`).join('')}</select>${ico('ChevronDown',15)}</label>
 <div class="switch">${tiny('view','卡片视图','Grid2X2','grid')}${tiny('view','列表视图','List','list')}</div></div></section>
 ${homeExtras()}<div id="cards"></div>`;
 $('query').oninput=e=>{query=e.target.value;cards()};
 $('year').onchange=e=>{year=e.target.value;cards()};
 cards();
}
function relevant(t){return !page||(page===1?!t.done:t.done)}
const has=(text,q)=>text.toLowerCase().includes(q.trim().toLowerCase());
const entries=t=>t.days.flat().flatMap(s=>s.split('\n')).map(s=>s.trim()).filter(Boolean);
function highlights(t){
 const all=entries(t);
 const matches=query.trim()?all.filter(s=>has(s,query)):[];
 if(matches.length)return matches.slice(0,2).join(' · ');
 if(query.trim()&&has(t.note,query))return t.note;
 const rest=all.filter(s=>!['去程','返程','回程'].includes(s)&&!s.startsWith('('));
 const list=t.days.map(day=>day.flatMap(s=>s.split('\n')).find(s=>rest.includes(s))).filter(Boolean);
 return [...new Set([...list,...rest,...all])].slice(0,3).join(' · ')||t.note||'待添加每日安排';
}
function cards(){
 const visible=trips.filter(t=>relevant(t)&&(!year||!t.undated&&t.start.startsWith(year))&&(!page||page!==1||!filterStage||stage(t)===filterStage)&&[t.city,t.note,...entries(t),...stopList(t).flatMap(p=>[p.memo||'',p.address||''])].some(s=>has(s,query))).sort((a,b)=>rank(a)-rank(b)||(a.done?b.start.localeCompare(a.start):a.start.localeCompare(b.start)));
 $('counter').textContent=visible.length;
 document.querySelectorAll('.switch button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.id===view));
 const el=$('cards');el.className=view;
 el.innerHTML=visible.map(t=>{
 const [en,photo]=profile(t);
 return `<article class="card"><div class="cover ${photo}">${coverImage(t)}${status(t)}</div>
 <div class="info"><div class="cardHeading"><h3><button class="open" data-act="detail" data-id="${t.id}">${esc(t.city)}</button></h3><small>${en}</small>${tiny('more','更多操作','Ellipsis',t.id)}</div>
 <div class="date">${ico('CalendarDays',16)}${range(t)}<span class="duration">${t.days.length} 天</span></div>
 <div class="route">${ico('Route',16)}<span>${esc(highlights(t))}</span></div></div></article>`}).join('')||
 `<section class="empty">${ico(query||year?'Search':'Map',40)}<h3>${query||year?'没有匹配的行程':page===1?'下一站，去哪里？':'还没有旅行记录'}</h3>
 <p>${query||year?'试试其他关键词或年份。':page===1?'新建行程，或从历史记录复制一条喜欢的路线。':'添加一次旅行，开始记录足迹。'}</p>
 ${query||year?button('clear','清除筛选','RotateCcw','outline'):add()}${page===1&&!year&&!query?button('nav','查看历史记录','BookOpen','outline',2):''}</section>`;
}

function highlight(text){
 const q=query.trim(),i=text.toLowerCase().indexOf(q.toLowerCase());
 return !q||i<0?esc(text):esc(text.slice(0,i))+'<mark>'+esc(text.slice(i,i+q.length))+'</mark>'+esc(text.slice(i+q.length));
}
function renderDetail(t){
 const days=t.days.map((day,i)=>{
  const date=shift(t.start,i);
  return `<article class="day" id="day${i}"><div class="daytitle"><strong>DAY ${pad(i+1)}</strong><h3>${t.undated?'日期待定':md(date)+' · '+week(date)}</h3>${button('editDay','编辑','SquarePen','bare',i)}</div>
  ${routeDay(t,i)}</article>`;
 });
 $('main').innerHTML=`<div class="back">${button('back',navs[page],'ArrowLeft','bare')}${tiny('print','打印行程','Printer')}${tiny('export','导出 Markdown','Download',t.id)}</div>
 <section class="detail"><div class="detailPic cover ${profile(t)[1]}">${coverImage(t)}</div><div class="detailInfo"><h1>${esc(t.city)}${status(t)}</h1>
 <div class="date">${ico('CalendarDays',16)}${range(t)}<span class="duration">${t.days.length} 天</span></div>
 <div class="actions">${button('edit','编辑行程','Pencil','primary',t.id)}${button('copy','复制为新行程','Copy','outline',t.id)}${tiny('more','更多操作','Ellipsis',t.id)}</div></div></section>
 ${t.note?`<p class="note">${highlight(t.note)}</p>`:''}
 ${detailControls(t)}<div class="itinerary"><aside><h3>每日行程</h3>${t.days.map((_,i)=>button('jump',`<strong>D${pad(i+1)}</strong> ${t.undated?'':md(shift(t.start,i))}`,null,'jump',i)).join('')}</aside><div class="days">${days.join('')}</div></div>`;
 trackDay();wireDrag();
 if(query.trim()){
 const first=document.querySelector('.day mark');if(first)first.closest('.day').scrollIntoView({block:'center'});
 }
}
function trackDay(){
 if(!detail)return;
 const list=Array.from(document.querySelectorAll('.day'));
 const index=scrollY+innerHeight>=document.documentElement.scrollHeight-2?list.length-1:Math.max(0,list.findLastIndex(d=>d.getBoundingClientRect().top<innerHeight*.38));
 const current=document.querySelectorAll('.jump')[index];
 if(current&&!current.classList.contains('current')){
  document.querySelector('.jump.current')?.classList.remove('current');
  current.classList.add('current');
  const rail=current.parentElement;
  if(rail.scrollWidth>rail.clientWidth)rail.scrollLeft=current.offsetLeft-(rail.clientWidth-current.offsetWidth)/2;
  if(rail.scrollHeight>rail.clientHeight)rail.scrollTop=current.offsetTop-(rail.clientHeight-current.offsetHeight)/2;
 }
}
addEventListener('scroll',trackDay,{passive:true});
const modal=$('modal');
function dialog(title,content,cls=''){
 document.body.appendChild($('toast'));
 modal.className=cls;
 modal.innerHTML=`<div class="modalHeader"><h2 id="modalTitle">${esc(title)}</h2>${tiny('close','关闭','X')}</div>${content}`;
 if(!modal.open)modal.showModal();
 modal.scrollTop=0;
}
function closeDialog(force=false){
 if(!force&&draft&&draft.changed&&!confirm('放弃尚未保存的修改及草稿？'))return;
 if(draft&&!force)clearDraft();
 document.body.appendChild($('toast'));
 draft=null;modal.close();modal.innerHTML='';
}
modal.oncancel=e=>{e.preventDefault();closeDialog()};
function options(t){
 dialog(t.city,`<div class="menu">${button('edit','编辑行程','Pencil','',t.id)}${button('copy','复制为新行程','Copy','',t.id)}
 ${button('share','分享给账号','Send','',t.id)}${button('cover','更换封面','Image','',t.id)}${button('offline','保存离线行程','Download','',t.id)}
 ${button('toggle',t.done?'移到行程规划':'标为已完成',t.done?'CalendarPlus':'CircleCheck','',t.id)}
 ${button('export','导出 Markdown','FileText','',t.id)}${button('delete','删除行程','Trash2','danger',t.id)}</div>`);
}
function dataDialog(){
 dialog('数据管理',`<div class="menu"><p>共 ${trips.length} 个行程。导出和恢复只对当前账号生效。恢复备份会替换该账号的现有行程。</p>
 ${button('trash','回收站 · 保留 30 天','Trash2')}${button('shares','分享记录','Send')}${button('backup','导出全部行程（JSON）','FileJson')}${button('import','从 JSON 备份恢复','Upload')}
 ${button('allmd','导出全部行程（Markdown）','FileText')}
 ${account.admin&&account.hasOriginal?button('reset','补回已删除的原始记录','ArchiveRestore'):''}
 <p>封面为 AI 生成的示意图。导出的文件包含个人行程，请妥善保管。</p></div>`);
}
function showStats(){
 const ts=finished(), years=[...new Set(ts.map(t=>t.start.slice(0,4)))].sort().reverse();
 dialog('我的旅行足迹',`<div class="summary">${stats(ts)}${years.map(y=>{
 const list=ts.filter(t=>t.start.startsWith(y));
 return `<h3>${y} 年</h3>${list.sort((a,b)=>b.start.localeCompare(a.start)).map(t=>button('fromStats',esc(t.city)+`<span>${range(t)} · ${t.days.length} 天</span>`,'MapPin','',t.id)).join('')}`}).join('')}<p>仅统计已完成的行程，按出发年份归档。每段行程天数包含出发日和返程日。</p></div>`);
}
function editor(source,copy=false,idx=0){
 const trip=source?(copy?planCopy(source,{undated:false}):structuredClone(source)):{city:'',note:'',start:today(),done:false,days:[['','','']]};
 if(trip.undated)trip.start=today();
 if(copy){delete trip.id;trip.done=false;trip.undated=false;trip.start=today()}
 draft={trip,changed:false,length:trip.days.length};
 dayIndex=idx;
 dialog(copy?'复制为新行程':source?'编辑行程':'新建行程',`<div class="editorBody"><div class="formGrid">
 <label>目的地<input autofocus placeholder="输入城市，如杭州" id="city" maxlength="60" value="${esc(trip.city)}" required></label>
 <label>行程状态<select id="done"><option value="plan">计划中</option><option value="wish">想去</option><option value="live">旅行中</option><option value="done" ${trip.done?'selected':''}>已完成</option></select></label>
 <label>出发日期<input type="date" min="1000-01-01" max="9999-12-31" id="start" value="${trip.start}" required></label>
 <label>返程日期<input type="date" min="${trip.start}" max="9999-12-31" id="end" value="${end(trip)}" required></label></div>
 <label class="undated"><input id="undated" type="checkbox">日期待定</label><label class="unscheduled" hidden>行程天数<input type="number" id="num" min="1" max="366" value="${trip.days.length}"></label><div id="error" role="alert"></div>
 <div class="editorHead"><h3 id="numDays"></h3>${button('extend','增加一天','Plus','bare')}</div>
 <div id="tabs"></div><div id="slots"></div>
 <label class="notes">行程备注<textarea id="note" rows="2" placeholder="住宿、预算、预订信息等">${esc(trip.note)}</textarea></label></div>
 <div class="modalFooter">${button('close','取消',null,'outline')}${button('save','保存行程','Check','primary')}</div>`,'editor');
 $('done').value=stage(trip);$('undated').checked=!!trip.undated;dateMode();drawDays();
 modal.oninput=e=>{
 if(!draft)return;
 draft.changed=true;
 if(e.target.hasAttribute('data-slot'))syncSlot(trip,dayIndex,+e.target.dataset.slot,e.target.value);
 if(['undated','done'].includes(e.target.id))dateMode();
 if(e.target.id==='num'&&$('num').valueAsNumber>0&&$('num').valueAsNumber<=366&&Number.isInteger($('num').valueAsNumber)){$('end').value=shift(trip.start,$('num').valueAsNumber-1);updateDates()}
 queueDraft();
 if(['start','end'].includes(e.target.id))updateDates(e.target.id==='start');
 };
 if(idx||copy)$('slots').querySelector('textarea').focus();
}
function updateDates(moved=false){
 const t=draft.trip, s=$('start').value;
 $('end').min=s||'1000-01-01';
 if(moved&&validDate(s)){
 const e=shift(s,draft.length-1);
 if(validDate(e))$('end').value=e;
 }
 const last=$('end').value;
 const len=1+(Date.parse(last)-Date.parse(s))/86400000;
 const error=!validDate(s)||!validDate(last)?'请选择有效日期':len<1?'返程不能早于出发日期':len>366?'单次行程最多支持 366 天':'';
 $('error').textContent=error;
 if(error)return false;
 if(s!==t.start||len!==draft.length){
 draft.length=len;t.start=s;
 while(t.days.length<len)t.days.push(['','','']);
 dayIndex=Math.min(dayIndex,len-1);
 drawDays();
 }
 return true;
}
function drawDays(){
 const {trip:t,length}=draft;
 $('numDays').textContent='每日安排 · '+length+' 天';
 $('tabs').innerHTML=Array.from({length},(_,i)=>button('day',`D${pad(i+1)} <span>${t.undated?'':shift(t.start,i).slice(5).replace('-','/')}</span>`,null,i===dayIndex?'selected':'',i)).join('');
 const selected=$('tabs').children[dayIndex];
 $('tabs').scrollLeft=selected.offsetLeft-($('tabs').clientWidth-selected.offsetWidth)/2;
 $('num').value=length;
 const d=shift(t.start,dayIndex);
 $('slots').innerHTML=`<div class="slotHead">${t.undated?'第 '+(dayIndex+1)+' 天':md(d)+' · '+week(d)} <small>每行一项，可留空</small></div>`+fields.map((f,i)=>`<label><span>${ico(symbols[i],17)}${f}</span><textarea data-slot="${i}" rows="${Math.min(5,Math.max(2,t.days[dayIndex][i].split('\n').length))}" placeholder="添加${f}的安排">${esc(t.days[dayIndex][i])}</textarea></label>`).join('');
 if(length>1){
  $('slots').insertAdjacentHTML('beforeend','<div class="reorder">'+
   (dayIndex>0?button('swap','与前一天互换','ChevronLeft','bare','-1'):'')+
   (dayIndex+1<length?button('swap','与后一天互换','ChevronRight','bare','1'):'')+'</div>');
 }
}
async function saveDraft(){
 if(!$('city').value.trim()){$('city').value='';$('city').reportValidity();return}
 if(!updateDates())return;
 const {trip:t,length}=draft;
 if(t.days.slice(length).flat().some(s=>s.trim())&&!confirm('缩短日期将移除超出范围的安排，确定保存？'))return;
 if(t.undated&&$('num').valueAsNumber!==length){$('num').reportValidity();return}
 const next=normalizeTrip({...t,stage:$('done').value,id:t.id||'trip-'+newKey(),city:$('city').value.trim(),done:$('done').value==='done',days:t.days.slice(0,length),note:$('note').value.trim()});
 if(await save([next,...trips.filter(x=>x.id!==next.id)])){
 closeDialog(true);clearDraft();
 if(!t.id||!relevant(next))page=next.done?2:1;
 query=year='';detail=next.id;render();window.scrollTo(0,0);toast('行程已保存');
 }
}
function download(name,text,mime){
 const url=URL.createObjectURL(new Blob([text],{type:mime}));
 const a=document.createElement('a');a.href=url;a.download=name.replace(/[\\/:*?"<>|]/g,'_');document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),20000);
}
const backup=()=>download('行旅记-'+today()+'.json',JSON.stringify({version:1,trips},null,2),'application/json');
function markdown(items,title){
 if(!items.length){toast('暂无可导出的记录');return}
 const cell=s=>s?esc(s).replaceAll('|','&#124;').replace(/\r?\n/g,'<br>'):'—';
 const rows=items.map(t=>`## ${cell(t.city)}\n\n${range(t)} · ${t.days.length} 天 · ${stageText(t)}\n\n| 日期 | 星期 | 上午 | 下午 | 晚上 |\n|---|---|---|---|---|\n`+t.days.map((day,i)=>{
 const date=shift(t.start,i);return `| ${t.undated?'D'+pad(i+1):date} | ${t.undated?'待定':'星期'+week(date)[1]} | ${day.map(cell).join(' | ')} |`;
 }).join('\n')+(t.note?'\n\n备注　'+cell(t.note):''));
 download(title+'.md','# '+cell(title)+'\n\n'+rows.join('\n\n')+'\n','text/markdown;charset=utf-8');
}
$('restore').onchange=async e=>{
 const owner=account;const file=e.target.files[0];if(!file)return;e.target.value='';
 try{
 const data=JSON.parse(await file.text());
 if(data.version!==1)throw Error();
 if(owner!==account)return;
 const next=validate(data.trips);
 if(confirm(`备份中有 ${next.length} 个行程。恢复后将覆盖现有 ${trips.length} 个行程，确定继续吗？`)&&await save(next,true)){
 closeDialog();go(0);toast('备份已恢复');
 }
 }catch{alert('无法读取备份，请选择行旅记导出的有效 JSON 文件。')}
};
function go(n){page=n;filterStage='';detail=query=year='';render();window.scrollTo(0,0)}
let savedScroll=0;
document.addEventListener('click',async e=>{
 if(!account||account.temporary||saving)return;
 const b=e.target.closest('[data-act]');if(!b)return;
 const {act,id}=b.dataset,t=get(id);
 switch(act){
 case 'nav':go(+id);break;
 case 'view':view=id;cards();break;
 case 'clear':filterStage=year=query='';render();break;
 case 'data':dataDialog();break;
 case 'stats':showStats();break;
 case 'fromStats':closeDialog();page=2;query=year='';savedScroll=0;detail=id;window.scrollTo(0,0);render();break;
 case 'detail':savedScroll=window.scrollY;detail=id;window.scrollTo(0,0);render();jumpToday(t);break;
 case 'back':detail='';render();window.scrollTo(0,savedScroll);break;
 case 'jump':$('day'+id).scrollIntoView({block:'start'});break;
 case 'print':window.print();break;
 case 'new':editor();break;
 case 'editDay':editor(get(detail),false,+id);break;
 case 'more':options(t);break;
 case 'edit':case 'copy':editor(t,act==='copy');break;
 case 'share':shareDialog(t);break;
 case 'day':dayIndex=+id;drawDays();break;
 case 'swap':{
 const to=dayIndex+Number(id),days=draft.trip.days;
 if(to<0||to>=draft.length)break;
 exchangeDays(draft.trip,dayIndex,to);queueDraft();
 dayIndex=to;draft.changed=true;drawDays();toast('已互换两天的安排，保存后生效');
 break;}
 case 'extend':
 if(updateDates()&&draft.length<366&&validDate(shift($('end').value,1))){
 draft.changed=true;dayIndex=draft.length;$('end').value=shift($('end').value,1);updateDates();queueDraft();
 }else if(draft.length>=366)toast('单次行程最多支持 366 天');
 break;
 case 'save':await saveDraft();break;
 case 'account':accountMenu();break;
 case 'password':passwordDialog();break;
 case 'users':await userPanel();break;
 case 'logout':await logout();break;
 case 'close':closeDialog();break;
 case 'toggle':
 if(t.undated){editor(t);$('done').value='done';dateMode();toast('请先确定实际旅行日期');break}
 if(await save(trips.map(x=>x===t?normalizeTrip({...x,stage:'plan',done:!x.done}):x))){
 closeDialog();if(page)page=t.done?1:2;render();toast(t.done?'已移到行程规划':'已归入历史记录');
 }break;
 case 'delete':
 if(confirm(`删除「${t.city}」${range(t)} 的全部行程？可在 30 天内从回收站恢复。`)&&await save(trips.filter(x=>x!==t))){
 closeDialog();detail='';render();toast('行程已删除');
 }break;
 case 'backup':backup();break;
 case 'import':$('restore').click();break;
 case 'reset':{
 let initial;
 try{initial=(await api('/original')).trips}catch(e){toast(e.message);return}
 if(!initial.length){toast('此实例未附带原始记录');break}
 const missing=initial.filter(t=>!get(t.id));
 if(!missing.length){toast('原始记录均已存在');break}
 if(await save([...trips,...missing])){closeDialog();go(0);toast('已补回 '+missing.length+' 条记录')}
 break;}
 case 'export':markdown([t],t.city+'-'+(t.undated?'日期待定':t.start));break;
 case 'allmd':markdown(trips,'旅行轨迹总览');break;
 case 'archive':markdown(finished(),'历史旅行记录');break;
 }
});
addEventListener('beforeunload',e=>{
 if(draft?.changed){e.preventDefault();e.returnValue=true}
});
