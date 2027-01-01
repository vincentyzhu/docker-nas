let account=null,revision=0,saving=false;
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('journal-auth'):null;
async function api(route,method='GET',payload){
 const owner=account,headers={};
 if(owner)headers['X-Journal-Session']=owner.marker;
 if(payload)headers['Content-Type']='application/json';
 let response;
 try{
  response=await fetch('/api'+route,{method,headers,body:payload?JSON.stringify(payload):undefined,cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(15000)});
 }catch{throw Error('无法连接行旅记，请检查网络连接后重试')}
 const result=await response.json();
 if(account!==owner)throw Error('当前账号已切换');
 if(!response.ok){
  if(response.status===401&&owner)locked('登录已失效，请重新登录');
  throw Object.assign(Error(result.error||'请求失败'),{status:response.status});
 }
 return result;
}
async function save(next,replaceAll=false){
 if(saving||!account)return false;
 saving=true;
 const main=$('main');
 main.inert=true;modal.inert=true;
 try{
  let result;
  try{result=await api('/trips','PUT',{trips:validate(next),revision})}
  catch(error){
   if(error.status!==409||replaceAll)throw error;
   // A newly received plan must survive an edit that began before delivery.
   const latest=await api('/trips');
   const byId=new Map(latest.trips.map(t=>[t.id,t]));
   const snapshot=t=>JSON.stringify(normalizeTrip(t));
   if(!trips.every(t=>byId.has(t.id)&&snapshot(byId.get(t.id))===snapshot(t)))throw error;
   const added=latest.trips.filter(t=>!get(t.id));
   next=[...added,...next];
   result=await api('/trips','PUT',{trips:validate(next),revision:latest.revision});
  }
  stale=false;
  revision=result.revision;trips=next;footer();return true;
 }catch(e){
  if(e.status===409){stale=true;footer()}
  if(account)alert('未保存。'+e.message);
  return false;
 }finally{saving=false;main.inert=false;modal.inert=false}
}
const lockIcon='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 4v3"/></svg>';
function field(name,label,hint,mode){
 const secret=mode!=='username';
 return `<label class="authField"><span>${label}</span><span class="authInput">${secret?lockIcon:ico('CircleUserRound')}<input name="${name}" type="${secret?'password':'text'}" autocomplete="${mode}" placeholder="${hint}" maxlength="${secret?(mode==='new-password'?128:256):64}" required>${secret?'<button class="reveal" type="button" aria-pressed="false">显示</button>':''}</span></label>`;
}
const formError='<div class="authError" role="alert"></div>';
const submitButton=label=>`<button type="submit" class="primary">${label}${ico('ArrowRight')}</button>`;
function bindForm(form,onSubmit){
 form.querySelectorAll('.reveal').forEach(b=>b.onclick=()=>{
  const input=b.previousElementSibling,show=input.type==='password';
  input.type=show?'text':'password';b.textContent=show?'隐藏':'显示';b.setAttribute('aria-pressed',show);
 });
 form.onsubmit=async e=>{
  e.preventDefault();
  const submit=form.querySelector('[type=submit]'),err=form.querySelector('.authError');
  if(submit.disabled)return;
  err.textContent='';submit.disabled=true;
  try{await onSubmit(Object.fromEntries(new FormData(form)))}
  catch(error){if(form.isConnected)err.textContent=error.message}
  finally{submit.disabled=false}
 };
}
function authPanel(heading,sub,body){
 document.body.classList.add('locked');
 $('access').innerHTML=`<div class="authShell"><div class="authArt"><div class="brand">${document.querySelector('header .brand').innerHTML}</div></div>
 <div class="authPane"><h1>${heading}</h1><p>${sub}</p>${body}</div></div>`;
}
function locked(reason=''){
 clearTimeout(draftTimer);draftSummary=null;preferences={};closeDialog(true);account=null;trips=[];revision=0;stale=false;
 page=0;view='grid';query=year=detail='';savedScroll=0;
 for(const id of ['main','nav','foot','who','toast'])$(id).replaceChildren();
 $('toast').className='';$('restore').value='';
 authPanel('欢迎回来','登录行旅记，查看和规划你的旅程。',`<form id="loginForm" method="post">
 ${field('name','账号','请输入账号','username')}
 ${field('password','密码','请输入密码','current-password')}
 ${formError}${submitButton('登录')}</form><div class="authHint">${ico('Info',15)}账号由管理员创建</div>`);
 offlineAccess();
 const form=$('loginForm');
 form.querySelector('.authError').textContent=reason;
 bindForm(form,async values=>{
  await api('/login','POST',values);
  channel?.postMessage('changed');
  await loadSession(values.password);
 });
}
function passwordDialog(first=false,previous=''){
 const name=account.name;
 const markup=`<form id="changeForm" method="post"><input type="text" autocomplete="username" value="${esc(name)}" hidden>
 ${field('current',first?'初始密码':'当前密码','请输入原密码','current-password')}
 ${field('password','新密码','12–128 位','new-password')}
 ${field('again','确认新密码','请再次输入新密码','new-password')}
 ${formError}${submitButton('保存新密码')}</form>`;
 if(first){
  authPanel('设置新密码',`${esc(name)}，请先将临时密码更换为自己的密码。`,markup+'<button id="leave" type="button" class="bare">退出登录</button>');
  $('leave').onclick=logout;
 }else dialog('修改密码','<div class="pwPanel">'+markup+'<p>修改后，其他设备上的登录将失效。</p></div>');
 const form=$('changeForm');
 form.elements.current.value=previous;
 bindForm(form,async({current,password,again})=>{
  if(password!==again)throw Error('两次输入的新密码不一致');
  await api('/password','POST',{current,password});
  channel?.postMessage('changed');
  closeDialog(true);await loadSession();
  if(account)toast('密码已修改');
 });
}
function accountMenu(){
 dialog('我的账号',`<div class="menu"><div class="accountName">${ico('CircleUserRound',24)}<b>${esc(account.name)}</b><small>${account.admin?'管理员':'普通用户'}</small></div>
 ${account.admin?button('users','账号管理','Settings2')+button('audit','操作日志与备份','History'):''}
 ${button('prefs','地图与离线设置','Map')}${button('shares','分享记录','Send')}${button('trash','回收站','Trash2')}
 ${button('stats','我的旅行统计','ChartNoAxesColumn')}
 ${button('password','修改密码','SquarePen')}
 ${button('logout','退出登录','ArrowLeft','danger')}</div>`);
}
function shareDialog(t){
 dialog('分享给账号',`<div class="usersBody"><div class="sharedTrip"><b>${esc(t.city)}</b><span>${range(t)} · ${t.days.length} 天</span></div>
 <form id="shareForm" method="post"><label class="authField"><span>接收账号</span>
 <span class="authInput">${ico('CircleUserRound')}<input required name="name" placeholder="请输入对方的完整账号" autocomplete="off" maxlength="32"></span></label>
 <fieldset class="shareChoices"><legend>副本包含</legend>${[['dates','原日期'],['notes','行程及地点备注'],['fees','费用'],['lodging','住宿项目']].map(([key,label])=>`<label><input type="checkbox" name="${key}">${label}</label>`).join('')}</fieldset>
 <p>默认发送日期待定的计划，打卡和提醒会清空。请检查地点名称、地址和封面中是否含有私人信息。发送后无法撤回。</p>
 ${formError}${submitButton('发送副本')}</form></div>`);
 bindForm($('shareForm'),async({name,dates,notes,fees,lodging})=>{
  name=name.normalize('NFKC').trim().toLowerCase();
  if(!name||name===account.name)throw Error('请填写其他账号');
  if(!confirm(`确认将「${t.city}」的行程副本发送给账号「${name}」？`))return;
  const sent=await api('/share','POST',{name,id:t.id,revision,options:{undated:!dates,notes:!!notes,fees:!!fees,lodging:!!lodging}});
  closeDialog(true);toast('副本已放入 '+sent.name+' 的行程规划');
 });
}
function showTemporary(result,reset=false){
 const tip=reset?'旧密码和所有登录会话已失效，原有行程已保留。':'新账号的行程为空。';
 dialog(reset?'密码已重置':'账号已创建',`<div class="usersBody"><h3>${esc(result.name)} 的临时密码</h3>
 <div class="tempPass"><code>${esc(result.password)}</code>${tiny('copyPass','复制临时密码','Copy')}</div>
 <p>${tip}${result.disabled?'此账号仍被禁用，需重新启用后才能登录。':''}临时密码只在这里显示一次，请私下交给本人。登录后必须设置新密码。</p>${button('users','返回账号管理','ArrowLeft','outline')}</div>`);
 modal.querySelector('[data-act=copyPass]').onclick=async()=>{
  try{await navigator.clipboard.writeText(result.password);toast('临时密码已复制')}catch{toast('请选中临时密码手动复制')}
 };
}
const managementLabels={disable:'禁用',enable:'启用',reset:'重置密码',delete:'删除'};
function userRow(u,i){
 const status=u.disabled?'已禁用':u.temporary?'待改密':'已启用';
 const actions=u.admin?'':`<div class="userActions">${[u.disabled?'enable':'disable','reset','delete'].map(action=>
  `<button type="button" data-user-index="${i}" data-manage="${action}" class="${action==='delete'?'danger':''}">${managementLabels[action]}</button>`).join('')}</div>`;
 return `<div class="userRow">${ico('CircleUserRound',20)}<b>${esc(u.name)}</b><small>${u.admin?'管理员':'普通用户'}</small>
 <span class="userState ${u.disabled?'off':u.temporary?'pending':''}">${status}</span>${actions}</div>`;
}
function manageDialog(u,action){
 const name=esc(u.name),deleting=action==='delete',reset=action==='reset';
 const details={
  disable:'所有已登录的设备将退出。禁用期间无法登录或接收行程，重新启用后可继续使用原有行程。',
  enable:'恢复登录和接收行程的权限，保留原有行程。'+(u.temporary?'用户需使用临时密码登录并设置新密码。':'用户可使用原密码登录。'),
  reset:'系统将生成临时密码，旧密码和所有登录会话立即失效。已保存的行程不变。'+(u.disabled?'重置后仍保持禁用。':''),
  delete:'此账号及其全部行程将永久删除，无法撤销。其他账号已收到的行程副本不受影响。'
 };
 dialog(managementLabels[action]+(reset?'':'账号'),`<div class="usersBody">
 <div class="manageTarget">${ico('CircleUserRound',21)}<strong>${name}</strong></div>
 <p>${details[action]}</p>
 <form id="manageForm" method="post">
 ${deleting?`<label class="authField"><span>输入账号名「${name}」确认删除</span><span class="authInput"><input name="confirmName" required autocomplete="off" placeholder="完整账号名称"></span></label>`:''}
 ${deleting||reset?`<input hidden autocomplete="username" value="${esc(account.name)}">${field('current','管理员当前密码','输入你自己的密码','current-password')}`:''}
 ${formError}<div class="manageButtons"><button type="button" class="outline" data-act="users">取消</button>
 <button type="submit" class="primary ${deleting?'removeAccount':''}">${deleting?'永久删除':'确认'+managementLabels[action]}</button></div></form></div>`);
 bindForm($('manageForm'),async values=>{
  if(deleting&&values.confirmName!==u.name)throw Error('输入的账号名不一致，请核对后再试');
  const result=await api('/users/manage','POST',{name:u.name,tag:u.tag,action,...values});
  if(reset)return showTemporary(result,true);
  await userPanel();toast(u.name+' 已'+managementLabels[action]);
 });
}
async function userPanel(){
 if(!account?.admin)return;
 try{
  const {users}=await api('/users');
  dialog('账号管理',`<div class="usersBody"><h3>创建账号</h3>
  <form id="newUser" method="post"><div><input name="name" autocomplete="off" aria-label="新账号" required placeholder="新账号名称" maxlength="32">${submitButton('创建账号')}</div>${formError}</form>
  <p>可使用 2–32 位中文、字母、数字、下划线或短横线。系统会生成一次性初始密码。</p>
  <h3>账号列表 · ${users.length}</h3>
  ${users.map(userRow).join('')}</div>`,'usersModal');
  modal.querySelectorAll('[data-manage]').forEach(b=>{
   b.onclick=()=>manageDialog(users[Number(b.dataset.userIndex)],b.dataset.manage);
  });
  bindForm($('newUser'),async values=>{
   const result=await api('/users','POST',values);
   showTemporary(result);
  });
 }catch(e){toast(e.message)}
}
async function logout(){
 try{await api('/logout','POST',{});channel?.postMessage('changed');locked()}
 catch(e){toast(e.message)}
}
async function loadSession(previous=''){
 try{
  const {user}=await api('/session');
  if(!user)return locked();
  account=user;
  if(user.temporary)return passwordDialog(true,previous);
  const [data,prefs,storedDraft]=await Promise.all([api('/trips'),api('/settings'),api('/draft')]);preferences=prefs;draftSummary=storedDraft.content?storedDraft:null;
  trips=validate(data.trips);revision=data.revision;stale=false;
  $('who').textContent=user.name;
  $('access').replaceChildren();document.body.classList.remove('locked');
  go(0);
 }catch(e){locked(e.message)}
}
async function verifySession(){
 const active=account;
 if(!active)return;
 try{
  const {user}=await api('/session');
  if(user?.marker!==active.marker)locked('登录状态已改变，请重新登录');
  else if(!active.temporary&&user.revision!==revision&&!saving){
   if(modal.open||draft){stale=true;footer();return}
   const prior=revision;
   const latest=await api('/trips');
   if(prior!==revision||saving||modal.open||draft||active!==account)return;
   const hasPlans=latest.trips.some(t=>!t.done&&!get(t.id));
   trips=validate(latest.trips);revision=latest.revision;stale=false;
   render();toast(hasPlans?'行程规划中有新行程':'行程已更新');
  }
 }catch(e){if(e.status===401&&account===active)locked('登录已过期')}
}
if(channel)channel.onmessage=()=>{if(account)locked('其他页面已切换登录状态，请重新登录')};
window.addEventListener('pageshow',e=>{if(e.persisted)verifySession()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)verifySession()});
setInterval(()=>{if(!document.hidden)verifySession()},15000);
loadSession();
