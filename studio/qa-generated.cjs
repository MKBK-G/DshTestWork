process.env.STUDIO_TEST=':memory:'
const assert=require('node:assert/strict')
const {read,save}=require('./store.cjs'),{plan,history}=require('./flow.cjs')
const {site}=require('./playwright/smk05.cjs')
const {compile}=require('./playwright/generated.cjs')
const runner=require('./playwright/runner.cjs')
const {chromium}=require('playwright')
const launch=chromium.launch.bind(chromium)
let seen=0,requests=0,code=0
chromium.launch=async()=>{
 const b=await launch({channel:'msedge'})
 const newPage=b.newPage.bind(b)
 b.newPage=async opt=>{
   const p=await newPage(opt)
   const ctx=p.context()
   await ctx.route('**/*',r=>{seen++;return r.fulfill({contentType:'text/html;charset=utf-8',body:'<a hidden>登录</a><a href="#" onclick="this.textContent=\'统一登录\'">登录</a>'})})
   ctx.route=async()=>{}
   return p
 }
 return b
}
global.fetch=async url=>{
 requests++;assert.equal(url.pathname,'/model-hub-api/admin-api/login/public-key')
 return {status:200,json:async()=>({code})}
}
;(async()=>{
 const s=read()
 s.settings.baseUrl=site;s.settings.environment='测试环境'
 const c=s.cases.find(v=>v.id==='SMK-01')
 const op='GET /login/public-key'
 c.apiChain=[{label:'取公钥',operations:[op]}]
 c.prototypePath={steps:[{title:'门户',path:'门户首页-prototype.html',action:'点击页头「登录」'}]}
 c.bindings={api:{[op]:{expect:{code:0}}}}
 c.expected='可见「统一登录」'
 c.steps='打开门户首页\n点击「登录」'
 const build=()=>compile(c,s,plan(c,s))
 assert.deepEqual(build().info.modes,['ui','api','combined'])
 const inline={...c,apiChain:[],prototypePath:{steps:[]}}
 assert.deepEqual(compile(inline,s,plan(inline,s)).info.modes,['ui'])
 c.apiChain[0].operations.push(op)
 assert.deepEqual(build().info.modes,['ui'])
 c.apiChain[0].operations.pop()
 save(s)
 for(const mode of ['ui','api','combined','api']){
  const v=read(),x=runner.analyze(c.id)
  if(requests===2)code=1
  assert.throws(()=>runner.begin({id:c.id,mode,version:'stale',rev:v.rev}))
  const job=runner.begin({id:c.id,mode,version:x.version,rev:v.rev})
  const r=await job.finish
  assert.equal(r.status,code?'失败':'通过',r.evidence)
  assert.equal(r.runId,history(c.id)[0].runId)
  console.log('PASS '+mode+' '+r.status)
 }
 const edited=read(),item=edited.cases.find(v=>v.id===c.id)
 const draft=runner.analyze(c.id,'generate')
 draft.api[0].expect={code:1}
 draft.ui[0].visible='text="统一登录"'
 item.automationScripts=draft
 save(edited)
 const selected=runner.analyze(c.id)
 assert.deepEqual(selected.modes,['ui','api','combined'])
 const args={id:c.id,mode:'combined',version:selected.version,rev:edited.rev}
 assert.throws(()=>runner.begin(args))
 const editResult=await runner.begin({...args,scriptId:selected.scriptId}).finish
 assert.equal(editResult.status,'通过',editResult.evidence)
 console.log('PASS editor binding uses modified code=1 and checks script version')
 assert.ok(editResult.checks.some(x=>x.includes('自动排除隐藏')))
 const trial=await runner.begin({...args,rev:read().rev,action:'trial',scriptId:selected.scriptId,draft}).finish
 assert.equal(trial.status,'通过')
 const again={...args,rev:read().rev,action:'start',trialId:trial.runId,scriptId:selected.scriptId}
 const replay=await runner.begin(again).finish
 assert.equal(replay.trialId,trial.runId)
 assert.equal(replay.status,'通过')
 assert.equal(runner.analyze(c.id).acceptance.accepted,false)
 assert.throws(()=>runner.begin({...again,rev:read().rev}))
 assert.equal(seen,5)
 assert.equal(requests,6)
 assert.equal(history(c.id).length>=4,true)
 console.log('PASS generated UI/API, version, duplicates, record and assertion failure')
})().catch(e=>{console.error(e);process.exitCode=1})