'use strict'
// Offline positive/negative checks for SMK-06. No browser, network, store write, or real account.
const assert=require('node:assert/strict')
const api=require('./api06.cjs')
const smk=require('./smk06.cjs')
const scripts=require('./scripts.cjs')
const generated=require('./generated.cjs')
const runner=require('./runner.cjs')
const auth=require('./authorization.cjs')
const {read}=require('../store.cjs')
const {plan}=require('../flow.cjs')

async function main(){
  assert.deepEqual(api.nodes.map(x=>x.id),['1.1','1.2'])
  assert.equal(api.match('GET',api.base+'/enterprise/workbench/statistics?x=1'),'1.1')
  assert.equal(api.match('GET',api.base+'/model-plaza/catalog'),'1.2')
  assert.equal(api.match('GET','https://example.invalid/model-plaza/catalog'),null)

  const stats={code:200,data:{assignedPointsQuota:100,assignedPointsQuotaUnlimited:false,consumedPoints:0,availablePoints:100,monthlyTokenUsage:0,monthlyTextTokenUsage:0,monthlyImageGenerationCount:0,monthlyVideoGenerationCount:0}}
  assert(api.verify('1.1',stats))
  assert(api.verify('1.1',{code:200,data:{consumedPoints:0,availablePoints:null}}))
  assert(!api.verify('1.1',{code:500,data:stats.data}))
  assert(!api.verify('1.1',{code:200,data:null}))
  assert(!api.verify('1.1',{code:200,data:{}}))
  assert(!api.verify('1.1',{code:200,data:{consumedPoints:'0'}}))
  assert(!api.verify('1.1',{code:200,data:{consumedPoints:-1}}))
  assert(!api.verify('1.1',{code:200,data:{monthlyTokenUsage:1.5}}))
  assert(!api.verify('1.1',{code:200,data:{assignedPointsQuotaUnlimited:'yes'}}))

  const catalog={code:200,data:[{capability:'TEXT',capabilityName:'文本生成',modelCount:1,models:[{modelName:'模型 A',capability:'TEXT',status:'LISTED',authorized:true,modelType:'NORMAL'}]}]}
  assert(api.verify('1.2',catalog))
  assert(!api.verify('1.2',{code:500,data:catalog.data}))
  assert(!api.verify('1.2',{code:200,data:{}}))
  assert(!api.verify('1.2',{code:200,data:[{...catalog.data[0],modelCount:2}]}))
  assert(!api.verify('1.2',{code:200,data:[{...catalog.data[0],capability:'OTHER'}]}))
  assert(!api.verify('1.2',{code:200,data:[{...catalog.data[0],models:[{...catalog.data[0].models[0],capability:'IMAGE'}]}]}))
  assert(!api.verify('1.2',{code:200,data:[{...catalog.data[0],models:[{...catalog.data[0].models[0],status:'OTHER'}]}]}))
  assert(!api.verify('1.2',{code:200,data:[{...catalog.data[0],models:[{...catalog.data[0].models[0],authorized:'true'}]}]}))
  assert(!api.verify('1.2',{code:200,data:[{...catalog.data[0],models:[{...catalog.data[0].models[0],modelType:'OTHER'}]}]}))

  const fakeResponse=(status,body)=>({status:()=>status,json:async()=>body,dispose:async()=>{}})
  const okRequest={async fetch(url){
    if(url.endsWith('/enterprise/workbench/statistics'))return fakeResponse(200,stats)
    if(url.endsWith('/model-plaza/catalog'))return fakeResponse(200,catalog)
    throw Error('unexpected read')
  }}
  const checks=[]
  assert.deepEqual(await api.read(okRequest,checks),['1.1','1.2'])
  assert.equal(checks.length,2)
  await assert.rejects(()=>api.read({async fetch(){return fakeResponse(200,{code:500,data:{}})}},[]),api.ApiAssertion)
  await assert.rejects(()=>api.read({async fetch(){return fakeResponse(401,{code:401})}},[]),error=>!(error instanceof api.ApiAssertion))

  // Repeated page requests must stay in the captured list.
  const handlers=[]
  const page={on:(event,fn)=>{if(event==='response')handlers.push(fn)},off:()=>{}}
  const capture=api.capture(page)
  const response=(url,method,body)=>({url:()=>url,status:()=>200,request:()=>({method:()=>method}),json:()=>Promise.resolve(body)})
  handlers[0](response(api.base+'/model-plaza/catalog','GET',catalog))
  handlers[0](response(api.base+'/model-plaza/catalog','GET',catalog))
  handlers[0](response(api.base+'/enterprise/workbench/statistics','GET',stats))
  assert.equal(capture.events.length,3)
  assert.deepEqual(capture.events.map(x=>x.id),['1.2','1.2','1.1'])
  const settled=await api.settle(capture.events)
  assert.deepEqual(settled.map(x=>[x.id,x.code]),[['1.2',200],['1.2',200],['1.1',200]])
  assert(settled.every(x=>api.verify(x.id,x.body)))
  capture.stop()

  assert.equal(smk.parseOpenedCount('已开通创作能力 3'),3)
  assert.equal(smk.parseOpenedCount('已开通创作能力：4'),4)
  assert.equal(smk.parseOpenedCount('已开通创作能力\n5'),5)
  assert.equal(smk.parseOpenedCount('2 项已开通创作能力'),2)
  assert.equal(smk.parseOpenedCount('已开通创作能力'),null)
  assert.equal(smk.parseOpenedCount('已开通创作能力 3，已开通创作能力 4'),null)
  assert(smk.hasEmployeeView('开始创作'))
  assert(smk.hasEmployeeView('已开通创作能力 2'))
  assert(!smk.hasEmployeeView('我的创作'))
  assert(smk.hasAdminView('我的创作'))
  assert(!smk.hasAdminView('开始创作'))

  const s=read(),c=s.cases.find(x=>x.id==='SMK-06')
  assert(c,'SMK-06 missing')
  s.settings.baseUrl=require('./smk05.cjs').site
  const p=plan(c,s)
  assert.equal(p.version,'4b8a466d17246fd0')
  const draft=scripts.generate(c,p)
  assert.equal(draft.ui.length,2)
  assert.equal(draft.api.length,2)
  assert(draft.ui.every(x=>x.role==='enterprise'&&x.actions.length===1&&x.actions[0].type==='stage'))
  assert(draft.ui.every(x=>x.visible.trim().length>0))
  assert(draft.ui[0].source.includes('parseOpenedCount'))
  assert(draft.api[0].source.includes('const nodes'))
  assert.deepEqual(draft.api.map(x=>x.node),['1.1','1.2'])
  assert(draft.api.every(x=>x.expect&&x.expect.code===200))
  assert.deepEqual(draft.api.map(x=>x.transport),['APIRequestContext','APIRequestContext'])
  assert.equal(scripts.check(c,p,draft),true)
  assert.throws(()=>scripts.check(c,{...p,version:'0000000000000000'},draft))
  const info=generated.compile({...c,automationScripts:draft},s,p).info
  assert.equal(info.error,undefined)
  assert.deepEqual(info.modes,['ui','api','combined'])
  assert.deepEqual(info.accountRoles,{ui:['enterprise'],api:['enterprise'],combined:['enterprise']})
  assert.equal(info.scriptId,scripts.digest(draft))
  const native=generated.compile({...c,automationScripts:undefined},s,p).info
  assert.equal(native.error,undefined)
  assert.deepEqual(native.modes,['ui','api','combined'])
  assert.deepEqual(native.accountRoles,{ui:['enterprise'],api:['enterprise'],combined:['enterprise']})
  assert(runner.allowed('SMK-06','combined'))
  for(const mode of ['ui','api','combined'])assert.deepEqual(auth.risks(c,mode),[])

  const missing=await smk.run(null,{mode:'combined',accounts:{}})
  assert.equal(missing.status,'阻塞')
  assert(missing.evidence.includes('企业端测试账号'))
  assert.equal(missing.checks.length,0)
  const partial=await smk.run(null,{mode:'api',accounts:{enterprise:{username:'synthetic-enterprise'}}})
  assert.equal(partial.status,'阻塞')
  assert(partial.evidence.includes('企业端测试账号'))

  console.log('PASS offline · nodes, business codes, duplicate requests, page count parsing, account gate, version drift')
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
