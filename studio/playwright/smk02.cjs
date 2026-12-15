'use strict'
// SMK-02: abnormal login interception and the email-code password reset loop.
// Real execution is gated. Credentials and verification codes are supplied at runtime
// and are never written to the repository, the case, or evidence logs.
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const crypto=require('node:crypto')
const api=require('./api02.cjs')
const site='https://tec.vlanddigital.com/model-hub-admin/'
const origin='https://tec.vlanddigital.com'
const apiBase='https://tec.vlanddigital.com/model-hub-api/admin-api'
const apiPrefix=new URL(apiBase).pathname
const recipe=['loginGuards','passwordReset']
const recipeTitles={loginGuards:'异常登录拦截',passwordReset:'忘记密码闭环'}
// Repeated login attempts are intentionally separate; do not deduplicate them.
const flow=['wrong-password','disabled-account','send-code','old-password-before-reset','reset','old-password-after-reset','new-password-after-reset','old-session-kicked']
class Stop extends Error{}
class Fail extends Error{}
const ensure=(ok,reason)=>{if(!ok)throw new Stop(reason)}
const assert=(ok,reason)=>{if(!ok)throw new Fail(reason)}

function localInput(){return process.env.DSH_SMK02_INPUT||path.join(os.homedir(),'Documents','DSH','SMK02.local.json')}
function isUuidV4(value){return typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)}
function makeIdempotencyKey(){return crypto.randomUUID()}
function parseCode(value){
  const code=String(value??'').replace(/^\uFEFF/,'').trim()
  ensure(/^\d{6}$/.test(code),'验证码必须为 6 位数字')
  return code
}
function validateInput(d,opts={}){
  ensure(d&&typeof d==='object'&&!Array.isArray(d),'本机资料格式不符')
  ensure(typeof d.normalUser==='string'&&d.normalUser.trim(),'缺少正常测试账号')
  if(!opts.apiOnly){
    ensure(typeof d.normalEmail==='string'&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.normalEmail),'缺少正常账号绑定邮箱')
    ensure(typeof d.disabledUser==='string'&&d.disabledUser.trim(),'缺少停用/冻结测试账号')
    ensure(d.selectors&&typeof d.selectors==='object','缺少页面定位配置')
    for(const key of ['loginError','forgotEmail','sendCode','code','newPassword','confirmPassword','resetSubmit'])
      ensure(typeof d.selectors[key]==='string'&&d.selectors[key].trim(),'缺少页面定位 '+key)
  }
  return d
}
function credentials(env=process.env,opts={}){
  const result={normal:env.DSH_SMK02_NORMAL_PASSWORD}
  ensure(typeof result.normal==='string'&&result.normal,'缺少运行时正常账号密码')
  if(!opts.apiOnly){
    result.disabled=env.DSH_SMK02_DISABLED_PASSWORD
    result.next=env.DSH_SMK02_NEW_PASSWORD
    ensure(typeof result.disabled==='string'&&result.disabled,'缺少运行时停用/冻结账号密码')
    ensure(typeof result.next==='string'&&result.next,'缺少运行时新密码')
    ensure(result.next!==result.normal,'新密码不得与原密码相同')
  }
  return result
}
function codeFile(env=process.env){
  const file=env.DSH_SMK02_CODE_FILE
  ensure(typeof file==='string'&&path.isAbsolute(file),'缺少 DSH_SMK02_CODE_FILE，需指向授权操作者提供验证码的绝对路径')
  ensure(fs.existsSync(path.dirname(file)),'验证码文件目录不存在，未发送验证码')
  return file
}
async function waitForCode(file,timeoutMs=300000){
  const end=Date.now()+Math.max(1000,Math.min(Number(timeoutMs)||300000,900000))
  while(Date.now()<end){
    if(fs.existsSync(file)){
      const text=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'').trim()
      if(/^\d{6}$/.test(text))return parseCode(text)
    }
    await new Promise(resolve=>setTimeout(resolve,2000))
  }
  throw new Stop('等待授权操作者提供验证码超时，未提交重置')
}
function publicKeyObject(value){
  ensure(typeof value==='string'&&value.trim(),'公钥为空')
  const text=value.trim()
  if(text.includes('-----BEGIN')){
    try{return crypto.createPublicKey(text)}catch{throw new Stop('公钥无法解析')}
  }
  let der
  try{der=Buffer.from(text,'base64')}catch{throw new Stop('公钥无法解析')}
  for(const type of ['spki','pkcs1']){
    try{return crypto.createPublicKey({key:der,format:'der',type})}catch{}
  }
  throw new Stop('公钥格式无法识别')
}
function encryptPassword(plain,publicKeyText,hash='sha256'){
  ensure(typeof plain==='string'&&plain.length>0,'新密码为空')
  const oaepHash=/sha-?256/i.test(hash||'')?'sha256':null
  ensure(oaepHash,'仅支持 SHA-256 OAEP 公钥')
  return crypto.publicEncrypt({key:publicKeyObject(publicKeyText),padding:crypto.constants.RSA_PKCS1_OAEP_PADDING,oaepHash},Buffer.from(plain,'utf8')).toString('base64')
}
function pathOf(url){try{return new URL(url).pathname}catch{return ''}}
function isLoginPath(url){return pathOf(url).endsWith('/model-hub-admin/login')}
function leftLogin(url){const p=pathOf(url);return p.startsWith('/model-hub-admin/')&&!isLoginPath(url)}
function noSession(response){return !!response&&[401,403].includes(response.http)}
function usableSession(response){return !!response&&response.http===200&&response.code===200&&response.canLogin===true}
function sessionEndedOrDisabled(response){
  return !!response&&([401,403].includes(response.http)||(response.http===200&&response.code===200&&response.canLogin===false))
}
function visible(locator){return locator.filter({visible:true})}
async function unique(locator,label){
  const item=visible(locator)
  await item.first().waitFor({state:'visible'})
  ensure(await item.count()===1,'定位不唯一 '+label)
  return item
}
async function enterLogin(page){
  const home=await page.goto(site,{waitUntil:'domcontentloaded'})
  ensure(home?.ok(),'门户首页未加载')
  await visible(page.getByText('登录',{exact:true})).first().click()
  await visible(page.getByText('统一登录',{exact:true})).first().waitFor()
  await page.waitForURL(u=>isLoginPath(u.href),{timeout:15000})
  await visible(page.getByPlaceholder('请输入手机号',{exact:true})).first().waitFor()
}
async function statusOn(page){
  let response
  try{response=await page.request.get(apiBase+'/account/status',{maxRedirects:0,timeout:12000})}catch{return null}
  let body=null
  try{body=await response.json()}catch{}
  const result={http:response.status(),code:Number(body?.code),canLogin:body?.data?.canLogin}
  await response.dispose().catch(()=>{})
  return result
}
async function attemptLogin(page,user,password,selectors){
  const userInput=await unique(page.getByPlaceholder('请输入手机号',{exact:true}),'登录账号')
  await userInput.fill(user)
  const passwordInput=await unique(page.getByPlaceholder('请输入登录密码',{exact:true}),'登录密码')
  await passwordInput.fill(password)
  await page.getByRole('button',{name:'登录',exact:true}).click()
  const end=Date.now()+20000
  while(Date.now()<end){
    if(selectors?.loginError){
      const error=visible(page.locator(selectors.loginError)).first()
      if(await error.isVisible().catch(()=>false)){
        const text=(await error.innerText().catch(()=>''))||''
        return {kind:'rejected',text}
      }
    }
    if(leftLogin(page.url()))return {kind:'left'}
    await page.waitForTimeout(250)
  }
  return {kind:'timeout'}
}
async function loginExpectedSuccess(page,d,selectors,user,password){
  await enterLogin(page)
  const outcome=await attemptLogin(page,user,password,selectors||{})
  ensure(outcome.kind!=='timeout','登录结果未在超时内出现')
  assert(outcome.kind!=='rejected','登录被拒绝')
  const session=await statusOn(page)
  assert(usableSession(session),'登录后未建立可用会话')
  return session
}
async function loginExpectedRejected(page,d,selectors,user,password,expectedText){
  await enterLogin(page)
  const outcome=await attemptLogin(page,user,password,selectors)
  assert(outcome.kind==='rejected','未捕获到明确拦截提示')
  assert(outcome.text.trim()&&(!expectedText||outcome.text.includes(expectedText)),'拦截提示与预期不符或为空')
  assert(isLoginPath(page.url()),'失败登录后离开了统一登录页')
  const session=await statusOn(page)
  assert(noSession(session),'失败登录后仍检测到登录会话')
}
function apiResponse(page,method,pathname){
  return page.waitForResponse(response=>{
    try{
      const url=new URL(response.url())
      return response.request().method()===method&&url.origin===origin&&url.pathname===apiPrefix+pathname
    }catch{return false}
  },{timeout:20000})
}
async function sendCode(page,d,selectors){
  await visible(page.getByText('忘记密码？',{exact:true})).first().click()
  const email=await unique(page.locator(selectors.forgotEmail),'绑定邮箱')
  await email.fill(d.normalEmail)
  const pending=apiResponse(page,'POST','/portal/home/password/forgot/send-code')
  await (await unique(page.locator(selectors.sendCode),'获取验证码')).click()
  const response=await pending
  let body=null
  try{body=await response.json()}catch{}
  const status=response.status()
  if([404,405,501].includes(status))throw new Stop('邮箱验证码入口未上线或未开放')
  assert(status===200&&api.verify('2.1',body),'发送验证码业务结果不符')
  return {http:status,code:body?.code}
}
async function submitReset(page,selectors,code,passwords){
  await (await unique(page.locator(selectors.code),'验证码')).fill(code)
  await (await unique(page.locator(selectors.newPassword),'新密码')).fill(passwords.next)
  await (await unique(page.locator(selectors.confirmPassword),'确认密码')).fill(passwords.next)
  const pending=apiResponse(page,'POST','/portal/home/password/reset')
  await (await unique(page.locator(selectors.resetSubmit),'确认重置')).click()
  const response=await pending
  const key=response.request().headers()['idempotency-key']
  assert(isUuidV4(key),'重置请求缺少有效幂等键')
  const payload=response.request().postDataJSON()
  assert(payload&&typeof payload.newPassword==='string'&&payload.newPassword!==passwords.next,'新密码未按文档加密传输')
  assert(typeof payload.confirmPassword==='string'&&payload.confirmPassword!==passwords.next,'确认密码未按文档加密传输')
  let body=null
  try{body=await response.json()}catch{}
  const status=response.status()
  if([404,405,501].includes(status))throw new Stop('重置密码入口未上线或未开放')
  assert(status===200&&api.verify('2.2',body),'重置密码业务结果不符')
  return {http:status,code:body?.code}
}
async function backToLogin(page,selectors,timeout=40000){
  const end=Date.now()+timeout
  while(Date.now()<end){
    if(isLoginPath(page.url()))return true
    if(await visible(page.getByPlaceholder('请输入手机号',{exact:true})).first().isVisible().catch(()=>false))return true
    await page.waitForTimeout(250)
  }
  return false
}
async function loginGuards(ctx){
  const wrong=await ctx.fresh()
  try{
    await loginExpectedRejected(wrong.page,ctx.d,ctx.selectors,ctx.d.normalUser,'Smk02-wrong-0000',ctx.d.expected?.wrongPasswordError)
  }finally{await wrong.context.close().catch(()=>{})}
  const disabled=await ctx.fresh()
  try{
    await loginExpectedRejected(disabled.page,ctx.d,ctx.selectors,ctx.d.disabledUser,ctx.pw.disabled,ctx.d.expected?.disabledError)
  }finally{await disabled.context.close().catch(()=>{})}
}
async function passwordReset(ctx){
  const forgot=await ctx.fresh()
  await enterLogin(forgot.page)
  const capture=api.capture(forgot.page)
  ctx.captures=ctx.captures||[]
  ctx.captures.push(capture)
  await sendCode(forgot.page,ctx.d,ctx.selectors)
  // The reset form has not been submitted yet: the original password must still work.
  const old=await ctx.fresh()
  await loginExpectedSuccess(old.page,ctx.d,ctx.selectors,ctx.d.normalUser,ctx.pw.normal)
  ctx.progress('等待本轮邮箱验证码')
  const value=ctx.requestCode?await ctx.requestCode():await waitForCode(ctx.codeFile)
  ensure(value,'验证码已取消或超时，未提交重置')
  const code=parseCode(value)
  ctx.progress('验证重置结果和原会话')
  const before=await statusOn(old.page)
  assert(usableSession(before),'重置前原在线会话不可用')
  await submitReset(forgot.page,ctx.selectors,code,ctx.pw)
  const after=await statusOn(old.page)
  assert(sessionEndedOrDisabled(after),'重置后原在线会话仍可用')
  await old.page.reload({waitUntil:'domcontentloaded'})
  assert(await backToLogin(old.page,ctx.selectors),'重置后原在线页面未退出登录')
  const oldTry=await ctx.fresh()
  try{
    await loginExpectedRejected(oldTry.page,ctx.d,ctx.selectors,ctx.d.normalUser,ctx.pw.normal,'')
  }finally{await oldTry.context.close().catch(()=>{})}
  const next=await ctx.fresh()
  await loginExpectedSuccess(next.page,ctx.d,ctx.selectors,ctx.d.normalUser,ctx.pw.next)
  ctx.newSession=next
  const events=await api.settle(capture.events)
  ctx.captured=events
  const counts={}
  for(const event of events)counts[event.id]=(counts[event.id]||0)+1
  assert(counts['2.1']>=1&&counts['2.2']>=1,'未观察到本轮发送验证码与重置请求')
  for(const event of events)if(api.writes.includes(event.id))assert(event.http===200&&event.code===200,'页面写请求业务结果不符')
  ctx.writeCounts=counts
}
async function prepareSession(ctx){
  const session=await ctx.fresh()
  await loginExpectedSuccess(session.page,ctx.d,ctx.selectors,ctx.d.normalUser,ctx.pw.normal)
  ctx.normalSession=session
  return session
}
async function execute(ctx){
  const checks=[],events=[]
  const {mode,progress,d}=ctx
  let current='初始化'
  try{
    if(mode==='api'){
      current='接口会话准备'
      progress(current)
      const session=await prepareSession(ctx)
      checks.push('接口会话 · Playwright 后台登录准备')
      current='接口只读复核'
      for(const id of await api.runRead(session.page.request,checks,{canLogin:true}))events.push({id,http:200,business:true})
      return {status:'阻塞',evidence:'接口模式仅完成已文档化只读节点 1.1/1.2；2.1/2.2 未重放，且登录提交接口未收录，不能判定整条用例通过',checks,events,missing:['接口模式未覆盖发送验证码、重置密码、旧/新密码登录与原会话失效'],category:'执行条件'}
    }
    for(const [index,name] of recipe.entries()){
      current=(index+1)+' · '+recipeTitles[name]
      progress(current)
      if(name==='loginGuards')await loginGuards(ctx)
      else await passwordReset(ctx)
      checks.push(current+' · Playwright 核验通过')
    }
    if(ctx.writeCounts){
      checks.push('页面写请求 2.1×'+ctx.writeCounts['2.1']+'、2.2×'+ctx.writeCounts['2.2']+' 已保留并核验')
    }
    if(mode==='combined'){
      current='接口只读复核'
      progress(current)
      const session=ctx.newSession
      ensure(session,'缺少重置后的登录会话')
      for(const id of await api.runRead(session.page.request,checks,{canLogin:true}))events.push({id,http:200,business:true})
    }
    return {status:'通过',evidence:'异常登录被拦截；原密码在重置前仍可用；重置后旧密码失效、新密码可登录、原在线会话已下线。'+(mode==='ui'?'':'另完成 1.1/1.2 只读接口复核。'),checks,events,missing:[]}
  }catch(e){
    const mismatch=e instanceof Fail||e instanceof api.ApiAssertion
    const hint=mismatch?e.message:'执行条件或页面未就绪：'+(e instanceof Stop?e.message:'后台浏览器、资料或定位异常')
    return {status:mismatch?'失败':'阻塞',evidence:current+' · '+hint,checks,events,missing:[current+' · '+hint],category:mismatch?'业务偏差':'执行条件'}
  }finally{
    for(const capture of ctx.captures||[]){
      try{capture.stop()}catch{}
    }
  }
}
async function run(_page,{progress=()=>{},mode='combined',workflow,fields,requestCode}={}){
  const contexts=[]
  let browser
  try{
    let d,pw
    if(fields){
      const selectors={
        loginError:'.el-message--error, .el-form-item__error, [role="alert"]',
        forgotEmail:'input[placeholder="请输入账号绑定的邮箱"]',
        sendCode:'button:text-is("获取验证码")',
        code:'input[placeholder="6 位数字验证码"]',
        newPassword:'input[placeholder="至少 8 位，同时包含字母和数字"]',
        confirmPassword:'input[placeholder="请再次输入新密码"]',
        resetSubmit:'button:text-is("确认重置")'
      }
      d=validateInput({normalUser:fields.normalUser,normalEmail:fields.normalEmail,disabledUser:fields.disabledUser,selectors},{apiOnly:mode==='api'})
      pw=credentials({DSH_SMK02_NORMAL_PASSWORD:fields.normalPassword,DSH_SMK02_DISABLED_PASSWORD:fields.disabledPassword,DSH_SMK02_NEW_PASSWORD:fields.next},{apiOnly:mode==='api'})
      ensure(mode==='api'||typeof requestCode==='function','需要本轮验证码输入窗口')
    }else{
    ensure(process.env.DSH_SMK02_AUTHORIZED==='1','SMK-02 涉及发送验证码、重置密码与改密后登录验证，需获得明确授权后以 DSH_SMK02_AUTHORIZED=1 运行；本次未启动浏览器、未发出请求')
    ensure(['ui','api','combined'].includes(mode),'执行模式无效')
    const file=localInput()
    ensure(path.isAbsolute(file)&&fs.existsSync(file),'缺少本机资料。请配置 Documents/DSH/SMK02.local.json 或 DSH_SMK02_INPUT 绝对路径')
    d=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))
    validateInput(d,{apiOnly:mode==='api'})
    pw=credentials(process.env,{apiOnly:mode==='api'})
    if(mode!=='api')codeFile(process.env)
    }
    const names=workflow?workflow.ui.map(x=>x.actions?.[0]?.selector):recipe
    ensure(JSON.stringify(names)===JSON.stringify(recipe),'阶段缺失或顺序错误')
    const {chromium}=require('playwright')
    browser=await chromium.launch({channel:'msedge',headless:true})
    const fresh=async()=>{
      const context=await browser.newContext({serviceWorkers:'block',acceptDownloads:false})
      contexts.push(context)
      await context.route('**/*',route=>{
        try{return new URL(route.request().url()).origin===origin?route.continue():route.abort()}catch{return route.abort()}
      })
      const page=await context.newPage()
      page.setDefaultTimeout(15000)
      page.setDefaultNavigationTimeout(35000)
      return {context,page}
    }
    return await execute({mode,progress,d,pw,fresh,selectors:d.selectors,requestCode,codeFile:process.env.DSH_SMK02_CODE_FILE})
  }catch(e){
    const hint=e instanceof Fail?e.message:'执行条件未就绪：'+(e instanceof Stop?e.message:'后台浏览器或资料初始化失败')
    return {status:e instanceof Fail?'失败':'阻塞',evidence:hint,checks:[],missing:[hint],category:e instanceof Fail?'业务偏差':'执行条件'}
  }finally{await Promise.allSettled(contexts.map(context=>context.close()));await browser?.close().catch(()=>{})}
}
module.exports={site,apiBase,recipe,recipeTitles,flow,run,validateInput,credentials,parseCode,isUuidV4,makeIdempotencyKey,encryptPassword,publicKeyObject,noSession,usableSession,sessionEndedOrDisabled}
