'use strict'
// Offline positive/negative checks for SMK-07. No browser, network, store write, or real account.
const assert=require('node:assert/strict')
const api=require('./api07.cjs')
const smk=require('./smk07.cjs')
const scripts=require('./scripts.cjs')
const generated=require('./generated.cjs')
const runner=require('./runner.cjs')
const auth=require('./authorization.cjs')
const {chromium}=require('playwright')
const shared=require('./accounts.cjs')
const {read}=require('../store.cjs')
const {plan}=require('../flow.cjs')

async function main(){
  const catalog={code:200,data:[{capability:'IMAGE',capabilityName:'图片生成',modelCount:1,models:[{id:123,modelName:'模型 A',capability:'IMAGE',status:'LISTED',authorized:true,modelType:'NORMAL'}]}]}
  const generate={code:200,data:{status:'SUCCEEDED',imageRecordId:'r1',recordNo:'AIGC-IMAGE-1',pointsCost:10,preDeductCost:12,adjustCost:-2,generatedCount:1}}
  assert(api.verify('2.1',{code:200,total:null,data:[]}))
  assert(!api.verify('2.1',{code:200,total:'bad',data:[]}))
  const emptyPage={code:200,data:[],total:0}
  const usage={code:200,data:{pointsConsumption:0,totalCallCount:0}}

  assert.deepEqual(api.nodes.map(x=>x.id),['1.1','1.2','2.1','3.1','3.2','3.3','4.1','4.2','4.3'])
  assert.deepEqual(api.readNodes,['1.1','2.1','3.1','3.2','3.3','4.1','4.2','4.3'])
  assert.equal(api.match('POST',api.base+'/enterprise/gen/image/generate?x=1'),'1.2')
  assert.equal(api.match('GET','https://example.invalid/enterprise/workbench/statistics'),null)
  assert(api.verify('1.1',catalog))
  assert(api.verify('1.2',generate))
  assert(api.generationSuccess(generate))
  assert(!api.generationSuccess({...generate,data:{...generate.data,status:'FAILED'}}))
  assert(!api.verify('1.2',{code:500,data:generate.data}))
  for(const id of ['2.1','3.1','3.2','4.1']){
    assert(api.verify(id,emptyPage))
    assert(!api.verify(id,{code:200,data:{}}))
    assert(!api.verify(id,{code:200,data:[],total:-1}))
    assert(!api.verify(id,{code:500,data:[]}))
  }
  assert(api.verify('3.3',usage))
  assert(!api.verify('3.3',{code:200,data:{}}))
  assert(!api.verify('3.3',{code:200,data:[]}))
  assert(api.verify('4.2',{code:200,data:[{income:10,cost:4,netGrossProfit:6}],total:1}))
  assert(!api.verify('4.2',{code:200,data:[{income:10,cost:4,netGrossProfit:7}]}))
  assert(api.verify('4.3',{code:200,data:{connected:false}}))
  assert(api.verify('4.3',{code:200,data:{connected:true,reconStatus:'BALANCED'}}))
  assert(!api.verify('4.3',{code:200,data:{connected:true,reconStatus:'BAD'}}))
  assert(!api.verify('4.3',{code:200,data:{}}))

  assert.deepEqual(api.parseUrls('["https://a/x.png","https://a/y.png"]'),['https://a/x.png','https://a/y.png'])
  assert.deepEqual(api.parseUrls(['u']),['u'])
  assert.deepEqual(api.parseUrls('https://a/x.png'),['https://a/x.png'])
  assert.deepEqual(api.imageUrls({fileUrl:'["https://a/x.png"]',originalUrl:'["https://b/y.png"]'}),['https://a/x.png'])
  assert.deepEqual(api.imageUrls({fileUrl:'',originalUrl:'["https://b/y.png"]'}),['https://b/y.png'])
  assert.deepEqual(api.imageUrls({fileUrl:'[]',originalUrl:'[]'}),[])
  assert.equal(api.dayRange(new Date(2026,11,16,10,20,0)).beginTime,'2026-12-16 00:00:00')
  assert.equal(api.hourRange(new Date(2026,11,16,10,20,0)).rangeEnd,'2026-12-16T10:59')
  assert.equal(api.billMonth(new Date(2026,11,16)),'2026-12')

  const fakeResponse=(status,body)=>({status:()=>status,json:async()=>body,dispose:async()=>{}})
  const balanceRequest=(data,code=200,status=200)=>({fetch:async()=>fakeResponse(status,{code,data})})
  const limited={consumedPoints:10,frozenPoints:0,availablePoints:90,monthlyTokenUsageChangePercent:null}
  const unlimited={...limited,availablePoints:null,assignedPointsQuota:null,assignedPointsQuotaUnlimited:true}
  for(const before of [limited,unlimited]){
    assert.deepEqual(await smk.fetchBalance(balanceRequest(before)),before)
    const after={...before,consumedPoints:13,availablePoints:before===limited?87:null}
    assert.deepEqual(await smk.waitBalanceSettled(balanceRequest(after),before,3),after)
  }
  for(const key of ['consumedPoints','availablePoints','frozenPoints']){
    await assert.rejects(smk.fetchBalance(balanceRequest({...limited,[key]:undefined})),new RegExp(key))
  }
  await assert.rejects(smk.fetchBalance(balanceRequest({...unlimited,assignedPointsQuotaUnlimited:false})),/availablePoints/)
  await assert.rejects(smk.fetchBalance(balanceRequest(null,401)),/业务码 401/)
  await assert.rejects(smk.fetchBalance(balanceRequest(null,500,502)),/HTTP 502/)
  await assert.rejects(smk.waitBalanceSettled(balanceRequest({...limited,consumedPoints:13,availablePoints:87,frozenPoints:1}),limited,3,2),/冻结余额/)
  const pageBodies={
    '/model-plaza/catalog':catalog,
    '/enterprise/record/image/page':emptyPage,
    '/enterprise/model-call-record/page':emptyPage,
    '/enterprise/costCenter/recharge/consumption/page':emptyPage,
    '/enterprise/usage-analysis/statistics':usage,
    '/ops/model-call-record/page':emptyPage,
    '/ops/cost-reconciliation/model-gross-profit-details':emptyPage,
    '/ops/vendor-reconciliation/overview':{code:200,data:{connected:false}}
  }
  const fakeRequest={async fetch(url){
    const path=new URL(url).pathname.replace('/model-hub-api/admin-api','')
    if(!Object.hasOwn(pageBodies,path))throw Error('unexpected '+path)
    return fakeResponse(200,pageBodies[path])
  }}
  const checks=[]
  const readBodies=await api.readAll(()=>fakeRequest,checks,()=>{}, {range:api.dayRange(),hour:api.hourRange(),month:'2026-12'})
  assert.deepEqual(Object.keys(readBodies),['1.1','2.1','3.1','3.2','3.3','4.1','4.2','4.3'])
  assert(checks.some(x=>x.includes('4.3')&&x.includes('条件跳过')))
  for(const [status,code] of [[200,401],[200,'403'],[403,200]]){
    assert.throws(()=>api.checkResponse('1.1',status,{code}),api.SessionError)
  }
  assert.throws(()=>api.checkResponse('1.1',200,{code:200,data:{}}),/模型目录 data/)
  assert.throws(()=>api.checkResponse('1.1',200,{code:200,data:[{}]}),/模型分组/)
  const badRequest={async fetch(){return fakeResponse(500,{code:500})}}
  await assert.rejects(()=>api.readAll(()=>badRequest,[],()=>{}, {range:api.dayRange(),hour:api.hourRange(),month:'2026-12'}),api.ApiAssertion)

  const handlers=[]
  const page={on:(event,fn)=>{if(event==='response')handlers.push(fn)},off:()=>{}}
  const capture=api.capture(page)
  const response=(url,method,body)=>({url:()=>url,status:()=>200,request:()=>({method:()=>method}),json:()=>Promise.resolve(body)})
  handlers[0](response(api.base+'/enterprise/record/image/page','POST',emptyPage))
  handlers[0](response(api.base+'/enterprise/record/image/page','POST',emptyPage))
  handlers[0](response(api.base+'/ops/cost-reconciliation/model-gross-profit-details','POST',emptyPage))
  assert.equal(capture.events.length,3)
  assert.deepEqual(capture.events.map(x=>x.id),['2.1','2.1','4.2'])
  const settled=await api.settle(capture.events)
  assert(settled.every(x=>x.code===200&&api.verify(x.id,x.body)))
  capture.stop()

  assert.equal(smk.parsePoints('预估积分 12.50'),12.5)
  assert.equal(smk.parsePoints('1,200 积分'),1200)
  assert.equal(smk.parsePoints('--'),null)
  const validConfig={
    modelId:123,prompt:'synthetic prompt',size:'1024x1024',n:1,
    routes:{imageRecords:'/a',enterpriseCallRecords:'/b',costCenter:'/c',usageAnalysis:'/d',opsCallRecords:'/e',opsGrossProfit:'/f'},
    selectors:{modelOption:'#model',prompt:'#prompt',sizeOption:'#size',count:'#count',estimate:'#estimate',generate:'#generate'}
  }
  assert.equal(smk.validateConfig(validConfig),validConfig)
  assert.throws(()=>smk.validateConfig({...validConfig,modelId:0}))
  assert.throws(()=>smk.validateConfig({...validConfig,prompt:''}))
  assert.throws(()=>smk.validateConfig({...validConfig,selectors:{...validConfig.selectors,generate:''}}))
  assert.throws(()=>smk.validateConfig({...validConfig,routes:{...validConfig.routes,imageRecords:''}}))

  const generatedAt=new Date(2026,11,16,10,20,0)
  const record={recordNo:'AIGC-IMAGE-1',requestId:'req1',modelName:'模型 A',generatedCount:1,pointsCost:10,generatedAt}
  const call={callId:'AIGC-IMAGE-1',modelName:'其他',callStatus:'SUCCESS',imageCount:99,pointsConsumption:99,callTime:'2026-12-16 10:00:00'}
  assert.equal(smk.matchCallId([call],record),call)
  const fallback={callId:'task-9',modelName:'模型 A',callStatus:'SUCCESS',imageCount:1,pointsConsumption:10,callTime:'2026-12-16 10:25:00'}
  assert.equal(smk.matchCallId([fallback],{...record,recordNo:'none',requestId:'none'}),fallback)
  assert.equal(smk.matchCallId([fallback,{...fallback,callId:'task-10'}],{...record,recordNo:'none',requestId:'none'}),null)

  const s=read(),c=s.cases.find(x=>x.id==='SMK-07')
  assert(c,'SMK-07 missing')
  s.settings.baseUrl=smk.site
  const p=plan(c,s)
  assert.equal(p.version,'74e5cadb1f834d96')
  const draft=scripts.generate(c,p)
  assert.equal(draft.ui.length,8)
  assert.equal(draft.api.length,9)
  assert(draft.ui.every(x=>['enterprise','operations'].includes(x.role)))
  assert(draft.ui.every(x=>x.actions.length===1&&x.actions[0].type==='stage'))
  assert(draft.ui[0].source.includes('stageImage'))
  assert(draft.api[0].source.includes('const nodes'))
  assert.deepEqual(draft.api.map(x=>x.node),['1.1','1.2','2.1','3.1','3.2','3.3','4.1','4.2','4.3'])
  assert(draft.api.every(x=>x.expect&&x.expect.code===200))
  assert.equal(draft.api[1].transport,'not-replayed')
  assert.equal(scripts.check(c,p,draft),true)
  assert.throws(()=>scripts.check(c,{...p,version:'0000000000000000'},draft))
  const info=generated.compile({...c,automationScripts:draft},s,p).info
  assert.equal(info.error,undefined)
  assert.deepEqual(info.modes,['ui','api','combined'])
  assert.deepEqual(info.accountRoles,{ui:['enterprise','operations'],api:['enterprise','operations'],combined:['enterprise','operations']})
  assert.equal(info.scriptId,scripts.digest(draft))
  const native=generated.compile({...c,automationScripts:undefined},s,p).info
  assert.equal(native.error,undefined)
  assert.deepEqual(native.modes,['ui','api','combined'])
  assert.deepEqual(native.accountRoles,{ui:['enterprise','operations'],api:['enterprise','operations'],combined:['enterprise','operations']})
  assert(runner.allowed('SMK-07','combined'))
  assert.deepEqual(auth.risks(c,'api'),['企业端与运营端测试账号只读查询'])
  assert(auth.risks(c,'combined').includes('提交一张 AI 图片生成任务并消耗测试积分'))
  assert.throws(()=>auth.authorize({id:'SMK-07',mode:'combined',version:p.version,scriptId:scripts.digest(draft)},c),/未获授权/)

  const missing=await smk.run(null,{mode:'combined',accounts:{}})
  assert.equal(missing.status,'阻塞')
  assert(missing.evidence.includes('企业端测试账号'))
  const partial=await smk.run(null,{mode:'api',accounts:{enterprise:{username:'synthetic',password:'x'}}})
  assert.equal(partial.status,'阻塞')
  assert(partial.evidence.includes('运营端测试账号'))

  const originalSessions=shared.sessions
  const synthetic={enterprise:{username:'fixture',password:'offline'},operations:{username:'fixture',password:'offline'}}
  try{
    for(const mode of ['ui','combined','api']){
      let reached=false,seenPolicy
      shared.sessions=(accountsArg,root,progress,policy)=>{seenPolicy=policy;return {get:async()=>{reached=true;throw Error('offline stop')},close:async()=>{}}}
      const result=await smk.run(null,{mode,accounts:synthetic})
      assert.equal(reached,true,'mode '+mode+' did not reach session entry')
      assert.equal(seenPolicy,smk.sessionPolicy)
      assert.equal(result.status,'阻塞')
    }
  }finally{shared.sessions=originalSessions}

  const originalLaunch=chromium.launch
  let intercept=null
  const makeLocator=()=>{const loc={waitFor:async()=>{},fill:async()=>{},click:async()=>{},first:()=>loc};return loc}
  const makePage=()=>({setDefaultTimeout(){},context:()=>({route:(_,handler)=>{intercept=handler}}),goto:async()=>{},
    getByPlaceholder:()=>makeLocator(),getByRole:()=>makeLocator(),waitForURL:async()=>{},url:()=>smk.site+'login'})
  chromium.launch=async()=>({newPage:async()=>makePage(),close:async()=>{}})
  const route=(method,url)=>({request:()=>({url:()=>url,method:()=>method,headers:()=>({})}),abort:()=>false,continue:()=>true})
  async function policySession(policy,role){
    const sessions=shared.sessions(synthetic,api.base,()=>{},policy)
    await sessions.get(role)
    return {handler:intercept,close:()=>sessions.close()}
  }
  try{
    const testGroup=shared.sessions(synthetic,api.base,()=>{},smk.sessionPolicy)
    const ent=await testGroup.get('enterprise')
    const syntheticRoute=route('GET',api.base+'/enterprise/workbench/statistics')
    await intercept({...syntheticRoute,request:()=>({...syntheticRoute.request(),headers:()=>({authorization:'fixture-only'})})})
    const ops=await testGroup.get('operations')
    let requests=0
    ent.page.request={async fetch(url,options){
      requests++
      assert.equal(options.headers.authorization,'fixture-only')
      assert.equal(options.maxRedirects,0)
      return fakeResponse(200,catalog)
    }}
    ops.page.request={async fetch(url,options){
      assert.equal(options.headers.authorization,undefined)
      return fakeResponse(200,emptyPage)
    }}
    await api.fetchJson(ent.api,api.nodes[0],{})
    await ops.api.fetch(api.base+'/ops/model-call-record/page',{method:'POST'})
    await assert.rejects(ent.api.fetch('https://example.invalid/'),/invalid target/)
    await assert.rejects(ent.api.fetch(api.base+'/enterprise/gen/image/generate',{method:'POST'}),/read-only/)
    assert.equal(requests,1)
    await testGroup.close()
    const baseline=await policySession(undefined,'enterprise')
    assert.equal(await baseline.handler(route('POST',api.base+'/enterprise/record/image/page')),false)
    assert.equal(await baseline.handler(route('POST',api.base+'/enterprise/gen/image/generate')),false)
    await baseline.close()
    const enterprise=await policySession(smk.sessionPolicy,'enterprise')
    assert.equal(await enterprise.handler(route('GET',api.base+'/enterprise/workbench/statistics')),true)
    assert.equal(await enterprise.handler(route('POST',api.base+'/enterprise/record/image/page')),true)
    assert.equal(await enterprise.handler(route('POST',api.base+'/enterprise/usage-analysis/statistics')),true)
    assert.equal(await enterprise.handler(route('POST',api.base+'/enterprise/gen/image/generate')),true)
    assert.equal(await enterprise.handler(route('POST',api.base+'/enterprise/gen/image/generate')),false)
    assert.equal(await enterprise.handler(route('POST',api.base+'/enterprise/record/image/delete')),false)
    assert.equal(await enterprise.handler(route('POST','https://example.invalid/enterprise/record/image/page')),false)
    for(const suffix of ['dept/list','employee/page?x=1','usage-analysis/model-top10','usage-analysis/trend'])
      assert.equal(await enterprise.handler(route('POST',api.base+'/enterprise/'+suffix)),true)
    for(const suffix of ['dept/list/delete','employee/edit','usage-analysis/trend/write','employee/reset-password'])
      assert.equal(await enterprise.handler(route('POST',api.base+'/enterprise/'+suffix)),false)
    const latest=api.base+'/enterprise/record/image/latest'
    assert.equal(await enterprise.handler(route('POST',latest)),true,'recent image history was blocked')
    assert.equal(await enterprise.handler(route('POST',latest+'?t=1')),true)
    assert.equal(await enterprise.handler(route('POST',latest+'/delete')),false)
    await enterprise.close()
    const operations=await policySession(smk.sessionPolicy,'operations')
    assert.equal(await operations.handler(route('POST',api.base+'/ops/model-call-record/page')),true)
    assert.equal(await operations.handler(route('POST',api.base+'/ops/cost-reconciliation/model-gross-profit-details')),true)
    assert.equal(await operations.handler(route('POST',api.base+'/ops/vendor-reconciliation/overview')),true)
    assert.equal(await operations.handler(route('POST',api.base+'/ops/account/add')),false)
    assert.equal(await operations.handler(route('POST',latest)),false)
    await operations.close()
  }finally{chromium.launch=originalLaunch}

  console.log('PASS offline · nodes, business codes, duplicate requests, page helpers, config gate, cross-check helpers, policy allow/deny, version drift')
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
