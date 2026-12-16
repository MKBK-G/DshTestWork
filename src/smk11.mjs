const paths=['/enterprise/dept/list','/enterprise/employee/page','/enterprise/employee/add','/enterprise/employee/reset-password','/enterprise/employee/status','/ops/mail-record/page']
export function inspect(c,doc){
 const ops=c.apiChain.flatMap(a=>a.operations), problems=[]
 const expanded=JSON.stringify(ops)===JSON.stringify([0,1,2,1,5,3,1,5,3,1,5,4,1,4,1].map(i=>'POST '+paths[i]))
 const reviewed=[["企业端 / 成员管理","biz",1],["企业端 / 成员管理","biz",2],["运营端 / 平台管理 / 邮件记录","ops",3],["门户 / 统一登录","employee",0],["企业端 / 成员管理","biz",4],["运营端 / 平台管理 / 邮件记录","ops",5],["企业端 / 成员管理","biz",6],["运营端 / 平台管理 / 邮件记录","ops",7],["门户 / 统一登录","employee",0],["企业端 / 成员管理","biz",8],["门户 / 统一登录","employee",0],["企业端 / 成员管理","biz",9],["门户 / 统一登录","employee",0]]
 if(expanded&&c.id==='SMK-11'){
  if(c.prototypePath.steps.some(x=>!x.path||!x.action)||JSON.stringify(c.prototypePath.steps.map(x=>[x.title,x.role,x.stage||0]))!==JSON.stringify(reviewed))problems.push('扩展页面、角色或顺序不匹配')
 }else{
 if(c.id!=='SMK-11'||JSON.stringify(ops)!==JSON.stringify(paths.map(p=>'POST '+p))) problems.push('链路与已审核的六个节点不一致')
 if(c.prototypePath.steps.length!==4||c.prototypePath.steps.some((s,i)=>!s.path||!s.action||!s.title.includes(['成员管理','成员管理','登录','邮件记录'][i])))problems.push('四个页面步骤需重新核对')
 }
 for(const path of paths)if(!doc.operations.some(o=>o.path===path&&o.method==='POST'))problems.push('文档缺少 '+path)
 const schema=doc.schemas.EntCompanyEmployeeCreateRequest
 if(!schema?.required?.includes('email')||!schema.properties.role.enum.includes('EMPLOYEE')) problems.push('新增员工契约已变更')
 return {problems,liveBlockers:['企业端与运营端需独立授权会话','仅通过运营端邮件记录页面核验本轮新增和两次重置的发送状态','待核对运营账号删除是否适用于普通员工及其清理结果']}
}
export function simulate(c,doc,fault=''){
 const check=inspect(c,doc)
 const r={id:c.id,mode:'离线状态模型',time:new Date().toISOString(),...check,events:[],checks:[],status:'阻塞'}
 if(check.problems.length)return r
 const ensure=(ok,label)=>{if(!ok)throw Error(label);r.checks.push(label)}
 // 内存夹具。版本号仅表示凭据轮次，不生成或保存密码。
 const mail=[],staff=[],dept={id:11},profile={name:'模拟成员',phone:'00000000000',email:'smk11@example.invalid',role:'EMPLOYEE',assignedPointsQuota:0}
 let version=0
 function send(kind,blocked){
   mail.push({kind,status:blocked?'失败':'已发送',seq:mail.length+1})
   if(!blocked||fault==='invalidate')version++
   return blocked?{code:500,msg:'投递被拦截'}:{code:0,data:'已发送'}
 }
 function call(i,body={},blocked=false){
   let x=staff[0],res
   switch(i){
    case 0:res={code:0,data:[dept]};break
    case 1:res={code:0,data:staff.filter(a=>a.email===body.keyword).map(a=>({...a}))};break
    case 2:
     if(x||!body.email||body.deptId!==dept.id)throw Error('新增前置条件不满足')
     staff.push({...body,id:101});res=send('新增',false);break
    case 3:if(body.id!==x.id)throw Error('员工 ID 错误');res=send('重置',blocked);break
    case 4:if(body.ids[0]!==x.id)throw Error('启停目标错位')
     if(fault!=='status')x.status=body.status
     res={code:0,data:1};break
    case 5:res={code:0,data:mail.slice()};break
   }
   r.events.push({node:paths[i],code:res.code,action:body.status||''})
   return res
 }
 const access=n=>staff[0]?.status==='NORMAL'&&version===n
 const lookup=()=>call(1,{keyword:profile.email}).data
 const record=(seq,status)=>{const rows=call(5).data;ensure(rows.length===seq&&rows.at(-1).status===status,'邮件记录 '+seq+' '+status)}
 try{
   const deptId=call(0).data[0].id
   ensure(lookup().length===0,'新增前无同名邮箱')
   ensure(call(2,{...profile,deptId,status:'NORMAL'}).code===0,'新增返回成功')
   const list=lookup(),x=list[0]
   ensure(list.length===1&&x.deptId===deptId&&x.role===profile.role,'反查唯一员工并核对部门、角色')
   record(1,'已发送');ensure(access(1),'初始版本有效')
   for(let n=1;n<=2;n++){
     ensure(call(3,{id:x.id}).code===0,'第 '+n+' 次重置成功')
     record(n+1,'已发送')
     ensure(!access(n)&&access(n+1),'第 '+n+' 次重置后旧版本失效、新版本有效')
   }
   const rejected=call(3,{id:x.id},true)
   ensure(rejected.code===500&&rejected.msg.includes('拦截'),'独立异常场景有明确反馈')
   record(4,'失败');ensure(access(3),'投递失败后原有效版本仍可用')
   for(const status of ['DISABLED','NORMAL']){
     call(4,{ids:[x.id],status})
     const y=lookup()[0]
     ensure(y.status===status&&access(3)===(status==='NORMAL'),'状态及访问结果符合 '+status)
     ensure(y.deptId===x.deptId&&y.role===x.role&&y.assignedPointsQuota===x.assignedPointsQuota,'角色、部门、额度保留 '+status)
   }
   r.status='模拟通过'
 }catch(e){r.status='模拟失败';r.error=e.message}
 finally{staff.length=mail.length=0;version=0}
 return r
}
export function report(r){
 return ['# SMK-11 '+r.status,'',r.time,'','仅验证内存模型。未访问平台、登录、发信或创建账号。页面一次展示尚未验证。','','## 断言',...r.checks.map(x=>'- [x] '+x),...(r.error?['- [ ] '+r.error]:[]),'','## 模拟调用顺序',...r.events.map((x,i)=>(i+1)+'. '+x.node+' '+x.action+' → '+x.code),'','## 阻塞条件',...r.problems.concat(r.liveBlockers).map(x=>'- '+x)].join('\n')
}
