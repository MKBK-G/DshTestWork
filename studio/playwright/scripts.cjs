'use strict'
const {site}=require('./smk05.cjs')
const {chains}=require('../chains.cjs')
const {createHash}=require('node:crypto')
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,16)
function generate(c,p){
 const {nodes,pages}=chains(c)
 const ui=c.prototypePath.steps.map((step,i)=>{
   const b=c.bindings?.ui?.[i],bound=b&&!b.html&&b.path===step.path&&b.action===step.action
   const path=pages[i].route?site+pages[i].route:step.role==='portal'||step.path==='门户首页-prototype.html'?site:step.path.startsWith('/model-hub-admin/')?step.path:''
   const actions=step.action.split(/\s*→\s*/).filter(Boolean).map(note=>{
     const click=note.match(/^点击(?:页头)?「([^」]+)」$/)
     if(/^(申请入驻|下一步|企业管理|入驻审核|企业列表|监管总览|企业信息查看)$/.test(note))return {type:'click',selector:'text="'+note+'"'}
     if(note==='获取验证码'||note==='审核'||note==='通过审核'||note==='保存修改'||note==='编辑')return {type:'todo',note,selector:'text="'+note+'"'}
     if(note==='按本轮专用机关全名查重')return {type:'fill',selector:'',value:'{{GOVER_NAME}}'}
     if(note==='企业全名筛选'||note.includes('企业全名或信用代码查找'))return {type:'fill',selector:'',value:'{{APPLY_NAME}}'}
     if(note==='按专用登录手机精确查询')return {type:'fill',selector:'',value:'{{GOVER_PHONE}}'}
     return click?{type:'click',selector:'text="'+click[1]+'"'}:{type:'todo',note,selector:''}
   })
   const visible=step.action==='点击页头「登录」'?'text="统一登录"':''
   return {node:'UI-'+(i+1),page:step.title,prototype:step.path,role:step.role||'',instruction:step.action,
     url:bound?(b.navigate?b.url||path:''):path,actions:bound?b.actions||[]:actions,visible:bound?b.visible||'':visible}
 })
 const api=nodes.map((n,i)=>{
   const b=c.bindings?.api?.[n.key],meta=p.api[i]
   const [method,path]=n.key.split(' ')
   const required=meta.required||[]
   const inputFields=Array.from(new Set([...required,...(n.fields||[])]))
   return {node:n.idx,stage:n.stage,method,path,role:n.role||'',as:b?.as||'step'+(i+1),query:b?.path?.startsWith(path+'?')?b.path.slice(path.length):'',
     params:inputFields,body:b?.body??(method==='GET'?null:Object.fromEntries(inputFields.map(k=>[k,null]))),
     status:b?.status||200,expect:b?.expect||{}}
 })


 if(require('./suite/spec.json')[c.id]?.version===p.version)return require('./suite/ui.cjs').generate(c,p,ui,api)
 if(c.id==='SMK-03'&&p.version==='ba38fb7182459be7'){
  const {stages,visible}=require('./smk03/ui.cjs'),{nodes:spec}=require('./smk03/api.cjs')
  ui.forEach((x,i)=>Object.assign(x,{actions:[{type:'stage',selector:stages[i]}],visible:visible[i],url:x.role==='ops'?site+'operation/enterprise':site}))
  api.forEach((x,i)=>{
    const n=spec[i]
    if(x.node!==n.node||x.path!==n.path||x.method!==n.method)throw Error('SMK-03 节点漂移')
    Object.assign(x,n,{status:200,expect:{code:200},body:n.method==='POST'?Object.fromEntries(n.params.map(k=>[k,null])):null,
      transport:n.write?'仅页面证据，未完成人工确认前禁止写入':i===0?'页面或独立只读查询':'页面证据'})
  })
  for(const [a,f] of [[ui,'ui'],[api,'api']])a[0].source=require('fs').readFileSync(require('path').join(__dirname,'smk03',f+'.cjs'),'utf8')
 }
 if(c.id==='SMK-01'&&p.version==='fdc399afb92d8150'){
   const steps=['openPortal','loginEachRole','enterprise','operations','government']
   const titles=['门户无异常，统一登录可见','运营、企业、政府隔离登录与分流','工作台、成员管理','机关管理、企业管理','数据大盘、企业信息查看']
   ui.forEach((x,i)=>{
     x.actions=[{type:'stage',selector:steps[i]}]
     x.visible=titles[i]+(i>1?'，刷新后路径和菜单保持':'')
     x.url=i===0?site:i===1?site+'login':'由登录分流确定'
   })
   const source=require('fs').readFileSync(require.resolve('./smk01.cjs'),'utf8')
   ui[0].source=source
   api[0].source=source.slice(source.indexOf('const api='),source.indexOf('async function run('))
   for(const [i,x] of api.entries()){
     x.transport='APIRequestContext'
     x.when=['各角色登录前','各角色登录后','企业端登录后','政府端登录后，复用本轮查询参数'][i]
     x.expect={code:200,data:['publicKey 非空','canLogin === true','consumedPoints 为非负数','totalCompanyCount 为非负整数'][i]}
   }
 }
 if(c.id==='SMK-05' && p.version==='f5d529db391e34e8'){
   const steps=['organization','administrator','application','approval','binding','directory']
   const fields=[['GOVER_NAME','GOVER_CONTACT','GOVER_PHONE','GOVER_EMAIL'],['GOVER_PHONE','GOVER_EMAIL'],['APPLY_NAME','APPLY_CREDIT_CODE','APPLY_ADDRESS','APPLY_INDUSTRY','APPLY_CONTACT','APPLY_PHONE','APPLY_EMAIL','DEFAULT_LICENSE'],['APPLY_NAME','APPLY_CREDIT_CODE'],['APPLY_NAME','GOVER_NAME'],['APPLY_NAME','APPLY_CREDIT_CODE']]
   ui.forEach((x,i)=>{
     x.actions=[{type:'stage',selector:steps[i],inputs:fields[i].map(k=>'{{'+k+'}}')}]
     x.visible=['机关唯一且正常','管理员与通知匹配','同一申请编号','审核已通过并核对通知','重开后归属正确','企业名称与信用代码同一行'][i]
   })
   const source=name=>require('fs').readFileSync(require('path').join(__dirname,name),'utf8')
   ui[0].source=source('smk05.cjs')
   api[0].source=source('api05.cjs')+'\n// 节点清单\n'+source('chain.cjs')
   for(const x of api){
     x.expect={code:200}
     x.transport=require('./api05.cjs').allowed.includes(x.node)?'APIRequestContext':'not-replayed'
     x.body=null
     x.when=x.transport==='APIRequestContext'?'本轮只读复核':x.node==='5.2'?'本轮未改绑，不调用下拉查询':'保留原申请，不重放'
   }
 }
 if(c.id==='SMK-02'&&p.version==='478cea182b51bfa6'){
    const stages=['loginGuards','passwordReset']
    ui.forEach((x,i)=>{
      x.role='portal'
      x.url=i===0?site:site+'login'
      x.actions=[{type:'stage',selector:stages[i]}]
      x.visible=['门户首页与统一登录页可用','错误凭据与停用账号被拦截；重置前原密码可用；重置后旧密码失效、新密码可登录、原在线会话下线'][i]
    })
    const source=name=>require('fs').readFileSync(require('path').join(__dirname,name),'utf8')
    ui[0].source=source('smk02.cjs')
    api[0].source=source('api02.cjs')
    const canonical=[
      {role:'public',as:'publicKey',body:null,transport:'APIRequestContext',when:'登录前置与重置加密前只读请求'},
      {role:'portal',as:'accountStatus',body:null,transport:'APIRequestContext',when:'已授权登录后与重置后旧会话检查；401/业务拒绝属预期分支'},
      {role:'public',as:'forgotCode',body:{email:null},transport:'not-replayed',when:'仅由授权页面流程触发一次，接口模式不重放'},
      {role:'public',as:'resetResult',body:{email:null,code:null,newPassword:null,confirmPassword:null},transport:'not-replayed',when:'仅在获得写入授权并取得验证码后由页面流程触发一次，接口模式不重放'}
    ]
    api.forEach((x,i)=>{
      Object.assign(x,canonical[i])
      x.query=''
      x.status=200
      x.expect={code:200}
    })
  }
  if(c.id==='SMK-06'&&p.version==='4b8a466d17246fd0'){
    const stages=['workbench','adminWorkbench']
    ui.forEach((x,i)=>{
      x.role='enterprise'
      x.url=site+'navigation/workbench'
      x.actions=[{type:'stage',selector:stages[i]}]
      x.visible=['工作台加载无白屏，已开通创作能力数量与开始创作入口一致，入口可进入对应页面','管理员工作台「我的创作」能力入口可见（管理员账号时核对）'][i]
    })
    const source=name=>require('fs').readFileSync(require('path').join(__dirname,name),'utf8')
    ui[0].source=source('smk06.cjs')
    api[0].source=source('api06.cjs')
    const canonical=[
      {role:'enterprise',as:'statistics',body:null,transport:'APIRequestContext',when:'企业登录后工作台统计；页面加载与本轮只读复核'},
      {role:'enterprise',as:'catalog',body:null,transport:'APIRequestContext',when:'能力目录与卡片核对；页面切换后的重复请求按次保留'}
    ]
    api.forEach((x,i)=>{
      Object.assign(x,canonical[i])
      x.query=''
      x.status=200
      x.expect={code:200}
    })
  }
  if(c.id==='SMK-09'&&p.version==='834a879289c72fdd'){
    const stages=['chat','cost']
    const visible=[
      'AI 文本生成：新建会话、默认文本模型、流式输出完整可复制重试，刷新后左侧历史会话保留',
      '费用中心消耗明细展示本轮 AI 文本调用'
    ]
    ui.forEach((x,i)=>{
      x.role='enterprise'
      // AI 文本生成入口由企业工作台能力卡片进入，脚本不写死未实证的路由。
      x.url=i===1?site+'resource-manage/costCenter':''
      x.actions=[{type:'stage',selector:stages[i]}]
      x.visible=visible[i]
    })
    const source=name=>require('fs').readFileSync(require('path').join(__dirname,name),'utf8')
    ui[0].source=source('smk09.cjs')
    api[0].source=source('api09.cjs')
    const paramSets=[
      [],
      ['modelId','scene'],
      ['sessionId','clientMsgId','content','scene','retryOfMessageId','reasoningEffort'],
      ['pageNum','pageSize'],
      ['sessionId','pageSize','beforeSeq','includeSuperseded'],
      ['pageNum','pageSize','companyId','memberName','modelType','deptId','capability','beginTime','endTime']
    ]
    const canonical=[
      {role:'enterprise',as:'chatModels',body:null,transport:'APIRequestContext',when:'企业端登录后加载可用文本模型；只读复核'},
      {role:'enterprise',as:'chatSession',transport:'not-replayed',when:'写入，仅由本轮授权页面点击「新建会话」触发一次；接口模式不重放'},
      {role:'enterprise',as:'chatReply',transport:'not-replayed',when:'计费写入，仅由本轮授权页面点击「发送」触发一次；禁止重放与自动重试'},
      {role:'enterprise',as:'chatHistory',body:null,transport:'APIRequestContext',when:'写后回读刷新后的历史会话；页面重复请求按次保留'},
      {role:'enterprise',as:'chatMessages',body:null,transport:'APIRequestContext',when:'按本轮会话 ID 回读历史消息；只读'},
      {role:'enterprise',as:'chatConsumption',body:null,transport:'APIRequestContext',when:'费用中心按 TEXT 能力核对消耗明细；只读'}
    ]
    api.forEach((x,i)=>{
      Object.assign(x,canonical[i])
      x.params=paramSets[i]
      x.body=x.method==='POST'?Object.fromEntries(paramSets[i].map(k=>[k,null])):null
      x.query=''
      x.status=200
      x.expect={code:200}
    })
  }
  if(c.id==='SMK-07'&&p.version==='74e5cadb1f834d96'){
    const stages=['image','imageRecords','enterpriseCallRecords','costCenter','usageAnalysis','opsCallRecords','opsGrossProfit','opsReconciliation']
    const uiRoles=['enterprise','enterprise','enterprise','enterprise','enterprise','operations','operations','operations']
    const visible=[
      'AI 图片生成页面可用，预估积分随张数联动，生成成功且图片资源可加载',
      '图片生成记录展示本轮记录',
      '企业调用记录可核对本轮调用',
      '费用中心消耗明细可核对积分扣减',
      '用量分析可按相同时间范围复算',
      '运营调用流水可找到本轮记录',
      '模型毛利明细可按同口径核对',
      '对账管理在已连接厂商账期时核对，否则条件跳过'
    ]
    ui.forEach((x,i)=>{
      x.role=uiRoles[i]
      x.url=i===0?site+'enterprise-aigc/imageAI':''
      x.actions=[{type:'stage',selector:stages[i]}]
      x.visible=visible[i]
    })
    const source=name=>require('fs').readFileSync(require('path').join(__dirname,name),'utf8')
    ui[0].source=source('smk07.cjs')
    api[0].source=source('api07.cjs')
    const paramSets=[
      ['modelType','keyword'],
      ['userId','modelId','prompt','images','n','size','quality','outputFormat','background','extra'],
      ['pageNum','pageSize','status','startTime','endTime'],
      ['pageNum','pageSize','modelType','deptId','capability','callStatus','memberName','beginTime','endTime'],
      ['pageNum','pageSize','companyId','memberName','modelType','deptId','capability','beginTime','endTime'],
      ['pageNum','pageSize','beginTime','endTime','modelType','deptId'],
      ['pageNum','pageSize','callId','companyId','companyName','cloudVendor','modelId','modelType','modelName','callStatus','settlementMethod','inputVideoDuration','timeRange','startTime','endTime'],
      ['granularity','rangeStart','rangeEnd','modelType','platform','pageNum','pageSize','sortDesc'],
      ['cloudVendor','platform','billMonth','resourceId','keyword','diffOnly','matchedOnly','apiKeyId']
    ]
    const canonical=[
      {role:'enterprise',as:'catalog',body:null,transport:'APIRequestContext',when:'企业登录后加载图片模型目录；只读复核'},
      {role:'enterprise',as:'generation',transport:'not-replayed',when:'仅在明确授权后由页面触发一次；接口模式不重放'},
      {role:'enterprise',as:'imageRecords',transport:'APIRequestContext',when:'写后读回生成记录；页面与本轮复核按次保留'},
      {role:'enterprise',as:'callRecords',body:null,transport:'APIRequestContext',when:'核对本轮调用与积分；只读'},
      {role:'enterprise',as:'consumption',body:null,transport:'APIRequestContext',when:'核对本轮消耗明细；只读'},
      {role:'enterprise',as:'usage',transport:'APIRequestContext',when:'同时间范围与同产品汇总复算；只读'},
      {role:'operations',as:'opsCallRecords',transport:'APIRequestContext',when:'运营端按 callId 核对调用流水'},
      {role:'operations',as:'grossProfit',transport:'APIRequestContext',when:'模型毛利明细同口径核对'},
      {role:'operations',as:'reconciliation',transport:'APIRequestContext',when:'仅适用已连接或已同步厂商账期；否则条件跳过'}
    ]
    api.forEach((x,i)=>{
      Object.assign(x,canonical[i])
      x.params=paramSets[i]
      x.body=x.method==='POST'?Object.fromEntries(paramSets[i].map(k=>[k,null])):null
      x.query=''
      x.status=200
      x.expect={code:200}
    })
  }
  return {version:p.version,ui,api}
}
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x)
function check(c,p,d){
 if(!obj(d)||d.version!==p.version)throw Error('用例或链路已变更，请重新生成脚本')
 const base=generate(c,p)
 if(!base.ui.length&&!base.api.length)throw Error('请先在编辑用例中关联原型路径或接口链路')
 for(const k of ['ui','api']){
   if(!Array.isArray(d[k])||d[k].length!==base[k].length)throw Error(k.toUpperCase()+' 节点数量与用例不一致')
   for(const [i,x] of d[k].entries()){
     const original=base[k][i],id=original.node
     if(!obj(x)||Object.keys(x).some(f=>!Object.hasOwn(original,f)))throw Error(id+' 字段格式有误')
     for(const f of k==='ui'?['node','page','prototype','role','instruction']:['node','stage','method','path','role']){
       if(x[f]!==original[f])throw Error(id+' 来源字段 '+f+' 不匹配，请在用例中编辑链路')
     }
     if(k==='ui'){
       if(typeof x.url!=='string'||typeof x.visible!=='string'||!Array.isArray(x.actions)||x.actions.some(a=>!obj(a)||!['click','fill','upload','todo','stage'].includes(a.type)||typeof a.selector!=='string'||(['fill','upload'].includes(a.type)&&typeof a.value!=='string')))throw Error(id+' 请检查 url、actions 和 visible')
       if(original.actions.length&&x.actions.length===0)throw Error(id+' 不可删除全部操作')
     }else if(JSON.stringify(x.params)!==JSON.stringify(original.params)||!obj(x.expect)||!Number.isInteger(x.status)||x.status<100||x.status>599||typeof x.query!=='string'||(x.query&&!x.query.startsWith('?'))||!/^[a-zA-Z_]\w*$/.test(x.as))throw Error(id+' 请检查 query、as、status 和 expect')
   }
 }
 return true
}
function bind(c,p,d){
 check(c,p,d)
 return {...c,bindings:{ui:d.ui.map(x=>({path:x.prototype,action:x.instruction,navigate:!!x.url,url:x.url,actions:x.actions,visible:x.visible})),
   nodes:d.api.map(x=>({path:x.path+x.query,body:x.body,status:x.status,expect:x.expect,as:x.as}))}}
}
module.exports={generate,check,bind,digest}
