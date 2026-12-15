'use strict'
// SMK-07: AI image generation main path and billing/usage cross-checks.
// Read-only nodes can be replayed independently. Generation is a write and is
// triggered once through the authorized page flow; it is never auto-retried.
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const shared=require('./accounts.cjs')
const api=require('./api07.cjs')
const site='https://tec.vlanddigital.com/model-hub-admin/'
const apiBase='https://tec.vlanddigital.com/model-hub-api/admin-api'
const imageRoute='enterprise-aigc/imageAI'
const recipe=['image','imageRecords','enterpriseCallRecords','costCenter','usageAnalysis','opsCallRecords','opsGrossProfit','opsReconciliation']
const recipeTitles={
  image:'AI 图片生成',
  imageRecords:'图片生成记录',
  enterpriseCallRecords:'企业调用记录',
  costCenter:'费用中心',
  usageAnalysis:'用量分析',
  opsCallRecords:'运营调用流水',
  opsGrossProfit:'运营毛利分析',
  opsReconciliation:'运营对账管理'
}
class Stop extends Error{}
class Fail extends Error{}
const ensure=(ok,reason)=>{if(!ok)throw new Stop(reason)}
const assert=(ok,reason)=>{if(!ok)throw new Fail(reason)}

function localInput(){return process.env.DSH_SMK07_INPUT||path.join(os.homedir(),'Documents','DSH','SMK07.local.json')}
const sessionPolicy={
  readPost:[
    /^\/enterprise\/record\/image\/latest(?:\?|$)/,
    /^\/enterprise\/record\/image\/page(?:\?|$)/,
    /^\/enterprise\/(?:dept\/list|employee\/page)(?:\?|$)/,
    /^\/enterprise\/usage-analysis\/(?:statistics|trend|cloud-vendor-ratio|dept-points-usage|model-top10|employee-points-usage)(?:\?|$)/,
    /^\/ops\/model-call-record\/page(?:\?|$)/,
    /^\/ops\/cost-reconciliation\/model-gross-profit-details(?:\?|$)/,
    /^\/ops\/vendor-reconciliation\/overview(?:\?|$)/
  ],
  writeOnce:[ /^\/enterprise\/gen\/image\/generate(?:\?|$)/ ]
}
function defaultConfig(){
  return {
    modelId:null,
    prompt:'SMK-07 合成测试提示词：白色背景中央一个蓝色圆形',
    size:'1024x1024',
    n:1,
    routes:{image:'/model-hub-admin/enterprise-aigc/imageAI'},
    selectors:{},
    ops:{cloudVendor:'TENCENT_CLOUD',platform:1,billMonth:''}
  }
}
function validateConfig(d){
  ensure(d&&typeof d==='object'&&!Array.isArray(d),'本机资料格式不符')
  ensure(Number.isInteger(d.modelId)&&d.modelId>0,'缺少有效的图片模型 ID')
  ensure(typeof d.prompt==='string'&&d.prompt.trim()&&d.prompt.length<=8192,'缺少提示词或提示词超过 8192 字符')
  ensure(typeof d.size==='string'&&d.size.trim(),'缺少图片尺寸')
  ensure(Number.isInteger(d.n)&&d.n>=1&&d.n<=10,'生成张数须为 1-10')
  const s=d.selectors
  ensure(s&&typeof s==='object'&&!Array.isArray(s),'缺少页面定位配置')
  for(const key of ['modelOption','prompt','sizeOption','count','estimate','generate'])ensure(typeof s[key]==='string'&&s[key].trim(),'缺少页面定位 '+key)
  for(const key of ['modelTrigger','sizeTrigger'])if(s[key]!==undefined&&typeof s[key]!=='string')ensure(false,'页面定位格式错误 '+key)
  const r=d.routes
  ensure(r&&typeof r==='object'&&!Array.isArray(r),'缺少页面路由配置')
  for(const key of ['imageRecords','enterpriseCallRecords','costCenter','usageAnalysis','opsCallRecords','opsGrossProfit'])ensure(typeof r[key]==='string'&&r[key].trim(),'缺少页面路由 '+key)
  for(const key of ['image','opsReconciliation'])if(r[key]!==undefined&&typeof r[key]!=='string')ensure(false,'页面路由格式错误 '+key)
  return d
}
function mergeConfig(base,override){
  ensure(override&&typeof override==='object'&&!Array.isArray(override),'本机资料可选覆盖格式不符')
  const merged={...base,...override,routes:{...base.routes,...(override.routes||{})},selectors:{...base.selectors,...(override.selectors||{})},ops:{...base.ops,...(override.ops||{})}}
  if(merged.modelId!==null)ensure(Number.isInteger(merged.modelId)&&merged.modelId>0,'模型 ID 无效')
  ensure(typeof merged.prompt==='string'&&merged.prompt.trim()&&merged.prompt.length<=8192,'提示词无效')
  ensure(typeof merged.size==='string'&&merged.size.trim(),'图片尺寸无效')
  ensure(Number.isInteger(merged.n)&&merged.n>=1&&merged.n<=10,'生成张数无效')
  for(const [key,value] of Object.entries(merged.routes))if(value!==undefined&&typeof value!=='string')ensure(false,'页面路由格式错误 '+key)
  for(const [key,value] of Object.entries(merged.selectors))if(value!==undefined&&typeof value!=='string')ensure(false,'页面定位格式错误 '+key)
  return merged
}
function loadConfig(){
  const base=defaultConfig()
  const file=localInput()
  if(!fs.existsSync(file))return base
  try{return mergeConfig(base,JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')))}
  catch(e){if(e instanceof Stop)throw e;throw new Stop('本机资料可选覆盖解析失败')}
}
function routeUrl(route){
  ensure(typeof route==='string'&&route.trim(),'页面路由为空')
  const value=route.trim()
  let url
  try{url=value.startsWith('http')?new URL(value):new URL(value,site)}catch{throw new Stop('页面路由格式不符')}
  ensure(url.origin==='https://tec.vlanddigital.com','页面路由不在已核实的测试站')
  return url.href
}
function visible(locator){return locator.filter({visible:true})}
function parsePoints(value){
  const text=String(value??'').replace(/,/g,'')
  const match=text.match(/-?\d+(?:\.\d+)?/)
  if(!match)return null
  const number=Number(match[0])
  return Number.isFinite(number)?number:null
}
function isLogin(url){try{return new URL(url).pathname.endsWith('/model-hub-admin/login')}catch{return false}}
async function bodyText(page){try{return await page.locator('body').innerText()}catch{return ''}}
// Report only known labels and numeric status. Never log raw URLs or toast text.
function observeLoad(page,session){
  const documented=new Set(Object.values(require('../../src/api-reference.json').operations)
    .filter(item=>/^\/(enterprise|ops)\/[a-zA-Z/-]+$/.test(item.path)).map(item=>item.path))
  const issues=[]
  const record=(req,reason)=>{
    if(!['xhr','fetch'].includes(req.resourceType())||!req.url().startsWith(apiBase+'/')||issues.length>=4)return
    const path=new URL(req.url()).pathname.slice(new URL(apiBase).pathname.length)
    const known=documented.has(path)||api.nodes.some(n=>n.path===path)||['/enterprise/record/image/latest','/enterprise/workbench/statistics'].includes(path)
    const denied=session?.wasDenied?.(req)
    issues.push(req.method()+' '+(known?path:'其他接口')+' '+(denied?'工作台策略拦截 ':'' )+reason)
  }
  const failed=req=>record(req,req.failure()?.errorText?.match(/net::ERR_[A-Z_]+/)?.[0]||'网络请求失败')
  const response=res=>{if(res.status()>=400)record(res.request(),'HTTP '+res.status())}
  page.on('requestfailed',failed)
  page.on('response',response)
  return {issues,stop(){page.off('requestfailed',failed);page.off('response',response)}}
}
function errorCategory(raw){
  const status=raw.match(/(?:HTTP|接口|状态码)\s*([45]\d{2})(?!\d)/i)
  if(status)return '接口状态 '+status[1]
  return ['登录失效','登录过期','无权限','余额不足','积分不足','网络异常','系统异常','服务异常','请求异常','数据异常','加载异常','请求超时','请求失败','加载失败','接口异常','不可用','失败','错误','异常'].find(x=>raw.includes(x))||'页面错误'
}
// DOMContentLoaded precedes SPA mount. Wait for the actual control on the
// generation page; a sidebar or a missing loading mask is not sufficient.
const errorSelector='.el-message--error, .el-alert--error, .el-form-item__error, .el-notification.error, .el-notification:has(.el-notification__icon.el-icon-error)'
const alertSelector='[role="alert"]:not(.el-alert--info):not(.el-alert--success):not(.el-message--success):not(.el-message--info)'
async function callNotices(page){
  const entries=await visible(page.locator(errorSelector+', '+alertSelector)).evaluateAll((nodes,explicit)=>nodes.map(el=>{
    const raw=el.innerText.trim()
    const error=el.matches(explicit)
    const row=!!el.closest('td,[role="cell"],[role="gridcell"]')
    const option=!!el.closest('[role="option"],.el-select-dropdown__item')
    const kind=el.matches('.el-message')?'消息弹窗':el.matches('.el-notification')?'通知':
      el.matches('.el-form-item__error')?'表单错误':row?'表格':option?'筛选项':el.matches('.el-alert')?'提示栏':'页面提示'
    return {raw,error,kind,row,option}
  }),errorSelector)
  return entries.filter(({raw,error,row,option})=>{
    if(error)return true
    if(!/失败|错误|异常|不可用|无权限|超时|登录失效|积分不足/.test(raw))return false
    if((row||option)&&/^(异常|失败|错误)$/.test(raw))return false
    return !/^(?:异常调用|异常记录|异常流水|异常状态|异常类型|异常次数|异常筛选|正常\s*[\/、]\s*异常)$/.test(raw)&&
      !/^(?:如有|如遇|若有|若遇)异常[，, ]*请(?:联系|咨询)[^。异常]*。?$/.test(raw)
  })
}
async function pageReady(page,label,control=null,timeout=20000,issues=[],callId=''){
  const end=Date.now()+timeout
  const errors=visible(page.locator('.el-message--error, .el-alert--error, .el-form-item__error, .el-notification.error'))
  const alerts=visible(page.locator('[role="alert"]:not(.el-alert--info):not(.el-alert--success):not(.el-message--success):not(.el-message--info)')).filter({hasText:/失败|错误|异常|不可用|无权限|超时|登录失效|积分不足/})
  const masks=page.locator('.el-loading-mask:visible')
  let text='',loading=false
  do{
    ensure(page.url().startsWith(site)&&!isLogin(page.url()),label+' 跳转到登录或离开测试站')
    const calls=label===recipeTitles.enterpriseCallRecords
    const notices=calls?await callNotices(page):[]
    const messages=calls?notices.map(({raw,kind,error})=>kind+(error?'（错误组件）':'')+' · '+errorCategory(raw)):
      (await errors.or(alerts).allInnerTexts()).map(errorCategory)
    if(messages.length||issues.some(x=>!x.includes('其他接口')||x.includes('工作台策略拦截'))){
      const detail=[...new Set(messages),...issues].join(' · ')
      const reason=label+' 错误提示 · '+detail
      if(issues.some(x=>/net::|网络请求失败|HTTP (401|403|5..)/.test(x))||/登录失效|登录过期|无权限|网络异常|超时|积分不足|余额不足|接口状态 (401|403|5..)/.test(detail))throw new Stop(reason)
      if(calls&&notices.length&&notices.every(x=>errorCategory(x.raw)==='异常'))throw new Stop(reason+' · 提示来源待核实')
      throw new Fail(reason)
    }
    loading=await masks.count()>0
    text=await page.locator('body').innerText({timeout:1000}).catch(()=>null)
    if(!loading&&text?.trim()&&(!control||await control.count()===1)){
      if(!callId||await page.locator('td:visible,[role="cell"]:visible,[role="gridcell"]:visible').filter({hasText:callId}).count())return text
    }
    if(Date.now()>=end)break
    await page.waitForTimeout(Math.min(150,Math.max(1,end-Date.now())))
  }while(true)
  ensure(!loading,label+' 加载超时，遮罩未消失')
  ensure(text!==null,label+' 页面内容读取失败')
  assert(text.trim(),label+' 持续白屏，等待 '+timeout/1000+' 秒后仍无内容')
  if(callId)throw new Stop(label+' 接口已返回流水，表格未显示对应单号')
  throw new Stop(label+' 生成按钮未就绪或匹配多个，未提交生成')
}
async function setCount(locator,value){
  try{await locator.fill(String(value));await locator.press('Tab').catch(()=>{});return}catch{}
  try{await locator.selectOption(String(value));return}catch{}
  throw new Stop('张数控件需支持输入或选择')
}
async function waitTextChange(locator,before,timeout=10000){
  const end=Date.now()+timeout
  while(Date.now()<end){
    const text=await locator.innerText().catch(()=> '')
    if(text!==before)return text
    await locator.page().waitForTimeout(250)
  }
  return await locator.innerText().catch(()=> '')
}
function findModel(catalog,modelId){
  if(!catalog?.data||!Array.isArray(catalog.data))return null
  for(const group of catalog.data){
    if(!Array.isArray(group?.models))continue
    for(const model of group.models){
      if(String(model?.id)===String(modelId))return model
    }
  }
  return null
}
function pad(value){return String(value).padStart(2,'0')}
function dateText(date){return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())}
function dateTimeText(date){return dateText(date)+' '+pad(date.getHours())+':'+pad(date.getMinutes())+':'+pad(date.getSeconds())}
function dayRange(date=new Date()){return {beginTime:dateText(date)+' 00:00:00',endTime:dateText(date)+' 23:59:59',day:dateText(date)}}
function hourRange(date=new Date()){
  const start=new Date(date);start.setMinutes(0,0,0)
  const end=new Date(start);end.setMinutes(59,59,999)
  const text=value=>dateText(value)+'T'+pad(value.getHours())+':'+pad(value.getMinutes())
  return {beginTime:dateText(start)+' 00:00:00',endTime:dateText(end)+' 23:59:59',rangeStart:text(start),rangeEnd:text(end)}
}
function billMonth(date=new Date()){return date.getFullYear()+'-'+pad(date.getMonth()+1)}
async function fetchJsonNode(request,id,{method='GET',query,data}={}){
  const item=api.nodes.find(x=>x.id===id)
  const url=new URL(api.base+item.path)
  if(query)for(const [key,value] of Object.entries(query))if(value!==undefined&&value!==null&&value!=='')url.searchParams.set(key,String(value))
  let response
  try{
    response=await request.fetch(url.href,{method,maxRedirects:0,timeout:20000,headers:{'content-type':'application/json'},...(data===undefined?{}:{data})})
    const status=response.status()
    let body=null
    try{body=await response.json()}catch{}
    api.checkResponse(id,status,body)
    return body
  }finally{
    try{await response?.dispose?.()}catch{}
  }
}
// SMK-07 needs settlement evidence, independent of dashboard usage trends.
async function fetchBalance(request){
  let response
  try{
    response=await request.fetch(apiBase+'/enterprise/workbench/statistics',{method:'GET',maxRedirects:0,timeout:12000,headers:{'content-type':'application/json'}})
    const status=response.status()
    let body=null
    try{body=await response.json()}catch{}
    const code=/^[0-9]{1,6}$/.test(String(body?.code))?String(body.code):'缺失或格式异常'
    const prefix='企业余额统计 · HTTP '+status+' · 业务码 '+code+' · '
    ensure(![401,403].includes(status)&&!['401','403'].includes(code),prefix+'请核对企业端登录状态及权限')
    ensure(status===200&&body?.code===200,prefix+'请求未成功')
    const data=body.data
    ensure(data&&typeof data==='object'&&!Array.isArray(data),prefix+'data 应为对象')
    for(const key of ['consumedPoints','frozenPoints']){
      ensure(Number.isFinite(data[key])&&data[key]>=0,prefix+key+' 缺失或不是非负数')
    }
    const flag=data.assignedPointsQuotaUnlimited
    ensure(flag===undefined||typeof flag==='boolean',prefix+'assignedPointsQuotaUnlimited 应为布尔值')
    const unlimited=data.availablePoints===null&&(flag===true||(flag===undefined&&data.assignedPointsQuota===null))
    ensure(unlimited||Number.isFinite(data.availablePoints),prefix+'availablePoints 缺失、格式异常或无法确认不限额')
    return data
  }catch(e){
    if(e instanceof Stop)throw e
    throw new Stop('企业余额统计 · '+(e?.name==='TimeoutError'?'请求超时':'请求未完成'))
  }finally{try{await response?.dispose?.()}catch{}}
}
async function waitBalanceSettled(request,before,pointsCost,timeout=30000){
  const end=Date.now()+timeout
  let after=null
  while(Date.now()<end){
    after=await fetchBalance(request)
    const consumed=Math.abs(after.consumedPoints-before.consumedPoints-pointsCost)<=1e-6
    const available=before.availablePoints===null?after.availablePoints===null:
      after.availablePoints!==null&&Math.abs(before.availablePoints-after.availablePoints-pointsCost)<=1e-6
    const frozen=Math.abs(after.frozenPoints-before.frozenPoints)<=1e-6
    if(consumed&&available&&frozen)return after
    await new Promise(resolve=>setTimeout(resolve,1000))
  }
  throw new Fail('生成后余额未按实扣积分结算或冻结余额未恢复')
}
function apiWait(page,id){
  const item=api.nodes.find(x=>x.id===id)
  return page.waitForResponse(response=>{
    try{
      return api.match(response.request().method(),response.url())===id&&(item?true:false)
    }catch{return false}
  },{timeout:30000})
}
async function clickMenu(page,candidate){
  for(const label of Array.isArray(candidate)?candidate:[candidate]){
    const item=await firstVisible(page.getByRole('menuitem',{name:label,exact:true}))
    if(item){await item.click();return true}
    const text=await firstVisible(page.getByText(label,{exact:true}))
    if(text){await text.click();return true}
  }
  return false
}
async function navigateMenus(page,sequences,label){
  for(const sequence of sequences||[]){
    const steps=Array.isArray(sequence)?sequence:[sequence]
    let reached=true
    for(const step of steps){
      if(!(await clickMenu(page,step))){reached=false;break}
    }
    if(reached)return
  }
  throw new Stop(label+' 页面入口未找到')
}
async function visitApiPage(ctx,role,target,id,label,patterns=[],optional=false){
  const session=role==='operations'?ctx.operations:ctx.enterprise
  const page=session.page
  const route=typeof target==='string'?target:target?.route
  const menus=typeof target==='object'?target?.menus||target?.menusByRole?.[role]||[]:[]
  if(id==='3.1'){
    // Let transient notifications from login or the previous screen expire before navigation.
    const toast=page.locator('.el-message--error:visible,.el-notification.error:visible')
    if(await toast.count()){
      await toast.first().waitFor({state:'hidden',timeout:5500}).catch(()=>{})
      ensure(!await toast.count(),'进入企业调用记录前已有错误弹窗，未归因于 3.1')
      ctx.previousToast=true
    }
  }
  const capture=api.capture(page)
  const load=observeLoad(page,session)
  try{
    const pending=apiWait(page,id).catch(()=>null)
    if(route){
      const navigation=await page.goto(routeUrl(route),{waitUntil:'domcontentloaded'})
      ensure(navigation?.ok(),label+' 页面未加载')
    }else{
      try{await navigateMenus(page,menus,label)}
      catch(e){
        if(optional){ctx.checks.push(label+' · 页面入口未找到，按适用条件未覆盖');return}
        throw e
      }
    }
    const response=await pending
    ensure(response,label+' 未观察到对应接口请求 '+load.issues.join(' · '))
    const events=await api.settle(capture.events)
    const matched=events.filter(event=>event.id===id)
    ensure(matched.length>0,label+' 未捕获到对应页面响应')
    for(const event of matched)api.checkResponse(id,event.http,event.body)
    const first=id==='3.1'?matched.at(-1).body.data[0]?.callId:null
    const callId=/^CALL[0-9]{1,30}$/.test(first)?first:''
    const summary=(ctx.previousToast&&id==='3.1'?'前页错误弹窗已消失 · ':'')+label+' '+id+' · HTTP 200 · 业务码 200 · '+matched.length+' 次'
    ctx.checks.push(summary)
    if(id==='3.1'&&ctx.lookupRecord)ctx.callReport=describeCall(matched.at(-1).body.data,ctx.lookupRecord)
    let text
    try{text=await pageReady(page,label,null,20000,load.issues,callId)}
    catch(e){
      if(e instanceof Fail||e instanceof Stop)e.message=summary+' · '+e.message
      throw e
    }
    if(callId)ctx.checks.push('调用记录 · 表格已显示接口首笔流水')
    const found=patterns.filter(value=>value&&text.includes(value))
    if(found.length)ctx.checks.push(label+' · 页面已展示本轮标识')
    else if(patterns.length)ctx.checks.push(label+' · 页面未直接展示本轮标识，需核对筛选')
  }finally{load.stop();capture.stop()}
}
function captureOutcome(ctx,events){
  const matched=events.filter(event=>['1.1','1.2','2.1','3.1','3.2','3.3','4.1','4.2','4.3'].includes(event.id))
  for(const event of matched)assert(event.http===200&&api.verify(event.id,event.body),'页面接口 '+event.id+' 断言不符')
  if(matched.length)ctx.checks.push('页面接口响应 '+matched.length+' 条已保留并核验')
}

function firstAuthorizedImageModel(catalog){
  const choices=catalog.data.filter(group=>group.capability==='IMAGE').flatMap(group=>group.models)
    .filter(model=>model.status==='LISTED'&&model.authorized===true&&model.id!=null)
  const preferred=choices.filter(model=>modelMatches(model,'hy-image-v3'))
  ensure(preferred.length<=1,'目标模型名称不唯一，未提交生成')
  return preferred[0]||choices[0]
}
function formItem(page,pattern){
  return visible(page.locator('.el-form-item')).filter({has:page.locator('label').filter({hasText:pattern})})
}
async function firstVisible(locator){
  const target=visible(locator)
  try{if(await target.count()>0)return target.first()}catch{}
  return null
}
async function labelled(page,label,selector){
  const title=page.getByText(label,{exact:true}).filter({visible:true})
  if(await title.count()!==1)return null
  let scope=title
  for(let depth=0;depth<4;depth++){
    scope=scope.locator('..')
    const target=visible(scope.locator(selector))
    const count=await target.count()
    if(count)return count===1?target:null
  }
  return null
}
async function dropdown(page,label,override){
  if(override)return visible(page.locator(override))
  const el=await labelled(page,label,'.el-select')||await labelled(page,label,'[role=combobox],select')
  if(el)return el
  const named=visible(page.getByRole('combobox',{name:label,exact:true}))
  if(await named.count()===1)return named
  if(label==='选择模型'){
    const priced=visible(page.locator('.el-select')).filter({hasText:/预估\s*[\d.]+\s*积分\s*\/\s*张/})
    if(await priced.count()===1)return priced
    return firstVisible(formItem(page,/模型/).locator('.el-select'))
  }
  return null
}
const compact=t=>String(t||'').replace(/\s+/g,'').replace(/（/g,'(').replace(/）/g,')')
const modelLabel=t=>compact(t).replace(/\(?预估[\d.]+积分\/张\)?$/,'')
async function selectedText(el){
  return el.evaluate(e=>e.tagName==='SELECT'?e.selectedOptions[0]?.textContent:e.innerText?.trim()||e.value||e.querySelector('input')?.value||'')
}
async function choose(page,el,match,label,custom,inspect){
  ensure(el&&await el.count()===1,label+'控件未找到或不唯一，未提交生成')
  const native=await el.evaluate(e=>e.tagName==='SELECT')
  if(!native)await el.click({timeout:3500})
  const options=native?el.locator('option'):visible(page.locator(custom||'[role=option],.el-select-dropdown__item'))
  await options.first().waitFor({state:native?'attached':'visible',timeout:4000}).catch(()=>{})
  const rows=await options.evaluateAll(items=>items.map((e,i)=>({i,text:e.innerText||e.textContent,disabled:e.disabled||e.matches('.is-disabled,[aria-disabled=true]')})))
  const enabled=rows.filter(r=>!r.disabled)
  if(inspect)inspect(enabled)
  const matches=enabled.filter(r=>match(r.text))
  if(matches.length!==1){
    if(!native)await page.keyboard.press('Escape')
    throw new Stop(label+'选项匹配 '+matches.length+' 项，可选 '+enabled.length+' 项，未提交生成')
  }
  if(native)await el.selectOption({index:matches[0].i})
  else await options.nth(matches[0].i).click({timeout:3500})
  for(let i=0;i<20;i++){
    if(match(await selectedText(el)))return
    await page.waitForTimeout(100)
  }
  throw new Stop(label+'选中后回读不一致，未提交生成')
}
function modelMatches(model,text){
  return [model.modelName,model.modelCode].some(x=>x&&compact(x)===modelLabel(text))
}
async function selectModel(page,d,model,inspect){
  const s=d.selectors||{}
  let el
  for(let i=0;i<15&&!el;i++){
    el=await dropdown(page,'选择模型',s.modelTrigger)
    if(!el)await page.waitForTimeout(150)
  }
  ensure(el,'模型选择控件未找到，未提交生成')
  await choose(page,el,t=>modelMatches(model,t),'模型',s.modelOption,inspect)
}
async function fillPrompt(page,d){
  const s=d.selectors||{}
  if(s.prompt){await page.locator(s.prompt).first().fill(d.prompt);return true}
  const item=formItem(page,/提示词|描述|prompt/i)
  let input=await firstVisible(item.locator('textarea, input:not([type=hidden])'))
  if(!input)input=await firstVisible(page.getByPlaceholder(/提示词|描述|prompt/i))
  if(!input)input=await firstVisible(page.locator('textarea, [contenteditable="true"]'))
  ensure(input,'提示词输入框未找到，未提交生成')
  await input.fill(d.prompt)
  return true
}
async function chooseSize(page,d){
  const s=d.selectors||{}
  const size=await dropdown(page,'尺寸',s.sizeTrigger)
  const square=d.size==='1024x1024'
  const ratio=square?await dropdown(page,'比例'):null
  const pixel=t=>compact(t).replace('×','x')===d.size
  const oneK=t=>/^1K(?:\(较快\))?$/i.test(compact(t))
  const equal=t=>/^1[:：]1(?:正方形)?$/.test(compact(t))
  if(size){
    const match=t=>pixel(t)||(ratio&&oneK(t))
    if(!match(await selectedText(size)))await choose(page,size,match,'尺寸',s.sizeOption)
    if(oneK(await selectedText(size))&&!equal(await selectedText(ratio)))await choose(page,ratio,equal,'比例')
    return true
  }
  if(s.sizeOption){await page.locator(s.sizeOption).click();return true}
  const option=visible(formItem(page,/尺寸/).getByText(d.size,{exact:true}))
  if(await option.count()!==1)return false
  await option.click()
  return true
}
async function readEstimate(page,n,expected){
  for(let i=0;i<40;i++){
    const text=await bodyText(page)
    const match=text.match(/预估(?:消耗|积分)\s*[:：]?\s*([\d,.]+)\s*积分?/)
    const value=match?parsePoints(match[1]):null
    const formula=text.match(/([\d,.]+)\s*积分\s*\/\s*张\s*[xX×*]\s*(\d+)\s*张/)
    if(value!==null&&(!formula||(Number(formula[2])===n&&Math.abs(parsePoints(formula[1])*n-value)<1e-6))&&
      (expected==null||Math.abs(value-expected)<1e-6))return value
    await page.waitForTimeout(125)
  }
  throw new Stop('预估消耗未就绪或与单价、张数不一致，未提交生成')
}
async function prepareImage(page,d,model,catalog,checks){
  const models=catalog.data.flatMap(g=>g.models||[]).filter(m=>m.capability==='IMAGE'&&m.status==='LISTED'&&m.authorized===true&&m.id!=null)
  const prices=new Map()
  await selectModel(page,d,model,rows=>{
    for(const row of rows){
      const matches=models.filter(m=>modelMatches(m,row.text))
      const price=compact(row.text).match(/预估([\d.]+)积分\/张/)
      if(matches.length===1&&price)prices.set(matches[0],Number(price[1]))
    }
  })
  ensure(await chooseSize(page,d),'尺寸选择控件未找到，未提交生成')
  const count=await countControl(page,d)
  ensure(count,'张数控件未找到，未提交生成')
  const fixed=!(await count.isEditable())
  if(fixed)ensure(d.n===1&&Number(await count.inputValue())===1,'张数锁定且与目标不一致，未提交生成')
  else await setCount(count,1)
  const first=await readEstimate(page,1,prices.get(model))
  if(fixed){
    const alt=[...prices.keys()].find(m=>m!==model&&prices.get(m)!==first)
    ensure(alt&&!d.selectors?.modelOption,'张数锁定，缺少可验证联动的其他授权模型，未提交生成')
    await selectModel(page,d,alt)
    const second=await readEstimate(page,1,prices.get(alt))
    await selectModel(page,d,model)
    ensure(await chooseSize(page,d),'切回模型后尺寸未恢复')
    checks.push('固定 1 张 · 切换模型核对预估消耗 '+first+' → '+second)
  }else{
    await setCount(count,2)
    const second=await readEstimate(page,2,first*2)
    assert(second>first,'预估积分未随张数联动')
    await setCount(count,d.n)
    checks.push('张数联动 · 预估消耗 '+first+' → '+second)
  }
  await fillPrompt(page,d)
  ensure(Number(await count.inputValue())===d.n,'生成张数回读不一致，未提交生成')
  return readEstimate(page,d.n,first*d.n)
}
async function countControl(page,d){
  const s=d.selectors||{}
  if(s.count)return page.locator(s.count).first()
  const labelledCount=await labelled(page,'生成张数','input:not([type=hidden])')
  if(labelledCount)return labelledCount
  const item=formItem(page,/张数|数量/)
  if(await item.count()){
    const input=await firstVisible(item.locator('input[type=number], input:not([type=hidden])'))
    if(input)return input
  }
  const numbers=visible(page.locator('input[type=number]'))
  if(await numbers.count()===1)return numbers.first()
  return null
}
async function submitImage(page,generate,d,checkpoint){
  const target=url=>url.href.split('?')[0]===apiBase+'/enterprise/gen/image/generate'
  let stop,submitted=false
  const blocked=new Promise(resolve=>{stop=resolve})
  const guard=async route=>{
    const req=route.request()
    if(req.method()!=='POST')return route.fallback()
    let body
    try{body=req.postDataJSON()}catch{}
    if(submitted||!body||String(body.modelId)!==String(d.modelId)||body.prompt!==d.prompt||
      Number(body.n)!==1||d.n!==1||body.size!==d.size){
      stop(null)
      return route.abort()
    }
    try{checkpoint?.('sending',d)}catch{stop(null);return route.abort()}
    submitted=true
    return route.fallback()
  }
  await page.route(target,guard)
  let listener,timer
  try{
    const response=new Promise(resolve=>{
      listener=r=>{
        if(!submitted||api.match(r.request().method(),r.url())!=='1.2')return
        page.off('response',listener)
        try{checkpoint?.('headers',{status:r.status()})}catch{resolve(false);return}
        // Capture identifiers before click completion, route cleanup or other assertions.
        r.json().then(body=>{
          if(r.status()===200&&body?.code===200&&body.data)checkpoint?.('received',body.data)
          resolve(r)
        }).catch(()=>resolve(false))
      }
      page.on('response',listener)
      timer=setTimeout(()=>resolve(false),600000)
    })
    await generate.click()
    const result=await Promise.race([response,blocked])
    ensure(result!==null,'生图请求参数与本轮单张配置不符或重复提交，已拦截')
    ensure(result,'未收到生图响应，请先核对记录，禁止重复提交')
    return result
  }finally{
    clearTimeout(timer)
    page.off('response',listener)
    await page.unroute(target,guard)
  }
}
function generateButton(page,d){
  if(d.selectors?.generate)return visible(page.locator(d.selectors.generate))
  return visible(page.getByRole('button',{name:/^\s*(?:开始|立即|确认)?生成(?:图片|图像)?(?:\s*[（(].*?[）)])?\s*$/}))
}
// Only repeat a read of the same result. Never retry generation.
async function downloadImage(page,raw){
  let target=new URL(raw,site)
  for(let hop=0;hop<=3;hop++){
    if(target.protocol!=='https:'||target.username||target.password||target.port||
       !target.hostname.includes('.')||/^[\d.]+$|\.(local|localhost|internal)$/i.test(target.hostname))return '地址不符合 HTTPS 策略'
    const response=await page.request.get(target.href,{maxRedirects:0,timeout:12000})
    try{
      const code=response.status(),headers=response.headers()
      if([301,302,303,307,308].includes(code)&&headers.location){
        const next=new URL(headers.location,target)
        if(next.origin!==target.origin&&!/\.(myqcloud\.com|aliyuncs\.com|volces\.com|vlanddigital\.com)$/i.test(next.hostname))return 'HTTP '+code+' 跨域跳转未获准'
        target=next
        continue
      }
      if(code!==200)return 'HTTP '+code
      const type=(headers['content-type']||'').split(';')[0].trim().toLowerCase()
      const mime=/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(type)?type:'未知类型'
      const bytes=await response.body()
      if(!bytes.length)return 'HTTP 200 空文件'
      if(bytes.length>32*1024*1024)return '图片超过 32 MB 校验上限'
      const ok=await page.evaluate(async encoded=>{
        const blob=new Blob([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))])
        const bitmap=await createImageBitmap(blob).catch(()=>null)
        if(!bitmap)return false
        const valid=bitmap.width>0&&bitmap.height>0
        bitmap.close()
        return valid
      },bytes.toString('base64'))
      return ok?'':'HTTP 200 '+mime+'，图片解码失败'
    }finally{await response.dispose().catch(()=>{})}
  }
  return '图片跳转次数过多'
}
async function verifyImages(page,data){
  const fields=['fileUrl','originalUrl']
  const groups=fields.map(key=>[key,api.parseUrls(data[key])])
  const reasons=[],seen=new Set()
  for(const [key,urls] of groups){
    if(!urls.length||seen.has(JSON.stringify(urls)))continue
    seen.add(JSON.stringify(urls))
    if(urls.length!==1){reasons.push(key+' 地址数量与单张任务不符');continue}
    let reason
    for(let attempt=0;attempt<2;attempt++){
      try{reason=await downloadImage(page,urls[0])}
      catch(e){reason=/timeout/i.test(e.message)?'下载超时':'读取或解码异常'}
      if(!reason)return urls
      if(!/^(HTTP (404|429|5\d\d|200 空文件)|下载超时)/.test(reason))break
      if(!attempt)await new Promise(resolve=>setTimeout(resolve,1200))
    }
    reasons.push(key+' '+reason)
  }
  throw new Stop('原图校验未通过 · '+(reasons.join(' / ')||'缺少原图地址')+'。请只读核对上次生图，勿重复提交')
}
async function stageImage(ctx){
  const page=ctx.enterprise.page
  const d=ctx.config
  const catalog=await fetchJsonNode(ctx.enterprise.api,'1.1',{method:'GET'})
  ensure(d.n===1,'本轮仅授权单张生图')
  const model=d.modelId?findModel(catalog,d.modelId):firstAuthorizedImageModel(catalog)
  ensure(model,'目录中没有已上架且已授权的图片模型')
  ensure(model.capability==='IMAGE'&&model.status==='LISTED'&&model.authorized===true,'指定模型未上架、未授权或不是图片模型')
  d.modelId=model.id
  const before=await fetchBalance(ctx.enterprise.api)
  const route=routeUrl(d.routes.image||imageRoute)
  const capture=api.capture(page)
  ctx.capture=capture
  const load=observeLoad(page,ctx.enterprise)
  try{
    const navigation=await page.goto(route,{waitUntil:'domcontentloaded'})
    ensure(navigation?.ok(),'AI 图片生成页面未加载')
    const generate=generateButton(page,d)
    await pageReady(page,'生成页',generate,20000,load.issues)
    const finalEstimate=await prepareImage(page,d,model,catalog,ctx.checks)
    if(typeof before.availablePoints==='number'&&finalEstimate>before.availablePoints)throw new Stop('企业可用积分低于本轮预估积分，未提交生成')
    ctx.checks.push('生成前可用余额不低于预估积分')
    ctx.checks.push('提交前核对模型 ID '+d.modelId+' · '+d.size+' · 1 张 · 预估 '+finalEstimate+' 积分')
    ctx.progress('等待生图响应，最长 10 分钟')
    const response=await submitImage(page,generate,d,ctx.checkpoint)
    const payload=response.request().postDataJSON()
    ensure(payload,'生图请求体无法读取')
    ensure(String(payload.modelId)===String(d.modelId),'生图请求模型与配置不一致')
    ensure(payload.prompt===d.prompt,'生图请求提示词与配置不一致')
    ensure(Number(payload.n)===d.n,'生图请求张数与配置不一致')
    if(payload.size!==undefined)assert(payload.size===d.size,'生图请求尺寸与配置不一致')
    let body=null
    try{body=await response.json()}catch{}
    ensure(response.status()===200&&body?.code===200,'生成接口未返回业务成功')
    assert(api.generationSuccess(body),'生图任务未进入成功终态')
    const data=body.data
    if(data.modelId!==undefined)assert(String(data.modelId)===String(d.modelId),'生图结果模型与配置不一致')
    ensure(typeof data.pointsCost==='number'&&typeof data.preDeductCost==='number'&&typeof data.adjustCost==='number','生图结果缺少结算字段')
    assert(Math.abs(data.pointsCost-(data.preDeductCost+data.adjustCost))<=1e-6,'预扣与调整之和不等于实扣积分')
    assert(data.generatedCount>=1,'成功任务未生成图片')
    ctx.checks.push('生图成功，实扣 '+data.pointsCost+' 积分，正在核对原图')
    const urls=await verifyImages(page,data)
    const after=await waitBalanceSettled(ctx.enterprise.api,before,data.pointsCost)
    ctx.balance={before,after}
    ctx.generation={
      imageRecordId:data.imageRecordId,
      recordNo:data.recordNo,
      requestId:data.requestId,
      taskId:data.taskId,
      userId:data.userId,
      companyId:data.companyId,
      modelId:data.modelId??d.modelId,
      modelName:data.modelName||model.modelName,
      requestedCount:data.requestedCount,
      generatedCount:data.generatedCount,
      pointsCost:data.pointsCost,
      preDeductCost:data.preDeductCost,
      adjustCost:data.adjustCost,
      settlementMethod:data.settlementMethod,
      urls:urls.length,
      generatedAt:new Date(),
      status:data.status
    }
    assert(Number(ctx.generation.requestedCount)===d.n,'生成记录请求张数与配置不一致')
    ctx.checks.push('生图成功，图片资源 '+urls.length+' 个可加载下载')
    ctx.checks.push('预扣 '+data.preDeductCost+' + 调整 '+data.adjustCost+' = 实扣 '+data.pointsCost+'；余额结算完成')
    captureOutcome(ctx,await api.settle(capture.events))
  }finally{
    load.stop()
    capture.stop()
  }
}
function describeCall(rows,record){
  const ids=[record.taskId,record.requestId,record.recordNo,record.imageRecordId].filter(Boolean).map(String)
  const same=rows.filter(r=>r.callId&&ids.includes(String(r.callId)))
  const time=value=>Date.parse(String(value).replace(/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d(?:\.\d+)?)$/,'$1T$2+08:00'))
  const matches=r=>r.callStatus==='SUCCESS'&&r.capability==='IMAGE'&&r.modelType==='NORMAL'&&
    (record.modelCode?r.modelCode===record.modelCode:record.modelName&&r.modelName===record.modelName)&&
    r.imageCount===record.generatedCount&&r.imageCount>0&&Number.isFinite(record.pointsCost)&&r.pointsConsumption===record.pointsCost
  if(same.length===1)return matches(same[0])?'任务号及调用明细一致':'任务号匹配，调用明细不符或不完整'
  if(same.length)return '当前页任务号重复'
  const nearby=rows.filter(r=>matches(r)&&Math.abs(time(r.callTime)-time(record.createdAt))<=5000)
  if(nearby.length!==1)return '当前页有 '+nearby.length+' 笔相近流水，无法唯一关联'
  const id=String(nearby[0].callId)
  return '当前页候选流水'+(/^CALL\d{1,30}$/.test(id)?' '+id:'')+'，时间相差不超过 5 秒，模型、张数、积分一致，未按任务号确认'
}
async function inspectCalls(session,route='',lookupRecord){
  const ctx={enterprise:session,checks:[],lookupRecord}
  try{
    await visitApiPage(ctx,'enterprise',{route,menus:[['企业调用记录'],['调用记录']]},'3.1',recipeTitles.enterpriseCallRecords)
    return ctx.checks.join(' · ')+' · 页面检查通过 · '+(ctx.callReport||'未核对单笔流水')
  }catch(e){
    return e instanceof Fail||e instanceof Stop||e instanceof api.ApiAssertion||e instanceof api.SessionError?
      e.message+(ctx.callReport?' · '+ctx.callReport:''):'企业调用记录 · 页面只读核对未完成'
  }
}
async function stagePages(ctx){
  const d=ctx.config
  const gen=ctx.generation
  const routes=d.routes||{}
  const target=(name,menus)=>({route:routes[name]||'',menus})
  await visitApiPage(ctx,'enterprise',target('imageRecords',[['图片生成记录'],['生成记录'],['AI 图片生成记录']]),'2.1',recipeTitles.imageRecords,[gen.recordNo,gen.imageRecordId])
  await visitApiPage(ctx,'enterprise',target('enterpriseCallRecords',[['企业调用记录'],['调用记录']]),'3.1',recipeTitles.enterpriseCallRecords,[gen.modelName])
  await visitApiPage(ctx,'enterprise',target('costCenter',[['费用中心']]),'3.2',recipeTitles.costCenter,[gen.modelName])
  await visitApiPage(ctx,'enterprise',target('usageAnalysis',[['用量分析'],['用量统计']]),'3.3',recipeTitles.usageAnalysis,[])
  await visitApiPage(ctx,'operations',target('opsCallRecords',[['资金运营','调用流水'],['资金运营','调用记录'],['调用流水'],['调用记录']]),'4.1',recipeTitles.opsCallRecords,[gen.modelName])
  await visitApiPage(ctx,'operations',target('opsGrossProfit',[['资金运营','毛利分析'],['毛利分析']]),'4.2',recipeTitles.opsGrossProfit,[gen.modelName])
  await visitApiPage(ctx,'operations',target('opsReconciliation',[['资金运营','对账管理'],['对账管理'],['对账']]),'4.3',recipeTitles.opsReconciliation,[],true)
}
async function allEnterpriseCallRecords(request,range){
  const items=[]
  for(let pageNum=1;pageNum<=20;pageNum++){
    const body=await fetchJsonNode(request,'3.1',{method:'GET',query:{pageNum,pageSize:100,modelType:'NORMAL',beginTime:range.beginTime,endTime:range.endTime}})
    items.push(...body.data)
    if(items.length>=Number(body.total||0)||body.data.length<100)break
  }
  return items
}
async function allConsumptionRecords(request,range){
  const items=[]
  for(let pageNum=1;pageNum<=20;pageNum++){
    const body=await fetchJsonNode(request,'3.2',{method:'GET',query:{pageNum,pageSize:100,modelType:'NORMAL',beginTime:range.beginTime,endTime:range.endTime}})
    items.push(...body.data)
    if(items.length>=Number(body.total||0)||body.data.length<100)break
  }
  return items
}
function matchCallId(items,record){
  const candidates=[record.recordNo,record.requestId,record.taskId,record.imageRecordId].filter(Boolean).map(String)
  const exact=items.filter(item=>candidates.includes(String(item.callId)))
  if(exact.length===1)return exact[0]
  if(exact.length>1)return null
  const generatedAt=record.generatedAt.getTime()
  const fallback=items.filter(item=>{
    if(item.modelName!==record.modelName)return false
    if(item.callStatus!=='SUCCESS')return false
    if(Number(item.imageCount)!==Number(record.generatedCount))return false
    if(Math.abs(Number(item.pointsConsumption)-record.pointsCost)>1e-6)return false
    const time=Date.parse(item.callTime)
    return !Number.isFinite(time)||Math.abs(time-generatedAt)<=15*60000
  })
  return fallback.length===1?fallback[0]:null
}
async function verifyData(ctx){
  const gen=ctx.generation
  const enterprise=ctx.enterprise.api
  const operations=ctx.operations.api
  const now=gen.generatedAt
  const range=dayRange(now)
  const hour=hourRange(now)
  ctx.range=range;ctx.hour=hour
  const checks=ctx.checks
  const requestFor=id=>(String(id).startsWith('4.')?operations:enterprise)
  const bodies=await api.readAll(requestFor,checks,ctx.progress,{range,hour,month:billMonth(now),vendor:ctx.vendor,platform:ctx.platform})
  const image=bodies['2.1'].data.find(item=>String(item.imageRecordId)===String(gen.imageRecordId)||String(item.recordNo)===String(gen.recordNo))
  ensure(image,'图片生成记录未留存本轮任务')
  assert(image.status==='SUCCEEDED','图片生成记录状态不是成功')
  assert(String(image.modelId)===String(gen.modelId),'图片生成记录模型不一致')
  if(image.pointsCost!==undefined)assert(Math.abs(Number(image.pointsCost)-gen.pointsCost)<=1e-6,'生图记录实扣积分与生图响应不一致')
  if(image.preDeductCost!==undefined&&image.adjustCost!==undefined)assert(Math.abs(Number(image.preDeductCost)+Number(image.adjustCost)-gen.pointsCost)<=1e-6,'生图记录预扣/调整与实扣不一致')
  if(image.requestedCount!==undefined)assert(Number(image.requestedCount)===ctx.config.n,'生图记录请求张数与配置不一致')
  if(image.generatedCount!==undefined)assert(Number(image.generatedCount)===Number(gen.generatedCount),'生图记录生成张数与生图响应不一致')
  const calls=await allEnterpriseCallRecords(enterprise,range)
  const call=matchCallId(calls,gen)
  ensure(call,'无法唯一匹配本轮调用流水')
  assert(Math.abs(Number(call.pointsConsumption)-gen.pointsCost)<=1e-6,'调用流水实扣积分与生图实扣不一致')
  const consumption=await allConsumptionRecords(enterprise,range)
  const cost=consumption.find(item=>String(item.callId)===String(call.callId))
  ensure(cost,'消耗明细未找到本轮调用')
  assert(Math.abs(Number(cost.pointsConsumption)-Number(call.pointsConsumption))<=1e-6,'消耗明细积分与调用流水不一致')
  const usage=bodies['3.3'].data
  const sumPoints=calls.reduce((sum,item)=>sum+Number(item.pointsConsumption||0),0)
  assert(Math.abs(Number(usage.pointsConsumption||0)-sumPoints)<=1e-6,'用量统计积分与企业调用流水合计不一致')
  assert(Number(usage.totalCallCount||0)===calls.length,'用量统计调用次数与企业调用流水数不一致')
  ctx.checks.push('调用流水 callId '+call.callId+' · 实扣积分与生图、消耗明细一致')
  const opsCallBody=await fetchJsonNode(operations,'4.1',{method:'POST',data:{pageNum:1,pageSize:10,callId:call.callId}})
  const opsCall=opsCallBody.data.find(item=>String(item.callId)===String(call.callId))
  ensure(opsCall,'运营调用流水未找到本轮记录')
  assert(Math.abs(Number(opsCall.pointsConsumption)-Number(call.pointsConsumption))<=1e-6,'运营流水积分与企业流水不一致')
  if(opsCall.chargedAmount!==undefined&&call.chargedAmount!==undefined)assert(Math.abs(Number(opsCall.chargedAmount)-Number(call.chargedAmount))<=1e-6,'企业/运营收费金额不一致')
  ctx.checks.push('运营调用流水 callId '+call.callId+' · 积分与收费一致')
  const gross=bodies['4.2'].data.find(row=>String(row.modelId)===String(gen.modelId)&&(ctx.platform===undefined||row.platform===undefined||row.platform===ctx.platform))
  ensure(gross,'模型毛利明细未找到本轮模型')
  if(gross.cost!==null&&gross.cost!==undefined&&typeof gross.income==='number'&&typeof gross.cost==='number'){
    assert(Math.abs(gross.netGrossProfit-(gross.income-gross.cost))<=1e-6,'毛利 = 收入 - 成本 不一致')
  }
  ctx.checks.push('模型毛利明细 · 模型 '+gen.modelId+' 已核对')
  if(bodies['4.3'].data.connected){
    const vendor=bodies['4.3'].data
    if(typeof vendor.platformCost==='number'&&typeof vendor.vendorCost==='number'&&typeof vendor.costDiff==='number')
      assert(Math.abs(vendor.costDiff-(vendor.vendorCost-vendor.platformCost))<=1e-6,'月对账差异 = 厂商实付 - 平台成本 不一致')
    ctx.checks.push('月度对账总览 · 已连接厂商，差异口径核对')
  }else ctx.checks.push('月度对账总览 · 未连接或未同步，条件跳过')
  ctx.checks.push('专属/共用 Key 分域验收：当前链路未包含对应节点，未覆盖')
}
async function execute(ctx){
  const checks=ctx.checks||[]
  ctx.checks=checks
  const events=[]
  const {mode,progress}=ctx
  let current='初始化'
  try{
    current='会话准备'
    progress(current)
    ctx.enterprise=await ctx.sessions.get('enterprise')
    ctx.operations=await ctx.sessions.get('operations')
    checks.push('会话 · Playwright 后台企业端与运营端登录准备')
    if(mode==='api'){
      current='接口只读复核'
      const requestFor=id=>(String(id).startsWith('4.')?ctx.operations.api:ctx.enterprise.api)
      await api.readAll(requestFor,checks,progress,{range:dayRange(),hour:hourRange(),month:billMonth()})
      return {status:'阻塞',evidence:'接口模式完成既定只读节点核对；生图写入 1.2 未重放，未验证新生成记录与跨页计费一致性。',checks,events,missing:['接口模式不能完成 1.2 生图写入与写后对账']}
    }
    ctx.config=loadConfig()
    {
      const ops=ctx.config.ops&&typeof ctx.config.ops==='object'?ctx.config.ops:{}
      ctx.vendor=ops.cloudVendor||'TENCENT_CLOUD'
      ctx.platform=ops.platform===undefined?1:ops.platform
    }
    current='AI 图片生成'
    progress(current)
    await stageImage(ctx)
    checks.push(current+' · 页面核验通过')
    current='生成记录与费用页面'
    progress(current)
    await stagePages(ctx)
    checks.push(current+' · 页面核验通过')
    if(mode==='combined'){
      current='跨页数据核对'
      progress(current)
      await verifyData(ctx)
      checks.push(current+' · 页面与接口数据核对通过')
    }
    return {status:'通过',evidence:'AI 图片生成、记录留存、余额结算及企业/运营侧计费链路核对完成。'+(mode==='ui'?'未执行独立接口复核。':''),checks,events,missing:[]}
  }catch(e){
    const mismatch=e instanceof Fail||e instanceof api.ApiAssertion
    const hint=mismatch?e.message:'执行条件或页面未就绪：'+(e instanceof Stop||e instanceof api.SessionError?e.message:'后台浏览器、账号或页面定位异常')
    return {status:mismatch?'失败':'阻塞',evidence:current+' · '+hint,checks,events,missing:[current+' · '+hint],category:mismatch?'业务偏差':'执行条件'}
  }finally{
    await ctx.sessions.close().catch(()=>{})
  }
}
async function run(_page,{progress=()=>{},mode='combined',workflow,accounts,checkpoint}={}){
  try{
    ensure(['ui','api','combined'].includes(mode),'执行模式无效')
    ensure(accounts?.enterprise?.username?.trim()&&accounts.enterprise.password,'请先在设置中配置企业端测试账号和密码')
    ensure(accounts?.operations?.username?.trim()&&accounts.operations.password,'请先在设置中配置运营端测试账号和密码')
    const names=workflow?workflow.ui.map(item=>item.actions?.[0]?.selector):recipe
    ensure(JSON.stringify(names)===JSON.stringify(recipe),'阶段缺失或顺序错误')
    const ctx={mode,progress,accounts,checkpoint,checks:[],config:null}
    ctx.sessions=shared.sessions(accounts,apiBase,progress,sessionPolicy)
    return await execute(ctx)
  }catch(e){
    const mismatch=e instanceof Fail
    const hint=mismatch?e.message:'执行条件未就绪：'+(e instanceof Stop?e.message:'后台浏览器、账号或页面初始化失败')
    return {status:mismatch?'失败':'阻塞',evidence:hint,checks:[],missing:[hint],category:mismatch?'业务偏差':'执行条件'}
  }
}
module.exports={describeCall,inspectCalls,verifyImages,prepareImage,submitImage,pageReady,generateButton,fetchBalance,waitBalanceSettled,site,recipe,recipeTitles,parsePoints,validateConfig,defaultConfig,sessionPolicy,run,matchCallId}
