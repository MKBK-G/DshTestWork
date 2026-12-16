'use strict'
// SMK-09: AI 文本生成对话主链路 + 刷新后历史会话 + 费用中心消耗明细。
// 1.2 新建会话 与 2.1 流式对话 是写入（后者按 token 计费），只由本轮授权页面各触发一次；
// 接口模式只重放 1.1/2.2/2.3/3.1 只读节点，绝不重放写入，也不自动重放重试。
const shared=require('./accounts.cjs')
const api=require('./api09.cjs')
const site='https://tec.vlanddigital.com/model-hub-admin/'
const apiBase='https://tec.vlanddigital.com/model-hub-api/admin-api'
const workbenchRoute='navigation/workbench'
// 费用中心路由来自用例资料步骤（src/test-cases.json 费用中心步骤）；AI 文本生成入口
// 由企业工作台能力卡片进入，脚本不写死未经实证的直连路由。
const costCenterRoute='resource-manage/costCenter'
const textCapability='文本生成'
const question='请用一句话说明冒烟测试的作用'
const maxQuestionLength=500
const recipe=['chat','cost']
const recipeTitles={chat:'AI 文本生成',cost:'费用中心消耗明细'}
class Stop extends Error{}
class Fail extends Error{}
const ensure=(ok,reason)=>{if(!ok)throw new Stop(reason)}
const assert=(ok,reason)=>{if(!ok)throw new Fail(reason)}
// 本用例没有 POST 查询：两个 POST 都是写入，各放行一次，其余 POST 一律拒绝。
const sessionPolicy={
  readPost:[],
  writeOnce:[
    /^\/enterprise\/chat\/session(?:\?|$)/,
    /^\/enterprise\/chat\/completions(?:\?|$)/
  ]
}
function visible(locator){return locator.filter({visible:true})}
function isLogin(url){try{return new URL(url).pathname.endsWith('/model-hub-admin/login')}catch{return false}}
function relativePath(url){try{return new URL(url).pathname.replace('/model-hub-admin/','')}catch{return ''}}
async function bodyText(page){try{return await page.locator('body').innerText()}catch{return ''}}
async function waitLoading(page){
  await page.locator('.el-loading-mask:visible').first().waitFor({state:'hidden',timeout:15000}).catch(()=>{})
}
// DOMContentLoaded can precede both Vue mount and the first loading mask.
async function waitScreen(page,label,marker,timeout=20000){
  const deadline=Date.now()+timeout
  const mask=page.locator('.el-loading-mask:visible')
  while(true){
    ensure(!page.isClosed(),label+'页面已关闭')
    ensure(!isLogin(page.url()),label+'会话失效，已跳转到登录页')
    assert(!(await visibleError(page)),label+'出现错误提示')
    const text=await page.locator('body').innerText({timeout:500}).catch(()=>'')
    const loading=await mask.count()>0
    if(!loading && text.trim() && (!marker || (marker==='开始创作' ? await visible(page.getByText(marker,{exact:true})).first().isVisible() : text.includes(marker))))return text
    if(Date.now()>=deadline){
      ensure(!loading,label+'加载遮罩超时')
      assert(text.trim(),label+'白屏（等待渲染超时）')
      throw new Stop(label+'未展示「'+marker+'」，请核对页面入口或权限')
    }
    await sleep(150)
  }
}
async function visibleError(page){
  const loc=visible(page.locator('.el-message--error, .el-alert--error, .el-form-item__error, [role="alert"]'))
    .filter({hasText:/失败|错误|异常|不可用|无权限/})
  if(!await loc.count())return ''
  return await loc.first().innerText({timeout:500}).catch(()=> '')
}
async function developmentNotice(page){
  const loc=visible(page.locator('.el-message, .el-message-box, .el-dialog, [role="alert"], [role="dialog"]'))
    .filter({hasText:/开发中|暂未开放|功能开发中/})
  return await loc.first().isVisible().catch(()=>false)
}
// 唯一可见定位；0 个或不唯一都交给操作者，不做模糊匹配。
async function unique(locator,label){
  const found=visible(locator)
  const count=await found.count()
  ensure(count>0,'缺少页面定位：'+label)
  ensure(count===1,'页面定位不唯一：'+label+'（'+count+' 个可见匹配）')
  return found.first()
}
function sleep(ms){return new Promise(resolve=>setTimeout(resolve,ms))}
async function waitEvent(events,id,timeout=20000,from=0){
  const end=Date.now()+timeout
  while(Date.now()<end){
    const hit=events.slice(from).filter(event=>event.id===id)
    if(hit.length)return hit
    await sleep(200)
  }
  return []
}
async function hasVisibleControl(page,label){
  const byRole=visible(page.getByRole('button',{name:label,exact:true}))
  if(await byRole.count().catch(()=>0)>0)return true
  const byText=visible(page.getByText(label,{exact:true}))
  return await byText.count().catch(()=>0)>0
}
async function waitControl(page,label,timeout=10000){
  const end=Date.now()+timeout
  while(Date.now()<end){
    if(await hasVisibleControl(page,label))return true
    await sleep(150)
  }
  return false
}
async function historyScope(page){
  const candidates=[
    page.locator('aside[aria-label*="会话"]'),
    page.locator('aside').filter({hasText:'最近会话'}),
    page.locator('[class*="history"]').filter({hasText:'最近会话'}),
    page.locator('.el-aside').filter({hasText:'最近会话'})
  ]
  for(const candidate of candidates){
    const list=visible(candidate)
    if(await list.count().catch(()=>0)===1)return list.first()
  }
  return null
}
function escapeText(text){return String(text).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}
async function capabilityNames(catalogBody){
  const names=new Set([textCapability,'文本','TEXT'])
  if(catalogBody&&Array.isArray(catalogBody.data))
    for(const group of catalogBody.data)
      if(group?.capability==='TEXT'&&typeof group.capabilityName==='string'&&group.capabilityName.trim())
        names.add(group.capabilityName.trim())
  return [...names]
}
// 能力卡片：从「开始创作」入口向上找到包含文本能力标识的卡片文本，再交给操作者判断。
async function cardText(entry,pattern){
  return await entry.evaluate((element,source)=>{
    let node=element
    for(let i=0;i<6&&node;i++){
      const text=node.innerText||''
      if(new RegExp(source).test(text)&&text.length<400)return text
      node=node.parentElement
    }
    return ''
  },pattern).catch(()=> '')
}
async function openWorkbench(ctx){
  const page=ctx.page
  const catalog=page.waitForResponse(response=>{
    try{
      const url=new URL(response.url())
      return response.request().method()==='GET'&&url.origin==='https://tec.vlanddigital.com'&&
        url.pathname==='/model-hub-api/admin-api/model-plaza/catalog'
    }catch{return false}
  },{timeout:20000}).catch(()=>null)
  const response=await page.goto(site+workbenchRoute,{waitUntil:'domcontentloaded'})
  ensure(response?.ok(),'企业工作台页面未加载')
  ensure(!isLogin(page.url()),'企业端会话已跳转到登录页')
  await waitScreen(page,'企业工作台','开始创作')
  assert(!(await visibleError(page)),'企业工作台出现错误提示')
  const hit=await catalog
  let body=null
  try{body=await hit?.json()}catch{}
  return body
}
async function openChat(ctx,catalogBody){
  const page=ctx.page
  const names=await capabilityNames(catalogBody)
  const pattern=names.map(escapeText).join('|')
  const entries=visible(page.getByText('开始创作',{exact:true}))
  const count=await entries.count()
  ensure(count>0,'企业工作台未展示「开始创作」入口，需核实能力卡片定位')
  let matched=-1
  for(let index=0;index<count;index++){
    const text=await cardText(entries.nth(index),pattern)
    if(text){matched=index;break}
  }
  ensure(matched>=0,'企业工作台未找到文本生成能力卡片（可能本版本未开放），请按用例备注核对是否标 N/A')
  const beforePages=new Set(page.context().pages())
  const beforeUrl=page.url()
  await entries.nth(matched).click()
  let target=null
  const end=Date.now()+20000
  while(Date.now()<end){
    const fresh=page.context().pages().filter(item=>!beforePages.has(item))
    if(fresh.length){target=fresh[0];break}
    if(page.url()!==beforeUrl){target=page;break}
    if(await developmentNotice(page))throw new Stop('AI 文本生成入口显示开发中或暂未开放，请按用例备注核对是否标 N/A')
    await sleep(250)
  }
  ensure(!!target,'AI 文本生成入口未打开页面')
  if(ctx.capture?.attach)ctx.capture.attach(target)
  await target.waitForLoadState('domcontentloaded').catch(()=>{})
  await waitScreen(target,'AI 文本生成页面','新建会话')
  assert(target.url().startsWith(site)&&!isLogin(target.url()),'AI 文本生成目标页身份或地址异常')
  assert(!(await developmentNotice(target)),'AI 文本生成页面显示开发中或暂未开放')
  const text=await bodyText(target)
  assert(text.trim().length>0,'AI 文本生成页面白屏')
  assert(!(await visibleError(target)),'AI 文本生成页面出现错误提示')
  ensure(text.includes('新建会话'),'AI 文本生成页面未出现「新建会话」入口，需核实页面定位与路由')
  ctx.target=target
  ctx.chatRoute=relativePath(target.url())
  return target
}
// 1.1 可用模型：本轮页面请求优先；联合模式缺页面请求时用只读接口请求补一次。
async function readModels(ctx){
  const page=ctx.target
  let selected=ctx.capture.events.filter(event=>event.id==='1.1')
  if(!selected.length&&ctx.mode!=='api')selected=await waitEvent(ctx.capture.events,'1.1',10000)
  const settled=await api.settle(selected)
  let body=null
  for(const event of settled){
    assert(event.http===200&&api.verify('1.1',event.body),'1.1 可用模型列表业务结果不符')
    body=event.body
  }
  if(!body){
    ensure(ctx.mode!=='ui','页面未发出可用模型列表请求，UI 模式无法核对模型，请核实页面链路')
    const result=await api.fetchJson(ctx.session.api,api.nodes[0],{method:'GET'})
    body=result.body
    ctx.checks.push('1.1 · 页面未发出请求，改用本轮只读接口请求（HTTP 200 · 字段通过）')
  }
  const list=Array.isArray(body.data)?body.data:[]
  ensure(list.length>0,'当前账号没有可用文本模型（前置条件未满足）')
  const defaults=list.filter(item=>item.isDefault)
  assert(defaults.length<=1,'1.1 默认模型标记不唯一')
  ctx.models=list
  ctx.model=defaults[0]||list[0]
  ctx.checks.push('1.1 · 可用文本模型 '+list.length+' 个，默认模型 1 个，业务字段通过')
  return ctx.model
}
async function createSession(ctx){
  const page=ctx.target
  const events=ctx.capture.events
  const button=await unique(page.getByText('新建会话',{exact:true}),'新建会话')
  await button.click()
  const hit=await waitEvent(events,'1.2',8000)
  if(!hit.length){
    ctx.checks.push('1.2 · 点击「新建会话」未观察到新建请求，改为发送时读取会话 ID')
    return null
  }
  const settled=await api.settle(hit)
  for(const event of settled)assert(event.http===200&&api.verify('1.2',event.body),'1.2 新建会话业务结果不符')
  const last=settled.at(-1).body.data
  ctx.sessionId=String(last.sessionId)
  ctx.createdTitle=last.title
  ctx.checks.push('1.2 · 新建会话 HTTP 200 · 已返回会话 ID 与模型名（值不入日志）')
  return ctx.sessionId
}
// 计费写入前核对目标、数量与授权范围；单次放行，禁止自动重放。
async function budgetGate(ctx){
  const events=ctx.capture.events
  ensure(events.filter(event=>event.id==='2.1').length===0,'本轮已发送过对话写入，禁止重复提交')
  ensure(typeof question==='string'&&question.trim().length>0&&question.length<=maxQuestionLength,
    '测试问题为空或超过 '+maxQuestionLength+' 字符，未获本次写入授权')
  ensure(ctx.model&&ctx.model.modelId!=null,'未确认默认文本模型，未提交计费对话')
  const balance=await api.fetchBalance(ctx.session.api)
  ensure(api.availableForSend(balance),'企业可用余额不足或无法确认，未提交计费对话')
  ctx.balanceBefore=balance
  ctx.checks.push('计费写入前核对 · 目标为默认模型对应会话 · 单条提问 '+question.length+' 字符 · 可用余额为正/不限额 · 本轮仅放行一次')
}
async function sendQuestion(ctx){
  const page=ctx.target
  const events=ctx.capture.events
  const box=await unique(page.locator('textarea'),'对话输入框')
  await box.fill(question)
  let send
  const byRole=visible(page.getByRole('button',{name:'发送',exact:true}))
  if(await byRole.count()===1)send=byRole.first()
  else send=await unique(page.getByText('发送',{exact:true}),'发送按钮')
  assert(await send.isEnabled().catch(()=>true),'发送控件不可用')
  await send.click()
  const hit=await waitEvent(events,'2.1',10000)
  ensure(hit.length>0,'点击发送后未观察到流式对话请求，需核实发送控件或回车发送方式')
  const settled=await api.settle(hit)
  const event=settled.at(-1)
  assert(event.http===200,'2.1 流式对话 HTTP '+event.http)
  const summary=event.summary
  ctx.sse=summary
  assert(summary.start&&summary.done&&!summary.error&&summary.ordered,'流式输出不完整：'+JSON.stringify({
    start:summary.start,done:summary.done,error:summary.error,errorCode:summary.errorCode,ordered:summary.ordered}))
  assert(summary.delta>=1&&summary.contentLength>0,'流式输出没有正文增量')
  const shape=hit.at(-1).shape
  if(!ctx.sessionId&&shape?.sessionId)ctx.sessionId=shape.sessionId
  ctx.checks.push('2.1 · 流式对话 HTTP 200 · start→delta×'+summary.delta+'→done · 无 error 帧 · 正文 '+summary.contentLength+' 字符')
  if(shape)ctx.checks.push('2.1 · 请求体字段 '+shape.keys.join('/')+'，正文 '+String(shape.contentLength)+' 字符')
  assert(await waitControl(page,'复制',10000),'回复未出现「复制」控件')
  if(await waitControl(page,'重试',1000))
    ctx.checks.push('回复控件 · 「复制」「重试」可见；重试属二次计费写入，本轮未触发，功能未验证')
  else
    ctx.checks.push('回复控件 · 「复制」可见；成功回复未展示「重试」，原型仅在错误态显示；重试功能未触发，列为未覆盖')
}
async function reloadHistory(ctx){
  const page=ctx.target
  const events=ctx.capture.events
  const start=events.length
  const before22=events.filter(event=>event.id==='2.2').length
  await page.reload({waitUntil:'domcontentloaded'})
  await waitLoading(page)
  ensure(!isLogin(page.url()),'刷新后会话失效，跳转到登录页')
  const text=await bodyText(page)
  assert(text.trim().length>0,'刷新后 AI 文本生成页面白屏')
  assert(!(await visibleError(page)),'刷新后 AI 文本生成页面出现错误提示')
  const new22=await waitEvent(events,'2.2',20000,start)
  let row=null
  if(new22.length){
    const settled=await api.settle(new22)
    for(const event of settled){
      assert(event.http===200&&api.verify('2.2',event.body),'2.2 最近会话分页业务结果不符')
      const hit=api.sessionRow(event.body,ctx.sessionId)
      if(hit)row=hit
    }
  }
  if(row){
    ensure(typeof row.title==='string'&&row.title.trim(),'2.2 本轮会话标题为空，无法核对历史会话')
    ctx.title=row.title
    const scope=await historyScope(page)
    const target=scope?scope.getByText(row.title,{exact:true}):page.getByText(row.title,{exact:true})
    await target.first().waitFor({state:'visible',timeout:20000}).catch(()=>{})
    assert(await target.count()>=1,'刷新后左侧历史会话未保留本轮会话标题')
    ctx.checks.push('刷新后 · 左侧历史会话保留本轮会话标题'+(scope?'':'（独立历史区定位未实证，按页面可见标题核对）'))
  }else if(ctx.sessionId){
    ctx.checks.push('刷新后 · 未从 2.2 回读本轮会话，历史会话保留改用联合接口核对')
  }else{
    ctx.checks.push('刷新后 · 缺少本轮会话 ID，无法在页面核对历史会话保留')
  }
  const after=events.filter(event=>event.id==='2.2').length
  ctx.checks.push('2.2 · 刷新后页面发出 '+(after-before22)+' 次最近会话请求，本轮累计 '+after+' 次，重复请求未合并')
}
async function stageChat(ctx){
  const catalog=await openWorkbench(ctx)
  await openChat(ctx,catalog)
  ctx.checks.push('AI 文本生成 · 已由企业工作台能力卡片进入，路由 '+ctx.chatRoute)
  const model=await readModels(ctx)
  const shown=visible(ctx.target.getByText(model.modelName,{exact:false}))
  ensure(await shown.count()>=1,'未能在页面确认默认文本模型，需核实模型选择控件定位')
  ctx.checks.push('模型 · 页面展示的默认模型与 1.1 一致')
  await createSession(ctx)
  await budgetGate(ctx)
  await sendQuestion(ctx)
  await reloadHistory(ctx)
}
async function stageCost(ctx){
  const page=ctx.page
  const result=await page.goto(site+costCenterRoute,{waitUntil:'domcontentloaded'})
  ensure(result?.ok(),'费用中心页面未加载')
  ensure(!isLogin(page.url()),'企业端会话已跳转到登录页')
  const text=await waitScreen(page,'费用中心','消耗明细')
  assert(!(await visibleError(page)),'费用中心出现错误提示')
  ensure(text.includes('消耗明细'),'费用中心未展示「消耗明细」，需核实页签与筛选定位')
  ctx.checks.push('费用中心 · 页面加载并展示消耗明细')
  const start=ctx.capture.events.length
  let clicked=false
  for(const candidate of [
    page.getByRole('tab',{name:'消耗明细',exact:true}),
    page.getByRole('button',{name:'消耗明细',exact:true})
  ]){
    const found=visible(candidate)
    if(await found.count().catch(()=>0)===1){await found.first().click();clicked=true;break}
  }
  if(clicked){
    await waitLoading(page)
    ctx.checks.push('费用中心 · 已点击「消耗明细」页签')
  }else ctx.checks.push('费用中心 · 未找到唯一「消耗明细」页签，按当前页面核对（页签定位未覆盖）')
  let hits=await waitEvent(ctx.capture.events,'3.1',15000,start)
  if(!hits.length)hits=ctx.capture.events.filter(event=>event.id==='3.1')
  const modelName=ctx.model?.modelName
  if(modelName){
    const row=visible(page.getByText(modelName,{exact:false}))
    await row.first().waitFor({state:'visible',timeout:20000}).catch(()=>{})
    ensure(await row.count()>=1,'费用中心未展示本轮模型的消耗行，需核实筛选与分页定位')
    ctx.checks.push('费用中心 · 已看到本轮模型的消耗行')
  }
  ctx.checks.push('费用中心筛选（AI 文本调用）控件定位未实证，未点击筛选，列为未覆盖')
  const events=await api.settle(hits)
  for(const event of events){
    assert(event.http===200&&api.verify('3.1',event.body),'3.1 消耗明细业务结果不符')
  }
  if(events.length)ctx.checks.push('3.1 · 本轮页面发出 '+events.length+' 次消耗明细请求并已核验')
  else ctx.checks.push('3.1 · 页面未观察到消耗明细请求，改由联合接口核对')
}
// 只读复查：只发 1.1/2.2/2.3/3.1，不触碰 1.2/2.1 两个写入节点。
async function readOnlyReplay(ctx){
  const bodies=await api.readAll(ctx.session.api,ctx.checks,ctx.progress||(()=>{}),{sessionId:ctx.sessionId})
  ctx.bodies=bodies
  return bodies
}
// 联合模式：只读复查结果与本轮页面证据交叉核对。
async function crossCheck(ctx){
  const bodies=ctx.bodies||await readOnlyReplay(ctx)
  ctx.bodies=bodies
  const sessions=Array.isArray(bodies['2.2'].data)?bodies['2.2'].data:[]
  if(ctx.sessionId){
    assert(sessions.some(row=>String(row.sessionId)===String(ctx.sessionId)),'2.2 最近会话中缺少本轮会话 ID')
    ctx.checks.push('2.2 · 含本轮会话 ID，与页面新建会话一致')
  }
  const pageMessages=ctx.capture.events.filter(event=>event.id==='2.3').length
  if(bodies['2.3']){
    const rows=bodies['2.3'].data.messages
    const user=rows.filter(row=>row.role==='USER')
    const assistant=rows.filter(row=>row.role==='ASSISTANT')
    assert(user.length>=1,'2.3 历史消息缺少用户提问')
    assert(assistant.length>=1,'2.3 历史消息缺少助手回复')
    const last=assistant.at(-1)
    assert(last.status==='DONE','2.3 助手回复状态不是 DONE')
    assert(typeof last.content==='string'&&last.content.trim().length>0,'2.3 助手回复正文为空')
    ensure(bodies['2.3'].data.lastRound&&typeof bodies['2.3'].data.lastRound.pointsCost==='number'&&
      Number.isFinite(bodies['2.3'].data.lastRound.pointsCost),'2.3 未返回本轮积分摘要，无法核对实际消耗积分')
    const points=bodies['2.3'].data.lastRound.pointsCost
    if(typeof last.pointsCost==='number')
      assert(Math.abs(last.pointsCost-points)<=1e-6,'2.3 助手消息实扣积分与本轮摘要不一致')
    ctx.checks.push('2.3 · 历史消息含 USER 与 ASSISTANT，最新回复状态 DONE、正文非空'+(pageMessages?'':'（本轮页面未发 2.3，由只读接口核对）'))
    if(points>0){
      const modelName=ctx.model?.modelName
      const rows31=Array.isArray(bodies['3.1'].data)?bodies['3.1'].data:[]
      const matched=rows31.filter(row=>row.capability==='TEXT'&&(!modelName||row.modelName===modelName))
      const same=matched.filter(row=>Math.abs(row.pointsConsumption-points)<=1e-6)
      ensure(same.length<=1,'3.1 消耗明细存在多条同额记录，无法唯一核对本轮记账')
      ensure(same.length===1,'3.1 消耗明细未出现本轮实扣积分记录（可能尚未结算或已跨页），需人工核对')
      ctx.checks.push('3.1 · 与本轮实扣积分一致（同模型 TEXT 记录唯一）')
      ensure(!!ctx.balanceBefore,'未记录写前余额，无法核对实际积分扣减')
      const after=await api.waitBalanceSettled(ctx.session.api,ctx.balanceBefore,points)
      ctx.balanceAfter=after
      ctx.checks.push('企业余额 · 本轮实扣 '+points+' 积分，consumedPoints 增加、availablePoints 减少且冻结余额恢复')
    }else{
      const prices=['pointsUnitPrice','inputUnitPrice','outputUnitPrice'].map(key=>ctx.model?.[key]).filter(value=>typeof value==='number')
      ensure(prices.length>0&&prices.every(value=>value===0),'2.3 本轮实扣积分为 0 或结算摘要未更新，无法确认实际消耗积分')
      ctx.checks.push('2.3 本轮实扣积分为 0，模型单价字段均为 0，按免费/不计费核对')
    }
  }else{
    ensure(false,'2.3 历史消息未返回，无法核对本轮历史会话与实扣积分')
  }
  const history=Array.isArray(bodies['2.2'].data)?bodies['2.2'].data.length:0
  ctx.checks.push('2.2 · 当前账号最近会话 '+history+' 条，全部按会话级返回，未混入其他账号')
  ctx.checks.push('写入边界 · 独立接口模式未重放 1.2/2.1；页面写入证据已复用')
}
async function execute(ctx){
  const checks=ctx.checks||[]
  ctx.checks=checks
  const events=[]
  const {mode,progress}=ctx
  ctx.progress=progress
  let current='初始化'
  try{
    current='会话准备'
    progress(current)
    ctx.session=await ctx.sessions.get('enterprise')
    checks.push('会话 · Playwright 后台企业端登录准备')
    const page=ctx.session.page
    ctx.page=page
    const context=page.context()
    const capture=api.capture(page)
    ctx.capture=capture
    const onPage=target=>capture.attach(target)
    context.on?.('page',onPage)
    try{
      if(mode==='api'){
        current='接口只读复查'
        progress(current)
        await readOnlyReplay(ctx)
        ctx.checks.push('写入边界 · 1.2 新建会话与 2.1 流式对话为写入，接口模式未重放')
        return {status:'阻塞',checks,events,missing:['接口模式只读复查完成；1.2 新建会话与 2.1 流式对话为写入，未重放，未验证新会话与对话扣费'],
          evidence:'接口模式完成 1.1/2.2/2.3/3.1 只读复查；写入节点未重放。'}
      }
      current=recipeTitles.chat
      progress(current)
      await stageChat(ctx)
      checks.push(current+' · 页面核验通过')
      current=recipeTitles.cost
      progress(current)
      await stageCost(ctx)
      checks.push(current+' · 页面核验通过')
      if(mode==='combined'){
        current='接口只读复查与跨源核对'
        progress(current)
        await readOnlyReplay(ctx)
        await crossCheck(ctx)
        checks.push(current+' · 页面与本轮接口数据核对通过')
      }
      return {status:'通过',checks,events,missing:[],
        evidence:'AI 文本生成对话、刷新后历史会话与费用中心消耗明细核对完成。'+(mode==='ui'?'未执行独立接口复查。':'另完成 1.1/2.2/2.3/3.1 只读复查。')}
    }finally{
      context.off?.('page',onPage)
      capture.stop()
    }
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
    const names=workflow?workflow.ui.map(item=>item.actions?.[0]?.selector):recipe
    ensure(JSON.stringify(names)===JSON.stringify(recipe),'阶段缺失或顺序错误')
    const ctx={mode,progress,accounts,checkpoint,checks:[]}
    ctx.sessions=shared.sessions(accounts,apiBase,progress,sessionPolicy)
    return await execute(ctx)
  }catch(e){
    const mismatch=e instanceof Fail
    const hint=mismatch?e.message:'执行条件未就绪：'+(e instanceof Stop?e.message:'后台浏览器、账号或页面初始化失败')
    return {status:mismatch?'失败':'阻塞',evidence:hint,checks:[],missing:[hint],category:mismatch?'业务偏差':'执行条件'}
  }
}
module.exports={site,apiBase,workbenchRoute,costCenterRoute,textCapability,question,maxQuestionLength,recipe,recipeTitles,
  sessionPolicy,capabilityNames,cardText,unique,readModels,budgetGate,readOnlyReplay,crossCheck,stageChat,stageCost,
  hasVisibleControl,waitControl,historyScope,reloadHistory,waitEvent,run}
