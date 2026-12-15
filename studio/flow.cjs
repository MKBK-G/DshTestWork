const {read,db}=require('./store.cjs')
const doc=require('../src/api-reference.json')
const {inspect,simulate}=require('../src/smk11.mjs')
const {randomUUID,createHash}=require('node:crypto')
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,16)
function plan(c,s){
 const ops=c.apiChain.flatMap(a=>a.operations)
 const api=ops.map(key=>{
  const o=doc.operations.find(o=>o.method+' '+o.path===key)
  const ref=o?.parameters?.find(p=>p.location==='body')?.schema?.$ref?.split('/').pop()
  return {key,uiOnly:c.id==='SMK-11'&&key.includes('/ops/mail-record/'),known:!!o,required:doc.schemas[ref]?.required||[],assertion:!!Object.keys(c.bindings?.api?.[key]?.expect||{}).length}
 })
 const pages=c.prototypePath.steps.map((p,i)=>{
  let b=c.bindings?.ui?.[i]
  return {page:p.title,bound:!!(b?.visible&&!b.html&&b.path===p.path&&b.action===p.action&&(i||b.navigate))}
 })
 const missing=[]
 if(!c.expected?.trim())missing.push('缺少预期结果')
 if(s.settings.environment!=='测试环境')missing.push('当前环境不匹配')
 if(!ops.length&&!pages.length)missing.push('无通用链路，需检查专用执行器')
 if(api.some(x=>!x.known))missing.push('接口文档未匹配')
 if(api.some(x=>!x.uiOnly&&!x.assertion))missing.push('真实接口断言未配齐')
 if(pages.some(x=>!x.bound))missing.push('真实页面定位与断言未配齐')
 if(c.id==='SMK-11')missing.push(...inspect(c,doc).liveBlockers)
 const p={id:c.id,rev:s.rev,version:hash([c.id,c.title,c.precondition,c.steps,c.expected,c.notes,c.apiChain,c.prototypePath,c.bindings,c.workflow,api,s.settings.environment,s.settings.baseUrl,s.settings.prototypeUrl]),api,pages,missing}
 p.execution=require('./execution.cjs').describe(c,s,p)
 return p
}
function log(r){
 db.prepare('insert into logs values(?,?,?)').run(r.time,r.id,JSON.stringify(r))
 return r
}
async function run(id,mode,rev){
 const s=read(),c=s.cases.find(x=>x.id===id)
 if(!c||id!=='SMK-11'||s.rev!==rev)throw Error('用例或版本不匹配，请刷新')
 const p=plan(c,s)
 const base={runId:randomUUID(),time:new Date().toISOString(),id,rev,version:p.version,environment:s.settings.environment}
 if(mode==='scenario')return log({...simulate(c,doc),...base})
 if(mode!=='probe'||s.settings.environment!=='测试环境')throw Error('检查仅允许指定测试环境')
 const r={...base,mode:'真实只读预检',checks:[],status:'阻塞',missing:p.missing}
 let b
 try{
  const {chromium}=require('playwright')
  b=await chromium.launch({channel:'msedge'})
  const page=await b.newPage({serviceWorkers:'block'})
  await page.route('**/*',route=>{
   const q=route.request()
   return new URL(q.url()).origin==='https://tec.vlanddigital.com'&&['GET','HEAD'].includes(q.method())?route.continue():route.abort()
  })
  const res=await page.goto('https://tec.vlanddigital.com/model-hub-admin/business/userManage',{waitUntil:'domcontentloaded',timeout:20000})
  if(res?.status()!==200)throw Error('页面不可用')
  r.checks.push('成员管理入口 HTTP 200')
  await page.getByText('统一登录',{exact:true}).or(page.getByText('添加员工',{exact:true})).first().waitFor({timeout:10000})
  if(new URL(page.url()).pathname.endsWith('/login')){
    await page.getByPlaceholder('请输入手机号').waitFor({timeout:3000})
    await page.getByPlaceholder('请输入登录密码').waitFor({timeout:3000})
    r.checks.push('未登录会话跳转统一登录，手机号和登录密码控件可见')
    r.missing.unshift('执行器的独立浏览器没有企业管理员会话')
  }else r.checks.push('添加员工入口可见，未提交')
 }catch(e){r.error=/EPERM/.test(e.message)?'浏览器启动权限不足':'页面或控件检查未完成'}
 finally{await b?.close()}
 return log(r)
}
function history(id){
 return db.prepare('select time,body from logs where id=? order by rowid desc limit 20').all(id).map(x=>{
  const a=JSON.parse(x.body)
  return {id,phase:a.phase,trialId:a.trialId,readback:a.readback,scriptId:a.scriptId,scope:a.scope,executionMode:a.executionMode,simulated:a.simulated,defectDraft:a.defectDraft,preflightId:a.preflightId,tools:a.tools,environment:a.environment,evidence:a.evidence,category:a.category,reference:a.reference,time:x.time,mode:a.mode||'历史记录',status:a.status||a.result||a.结果||'待分析',error:a.error?'执行异常，需核对证据':'',version:a.version,runId:a.runId,checks:a.checks||[],missing:a.missing||[],rev:a.rev}
 })
}
module.exports={plan,run,history,log}
