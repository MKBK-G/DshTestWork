'use strict'
// Standalone offline diagnostic for reviewed modules using accounts.sessions.
// Stops before login. Does not import a script from a case or change history.
const os=require('node:os')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const id=process.argv[2]
if(!['SMK-06','SMK-07'].includes(id))throw Error('仅支持已审查的共享会话模块 SMK-06 / SMK-07')
const number=id.slice(-2)
delete process.env['DSH_SMK'+number+'_INPUT']
os.homedir=()=>path.join(os.tmpdir(),'dsh-empty-'+randomUUID())
const shared=require('./playwright/accounts.cjs')
const sessions=shared.sessions
const roles=id==='SMK-07'?['enterprise','operations']:['enterprise']
const accounts=Object.fromEntries(roles.map(role=>[role,{username:'fixture',password:'offline'}]))
const {chromium}=require('playwright')
let intercept
const locator={waitFor:async()=>{},fill:async()=>{},click:async()=>{},first:()=>locator}
const site=require('./playwright/smk05.cjs').site
const page={
  setDefaultTimeout(){},context:()=>({route:(_,handler)=>{intercept=handler}}),
  goto:async()=>{},getByPlaceholder:()=>locator,getByRole:()=>locator,
  waitForURL:async()=>{},url:()=>site+'login'
}
chromium.launch=async()=>({newPage:async()=>page,close:async()=>{}})
global.fetch=async()=>{throw Error('offline')}
const api=require('./playwright/api'+number+'.cjs')
async function main(){
  let reached=false
  shared.sessions=()=>({get:async()=>{reached=true;throw Error('offline stop')},close:async()=>{}})
  const script=require('./playwright/smk'+number+'.cjs')
  const blocked=[]
  for(const mode of ['ui','combined','api']){
    reached=false
    const result=await script.run(null,{mode,accounts})
    console.log(mode,reached?'已到达会话入口':/本机资料|local\.json/.test(result?.evidence)?'本机文件依赖':'会话前阻塞，需检查输入')
    if(!reached)blocked.push(mode)
  }
  // Baseline only. A case-specific policy must have separate authorization tests.
  const denied=[]
  const baseline=sessions(accounts,api.base,()=>{})
  for(const role of roles){
    intercept=null
    await baseline.get(role)
    for(const node of api.nodes.filter(n=>n.id.startsWith('4.')===(role==='operations'))){
      const allowed=await intercept({
        request:()=>({url:()=>api.base+node.path,method:()=>node.method,headers:()=>({})}),
        abort:()=>false,continue:()=>true
      })
      if(allowed!==true)denied.push(node.id+' '+node.method)
    }
  }
  await baseline.close()
  console.log('默认页面会话拦截的节点（不含独立 API 请求）',denied.join(', ')||'无')
  if(blocked.length)process.exitCode=1
}
main().catch(()=>{console.error('隔离检查未完成，请检查模块与夹具是否匹配');process.exitCode=2})
