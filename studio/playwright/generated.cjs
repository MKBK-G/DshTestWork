// Compile a constrained instruction list from stored cases, never run source from the page.
const registry=require('../../src/run-modes.json')
const {site}=require('./smk05.cjs')
const {apiRoot}=require('../execution.cjs')
const {isDeepStrictEqual}=require('node:util')
const {nameOf}=require('../fixture-refs.cjs')
const route=p=>{
 if(p==='门户首页-prototype.html')return site
 if(!/^\/model-hub-admin\/[\w/-]*$/.test(p)&&!p?.startsWith(site))return
 const u=new URL(p,site)
 if(u.href.startsWith(site)&&!u.search&&!u.hash)return u.href
}
const scripts=require('./scripts.cjs')
const shared=require('./accounts.cjs')
function compile(c,s,p){
 const saved=c.automationScripts
 if(saved){
   try{c=scripts.bind(c,p,saved)}
   catch(e){return {info:{id:c.id,version:p.version,custom:true,modes:[],ui:[],api:[],error:e.message}}}
 }
 const id=c.id,version=p.version,ui=[],api=[],pages=[],requests=[],modes=[]
 const info={id,version,ui,api,modes,scope:'按用例顺序生成。未绑定的步骤需在编辑用例或 DSH 对话中补齐。'}
 if(saved){info.custom=true;info.scriptId=scripts.digest(saved)}


 const scenario=require('./suite/spec.json')[id]
 if(scenario){
  if(version!==scenario.version||!saved||!isDeepStrictEqual(saved,scripts.generate({...c,bindings:{}},p))){
   info.error='版本或脚本变更，需重新评审';return {info}
  }
  info.ui=saved.ui.map(x=>x.node+' '+x.instruction)
  info.api=saved.api.map(x=>x.node+' '+x.method+' '+x.path+' '+x.transport)
  const roles=nodes=>nodes.map(n=>({account:({biz:'enterprise',ops:'operations'})[n.role]}))
  info.accountRoles=shared.required(roles(saved.ui),roles(saved.api))
  info.modes=['ui','api','combined'];info.default='combined'
  info.scope='桌面仅只读前置检查，完整链路限隔离回放。'+scenario.risk
  return {info,workflow:saved,pages:info.ui,requests:info.api}
 }
 if(id==='SMK-03'){
  if(version!=='ba38fb7182459be7'||!saved||!isDeepStrictEqual(saved,scripts.generate({...c,bindings:{}},p))){
    info.error='SMK-03 版本、节点或脚本变更，需重新生成和评审';return {info}
  }
  info.ui=saved.ui.map(x=>x.node+' '+x.visible)
  info.api=saved.api.map(x=>x.node+' '+x.method+' '+x.path+' '+x.when)
  info.modes=['ui','api','combined'];info.default='combined'
  info.accountRoles={ui:['operations'],api:['operations'],combined:['operations']}
  info.scope='运营端查重和匿名表单；真实上传、验证码、协议确认与提交尚未接通。独立接口只读查重，不计整体验收。'
  return {info,workflow:saved,pages:info.ui,requests:info.api}
 }
 if(saved&&id==='SMK-01'&&version==='fdc399afb92d8150'){
   const base=scripts.generate({...c,bindings:{}},p)
   if(!isDeepStrictEqual(saved,base)){
     info.error='三端登录脚本未完整绑定，请重新生成并核对 5 个页面和 4 个接口节点'
     return {info}
   }
   info.ui=saved.ui.map(x=>x.node+' · '+x.visible)
   info.api=saved.api.map(x=>x.node+' · '+x.path+' · '+x.when)
   info.scope='三个独立会话，后台登录，不发送短信。接口模式使用本轮会话独立查询。'
   info.modes=['ui','api','combined'];info.default='combined'
   return {info,login:true,pages:info.ui,requests:info.api}
 }
 if(saved&&id==='SMK-05'&&version==='f5d529db391e34e8'&&saved.ui.some(x=>x.actions.some(a=>a.type==='stage'))){
   const base=scripts.generate({...c,bindings:{}},p)
   const normalized={...saved,api:saved.api.map((x,i)=>({...x,expect:base.api[i].expect}))}
   if(!isDeepStrictEqual(normalized,base)||saved.api.some(x=>x.expect.code!==200||Object.keys(x.expect).length!==1)){
     info.error='专用阶段与已审核链路不一致，需重新生成或复核动作与断言'
     return {info}
   }
   info.ui=saved.ui.map(x=>x.node+' '+x.visible)
   info.api=saved.api.map(x=>x.node+' '+x.method+' '+x.path+' · '+x.when)
   info.modes=['ui','api','combined'];info.default='combined'
   info.scope='六阶段页面操作及本轮接口核验，已完成的写入不重放'
   return {info,workflow:saved,pages:info.ui,requests:info.api}
 }
 if(saved&&id==='SMK-02'&&version==='478cea182b51bfa6'&&saved.ui.some(x=>x.actions.some(a=>a.type==='stage'))){
    const base=scripts.generate({...c,bindings:{}},p)
    if(!isDeepStrictEqual(saved,base)){
      info.error='SMK-02 专用脚本与已审核版本不一致，需重新生成或复核动作与断言'
      return {info}
    }
    info.ui=saved.ui.map(x=>x.node+' '+x.visible)
    info.api=saved.api.map(x=>x.node+' '+x.method+' '+x.path+' · '+x.when)
    info.modes=['ui','api','combined'];info.default='combined'
    info.scope='异常登录拦截与忘记密码闭环；发送验证码和重置仅在明确授权后由页面触发，接口模式只重放 1.1/1.2'
    return {info,workflow:saved,pages:info.ui,requests:info.api}
  }
  if(!saved&&id==='SMK-02'&&version==='478cea182b51bfa6'){
    const base=scripts.generate({...c,bindings:{}},p)
    info.ui=base.ui.map(x=>x.node+' '+x.visible)
    info.api=base.api.map(x=>x.node+' '+x.method+' '+x.path+' · '+x.when)
    info.modes=['ui','api','combined'];info.default='combined'
    info.scope='异常登录拦截与忘记密码闭环；真实执行需另行授权，接口模式仅重放 1.1/1.2'
    return {info,workflow:base,pages:info.ui,requests:info.api}
  }
  if(saved&&id==='SMK-06'&&version==='4b8a466d17246fd0'&&saved.ui.some(x=>x.actions.some(a=>a.type==='stage'))){
    const base=scripts.generate({...c,bindings:{}},p)
    if(!isDeepStrictEqual(saved,base)){
      info.error='SMK-06 专用脚本与已审核版本不一致，需重新生成或复核动作与断言'
      return {info}
    }
    info.ui=saved.ui.map(x=>x.node+' '+x.visible)
    info.api=saved.api.map(x=>x.node+' '+x.method+' '+x.path+' · '+x.when)
    info.modes=['ui','api','combined'];info.default='combined'
    info.accountRoles={ui:['enterprise'],api:['enterprise'],combined:['enterprise']}
    info.scope='企业工作台加载、能力数量与开始创作入口只读核对；管理员工作台按账号条件核对'
    return {info,workflow:saved,pages:info.ui,requests:info.api}
  }
  if(!saved&&id==='SMK-06'&&version==='4b8a466d17246fd0'){
    const base=scripts.generate({...c,bindings:{}},p)
    info.ui=base.ui.map(x=>x.node+' '+x.visible)
    info.api=base.api.map(x=>x.node+' '+x.method+' '+x.path+' · '+x.when)
    info.modes=['ui','api','combined'];info.default='combined'
    info.accountRoles={ui:['enterprise'],api:['enterprise'],combined:['enterprise']}
    info.scope='企业工作台加载、能力数量与开始创作入口只读核对；管理员工作台按账号条件核对'
    return {info,workflow:base,pages:info.ui,requests:info.api}
  }
  if(saved&&id==='SMK-09'&&version==='834a879289c72fdd'&&saved.ui.some(x=>x.actions.some(a=>a.type==='stage'))){
    const base=scripts.generate({...c,bindings:{}},p)
    if(!isDeepStrictEqual(saved,base)){
      info.error='SMK-09 专用脚本与已审核版本不一致，需重新生成或复核动作与断言'
      return {info}
    }
    info.ui=saved.ui.map(x=>x.node+' '+x.visible)
    info.api=saved.api.map(x=>x.node+' '+x.method+' '+x.path+' · '+x.when)
    info.modes=['ui','api','combined'];info.default='combined'
    info.accountRoles={ui:['enterprise'],api:['enterprise'],combined:['enterprise']}
    info.scope='AI 文本生成对话与费用中心消耗明细；1.2 新建会话和 2.1 流式对话写入仅由授权页面各触发一次，接口模式只重放只读节点'
    return {info,workflow:saved,pages:info.ui,requests:info.api}
  }
  if(!saved&&id==='SMK-09'&&version==='834a879289c72fdd'){
    const base=scripts.generate({...c,bindings:{}},p)
    info.ui=base.ui.map(x=>x.node+' '+x.visible)
    info.api=base.api.map(x=>x.node+' '+x.method+' '+x.path+' · '+x.when)
    info.modes=['ui','api','combined'];info.default='combined'
    info.accountRoles={ui:['enterprise'],api:['enterprise'],combined:['enterprise']}
    info.scope='AI 文本生成对话与费用中心消耗明细；1.2 新建会话和 2.1 流式对话写入仅由授权页面各触发一次，接口模式只重放只读节点'
    return {info,workflow:base,pages:info.ui,requests:info.api}
  }
  if(saved&&id==='SMK-07'&&version==='74e5cadb1f834d96'&&saved.ui.some(x=>x.actions.some(a=>a.type==='stage'))){
    const base=scripts.generate({...c,bindings:{}},p)
    if(!isDeepStrictEqual(saved,base)){
      info.error='SMK-07 专用脚本与已审核版本不一致，需重新生成或复核动作与断言'
      return {info}
    }
    info.ui=saved.ui.map(x=>x.node+' '+x.visible)
    info.api=saved.api.map(x=>x.node+' '+x.method+' '+x.path+' · '+x.when)
    info.modes=['ui','api','combined'];info.default='combined'
    info.accountRoles={ui:['enterprise','operations'],api:['enterprise','operations'],combined:['enterprise','operations']}
    info.scope='AI 图片生成与计费链路；1.2 生图写入仅由授权页面触发一次，接口模式仅重放只读节点'
    return {info,workflow:saved,pages:info.ui,requests:info.api}
  }
  if(!saved&&id==='SMK-07'&&version==='74e5cadb1f834d96'){
    const base=scripts.generate({...c,bindings:{}},p)
    info.ui=base.ui.map(x=>x.node+' '+x.visible)
    info.api=base.api.map(x=>x.node+' '+x.method+' '+x.path+' · '+x.when)
    info.modes=['ui','api','combined'];info.default='combined'
    info.accountRoles={ui:['enterprise','operations'],api:['enterprise','operations'],combined:['enterprise','operations']}
    info.scope='AI 图片生成与计费链路；1.2 生图写入仅由授权页面触发一次，接口模式仅重放只读节点'
    return {info,workflow:base,pages:info.ui,requests:info.api}
  }
  if(!saved&&Object.hasOwn(registry,id)){
   const r=registry[id],ok=r.version===version
   const gov=id==='SMK-05'
   info.scope=!ok?'用例已变更，需重新核对专用脚本':gov?'后台 Playwright 六阶段复查，接口框架执行只读查询。':'已绑定门户只读脚本'
   if(ok){modes.push(...r.modes);info.default=r.default}
   ui.push(...(gov?require('./smk05.cjs').recipe:r.modes.includes('ui')?[c.steps,c.expected]:['无页面步骤']))
   api.push(...(gov?require('./chain.cjs').nodes.map(n=>n.join(' ')):r.modes.includes('api')?['GET 门户首页 · HTTP 200']:['无接口步骤']))
   return {info}
  }
  const steps=c.prototypePath.steps
  // Explicit inline syntax is a fallback for newly imported cases without mapped paths.
  let unresolved=false
  const lines=String(c.steps||'').split(/\n/).map(l=>l.replace(/^\s*\d+[、.)）]\s*/,'').trim()).filter(Boolean)
  const ops=c.apiChain.flatMap(stage=>stage.operations)
  for(const [i,st] of steps.entries()){
    let b=c.bindings?.ui?.[i]
    const click=st.action.match(/^点击(?:页头)?「([^」]+)」$/)
    const seen=st.action.match(/^(?:核对|可见|查看)「([^」]+)」$/)
    if(!b&&route(st.path)&&(click||seen)){
      const text=seen?.[1]||(click[1]==='登录'?'统一登录':null)
      if(text){
        pages.push({account:shared.roleFor(st.role,st.path),url:route(st.path),actions:click?[{type:'click',text:click[1]}]:[],text})
        ui.push(st.title+' · '+st.action+' · 断言可见「'+text+'」')
        continue
      }
    }
    const url=b?.navigate?route(b.url||st.path):null
    const ok=b&&!b.html&&b.path===st.path&&b.action===st.action&&(i||url)&&(!b.navigate||url)&&typeof b.visible==='string'&&b.visible.trim()&&Array.isArray(b.actions||[])&&(b.actions||[]).every(a=>['click','fill','upload'].includes(a.type)&&a.selector)
    ui.push(st.title+' · '+st.action+(ok?' · 断言可见 '+b.visible:' · 待补测试站路径、操作或可见断言'))
    if(ok)pages.push({account:shared.roleFor(st.role,url||st.path),url,actions:b.actions||[],visible:b.visible})
  }
  if(!steps.length&&!ops.length){
    for(const l of lines){
      const path=/^打开门户(?:首页)?$/.test(l)?[l,'/model-hub-admin/']:l.match(/^打开\s*(\/model-hub-admin\/[\w/-]*)$/)
      const click=l.match(/^点击「([^」]+)」$/)
      const get=l.match(/^(GET \/[a-zA-Z0-9_/-]+)$/)
      if(get){ops.push(get[1]);continue}
      if(path&&route(path[1]))pages.push({account:shared.roleFor(null,path[1]),url:route(path[1]),actions:[]})
      else if(click&&pages.length)pages.at(-1).actions.push({type:'click',text:click[1]})
      else {unresolved=true;ui.push(l+' · 待关联原型与操作');pages.length=0;break}
      ui.push(l)
    }
    const expect=c.expected?.trim().match(/^可见「([^」]+)」$/)
    if(pages.length&&expect){pages.at(-1).text=expect[1];ui.push(c.expected)}
    else if(pages.length){unresolved=true;ui.push('缺少可见文案断言');pages.length=0}
  }
  const aliases=new Set()
  for(const [i,key] of ops.entries()){
    const b=c.bindings?.nodes?.[i]??c.bindings?.api?.[key]
    const meta=p.api[i]||require('../../src/api-reference.json').operations.find(o=>o.method+' '+o.path===key)
    const [method,path]=key.split(' ')
    const read=method==='GET'||(method==='POST'&&/\/(page|list|statistics)$/.test(path))
    let reason=''
    if(!meta||meta.known===false)reason='未匹配文档'
    else if(meta.uiOnly||/mail-record/i.test(key))reason='仅通过运营端页面验证'
    else if(!read||!/^\/[\w/-]+$/.test(path)||/delete|logout|reset|send|create|update|remove|export/i.test(path))reason='需专用脚本确认业务操作'
    else if(!saved&&ops.indexOf(key)!==i)reason='重复调用需独立参数'
    else if(saved&&method==='GET'&&saved.api[i].params.some(k=>!new URLSearchParams(saved.api[i].query).get(k)))reason='待补查询参数'
    else if(saved&&method==='POST'&&saved.api[i].params.some(k=>b?.body?.[k]==null))reason='待补请求体参数'
    else if(!b||!Object.keys(b.expect||{}).length)reason='缺少业务断言'
    else if(b.path&&(b.path.split('?')[0]!==path||/[#\\]/.test(b.path)))reason='请求路径与文档不一致'
    else if(method==='GET'&&b.body||meta.required?.some(k=>b.body?.[k]==null))reason='核对必填参数'
    else if(b.as&&aliases.has(b.as))reason='重复的提取变量'
    else for(const [m,k] of JSON.stringify([b.path,b.body]).matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)){
      if(!nameOf(m)&&!aliases.has(k.split('.')[0]))reason='缺少上游变量 '+k
    }
    api.push(key+' · '+(reason||'HTTP '+(b.status||200)+' · 校验 '+Object.keys(b.expect).join('、')))
    if(!reason){requests.push({account:shared.roleFor(saved?.api[i]?.role,path),key,method,path,...{body:b.body,query:b.path?.slice(path.length),as:b.as,expect:b.expect,status:b.status||200}});aliases.add('previous');if(b.as)aliases.add(b.as)}
  }
  if(!ui.length)ui.push('未关联原型操作路径')
  if(!api.length)api.push('未关联接口链路')
  const ready=!unresolved&&apiRoot(s.settings)&&c.expected?.trim()&&c.id!=='SMK-11'
  if(ready&&pages.length&&(!steps.length||pages.length===steps.length))modes.push('ui')
  if(ready&&requests.length&&requests.length===ops.length)modes.push('api')
  if(modes.length===2)modes.push('combined')
  info.default=modes.at(-1)
  if(!ready)info.scope=unresolved?'尚有步骤未解析，请在编辑用例中补充链路。':c.id==='SMK-11'?'跨账号及邮件操作需专用执行器，邮件仅走页面。':'请核对测试环境和预期结果'
  info.accountRoles=shared.required(pages,requests)
  return {info,pages,requests,bound:c}
}
// Recover only a strict locator collision with exactly one visible match.
// Resolve before acting, never click twice or change a business assertion.
async function uniqueVisible(loc,step,checks){
 if(await loc.count()<=1)return loc
 const visible=loc.filter({visible:true})
 if(await visible.count()!==1)throw Error('ambiguous')
 checks.push('页面步骤 '+step+' · 自动排除隐藏的重复定位，已重新定位唯一可见元素')
 return visible
}
async function run(program,c,s,mode,progress,accounts){
 const checks=[],vars=new Map()
 const sessions=shared.sessions(accounts,apiRoot(s.settings),progress)
 const result=(status,evidence)=>({status,evidence,checks,missing:status==='通过'?[]:[evidence]})
 try{
   if(!apiRoot(s.settings)||!program.info.modes.includes(mode))return result('阻塞','当前模式未完成绑定')
   c=program.bound||c
   const partial={...c,apiChain:mode==='ui'?[]:c.apiChain,prototypePath:mode==='api'?{steps:[]}:c.prototypePath}
   const materials=require('../fixture-input.cjs').prepare(partial,{...s.settings,prototypeUrl:site},true)
   const value=x=>typeof x!=='string'?x:x.replace(/\{\{\s*([\w.]+)\s*\}\}/g,(m,k)=>{
     if(nameOf(m)&&materials)return materials.value(m)
     const [a,...path]=k.split('.')
     const v=path.reduce((o,f)=>o&&Object.hasOwn(o,f)?o[f]:undefined,vars.get(a))
     if(v==null||typeof v==='object')throw Error()
     return String(v)
   })
   if(mode!=='ui')for(const r of program.requests){
     progress('接口 · '+r.key)
     const root=apiRoot(s.settings)
     const url=new URL(root+r.path.slice(1)+(r.query?value(r.query):''))
     if(!root||!url.href.startsWith(root)||url.hash)throw Error()
     const session=r.account?await sessions.get(r.account):undefined
     const request=()=>{
       const options={method:r.method,body:r.body?JSON.stringify(r.body,(_,v)=>value(v)):undefined}
       if(session)return session.request(url,options)
       return fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(12000),headers:{'content-type':'application/json'}})
     }
     let response
     try{response=await request()}catch(e){
       if(r.method!=='GET'||!['TimeoutError','TypeError'].includes(e.name))throw e
       progress('只读查询异常，重试一次')
       response=await request()
       checks.push(r.key+' · 只读请求重试一次')
     }
     if(response.status>=500&&response.status!==r.status)return result('阻塞',r.key+' HTTP '+response.status)
     if([401,403].includes(response.status))return result('阻塞','接口身份未就绪')
     if(response.status!==r.status)return result('失败',r.key+' HTTP '+response.status)
     const data=await response.json()
     for(const [k,v] of Object.entries(r.expect))if(!isDeepStrictEqual(k.split('.').reduce((a,b)=>a?.[b],data),v))return result('失败',r.key+' 断言不符 '+k)
     vars.set('previous',data);if(r.as)vars.set(r.as,data)
     checks.push(r.key+' · 状态与业务字段一致')
   }
   if(mode!=='api'){
     for(const [i,b] of program.pages.entries()){
       const {page}=await sessions.get(b.account)
       progress('页面步骤 '+(i+1))
       if(b.url&&!(await page.goto(b.url,{waitUntil:'domcontentloaded'}))?.ok())throw Error()
       for(const a of b.actions){
         if(!page.url().startsWith(site))throw Error()
         const loc=await uniqueVisible(a.text?page.getByText(a.text,{exact:true}):page.locator(a.selector),i+1,checks)
         if(a.type==='click')await loc.click()
         else if(a.type==='fill')await loc.fill(value(a.value))
         else await loc.setInputFiles(materials.file(a.value))
       }
       if(b.visible||b.text){
         const loc=b.text?page.getByText(b.text,{exact:true}):page.locator(b.visible)
         await (await uniqueVisible(loc,i+1,checks)).waitFor({state:'visible'})
         checks.push('页面步骤 '+(i+1)+' · 可见性断言通过')
       }
     }
   }
   return checks.length?result('通过','已完成 '+checks.length+' 项脚本核验'):result('阻塞','没有可执行断言')
 }catch{return result('阻塞','请核对数据、网络、只读权限或页面定位。已完成 '+checks.length+' 项')}
 finally{await sessions.close()}
}
module.exports={compile,run}
