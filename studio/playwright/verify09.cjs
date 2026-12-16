'use strict'
// Offline positive/negative checks for SMK-09. No browser, network, store write or real account.
// The case needs no local JSON file and no dedicated environment variable.
const assert=require('node:assert/strict')
const api=require('./api09.cjs')
const smk=require('./smk09.cjs')
const scripts=require('./scripts.cjs')
const generated=require('./generated.cjs')
const runner=require('./runner.cjs')
const auth=require('./authorization.cjs')
const shared=require('./accounts.cjs')
const gate=require('./acceptance.cjs')
const {chromium}=require('playwright')
const {read}=require('../store.cjs')
const {plan}=require('../flow.cjs')

const modelsBody={code:200,data:[
  {modelId:1900000000000000001,modelCode:'qwen-max',modelName:'合成模型 A',pointsUnitPrice:0.5,billingMode:1,isDefault:true},
  {modelId:1900000000000000002,modelCode:'qwen-plus',modelName:'合成模型 B',pointsUnitPrice:0.2,billingMode:2,isDefault:false}
]}
const createdBody={code:200,data:{sessionId:1900000000000000010,modelId:1900000000000000001,modelName:'合成模型 A',title:'请用一句话说明冒烟测'}}
const pageBody={code:200,total:1,data:[{sessionId:'1900000000000000010',title:'请用一句话说明冒烟测',scene:'FREE',modelId:'1900000000000000001',modelName:'合成模型 A',messageCount:2,totalPoints:0.5,lastMessageAt:'2026-12-10 10:00:00'}]}
const messagesBody={code:200,data:{
  model:{modelId:'1900000000000000001',modelName:'合成模型 A'},
  lastRound:{reasoningEffort:'low',pointsCost:0.5,finishedAt:'2026-12-10 10:00:00'},
  messages:[
    {messageId:'m1',seq:1,role:'USER',content:'请用一句话说明冒烟测试的作用',status:'DONE',pointsCost:0},
    {messageId:'m2',seq:2,role:'ASSISTANT',content:'合成回复正文',status:'DONE',pointsCost:0.5}
  ],hasMore:false,nextBeforeSeq:null}}
const consumptionBody={code:200,total:1,data:[
  {callTime:'2026-12-10 10:00:00',modelType:'NORMAL',memberName:'合成成员',capability:'TEXT',modelName:'合成模型 A',pointsConsumption:0.5,settlementMethod:0}
]}
const balanceOk={code:200,data:{consumedPoints:12,availablePoints:188,frozenPoints:0,assignedPointsQuotaUnlimited:false,assignedPointsQuota:200}}
const SSE_OK='event:start\ndata:{"messageId":"m2"}\n\nevent:thinking\ndata:{}\n\nevent:reasoning\ndata:{"content":"思考"}\n\nevent:delta\ndata:{"content":"合成"}\n\nevent:delta\ndata:{"content":"回复"}\n\nevent:usage\ndata:{"totalTokens":12}\n\nevent:done\ndata:{"finishReason":"stop"}\n\n'
const SSE_EMPTY='event:start\ndata:{}\n\nevent:delta\ndata:{"content":"x"}\n\nevent:usage\ndata:{"totalTokens":3}\n\nevent:error\ndata:{"code":"CHAT_0015"}\n\n'
const fakeResponse=(status,body)=>({status:()=>status,json:async()=>body,dispose:async()=>{}})

async function main(){
  // 节点与顺序必须与用例 apiChain 一致：写前查重与写后回查不合并。
  assert.deepEqual(api.nodes.map(x=>x.id),['1.1','1.2','2.1','2.2','2.3','3.1'])
  assert.deepEqual(api.readNodes,['1.1','2.2','2.3','3.1'])
  assert.deepEqual(api.writeNodes,['1.2','2.1'])
  assert.deepEqual(api.nodes.map(x=>x.method+' '+x.path),[
    'GET /enterprise/chat/models','POST /enterprise/chat/session','POST /enterprise/chat/completions',
    'GET /enterprise/chat/session/page','GET /enterprise/chat/session/{sessionId}/messages',
    'GET /enterprise/costCenter/recharge/consumption/page'])
  // 两个 POST 都是写入，本用例没有 POST 查询。
  assert.equal(api.nodes.filter(x=>x.method==='POST'&&x.read).length,0)

  // 1.1 正例与错误业务码/字段。
  assert(api.verify('1.1',modelsBody))
  assert(api.verify('1.1',{code:200,data:[]}))
  assert(!api.verify('1.1',{code:500,data:modelsBody.data}))
  assert(!api.verify('1.1',{code:200,data:null}))
  assert(!api.verify('1.1',{code:200,data:[{modelId:0,modelName:'A',isDefault:true}]}))
  assert(!api.verify('1.1',{code:200,data:[{modelId:1,modelName:'',isDefault:true}]}))
  assert(!api.verify('1.1',{code:200,data:[{modelId:1,modelName:'A',isDefault:'true'}]}))
  assert(!api.verify('1.1',{code:200,data:[{modelId:1,modelName:'A',isDefault:true,pointsUnitPrice:-1}]}))
  assert(!api.verify('1.1',{code:200,data:[{modelId:1,modelName:'A',isDefault:true},{modelId:2,modelName:'B',isDefault:true}]}))
  // 1.2 新建会话。
  assert(api.verify('1.2',createdBody))
  assert(!api.verify('1.2',{code:200,data:{...createdBody.data,sessionId:null}}))
  assert(!api.verify('1.2',{code:200,data:{...createdBody.data,modelName:''}}))
  assert(!api.verify('1.2',{code:200,data:{...createdBody.data,title:''}}))
  // 2.2 最近会话分页：空会话不出现，所以 messageCount 必须 >= 1。
  assert(api.verify('2.2',pageBody))
  assert(api.verify('2.2',{code:200,data:[]}))
  assert(!api.verify('2.2',{code:200,total:-1,data:[]}))
  assert(!api.verify('2.2',{code:200,data:[{...pageBody.data[0],messageCount:0}]}))
  assert(!api.verify('2.2',{code:200,data:[{...pageBody.data[0],sessionId:''}]}))
  assert(!api.verify('2.2',{code:200,data:[{...pageBody.data[0],scene:'OTHER'}]}))
  // 2.3 历史消息：时间正序、seq 递增。
  assert(api.verify('2.3',messagesBody))
  assert(!api.verify('2.3',{code:200,data:{...messagesBody.data,messages:[...messagesBody.data.messages].reverse()}}))
  assert(!api.verify('2.3',{code:200,data:{...messagesBody.data,hasMore:'false'}}))
  assert(!api.verify('2.3',{code:200,data:{...messagesBody.data,messages:[{...messagesBody.data.messages[0],role:'TOOL'}]}}))
  assert(!api.verify('2.3',{code:200,data:{...messagesBody.data,messages:[{...messagesBody.data.messages[1],status:'OK'}]}}))
  assert(!api.verify('2.3',{code:200,data:{...messagesBody.data,messages:[{...messagesBody.data.messages[1],content:null}]}}))
  assert(!api.verify('2.3',{code:200,data:{...messagesBody.data,messages:[{...messagesBody.data.messages[1],pointsCost:'0.5'}]}}))
  // 3.1 消耗明细：功能类型与渠道枚举。
  assert(api.verify('3.1',consumptionBody))
  assert(api.verify('3.1',{code:200,total:0,data:[]}))
  assert(!api.verify('3.1',{code:200,data:[{...consumptionBody.data[0],capability:'CHAT'}]}))
  assert(!api.verify('3.1',{code:200,data:[{...consumptionBody.data[0],modelType:'TEXT'}]}))
  assert(!api.verify('3.1',{code:200,data:[{...consumptionBody.data[0],pointsConsumption:-0.5}]}))
  assert(!api.verify('3.1',{code:200,data:[{...consumptionBody.data[0],pointsConsumption:'0.5'}]}))
  assert(!api.verify('3.1',{code:200,data:[{...consumptionBody.data[0],settlementMethod:9}]}))

  // 2.2 回读按本轮会话 ID 选行，不能用初始标题“新会话”代替。
  assert.equal(api.sessionRow(pageBody,'1900000000000000010').title,'请用一句话说明冒烟测')
  assert.equal(api.sessionRow(pageBody,'1900000000000000099'),null)
  assert.equal(api.sessionRow({code:200,data:null},'1900000000000000010'),null)

  // 写前余额与写后扣减：余额为正常数值或不限额，不能先发计费请求再补证据。
  assert(api.balanceBody(balanceOk))
  assert(api.availableForSend(balanceOk.data))
  assert(!api.availableForSend({...balanceOk.data,availablePoints:0}))
  assert(api.availableForSend({...balanceOk.data,availablePoints:null,assignedPointsQuotaUnlimited:true}))
  assert(!api.balanceBody({code:200,data:{...balanceOk.data,consumedPoints:'12'}}))
  assert(!api.balanceBody({code:200,data:{...balanceOk.data,availablePoints:null}}))
  assert.equal((await api.fetchBalance({async fetch(){return fakeResponse(200,balanceOk)}})).availablePoints,188)
  assert.equal((await api.fetchBalance({async fetch(){return fakeResponse(200,
    {code:200,data:{...balanceOk.data,availablePoints:null,assignedPointsQuotaUnlimited:true}})}})).availablePoints,null)
  await assert.rejects(()=>api.fetchBalance({async fetch(){return fakeResponse(401,{code:401})}}),api.SessionError)
  await assert.rejects(()=>api.fetchBalance({async fetch(){return fakeResponse(200,{code:500,data:null})}}),api.SessionError)
  await assert.rejects(()=>api.fetchBalance({async fetch(){return fakeResponse(200,
    {code:200,data:{...balanceOk.data,consumedPoints:null}})}}),api.SessionError)
  const beforeBalance={...balanceOk.data,consumedPoints:10,availablePoints:200,frozenPoints:0}
  const afterBalance={...balanceOk.data,consumedPoints:15,availablePoints:195,frozenPoints:0}
  assert.equal((await api.waitBalanceSettled({async fetch(){return fakeResponse(200,{code:200,data:afterBalance})}},
    beforeBalance,5,1000)).consumedPoints,15)
  await assert.rejects(()=>api.waitBalanceSettled({async fetch(){return fakeResponse(200,{code:200,data:afterBalance})}},
    beforeBalance,5,0),api.ApiAssertion)

  // SSE 流式完整性：正常、空回答 error 帧、缺少 done。
  assert(api.sseComplete(SSE_OK))
  assert.deepEqual(api.sseSummary(SSE_OK).names,['start','thinking','reasoning','delta','delta','usage','done'])
  assert.equal(api.sseSummary(SSE_OK).delta,2)
  assert.equal(api.sseSummary(SSE_OK).contentLength,4)
  assert.equal(api.sseSummary(SSE_OK).unknown,0)
  assert(!api.sseComplete(SSE_EMPTY))
  assert.equal(api.sseSummary(SSE_EMPTY).errorCode,'CHAT_0015')
  assert(!api.sseComplete('event:start\ndata:{}\n\nevent:delta\ndata:{"content":"x"}\n\n'))
  assert(!api.sseComplete('event:delta\ndata:{"content":"x"}\n\nevent:done\ndata:{}\n\n'))
  assert(!api.sseComplete(''))
  assert(!api.sseComplete('event:start\ndata:{}\n\nevent:error\ndata:{"code":"CHAT_0014"}\n\nevent:done\ndata:{}\n\n'))

  // 路由匹配：含动态会话 ID，且 /session/page 不能误判为 /session 写入。
  const base=api.base
  assert.equal(api.match('GET',base+'/enterprise/chat/models'),'1.1')
  assert.equal(api.match('POST',base+'/enterprise/chat/session'),'1.2')
  assert.equal(api.match('POST',base+'/enterprise/chat/session?x=1'),'1.2')
  assert.equal(api.match('GET',base+'/enterprise/chat/session/page?pageNum=1'),'2.2')
  assert.equal(api.match('POST',base+'/enterprise/chat/completions'),'2.1')
  assert.equal(api.match('GET',base+'/enterprise/chat/session/1900000000000000010/messages'),'2.3')
  assert.equal(api.match('GET',base+'/enterprise/costCenter/recharge/consumption/page'),'3.1')
  assert.equal(api.match('GET','https://example.invalid/enterprise/chat/models'),null)
  assert.equal(api.match('POST',base+'/enterprise/chat/session/1900000000000000010/messages'),null)
  assert.equal(api.match('DELETE',base+'/enterprise/chat/session'),null)
  assert.equal(api.sessionIdFrom(base+'/enterprise/chat/session/1900000000000000010/messages'),'1900000000000000010')

  // 页面请求捕获：重复请求逐次保留，写入节点只记字段形状。
  const handlers=[]
  const page={on:(event,fn)=>{if(event==='response')handlers.push(fn)},off:()=>{}}
  const capture=api.capture(page)
  const wire=(url,method,body,extra={})=>({url:()=>url,status:()=>extra.status??200,
    request:()=>({method:()=>method,postData:()=>extra.postData??null}),
    json:()=>Promise.resolve(body),text:()=>Promise.resolve(extra.text??'')})
  handlers[0](wire(base+'/enterprise/chat/models','GET',modelsBody))
  handlers[0](wire(base+'/enterprise/chat/session','POST',createdBody,{postData:'{"modelId":"1900000000000000001","scene":"FREE"}'}))
  handlers[0](wire(base+'/enterprise/chat/completions','POST',null,{postData:'{"sessionId":"1900000000000000010","clientMsgId":"c1","content":"请用一句话说明冒烟测试的作用"}',text:SSE_OK}))
  handlers[0](wire(base+'/enterprise/chat/session/page?pageNum=1','GET',pageBody))
  handlers[0](wire(base+'/enterprise/chat/session/1900000000000000010/messages?pageSize=30','GET',messagesBody))
  handlers[0](wire(base+'/enterprise/chat/session/page?pageNum=1','GET',pageBody))
  handlers[0](wire(base+'/enterprise/costCenter/recharge/consumption/page','GET',consumptionBody,{status:200}))
  handlers[0](wire(base+'/enterprise/costCenter/recharge/consumption/page','GET',consumptionBody))
  assert.equal(capture.events.length,8)
  assert.deepEqual(capture.events.map(x=>x.id),['1.1','1.2','2.1','2.2','2.3','2.2','3.1','3.1'])
  const settled=await api.settle(capture.events)
  assert.deepEqual(settled.filter(x=>x.body).map(x=>x.code),[200,200,200,200,200,200,200])
  const reply=settled.find(x=>x.id==='2.1')
  assert(api.sseComplete(reply.sse))
  assert.equal(reply.shape.contentLength,14)
  assert.equal(smk.question.length,14)
  assert(reply.shape.keys.includes('clientMsgId'))
  assert.equal(reply.shape.sessionId,'1900000000000000010')
  assert(!JSON.stringify(reply).includes('请用一句话说明冒烟测试的作用'),'正文不应进入证据')
  // 入口可能在新标签页打开；capture 必须能附着多个 Page，且同一 Page 不重复监听。
  const handlers2=[]
  let offs2=0
  const page2={on:(event,fn)=>{if(event==='response')handlers2.push(fn)},off:()=>{offs2++}}
  capture.attach(page2)
  capture.attach(page2)
  assert.equal(handlers2.length,1)
  handlers2[0](wire(base+'/enterprise/chat/session/page?pageNum=1','GET',pageBody))
  assert.equal(capture.events.length,9)
  assert.equal(capture.events.at(-1).id,'2.2')
  capture.stop()
  assert(offs2>=1)

  // 只读复查：只发四个 GET，绝不触碰 1.2/2.1。
  const calls=[]
  const readRequest={async fetch(url,options){
    calls.push({url,method:options.method})
    if(url.includes('/enterprise/chat/models'))return fakeResponse(200,modelsBody)
    if(url.includes('/enterprise/chat/session/page'))return fakeResponse(200,pageBody)
    if(url.includes('/enterprise/chat/session/1900000000000000010/messages'))return fakeResponse(200,messagesBody)
    if(url.includes('/enterprise/costCenter/recharge/consumption/page'))return fakeResponse(200,consumptionBody)
    throw Error('unexpected read '+url)
  }}
  const readChecks=[]
  const bodies=await api.readAll(readRequest,readChecks,()=>{},{sessionId:'1900000000000000010'})
  assert.deepEqual(calls.map(x=>x.method),['GET','GET','GET','GET'])
  const paths=calls.map(x=>new URL(x.url).pathname)
  assert(!paths.includes('/model-hub-api/admin-api/enterprise/chat/session'))
  assert(!paths.some(x=>x.endsWith('/enterprise/chat/completions')))
  assert(paths.includes('/model-hub-api/admin-api/enterprise/chat/session/1900000000000000010/messages'))
  assert.equal(readChecks.length,4)
  assert(api.verify('2.2',bodies['2.2'])&&api.verify('2.3',bodies['2.3'])&&api.verify('3.1',bodies['3.1']))
  assert(new URL(calls[3].url).searchParams.get('capability')==='TEXT')
  await assert.rejects(()=>api.readAll({async fetch(){return fakeResponse(200,{code:500,data:{}})}},[]),api.ApiAssertion)
  await assert.rejects(()=>api.readAll({async fetch(){return fakeResponse(401,{code:401})}},[]),api.SessionError)
  await assert.rejects(()=>api.readAll({async fetch(){return fakeResponse(403,{code:403})}},[]),api.SessionError)
  // 没有历史会话时 2.3 条件跳过，不伪造通过结论。
  const emptyChecks=[]
  const empty=await api.readAll({async fetch(url){
    if(url.includes('/session/page'))return fakeResponse(200,{code:200,total:0,data:[]})
    if(url.includes('/consumption/page'))return fakeResponse(200,{code:200,total:0,data:[]})
    return fakeResponse(200,modelsBody)
  }},emptyChecks)
  assert.equal(empty['2.3'],null)
  assert(emptyChecks.some(x=>x.startsWith('2.3 · 当前账号没有历史会话')))

  // 脚本生成与校验：两份脚本、六个接口节点、写入节点不重放。
  const s=read(),c=s.cases.find(x=>x.id==='SMK-09')
  assert(c,'SMK-09 missing')
  s.settings.baseUrl=require('./smk05.cjs').site
  const p=plan(c,s)
  // 版本随设置中的测试站点变化；专用脚本只绑定已核实测试站的版本。
  assert.equal(p.version,'834a879289c72fdd')
  const draft=scripts.generate(c,p)
  assert.equal(draft.ui.length,2)
  assert.equal(draft.api.length,6)
  assert(draft.ui.every(x=>x.role==='enterprise'&&x.visible.trim().length>0))
  assert(draft.ui.every(x=>x.actions.length===1&&x.actions[0].type==='stage'))
  assert.deepEqual(draft.ui.map(x=>x.actions[0].selector),['chat','cost'])
  assert.equal(draft.ui[0].url,'','AI 文本生成不得写死未经实证的路由')
  assert(draft.ui[1].url.endsWith('resource-manage/costCenter'))
  assert(draft.ui[0].source.includes('sessionPolicy'))
  assert(draft.api[0].source.includes('const nodes'))
  assert.deepEqual(draft.api.map(x=>x.node),['1.1','1.2','2.1','2.2','2.3','3.1'])
  assert.deepEqual(draft.api.map(x=>x.transport),['APIRequestContext','not-replayed','not-replayed','APIRequestContext','APIRequestContext','APIRequestContext'])
  assert(draft.api.every(x=>x.expect&&x.expect.code===200))
  assert(draft.api.every(x=>x.role==='enterprise'))
  assert.deepEqual(draft.api[2].params,['sessionId','clientMsgId','content','scene','retryOfMessageId','reasoningEffort'])
  assert.equal(draft.api[1].body?Object.keys(draft.api[1].body).length:0,2)
  assert.equal(draft.api[0].body,null)
  assert.equal(scripts.check(c,p,draft),true)
  assert.throws(()=>scripts.check(c,{...p,version:'0000000000000000'},draft))
  assert.throws(()=>scripts.check(c,p,{...draft,api:draft.api.slice(1)}))

  const info=generated.compile({...c,automationScripts:draft},s,p).info
  assert.equal(info.error,undefined)
  assert.deepEqual(info.modes,['ui','api','combined'])
  assert.deepEqual(info.accountRoles,{ui:['enterprise'],api:['enterprise'],combined:['enterprise']})
  assert.equal(info.scriptId,scripts.digest(draft))
  assert(info.api.some(x=>x.includes('接口模式不重放')),'写前查重节点不得被接口模式重放')
  assert.equal(draft.api.filter(x=>x.transport==='not-replayed').length,2)
  const native=generated.compile({...c,automationScripts:undefined},s,p).info
  assert.equal(native.error,undefined)
  assert.deepEqual(native.modes,['ui','api','combined'])
  assert.equal(native.scriptId,undefined)
  // 版本漂移后工作台不再提供任何模式。
  const drifted=generated.compile({...c,automationScripts:draft},s,{...p,version:'0000000000000000'}).info
  assert.deepEqual(drifted.modes,[])
  assert(drifted.error)
  assert(runner.allowed('SMK-09'))
  assert(runner.allowed('SMK-09','combined'))
  assert.equal(gate.required(c),'combined')
  // 脚本不能靠本机文件或专用环境变量启动。
  const source=require('node:fs').readFileSync(require.resolve('./smk09.cjs'),'utf8')
  assert(!/process\.env|local\.json|DSH_SMK09_INPUT|homedir/.test(source),'SMK-09 不得依赖本机 JSON 或环境变量')

  // 授权清单：接口模式只读；页面模式必须列出两笔写入。
  assert.deepEqual(auth.risks(c,'api'),['企业端测试账号只读查询'])
  const effects=auth.risks(c,'combined')
  assert(effects.includes('新建一条 AI 文本会话'))
  assert(effects.some(x=>x.includes('消耗测试积分')))
  assert.throws(()=>auth.authorize({id:'SMK-09',mode:'combined',version:p.version,scriptId:scripts.digest(draft)},c),/未获授权/)
  assert.doesNotThrow(()=>auth.authorize({id:'SMK-09',mode:'combined',version:p.version,scriptId:scripts.digest(draft),
    action:'trial',approval:{id:'SMK-09',version:p.version,mode:'combined',scriptId:scripts.digest(draft),phase:'trial',effects}},c))

  // 缺账号与阶段顺序：从 run 入口拦住。
  const missing=await smk.run(null,{mode:'combined',accounts:{}})
  assert.equal(missing.status,'阻塞')
  assert(missing.evidence.includes('企业端测试账号'))
  assert.equal(missing.checks.length,0)
  const noPassword=await smk.run(null,{mode:'api',accounts:{enterprise:{username:'synthetic-enterprise'}}})
  assert.equal(noPassword.status,'阻塞')
  assert(noPassword.evidence.includes('企业端测试账号'))
  const wrongOrder=await smk.run(null,{mode:'combined',accounts:{enterprise:{username:'x',password:'y'}},
    workflow:{ui:[{actions:[{selector:'cost'}]},{actions:[{selector:'chat'}]}]}})
  assert.equal(wrongOrder.status,'阻塞')
  assert(wrongOrder.evidence.includes('阶段缺失或顺序错误'))
  const wrongWorking=await smk.run(null,{mode:'combined',accounts:{enterprise:{username:'x',password:'y'}}})
  assert.equal(wrongWorking.status,'阻塞')

  // 正例：每个模式都能到达会话入口（合成账号、空用户目录、无专用环境变量）。
  const originalSessions=shared.sessions
  const synthetic={enterprise:{username:'fixture',password:'offline'}}
  try{
    for(const mode of ['ui','combined','api']){
      let reached=false,seenPolicy
      shared.sessions=(accountsArg,root,progress,policy)=>{seenPolicy=policy;return {get:async()=>{reached=true;throw Error('offline stop')},close:async()=>{}}}
      const result=await smk.run(null,{mode,accounts:synthetic})
      assert.equal(reached,true,'mode '+mode+' 未到达会话入口')
      assert.equal(seenPolicy,smk.sessionPolicy)
      assert.equal(result.status,'阻塞')
      assert(result.evidence.includes('会话准备'))
    }
  }finally{shared.sessions=originalSessions}

  // readModels 正反例：默认模型唯一、无模型、页面未请求。
  const readCtx=()=>({mode:'combined',checks:[],capture:{events:[]},session:{api:{async fetch(){throw Error('no api in ui')}}}})
  const ctxOk=readCtx()
  ctxOk.capture.events=[{id:'1.1',http:200,method:'GET',url:base+'/enterprise/chat/models',body:Promise.resolve(modelsBody)}]
  assert.equal((await smk.readModels(ctxOk)).modelId,1900000000000000001)
  assert(ctxOk.checks.some(x=>x.includes('可用文本模型 2 个')))
  const ctxEmpty=readCtx()
  ctxEmpty.capture.events=[{id:'1.1',http:200,method:'GET',url:base+'/enterprise/chat/models',body:Promise.resolve({code:200,data:[]})}]
  await assert.rejects(()=>smk.readModels(ctxEmpty),/没有可用文本模型/)
  const ctxDup=readCtx()
  ctxDup.capture.events=[{id:'1.1',http:200,method:'GET',url:base+'/enterprise/chat/models',
    body:Promise.resolve({code:200,data:[{modelId:1,modelName:'A',isDefault:true},{modelId:2,modelName:'B',isDefault:true}]})}]
  await assert.rejects(()=>smk.readModels(ctxDup),/默认模型标记不唯一|业务结果不符/)
  const ctxUi=readCtx()
  ctxUi.mode='ui'
  await assert.rejects(()=>smk.readModels(ctxUi),/页面未发出可用模型列表请求/)
  const ctxFail=readCtx()
  ctxFail.capture.events=[{id:'1.1',http:200,method:'GET',url:base+'/enterprise/chat/models',body:Promise.resolve({code:500,data:[]})}]
  await assert.rejects(()=>smk.readModels(ctxFail),/1.1 可用模型列表业务结果不符/)

  // 计费写入闸门：目标、问题长度、可用余额与重复提交都要在发出前拦住。
  const gateModel={modelId:1900000000000000001,modelName:'合成模型 A'}
  const gateBalanceRequest=(data=balanceOk.data)=>({async fetch(){return fakeResponse(200,{code:200,data})}})
  const gateCtx={checks:[],capture:{events:[]},model:gateModel,session:{api:gateBalanceRequest()}}
  await smk.budgetGate(gateCtx)
  assert(gateCtx.checks.some(x=>x.includes('仅放行一次')))
  assert(gateCtx.balanceBefore)
  await assert.rejects(()=>smk.budgetGate({checks:[],capture:{events:[{id:'2.1'}]},model:gateModel,
    session:{api:gateBalanceRequest()}}),/禁止重复提交/)
  await assert.rejects(()=>smk.budgetGate({checks:[],capture:{events:[]},model:null,
    session:{api:gateBalanceRequest()}}),/未确认默认文本模型/)
  await assert.rejects(()=>smk.budgetGate({checks:[],capture:{events:[]},model:gateModel,
    session:{api:gateBalanceRequest({...balanceOk.data,availablePoints:0})}}),/余额不足/)

  // 回复控件与刷新后历史：成功回复没有“重试”不判失败；历史必须按 2.2 回读的本轮会话标题核对。
  const fakeLoc=(count,text='',titleCount=count)=>{
    const loc={filter(){return loc},first(){return loc},count:async()=>count,waitFor:async()=>{},
      innerText:async()=>text,click:async()=>{},getByText:()=>fakeLoc(titleCount)}
    return loc
  }
  const controlPage=(roleCount,textCount)=>({getByRole:()=>fakeLoc(roleCount),getByText:()=>fakeLoc(textCount)})
  assert(await smk.hasVisibleControl(controlPage(0,1),'复制'))
  assert(await smk.hasVisibleControl(controlPage(1,0),'复制'))
  assert(!(await smk.hasVisibleControl(controlPage(0,0),'重试')))
  assert.equal(await smk.waitControl(controlPage(0,0),'重试',0),false)
  const historyTitle='请用一句话说明冒烟测'
  const historyPage=(ctx,{matchedSessionId='1900000000000000010',titleVisible=true}={})=>{
    const body={...pageBody,data:[{...pageBody.data[0],sessionId:matchedSessionId,title:historyTitle}]}
    return {
      url:()=>smk.site,
      reload:async()=>{
        ctx.capture.events.push({id:'2.2',http:200,method:'GET',url:base+'/enterprise/chat/session/page',body:Promise.resolve(body)})
      },
      locator(selector){
        if(selector==='body')return fakeLoc(1,'AI 文本生成页面')
        if(selector==='.el-loading-mask:visible')return fakeLoc(1)
        if(selector.startsWith('.el-message'))return fakeLoc(0,'')
        if(selector==='aside[aria-label*="会话"]')return fakeLoc(1,'',titleVisible?1:0)
        return fakeLoc(0,'')
      },
      getByText:()=>fakeLoc(titleVisible?1:0)
    }
  }
  const historyCtx={capture:{events:[]},checks:[],sessionId:'1900000000000000010'}
  historyCtx.target=historyPage(historyCtx)
  await smk.reloadHistory(historyCtx)
  assert.equal(historyCtx.title,historyTitle)
  assert(historyCtx.checks.some(x=>x.includes('左侧历史会话保留本轮会话标题')))
  const historyMissing={capture:{events:[]},checks:[],sessionId:'1900000000000000010'}
  historyMissing.target=historyPage(historyMissing,{matchedSessionId:'1900000000000000099'})
  await smk.reloadHistory(historyMissing)
  assert(historyMissing.checks.some(x=>x.includes('未从 2.2 回读本轮会话')))
  const historyHidden={capture:{events:[]},checks:[],sessionId:'1900000000000000010'}
  historyHidden.target=historyPage(historyHidden,{titleVisible:false})
  await assert.rejects(()=>smk.reloadHistory(historyHidden),/未保留本轮会话标题/)

  // 会话策略隔离测试：默认拒绝所有 POST；本例只放行两个写入各一次。
  const originalLaunch=chromium.launch
  let intercept=null
  const makeLocator=()=>{const loc={waitFor:async()=>{},fill:async()=>{},click:async()=>{},first:()=>loc};return loc}
  const makePage=()=>({setDefaultTimeout(){},context:()=>({route:(_,handler)=>{intercept=handler}}),goto:async()=>{},
    getByPlaceholder:()=>makeLocator(),getByRole:()=>makeLocator(),waitForURL:async()=>{},url:()=>smk.site+'login'})
  chromium.launch=async()=>({newPage:async()=>makePage(),close:async()=>{}})
  const wireRoute=(method,url)=>({request:()=>({url:()=>url,method:()=>method,headers:()=>({})}),abort:()=>false,continue:()=>true})
  async function policySession(policy){
    const sessions=shared.sessions(synthetic,api.base,()=>{},policy)
    await sessions.get('enterprise')
    return {handler:intercept,close:()=>sessions.close()}
  }
  try{
    assert.equal(smk.sessionPolicy.readPost.length,0,'SMK-09 没有 POST 查询，不得配置任何 readPost 放行')
    const baseline=await policySession(undefined)
    assert.equal(await baseline.handler(wireRoute('GET',api.base+'/enterprise/chat/models')),true)
    assert.equal(await baseline.handler(wireRoute('POST',api.base+'/enterprise/chat/session')),false)
    assert.equal(await baseline.handler(wireRoute('POST',api.base+'/enterprise/chat/completions')),false)
    await baseline.close()
    const scoped=await policySession(smk.sessionPolicy)
    for(const url of ['/enterprise/chat/models','/enterprise/chat/session/page','/enterprise/costCenter/recharge/consumption/page'])
      assert.equal(await scoped.handler(wireRoute('GET',api.base+url)),true,url+' 应放行')
    assert.equal(await scoped.handler(wireRoute('GET',api.base+'/enterprise/chat/session/1900000000000000010/messages')),true)
    // 两个写入各放行一次，第二次一律拒绝（禁止自动重放与重试）。
    assert.equal(await scoped.handler(wireRoute('POST',api.base+'/enterprise/chat/session')),true)
    assert.equal(await scoped.handler(wireRoute('POST',api.base+'/enterprise/chat/session')),false)
    assert.equal(await scoped.handler(wireRoute('POST',api.base+'/enterprise/chat/completions')),true)
    assert.equal(await scoped.handler(wireRoute('POST',api.base+'/enterprise/chat/completions')),false)
    // 其它写入与越权路径一律拒绝，没有全局放开 POST。
    for(const url of ['/enterprise/chat/session/delete','/enterprise/chat/session/1900000000000000010/rename',
      '/enterprise/gen/image/generate','/enterprise/chat/models/delete','/ops/account/page'])
      assert.equal(await scoped.handler(wireRoute('POST',api.base+url)),false,url+' 不应放行')
    assert.equal(await scoped.handler(wireRoute('POST','https://example.invalid/enterprise/chat/session')),false)
    assert.equal(await scoped.handler(wireRoute('GET','https://example.invalid/enterprise/chat/models')),false)
    await scoped.close()
    // 会话内的独立接口请求仍然只读。
    const apiOnly=await policySession(smk.sessionPolicy)
    const fake={dispose:async()=>{},status:()=>200,json:async()=>modelsBody}
    const ent=await shared.sessions(synthetic,api.base,()=>{},smk.sessionPolicy).get('enterprise')
    ent.page.request={async fetch(){return fake}}
    await ent.api.fetch(api.base+'/enterprise/chat/models',{method:'GET'})
    await assert.rejects(()=>ent.api.fetch(api.base+'/enterprise/chat/completions',{method:'POST'}),/read-only/)
    await assert.rejects(()=>ent.api.fetch(api.base+'/enterprise/chat/session',{method:'POST'}),/read-only/)
    await assert.rejects(()=>ent.api.fetch('https://example.invalid/'),/invalid target/)
    await apiOnly.close()
  }finally{chromium.launch=originalLaunch}

  console.log('PASS offline · nodes, business codes, SSE frames, duplicate requests, read-only replay, script binding, authorization, account gate, write-once policy, version drift')
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
