'use strict'
// 已保留申请。无头、三端隔离，写入不重放。
const fs = require('node:fs')
const path = require('node:path')
const api=require('./api05.cjs')
const site = 'https://tec.vlanddigital.com/model-hub-admin/'
const recipe = ['机关查重及资料复核','管理员与邮件','门户申请','共用 Key 审核','绑定并重开','政府端名录']
class Stop extends Error {}
function ensure(ok, reason) { if (!ok) throw new Stop(reason) }
function localInput() {
  return process.env.DSH_SMK05_INPUT || path.join(require('node:os').homedir(),'Documents','DSH','SMK05.local.json')
}

function resolveFields(d,workflow) {
  if(!workflow)return d
  const refs=new Set(workflow.ui.flatMap(x=>x.actions[0].inputs))
  const map={org:'GOVER_NAME',orgPhone:'GOVER_PHONE',orgEmail:'GOVER_EMAIL',orgContact:'GOVER_CONTACT',company:'APPLY_NAME',credit:'APPLY_CREDIT_CODE',contact:'APPLY_CONTACT',phone:'APPLY_PHONE',email:'APPLY_EMAIL',industry:'APPLY_INDUSTRY',area:'APPLY_ADDRESS',license:'DEFAULT_LICENSE'}
  const needs=Object.entries(map).filter(([k,v])=>!d[k]&&refs.has('{{'+v+'}}')&&!(k==='license'&&d.reference))
  if(d.reference)ensure(!needs.some(([k])=>['org','company','credit','orgPhone','orgEmail','email'].includes(k)),'原申请身份不全，不能用随机值替换')
  if(needs.length){
    const {data,missing}=require('../fixtures.cjs').command({op:'resolve',refs:needs.map(([,v])=>v),withFile:true})
    ensure(!missing.length,'Mock 数据缺少 '+missing.join('、'))
    for(const [k,v] of needs){
      const item=data[v]
      d[k]=k==='area'?String(item).split(/\s*\/\s*/):k==='license'?{name:item.name,mimeType:item.mime,buffer:Buffer.from(item.base64,'base64')}:item
    }
  }
  d.adminPhone ||= d.orgPhone
  d.adminEmail ||= d.orgEmail
  return d
}
function input(file,workflow) {
  ensure(workflow || (file && fs.existsSync(file)),'缺少本机资料。请配置 Documents/DSH/SMK05.local.json 或 DSH_SMK05_INPUT')
  ensure(file && path.isAbsolute(file),'请设置 DSH_SMK05_INPUT，指向本机专用测试资料 JSON 的绝对路径')
  const d = resolveFields(fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')):{},workflow)
  for (const key of 'org orgContact orgPhone orgEmail adminPhone adminEmail company credit contact phone email industry'.split(' ')) {
    ensure(typeof d[key]==='string' && d[key].trim(), '缺少 '+key)
  }
  ensure(/^[A-Za-z0-9]{18}$/.test(d.credit),'信用代码须为 18 位')
  ensure(Array.isArray(d.area) && d.area.length===3 && d.area.every(x=>typeof x==='string'&&x.trim()),'请填写省市区')
  if (!d.reference) {
    ensure(Buffer.isBuffer(d.license?.buffer) || typeof d.license==='string' && path.isAbsolute(d.license) && /\.(png|jpe?g)$/i.test(d.license) && fs.statSync(d.license).isFile(),'需指定本轮获准的图片')
  } else ensure(/^[A-Za-z0-9-]{8,64}$/.test(d.reference),'申请编号格式不符')
  return d
}
const visible = l => l.filter({visible:true})
const text = (p,name) => visible(p.getByText(name,{exact:true}))
const row = (p,...fields) => fields.reduce((r,f)=>r.filter({has:text(p,f)}),visible(p.locator('tbody tr')))
const dialog = p => visible(p.getByRole('dialog'))
const button = (p,name) => visible(p.getByRole('button',{name,exact:true})).click()
async function unique(l) {
  await l.first().waitFor({state:'visible'})
  ensure(await l.count()===1,'匹配结果不唯一')
  return l
}
async function fill(box, label, value) {
  const item=visible(box.locator('.el-form-item')).filter({has:box.page().locator('label').filter({hasText:new RegExp('^\\s*\\*?\\s*'+label+'\\s*[:：]?\\s*$')})})
  await visible(item.locator('input:not([type=hidden]), textarea')).fill(value)
}
async function fields(box, values) {
  for (const [label,value] of Object.entries(values)) await fill(box,label,value)
}
async function search(p, pattern, value) {
  const field=visible(p.getByPlaceholder(pattern))
  await field.fill(value)
  await field.press('Enter')
}
async function signIn(p,role,d,accounts) {
  const gov=role==='gov'
  const ready=gov?text(p,d.org):visible(p.getByRole('menuitem',{name:'机关管理',exact:true}))
  await p.goto(site+(gov?'government/dataDashboard':'operation/office'),{waitUntil:'domcontentloaded'})
  const login=visible(p.getByPlaceholder('请输入手机号',{exact:true}))
  await ready.or(login).first().waitFor()
  if(await login.isVisible()){
    ensure(p.url().startsWith(site+'login'),'登录地址异常')
    const password=visible(p.getByPlaceholder('请输入登录密码',{exact:true}))
    const roleName=gov?'政府端':'运营端'
    const account=gov?accounts?.government:accounts?.operations
    const configured=account?.username?.trim()
    const hint='请在工作台「设置 → 测试环境」填写'+roleName+'账号和密码，保存后重新执行'
    if(account){
      ensure(configured && account.password,hint)
      ensure(!gov || configured===d.adminPhone,'政府端账号与本次机关管理员不一致，请在设置中核对政府端账号')
    }
    const user=configured||(gov?d.adminPhone:process.env.DSH_SMK05_OPS_USER||'admin')
    const secret=account?.password||(gov?process.env.DSH_SMK05_GOV_PASSWORD:process.env.DSH_SMK05_OPS_PASSWORD)
    if(secret){
      await login.fill(user)
      await password.fill(secret)
    }else{
      ensure(await login.inputValue()===user && await p.locator('input[type=password]:visible:not(:placeholder-shown)').count()===1,
        roleName+'会话已失效。'+hint)
    }
    await button(p,'登录')
    await ready.first().waitFor().catch(()=>{throw new Stop((gov?'政府端':'运营端')+'登录未完成，请检查验证要求或测试身份')})
  }
  if(gov)await ready.first().waitFor();else await unique(ready)
}
async function visit(p,route,re) {
  await p.goto(site+route,{waitUntil:'domcontentloaded'})
  await visible(p.getByPlaceholder(re)).first().waitFor()
  ensure(p.url().split('?')[0]===site+route,'登录失效或页面路由变化')
}
async function lookup(p,value,api,pattern=/搜索/) {
  const f=visible(p.getByPlaceholder(pattern))
  await unique(f)
  const pending=p.waitForResponse(r=>{
    const req=r.request(),url=new URL(r.url())
    if(url.origin!=='https://tec.vlanddigital.com'||!url.pathname.endsWith('/admin-api'+api))return false
    return [...url.searchParams.values()].includes(value)||(req.postData()||'').includes(value)
  },{timeout:11000}).catch(()=>null)
  await f.fill(value)
  await f.press('Enter')
  const response=await pending
  ensure(response?.status()===200,'未确认本轮精确查询 '+api)
  const body=await response.json()
  ensure(body.code===200,'查询业务码异常 '+api)
  await p.locator('.el-loading-mask:visible').first().waitFor({state:'hidden'})
  return body
}
const exactRow=async(p,...values)=>unique(values.reduce((l,v)=>l.filter({hasText:v}),visible(p.locator('tbody tr'))))
async function stageOne({ops:p,d,accounts}) {
  await signIn(p,'ops',d,accounts)
  await visit(p,'operation/office',/搜索机关/)
  await lookup(p,d.org,'/ops/government/page')
  const r=await exactRow(p,d.org,'正常',d.orgContact)
  ensure(await text(r,d.org).count()>=1,'未找到准确机关名')
  await text(r,'编辑').click()
  const box=await unique(dialog(p))
  for(const value of [d.org,d.orgPhone,d.orgEmail,d.orgContact]){
    await p.waitForFunction(v=>[...document.querySelectorAll('.el-dialog input')].some(x=>x.value===v),value,{timeout:4500})
  }
  await button(box,'取消')
  await box.waitFor({state:'hidden'})
  await p.reload({waitUntil:'domcontentloaded'})
  await lookup(p,d.org,'/ops/government/page')
  await exactRow(p,d.org,'正常')
}
async function mail(p,email,entity) {
  await visit(p,'platform/mail-record',/搜索收件邮箱/)
  await search(p,/搜索收件邮箱/,email)
  const r=await exactRow(p,email,entity,'发送成功','审核通过')
  await unique(text(r,email))
}
async function stageTwo({ops:p,d}) {
  await visit(p,'platform/account',/搜索账号名称/)
  await lookup(p,d.adminPhone,'/ops/account/page')
  const masked=d.adminPhone.slice(0,3)+'****'+d.adminPhone.slice(-4)
  await exactRow(p,d.org,'正常',/机关管理员|政府管理员/,new RegExp(d.adminPhone+'|'+masked.replaceAll('*','\\*')))
  await mail(p,d.adminEmail,d.org)
}
async function application(p,d) {
  await visit(p,'operation/enterprise',/搜索企业名称/)
  const body=await lookup(p,d.company,'/ops/companyEntryApply/page')
  const matches=body.data.filter(x=>x.companyName===d.company && x.unifiedSocialCreditCode===d.credit)
  ensure(matches.length===1 && String(matches[0].companyId)===d.companyId && matches[0].submitTime===d.submitted,'原申请企业 ID 或提交时间不符')
  return exactRow(p,d.company,d.credit,d.submitted)
}
async function apply({portal,ops,d}) {
  await portal.goto(site,{waitUntil:'domcontentloaded'})
  await text(portal,'申请入驻').first().waitFor()
  const r=await application(ops,d)
  await text(r,'查看').click()
  const box=await unique(dialog(ops))
  await unique(text(box,d.credit))
  await box.getByText(d.company,{exact:true}).first().waitFor()
  await ops.keyboard.press('Escape')
}
async function audit({ops:p,d}) {
  const r=await application(p,d)
  await unique(text(r,'已通过'))
  await mail(p,d.email,d.company)
}

async function bind({ops:p,d}) {
  await visit(p,'operation/enterprise',/搜索企业名称/)
  await p.getByText(/^企业列表/).first().click()
  await visible(p.getByText('统一社会信用代码',{exact:true})).first().waitFor({state:'hidden',timeout:1500}).catch(()=>{})
  const list=await lookup(p,d.company,'/ops/company/page',/搜索企业名称/)
  ensure(list.data.filter(x=>x.companyName===d.company && x.id===d.companyId && x.applicationNo===d.reference && x.unifiedSocialCreditCode===d.credit).length===1,'企业 ID 或申请编号不一致')
  for(let i=0;i<2;i++){
    const r=await exactRow(p,d.company,'正常')
    const detail=p.waitForResponse(x=>new URL(x.url()).pathname.endsWith('/ops/company/'+d.companyId)).catch(()=>null)
    await text(r,'编辑').click()
    const res=await detail
    ensure(res?.status()===200,'未读取目标企业详情')
    const v=(await res.json()).data
    ensure(v?.id===d.companyId && v.applicationNo===d.reference && v.governmentName===d.org,'绑定与本次申请不符')
    const box=await unique(dialog(p))
    const select=box.locator('.el-form-item').filter({hasText:'绑定机关'}).locator('.el-select')
    await unique(text(select,d.org))
    const values=await box.locator('input').evaluateAll(list=>list.map(x=>x.value))
    ensure(values.includes(d.credit)&&values.includes(d.company),'企业标识不匹配')
    await button(box,'取消')
    await box.waitFor({state:'hidden'})
  }
}
async function directory({gov:p,d,mode,accounts}) {
  await signIn(p,'gov',d,accounts)
  const tip=visible(p.getByRole('dialog')).filter({hasText:'初始密码'})
  if(await tip.first().waitFor({timeout:1600}).then(()=>true,()=>false))await button(tip,'取消')
  await text(p,d.org).first().waitFor()
  await p.getByRole('menuitem',{name:'企业信息查看',exact:true}).click()
  const response=p.waitForResponse(r=>{
    const u=new URL(r.url())
    return u.origin==='https://tec.vlanddigital.com' && u.pathname==='/model-hub-api/admin-api/government/company/page' &&
      r.request().method()==='GET' && u.searchParams.get('keyword')===d.credit
  }).catch(()=>null)
  await search(p,/搜索企业名称\s*\/\s*信用代码/,d.credit)
  const r=await response
  ensure(r?.status()===200,'名录查询未完成')
  const body=await r.json()
  ensure(body.code===200 && Array.isArray(body.data),'名录业务码或结构异常')
  await p.locator('.el-loading-mask:visible').first().waitFor({state:'hidden'})
  await text(p,d.org).first().waitFor()
  ensure(body.data.every(x=>typeof x?.companyName==='string' && typeof x.unifiedSocialCreditCode==='string'),'名录字段缺失')
  const matches=body.data.filter(x=>x.companyName===d.company && x.unifiedSocialCreditCode===d.credit)
  ensure(matches.length<=1 && !(Number(body.total)>body.data.length),'结果不唯一或分页未排除')
  const rows=row(p,d.company,d.credit)
  await rows.first().waitFor({state:'visible',timeout:3500}).catch(()=>{})
  ensure(await rows.count()<=1 && await visible(p.locator('table')).count()>0,'名录未就绪或存在重名重复行')
  if (!await rows.count() || (mode==='combined' && (!matches.length || (matches[0].governmentName && matches[0].governmentName!==d.org)))) {
    return '失败'
  }
  return '通过'
}


// Interface mode: build authenticated read requests in isolated role contexts.
// No response from the page is reused as a successful API assertion.
async function prepareApi({ops:p,gov:g,d,progress,accounts}) {
  progress('Playwright 准备运营端只读请求')
  await signIn(p,'ops',d,accounts)
  for(const [path,pattern,key,route] of [
    ['operation/office',/搜索机关/,d.org,'/ops/government/page'],
    ['operation/office',/搜索机关/,d.org,'/ops/government/page'],
    ['platform/account',/搜索账号名称/,d.adminPhone,'/ops/account/page'],
    ['operation/enterprise',/搜索企业名称/,d.company,'/ops/companyEntryApply/page']
  ]){
    await visit(p,path,pattern)
    await lookup(p,key,route,pattern)
  }
  await visible(p.getByText(/^企业列表/)).first().click()
  await lookup(p,d.company,'/ops/company/page',/搜索企业名称/)
  for(let i=0;i<2;i++){
    const edit=await exactRow(p,d.company,'正常')
    await text(edit,'编辑').click()
    const box=await unique(dialog(p))
    await unique(text(box,d.org))
    await button(box,'取消')
    await box.waitFor({state:'hidden'})
  }
  progress('Playwright 准备政府端只读请求')
  await signIn(g,'gov',d,accounts)
  const tip=visible(g.getByRole('dialog')).filter({hasText:'初始密码'})
  if(await tip.first().waitFor({timeout:1600}).then(()=>true,()=>false))await button(tip,'取消')
  await g.getByRole('menuitem',{name:'企业信息查看',exact:true}).click()
  await visible(g.getByPlaceholder(/搜索企业名称/)).first().waitFor()
  await lookup(g,d.credit,'/government/company/page',/搜索企业名称/)
}
const stages={organization:stageOne,administrator:stageTwo,application:apply,approval:audit,binding:bind,directory}
async function execute(ctx){
  const checks=[],events=[],requests=new Map()
  const {ops,gov,d,workflow,mode,progress}=ctx
  const stop=[ops,gov].map(p=>api.capture(p,d,requests))
  const result=(status,evidence)=>({status,evidence,checks,events,category:status==='阻塞'?'执行条件':status==='失败'?'业务偏差':'',missing:status==='阻塞'?[evidence]:[],reference:d.reference})
  let current='初始化'
  try{
    const names=workflow?workflow.ui.map(x=>x.actions[0].selector):Object.keys(stages)
    ensure(names.join()===Object.keys(stages).join(),'阶段缺失或顺序错误')
    if(mode==='api'){ current='接口会话准备'; await prepareApi(ctx) }
    else for(const [i,name] of names.entries()){
      current=(i+1)+' · '+recipe[i]
      progress(current)
      if(await stages[name](ctx)==='失败')return result('失败','政府端名录不一致')
      checks.push(current+' · Playwright 核验通过')
    }
    if(mode!=='ui'){
      current='接口自动化'
      try{for(const id of await api.runApi({ops,gov,d,requests,workflow,progress,mode},checks))events.push({id,http:200,business:true})}
      catch(e){throw new Stop('接口未匹配或断言异常 '+(e.message.match(/\d\.\d/)?.[0]||''))}
      checks.push('已有申请，不重放创建、验证码、上传、审批和绑定写入。邮件只核验页面。')
    }
    if(mode==='api')return result('通过','Playwright 准备会话，APIRequestContext 独立重发并校验 10 次只读查询。')
    return result('通过','已保留申请六阶段复查完成，政府端企业唯一可见。'+(mode==='ui'?'':'另完成 10 次只读接口复核。'))
  }catch(e){
    const hint=e instanceof Stop?e.message:'定位或加载异常 '+(e.stack?.match(/smk05\.cjs:\d+/)?.[0]||e.name)
    return result('阻塞',current+' · '+hint)
  }finally{stop.forEach(f=>f());requests.clear()}
}
async function run(_page,{progress=()=>{},mode='combined',workflow,accounts}={}){
  const contexts=[]
  try{
    const d=input(localInput(),workflow)
    ensure(d.reference,'缺少已有申请，新建需另行授权材料、验证码和协议')

    ensure(d.companyId&&d.submitted,'需要原企业 ID 和提交时间')
    const {chromium}=require('playwright')
    async function fresh(role){
      const dir=role?path.resolve(__dirname,'../data/browser/'+role+'-smk05'):''
      const ctx=await chromium.launchPersistentContext(dir,{channel:'msedge',headless:true,serviceWorkers:'block',acceptDownloads:false,viewport:{width:1440,height:900}})
      contexts.push(ctx)
      await ctx.route('**/*',route=>{
        const req=route.request(),u=new URL(req.url())
        if(u.origin!=='https://tec.vlanddigital.com')return route.abort()
        if(/\/ops\/(?:government\/add|account\/add|companyEntryApply\/audit|company\/edit)$|\/home\/company(\/verify-code)?$/.test(u.pathname))return route.abort()
        return route.continue()
      })
      const p=ctx.pages()[0]||await ctx.newPage()
      p.setDefaultTimeout(15000)
      p.setDefaultNavigationTimeout(35000)
      return p
    }
    const ops=await fresh('ops'),gov=await fresh('gov'),portal=await fresh('')
    return await execute({ops,gov,portal,progress,mode,workflow,d,accounts})
  }catch(e){
    const evidence=e instanceof Stop?e.message:'后台浏览器或资料初始化失败，请检查专用会话占用'
    return {status:'阻塞',evidence,checks:[],missing:[evidence],category:'执行条件'}
  }finally{await Promise.allSettled(contexts.map(c=>c.close()))}
}
module.exports={site,recipe,run,execute,input,signIn}
if(require.main===module){
  const mode=process.argv[2]
  if(!['ui','api','combined'].includes(mode))process.exitCode=2
  else run(null,{mode,progress:console.log}).then(r=>{console.log(r.status,r.evidence,r.checks);process.exitCode=r.status==='通过'?0:2})
}