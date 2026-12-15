'use strict'
// SMK-06: enterprise workbench load, capability count and card entry verification.
// Read-only. Uses the enterprise session supplied by the workbench settings.
const shared=require('./accounts.cjs')
const api=require('./api06.cjs')
const site='https://tec.vlanddigital.com/model-hub-admin/'
const apiBase='https://tec.vlanddigital.com/model-hub-api/admin-api'
const workbenchPath='navigation/workbench'
const recipe=['workbench','adminWorkbench']
const recipeTitles={workbench:'企业工作台与能力卡片',adminWorkbench:'管理员工作台我的创作'}
class Stop extends Error{}
class Fail extends Error{}
const ensure=(ok,reason)=>{if(!ok)throw new Stop(reason)}
const assert=(ok,reason)=>{if(!ok)throw new Fail(reason)}

function parseOpenedCount(text){
  const source=String(text||'')
  const values=[]
  for(const re of [/已开通[^\d]{0,20}创作能力[^\d]{0,20}(\d+)/g,/(\d+)\s*(?:项|个)?[^\d]{0,10}已开通[^\d]{0,10}创作能力/g]){
    for(const match of source.matchAll(re)){
      const value=Number(match[1])
      if(Number.isInteger(value))values.push(value)
    }
  }
  const unique=[...new Set(values)]
  return unique.length===1?unique[0]:null
}
function hasEmployeeView(text){return /开始创作|已开通[^\d]{0,20}创作能力/.test(String(text||''))}
function hasAdminView(text){return /我的创作/.test(String(text||''))}
function visible(locator){return locator.filter({visible:true})}
function isLogin(url){try{return new URL(url).pathname.endsWith('/model-hub-admin/login')}catch{return false}}
async function bodyText(page){
  try{return await page.locator('body').innerText()}catch{return ''}
}
async function visibleError(page){
  const loc=visible(page.locator('.el-message--error, .el-alert--error, .el-form-item__error, [role="alert"]')).filter({hasText:/失败|错误|异常|不可用|无权限/})
  return await loc.first().innerText().catch(()=> '')
}
async function waitLoading(page){
  await page.locator('.el-loading-mask:visible').first().waitFor({state:'hidden',timeout:15000}).catch(()=>{})
}
async function waitPageText(page){
  await page.getByText(/开始创作|开发中|已开通[^\d]{0,20}创作能力|我的创作/).first().waitFor({state:'visible',timeout:20000})
}
async function assertLoaded(page,label){
  ensure(page.url().startsWith(site)&&!isLogin(page.url()),label+' 跳转到登录或离开测试站')
  await waitLoading(page)
  const text=await bodyText(page)
  assert(text.trim().length>0,label+' 白屏')
  assert(!(await visibleError(page)),label+' 出现错误提示')
  return text
}
function apiWait(page,method,path){
  return page.waitForResponse(response=>{
    try{
      const url=new URL(response.url())
      return response.request().method()===method&&url.origin==='https://tec.vlanddigital.com'&&url.pathname==='/model-hub-api/admin-api'+path
    }catch{return false}
  },{timeout:20000})
}
async function gotoWorkbench(page){
  const stats=apiWait(page,'GET','/enterprise/workbench/statistics')
  const catalog=apiWait(page,'GET','/model-plaza/catalog')
  const response=await page.goto(site+workbenchPath,{waitUntil:'domcontentloaded'})
  ensure(response?.ok(),'企业工作台页面未加载')
  await Promise.all([stats,catalog])
  await waitPageText(page)
}
async function captureOutcome(ctx){
  const settled=await api.settle(ctx.capture.events)
  const counts={}
  for(const event of settled)counts[event.id]=(counts[event.id]||0)+1
  ensure(counts['1.1']>=1&&counts['1.2']>=1,'未观察到工作台统计或能力目录请求')
  for(const event of settled){
    assert(event.http===200&&api.verify(event.id,event.body),'页面接口 '+event.id+' 业务结果不符')
  }
  const names=new Set()
  for(const event of settled){
    if(event.id!=='1.2'||!Array.isArray(event.body?.data))continue
    for(const group of event.body.data)if(typeof group?.capabilityName==='string')names.add(group.capabilityName)
  }
  ctx.catalogNames=[...names]
  ctx.apiCounts=counts
  return counts
}
async function developmentNotice(page){
  const loc=visible(page.locator('.el-message, .el-message-box, .el-dialog, [role="alert"], [role="dialog"]')).filter({hasText:/开发中|暂未开放|功能开发中/})
  return await loc.first().isVisible().catch(()=>false)
}
async function clickEntry(page,index,workbenchUrl){
  const entries=visible(page.getByText('开始创作',{exact:true}))
  const count=await entries.count()
  ensure(count>index,'开始创作入口数量在核对过程中变化')
  const entry=entries.nth(index)
  const before=page.url()
  const beforePages=new Set(page.context().pages())
  await entry.click()
  let target=null
  const end=Date.now()+20000
  while(Date.now()<end){
    const newPages=page.context().pages().filter(item=>!beforePages.has(item))
    if(newPages.length){target=newPages[0];break}
    if(page.url()!==before){target=page;break}
    if(await developmentNotice(page))throw new Fail('已开通入口显示开发中或未开放')
    await page.waitForTimeout(250)
  }
  if(!target)throw new Fail('开始创作入口未进入对应页面')
  try{
    await target.waitForLoadState('domcontentloaded').catch(()=>{})
    await waitLoading(target)
    const text=await bodyText(target)
    assert(target.url().startsWith(site)&&!isLogin(target.url()),'开始创作目标页身份或地址异常')
    assert(text.trim().length>0,'开始创作目标页白屏')
    assert(!(await visibleError(target)),'开始创作目标页显示错误提示')
    assert(!(await developmentNotice(target)),'开始创作目标页显示开发中或未开放')
    const compact=text.replace(/\s+/g,'')
    assert(!(/开发中|暂未开放|功能开发中/.test(compact)&&compact.length<120),'开始创作目标页为开发中占位页')
    assert(await target.locator('button, a, input, textarea').filter({visible:true}).count()>0,'开始创作目标页没有可操作内容')
  }finally{
    if(target!==page)await target.close().catch(()=>{})
    else if(page.url()!==workbenchUrl){
      await gotoWorkbench(page)
      await assertLoaded(page,'企业工作台')
    }
  }
}
async function employeeFlow(ctx){
  const page=ctx.page
  const text=await bodyText(page)
  if(!hasEmployeeView(text))return false
  const opened=parseOpenedCount(text)
  ensure(opened!==null,'无法确认页面展示的已开通创作能力数量')
  const entries=visible(page.getByText('开始创作',{exact:true}))
  const startCount=await entries.count()
  assert(startCount===opened,'已开通创作能力数量与开始创作入口数量不一致')
  ensure(startCount>0,'没有已开通创作能力入口，无法核对进入结果')
  const devCount=await visible(page.getByText('开发中',{exact:true})).count()
  ctx.checks.push('工作台已开通创作能力 '+opened+' 项，开始创作入口 '+startCount+' 个，开发中标注 '+devCount+' 个')
  const workbenchUrl=site+workbenchPath
  for(let index=0;index<startCount;index++){
    ctx.progress('核对开始创作入口 '+(index+1)+'/'+startCount)
    await clickEntry(page,index,workbenchUrl)
    ctx.checks.push('开始创作入口 '+(index+1)+' · 已进入非登录目标页')
  }
  return true
}
async function adminFlow(ctx){
  const text=await bodyText(ctx.page)
  if(!hasAdminView(text)){
    ctx.checks.push('管理员工作台 · 当前账号未展示「我的创作」，条件跳过')
    return
  }
  assert(await ctx.page.locator('button, a').filter({visible:true}).count()>0,'我的创作区域没有可操作入口')
  const names=(ctx.catalogNames||[]).filter(name=>text.includes(name))
  ensure(names.length>0,'我的创作未展示目录中的创作能力入口，需核对实际定位')
  const devCount=await visible(ctx.page.getByText('开发中',{exact:true})).count()
  ctx.checks.push('管理员工作台 · 我的创作匹配能力 '+names.length+' 项，开发中标注 '+devCount+' 个')
}
async function execute(ctx){
  const checks=[],events=[]
  const {mode,progress}=ctx
  let current='初始化'
  try{
    if(mode==='api'){
      current='接口会话准备'
      progress(current)
      const session=await ctx.sessions.get('enterprise')
      checks.push('接口会话 · Playwright 后台登录准备')
      current='接口只读复核'
      for(const id of await api.read(session.page.request,checks,progress))events.push({id,http:200,business:true})
      return {status:'通过',evidence:'接口模式完成 1.1/1.2 只读核对；页面链路未执行。',checks,events,missing:[]}
    }
    current='企业工作台'
    progress(current)
    const session=await ctx.sessions.get('enterprise')
    checks.push('会话 · Playwright 后台企业端登录准备')
    const page=session.page
    const capture=api.capture(page)
    ctx.capture=capture
    try{
      await gotoWorkbench(page)
      const initialText=await assertLoaded(page,'企业工作台')
      const initialCounts=await captureOutcome(ctx)
      checks.push('页面接口 1.1×'+initialCounts['1.1']+'、1.2×'+initialCounts['1.2']+' 已保留并核验')
      if(hasEmployeeView(initialText))await employeeFlow(ctx)
      else if(!hasAdminView(initialText))throw new Stop('未识别企业员工或管理员工作台内容')
      else checks.push('员工工作台 · 当前账号展示管理员视图，条件跳过')
      current='管理员工作台'
      progress(current)
      await adminFlow(ctx)
      const finalCounts=await captureOutcome(ctx)
      checks.push('页面接口累计 1.1×'+finalCounts['1.1']+'、1.2×'+finalCounts['1.2']+'，重复请求未合并')
    }finally{
      capture.stop()
    }
    if(mode==='combined'){
      current='接口只读复核'
      progress(current)
      for(const id of await api.read(session.page.request,checks,progress))events.push({id,http:200,business:true})
    }
    return {status:'通过',evidence:'企业工作台加载与能力入口核对完成。'+(mode==='ui'?'未执行独立接口复核。':'另完成 1.1/1.2 只读接口复核。'),checks,events,missing:[]}
  }catch(e){
    const mismatch=e instanceof Fail||e instanceof api.ApiAssertion
    const hint=mismatch?e.message:'执行条件或页面未就绪：'+(e instanceof Stop?e.message:'后台浏览器、账号或页面定位异常')
    return {status:mismatch?'失败':'阻塞',evidence:current+' · '+hint,checks,events,missing:[current+' · '+hint],category:mismatch?'业务偏差':'执行条件'}
  }finally{
    await ctx.sessions.close().catch(()=>{})
  }
}
async function run(_page,{progress=()=>{},mode='combined',workflow,accounts}={}){
  try{
    ensure(['ui','api','combined'].includes(mode),'执行模式无效')
    ensure(accounts?.enterprise?.username?.trim()&&accounts.enterprise.password,'请先在设置中配置企业端测试账号和密码')
    const names=workflow?workflow.ui.map(item=>item.actions?.[0]?.selector):recipe
    ensure(JSON.stringify(names)===JSON.stringify(recipe),'阶段缺失或顺序错误')
    const ctx={mode,progress,accounts,checks:[]}
    ctx.sessions=shared.sessions(accounts,apiBase,progress)
    return await execute(ctx)
  }catch(e){
    const mismatch=e instanceof Fail
    const hint=mismatch?e.message:'执行条件未就绪：'+(e instanceof Stop?e.message:'后台浏览器、账号或页面初始化失败')
    return {status:mismatch?'失败':'阻塞',evidence:hint,checks:[],missing:[hint],category:mismatch?'业务偏差':'执行条件'}
  }
}
module.exports={site,apiBase,workbenchPath,recipe,recipeTitles,parseOpenedCount,hasEmployeeView,hasAdminView,run}
