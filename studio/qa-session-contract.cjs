'use strict'
// Standalone offline diagnostic for reviewed modules using accounts.sessions.
// Stops before login. Does not import a script from a case or change history.
const os=require('node:os')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const id=process.argv[2]
if(!['SMK-06','SMK-07','SMK-09'].includes(id))throw Error('仅支持已审查的共享会话模块 SMK-06 / SMK-07 / SMK-09')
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
  const blocked=[],startup={}
  const json=process.argv.includes('--json')
  for(const mode of ['ui','combined','api']){
    reached=false
    const result=await script.run(null,{mode,accounts})
    startup[mode]=reached?'已到达会话入口':/本机资料|local\.json/.test(result?.evidence)?'本机文件依赖':'会话前阻塞，需检查输入'
    if(!json)console.log(mode,startup[mode])
    if(!reached)blocked.push(mode)
  }
  // Baseline only. A case-specific policy must have separate authorization tests.
  const denied=[],policyDenied=[]
  for(const policy of [undefined,script.sessionPolicy].filter((v,i)=>i===0||v)){
  const baseline=sessions(accounts,api.base,()=>{},policy)
  for(const role of roles){
    intercept=null
    await baseline.get(role)
    for(const node of api.nodes.filter(n=>n.id.startsWith('4.')===(role==='operations'))){
      const allowed=await intercept({
        request:()=>({url:()=>api.base+node.path,method:()=>node.method,headers:()=>({})}),
        abort:()=>false,continue:()=>true
      })
      if(allowed!==true)(policy?policyDenied:denied).push(node.id+' '+node.method)
    }
  }
  await baseline.close()
  }
  const effectiveDenied=script.sessionPolicy?policyDenied:denied
  if(json)console.log(JSON.stringify({startup,blocked,defaultPagePolicyDenied:denied,effectivePagePolicyDenied:effectiveDenied,
    status:blocked.length?'blocked':effectiveDenied.length?'review':'entry-only',
    action:blocked.length?'修复脚本启动依赖。已提供合成账号，禁止要求用户创建本机文件或据此推断设置缺账号。':'仅检查到会话入口，未验证真实登录或业务。',
    policy:effectiveDenied.length?'逐项检查页面会话与授权策略，补充放行及拒绝测试。禁止全局放开 POST。':'用例策略未拦截样例节点，未验证真实业务'
  }))
  else console.log('默认页面会话拦截的节点（不含独立 API 请求）',denied.join(', ')||'无')
  if(!json)console.log('用例页面策略拦截的节点',effectiveDenied.join(', ')||'无')
  if(blocked.length)process.exitCode=1
}
main().catch(()=>{console.error('隔离检查未完成，请检查模块与夹具是否匹配');process.exitCode=2})
