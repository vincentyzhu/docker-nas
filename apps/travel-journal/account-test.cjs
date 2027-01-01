const {fixture,secret}=require('./test-fixture.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
(async()=>{
 const {origin,temporary,password,stop,dir}=await fixture();
 try{
  const session=()=>({cookie:'',marker:''});
  const a=session(),b=session(),other=session();
  async function call(client,url,method='GET',data,status=200){
   const res=await fetch(origin+'/api/'+url,{method,headers:{Cookie:client.cookie,Origin:origin,'X-Journal-Session':client.marker,'Content-Type':'application/json'},body:data&&JSON.stringify(data)});
   assert.equal(res.status,status,method+' '+url+' returned '+res.status);
   if(res.headers.has('set-cookie'))client.cookie=res.headers.get('set-cookie').split(';')[0];
   const result=await res.json();
   if(url==='session')client.marker=result.user?.marker||'';
   return result;
  }
  async function signIn(c,name,password){
   await call(c,'login','POST',{name,password});return (await call(c,'session')).user;
  }
  async function change(c,current,password){
   await call(c,'password','POST',{current,password});await call(c,'session');
  }
  for(const file of ['/','/client.js','/index.html']){
   const res=await fetch(origin+file);const body=await res.text();
   assert.equal(res.status,200);
   assert(!body.includes('2025-12-22')&&!body.includes('文通冰室')&&!body.includes(temporary));
  }
  for(const file of ['/data/journal.sqlite','/data/首次登录.txt','/旅行轨迹总览.md','/app.js','/preview-1440.png'])assert.equal((await fetch(origin+file)).status,404);
  await call(a,'trips','GET',null,401);
  await call(a,'users','POST',{name:'no'},401);
  assert.equal((await signIn(a,'admin',temporary)).temporary,1);
  await call(a,'trips','GET',null,403);
  await call(a,'users','GET',null,403);
  await change(a,temporary,password);
  assert(!fs.existsSync(path.join(dir,'首次登录.txt')));
  assert.equal((await call(a,'trips')).trips.length,3);
  const created=await call(a,'users','POST',{name:'示例A',admin:true},201);
  await call(a,'users','POST',{name:'示例a'},409);
  assert.equal((await signIn(b,'示例A',created.password)).admin,0);
  const pw=secret();await change(b,created.password,pw);
  await call(b,'users','GET',null,403);
  await call(b,'users','POST',{name:'no'},403);
  await call(b,'original','GET',null,404);
  await call(b,'register','POST',{name:'no'},404);
  assert.deepEqual((await call(b,'trips')).trips,[]);
  const before=await call(a,'trips');
  const share={name:created.name,id:before.trips[0].id,revision:before.revision};
  await call(b,'share','POST',{...share,name:'admin'},404);
  await call(a,'share','POST',{...share,name:'admin'},400);
  await call(a,'share','POST',{...share,name:'missing'},404);
  await call(a,'share','POST',share,201);
  const received=await call(b,'trips');
  assert.equal(received.trips.length,1);
  const trip=received.trips[0];
  assert.notEqual(trip.id,share.id);
  assert.deepEqual(trip,{...before.trips[0],id:trip.id,done:false});
  await call(b,'trips','PUT',{trips:[],revision:0},409);
  trip.city='收件人独立修改';trip.note='私人备注';
  await call(b,'trips','PUT',{...received,userId:1});
  assert.deepEqual(await call(a,'trips'),before);
  await call(b,'share','POST',{name:'admin',revision:2,id:trip.id},201);
  const back=await call(a,'trips');
  assert.equal(back.trips[0].done,false);assert.equal(back.trips[0].note,trip.note);
  await call(b,'trips','PUT',{trips:[],revision:2});
  assert.deepEqual(await call(a,'trips'),back);
  await call(a,'share','POST',share,409);
  await signIn(other,'示例A',pw);
  await call(b,'password','POST',{current:'wrong',password:secret()},400);
  const updatedPassword=secret();
  await change(b,pw,updatedPassword);
  await call(other,'trips','GET',null,401);
  await call(other,'login','POST',{name:'示例A',password:pw},401);
  await call({...a,cookie:b.cookie},'trips','PUT',{trips:[],revision:3},401);
  const lookup=async name=>(await call(a,'users')).users.find(u=>u.name===name);
  const manage=(target,action,fields={},status=200,client=a)=>call(client,'users/manage','POST',{name:target.name,tag:target.tag,action,...fields},status);
  const admin=await lookup('admin');
  const initial=await lookup(created.name);
  for(const action of ['disable','enable','reset','delete']){
   await manage(admin,action,{},403);
   await manage(initial,action,{},403,b);
  }
  const payload={...share,revision:back.revision};
  await call(a,'share','POST',payload,201);
  const owned=await call(b,'trips');
  await signIn(other,created.name,updatedPassword);
  await manage(initial,'disable');
  await call(other,'trips','GET',null,401);
  await call(b,'trips','GET',null,401);
  await call(b,'login','POST',{name:created.name,password:updatedPassword},401);
  await call(a,'share','POST',payload,404);
  const disabled=await lookup(created.name);
  assert.equal(disabled.disabled,1);
  await manage(disabled,'enable');
  await call(b,'trips','GET',null,401);
  await signIn(b,created.name,updatedPassword);
  assert.deepEqual(await call(b,'trips'),owned);
  const enabled=await lookup(created.name);
  await manage(enabled,'reset',{current:'incorrect'},400);
  const reset=await manage(enabled,'reset',{current:password});
  await call(b,'trips','GET',null,401);
  await call(b,'login','POST',{name:created.name,password:updatedPassword},401);
  assert.equal((await signIn(b,created.name,reset.password)).temporary,1);
  await call(b,'trips','GET',null,403);
  await change(b,reset.password,secret());
  assert.deepEqual(await call(b,'trips'),owned);
  await manage(await lookup(created.name),'disable');
  const again=await manage(await lookup(created.name),'reset',{current:password});
  assert.equal(again.disabled,1);
  await call(b,'login','POST',{name:created.name,password:again.password},401);
  await manage(await lookup(created.name),'enable');
  await signIn(b,created.name,again.password);
  const latest=await lookup(created.name);
  const confirm={confirmName:latest.name,current:password};
  await manage(latest,'delete',{...confirm,confirmName:'other'},400);
  await manage(latest,'delete',{...confirm,current:'wrong'},400);
  await manage(latest,'delete',confirm);
  assert.equal(await lookup(created.name),undefined);
  await call(b,'password','POST',{current:again.password,password:secret()},401);
  assert.deepEqual(await call(a,'trips'),back);
  const recreated=await call(a,'users','POST',{name:latest.name},201);
  await manage(latest,'delete',confirm,409);
  await signIn(b,recreated.name,recreated.password);
  await change(b,recreated.password,secret());
  assert.deepEqual((await call(b,'trips')).trips,[]);
  console.log('PASS: admin protection, disabled sessions and sharing, re-enable, password reset, deletion and name reuse');
  const privateTrip={id:'demo',city:'苏州',start:'2028-05-26',note:'私密备注',done:true,days:[['苏州博物馆\n小桥客栈','','']],points:{'0:0:0':{cost:'42',memo:'不外发',booking:'已预约',remind:'2028-05-01T10:00',checked:true},'0:0:1':{address:'住房信息'}}};
  await call(b,'trips','PUT',{revision:0,trips:[privateTrip]});
  await call(b,'share','POST',{name:'admin',id:'demo',revision:1,options:{undated:true,notes:false,fees:false,lodging:false}},201);
  const sent=(await call(a,'trips')).trips[0];
  assert.deepEqual(sent,{...privateTrip,id:sent.id,start:'2000-01-01',note:'',done:false,undated:true,days:[['苏州博物馆','','']],points:{'0:0:0':{booking:'待预约'}}});
  assert.deepEqual((await call(b,'trips')).trips,[privateTrip]);
  assert.equal((await call(b,'shares')).rows.length,1);
  await call(b,'draft','PUT',{trip:privateTrip});assert.deepEqual(await call(a,'draft'),{});
  await call(b,'admin/log','GET',null,403);await call(b,'admin/backup','POST',{},403);
  await call(b,'trips','PUT',{revision:1,trips:[]});const [row]=(await call(b,'trash')).rows;
  await call(a,'trash','POST',{id:row.id,action:'restore'},404);
  await call(b,'trash','POST',{id:row.id,action:'restore'});assert.deepEqual((await call(b,'trips')).trips,[privateTrip]);
  console.log('PASS: sharing privacy, drafts and trash isolation, log and backup permissions');
  const old={...a};await call(a,'logout','POST',{});
  await call(old,'trips','GET',null,401);
  console.log('PASS: private assets, login, roles, password rotation, session isolation, sharing both ways, revisions, edit/delete independence');
 }finally{await stop()}
})()
