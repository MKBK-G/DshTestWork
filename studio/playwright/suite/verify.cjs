'use strict'
const assert=require('node:assert/strict'),ui=require('./ui.cjs'),api=require('./api.cjs'),mock=require('./fixtures.cjs')
const {analyze}=require('../runner.cjs'),{chromium}=require('playwright'),{site}=require('../smk05.cjs')
const id=process.argv[2],workflow=analyze(id,'generate'),{refs,rows}=mock.scenario(id)
async function verify(){
 const info=analyze(id,'validate',workflow)
 assert.equal(info.modes.length,3,info.error)
 const changed=structuredClone(workflow)
 changed.ui[0].visible+='x'
 assert.equal(analyze(id,'validate',changed).modes.length,0)
 assert.equal((await ui.run({workflow,approved:false})).status,'阻塞')
 const {sessions}=require('../accounts.cjs')
 const accounts={enterprise:{username:'mock',password:'fixture'},operations:{username:'mock',password:'fixture'}}
 const blocked=[],defaultDenied=[]
 let intercept
 const stub={waitFor:async()=>{},click:async()=>{},fill:async()=>{},first(){return this}}
 chromium.launch=async()=>({close:async()=>{},newPage:async()=>({
  context:()=>({route:async(_,handler)=>{intercept=handler}}),setDefaultTimeout(){},goto:async()=>{},url:()=>site+'login',
  getByPlaceholder:()=>stub,getByRole:()=>stub,waitForURL:async()=>{},request:{fetch:async()=>true}
 })})
 for(const scoped of [false,true]){
  for(const [role,key] of [['biz','enterprise'],['ops','operations'],['portal','']]){
   const pool=sessions(accounts,api.root,()=>{},scoped?ui.rulesFor(workflow):{})
   const session=await pool.get(key)
   for(const n of workflow.api.filter(n=>n.role===role&&n.method==='POST')){
    const url=api.root+n.path
    const allowed=!!key&&scoped&&n.kind==='query'
    const ok=await intercept({request:()=>({url:()=>url,method:()=>'POST',headers:()=>({})}),continue:()=>true,abort:()=>false})
    assert.equal(ok,allowed,n.node)
    assert.equal(await session.api.fetch(url,{method:'POST'}).catch(()=>false),allowed,n.node)
    if(!ok)(scoped?blocked:defaultDenied).push(n.node+' '+n.path)
   }
   await pool.close()
  }
 }
 const startup={}
 if(id==='SMK-10'){
  const originalLaunch=chromium.launch
  chromium.launch=async()=>{
   const b=await originalLaunch(),open=b.newPage
   b.newPage=async()=>{
    const p=await open()
    let url=site+'login'
    p.goto=async target=>{url=target;return {ok:()=>true}}
    p.url=()=>url
    p.waitForURL=async match=>{url=site+'navigation/workbench';assert.ok(match(new URL(url)))}
    p.getByText=()=>stub
    p.locator=()=>({...stub,count:async()=>0})
    stub.filter=()=>stub
    p.request.fetch=async()=>({status:()=>200,json:async()=>({code:200,data:[]}),dispose:async()=>{}})
    return p
   }
   return b
  }
  for(const mode of ['ui','api','combined']){
   const phases=[]
   const r=await ui.run({accounts,workflow,mode,approved:true,progress:m=>phases.push(m)})
   assert.equal(r.status,'阻塞')
   assert.match(r.evidence,/只读前置/)
   assert.equal(phases.at(-1),'企业端 · 登录后菜单已确认')
   assert.ok(r.checks.length)
   startup[mode]='合成会话已进入只读检查，业务执行受限'
  }
 }
 const events=workflow.api.map(mock.event)
 api.verifyTrace(workflow.api,events)
 assert.throws(()=>api.verifyTrace(workflow.api,events.slice(1)))
 for(const [i,n] of workflow.api.entries()){
  const e=events[i]
  assert.throws(()=>api.validate(n,{...e,role:'other'}))
  if(n.kind==='page-only'){assert.throws(()=>api.validate(n,{...e,request:{}}));continue}
  assert.throws(()=>api.validate(n,{...e,http:500}))
  assert.throws(()=>api.validate(n,{...e,body:n.expect.businessDenied?{code:200}:{code:500}}))
  for(const k of n.required){const bad=structuredClone(e);delete bad.request.values[k];assert.throws(()=>api.validate(n,bad))}
 }
 for(const [i,x] of workflow.ui.entries()){
  const actual={actor:x.role,node:x.node,...rows[i]}
  ui.evidence(x,actual,refs)
  assert.throws(()=>ui.evidence(x,{...actual,actor:'wrong'},refs))
  for(const k of Object.keys(rows[i]))assert.throws(()=>ui.evidence(x,{...actual,[k]:null},refs))
 }
 console.log(JSON.stringify({status:'offline-contract-only',startup,defaultPagePolicyDenied:defaultDenied,startupBlockers:['真实账号未知','桌面仅支持只读前置检查',ui.spec[id].risk,...workflow.ui.some(x=>x.role==='employee')?['员工身份待确认']:[]],defaultDenied,blocked,employeePost:workflow.api.filter(n=>n.role==='employee'&&n.method==='POST').map(n=>n.node+' '+n.path),ui:rows.length,api:events.length}))
}
verify().catch(e=>{console.error(e);process.exitCode=1})
