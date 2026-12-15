const {randomUUID}=require('node:crypto')
const {read,db,save}=require('./store.cjs')
const portal='https://tec.vlanddigital.com/model-hub-admin/'
const service='https://tec.vlanddigital.com/model-hub-api/admin-api/'
const validSite=s=>s.environment==='测试环境'&&[portal,portal.slice(0,-1)].includes(s.baseUrl)
const apiRoot=s=>validSite(s)?service:''
const tasks=text=>String(text||'').split(/\n+(?=\s*(?:\d+[.、)）]|[-•]\s))/).map(x=>x.trim().replace(/^(?:\d+[.、)）]|[-•])\s*/,'')).filter(Boolean)
const versioned=(x,p)=>x.id===p.id&&x.rev===p.rev&&x.version===p.version
const categories=['前置数据','身份权限','环境网络','页面定位','接口链路','执行工具','需求差异','业务偏差','其他']
function reference(id){
 const row=db.prepare("SELECT body FROM logs WHERE id=? AND json_valid(body) AND json_extract(body,'$.mode')='人工执行' ORDER BY rowid DESC LIMIT 1").get(id)
 const last=row&&JSON.parse(row.body)
 return last?.status==='通过'&&last.reference?last.reference:''
}
function describe(c,s,p){
 const ops=p.api.filter(x=>!x.uiOnly)
 const steps=tasks(c.steps),expected=tasks(c.expected)
 const pre=(c.precondition||'').split(/(?:^|\n)\s*原表记录/)[0].trim()
 const deps=[...new Set(pre.match(/\b[A-Z]{2,10}-\d+\b/g)||[])].filter(id=>id!==c.id).map(id=>{
   const source=s.cases.find(t=>t.id===id)
   return {id,exists:!!source,reference:source?.status==='passed'?reference(id):''}
 })
 const requirements=[...(pre?[pre]:['已确认本用例无需额外前置条件']), '已核对测试环境、执行身份及操作范围']
 const issues=[],guidance=[]
 const points=c.workflow?.metric==='pointsConsumption'
 if(c.workflow?.metric==='governmentCompanyVisible'){
   guidance.push('先核实申请、审核与机关归属。复用已绑定企业时不要重复提交。政府端进入「企业信息查看」，确认当前机关和目标企业行。')
   for(const key of ['POST /ops/company/edit','GET /ops/company/{id}','GET /government/company/page'])
     if(!ops.some(n=>n.key===key))issues.push('缺少 '+key)
   if(!c.prototypePath.steps.some(s=>s.role==='gov'&&s.route==='government/enterprise-information'))issues.push('缺少政府端企业信息查看页面')
 }
 if(points){
   requirements.splice(0,1,...tasks(pre))
   guidance.push('先核对机关和政府管理员，再申请、审核、编辑。只处理本轮专用对象。邮件只在运营端邮件记录页查看发送状态。','使用独立角色会话，以同一企业、同一自然月、同一模型范围的消耗积分为准。若统计尚未同步，先等刷新再核对。')
   for(const key of ['POST /ops/company/edit','GET /ops/company/{id}','POST /government/model-usage-statistics/company-usage-detail/page','POST /enterprise/usage-analysis/statistics'])
    if(!ops.some(n=>n.key===key))issues.push('缺少 '+key)
   issues.push('登录提交未收录，政府与企业身份须在页面分别确认','申请验证、审核和编辑需通过页面操作，禁止重复提交')
 }
 if(!pre)issues.push('原用例未列前置条件，请核实是否适用')
 if(!steps.length||!expected.length)issues.push('缺少操作步骤或预期结果')
 if(deps.some(d=>!d.reference))issues.push('前置用例未提供可追溯的本轮数据，须人工核实')
 if(!validSite(s.settings))issues.push('未选择已核实的测试站点')
 if(ops.length&&ops.some(x=>!x.assertion||!x.known))issues.push('接口参数传递和业务断言待核对')
 if(p.pages.length&&p.pages.some(x=>!x.bound))issues.push('缺少真实页面动作、定位或可见断言')
 if(ops.length&&new Set(ops.map(x=>x.key)).size!==ops.length)issues.push('存在同名接口多次调用，请按节点分别核对参数')
 if(!ops.length)issues.push('未列接口链路，需确认是否适用')
 if(!p.pages.length)issues.push('未列 UI 链路，需确认是否适用')
 let ui=false
 try{ui=!!require('playwright').chromium}catch{}
 const api=typeof fetch==='function'&&typeof AbortSignal.timeout==='function'
 return {steps,expected,pre,requirements,deps,guidance,issues,categories,ui,api,points,chains:require('./chains.cjs').chains(c),site:validSite(s.settings)?portal:'',apiRoot:apiRoot(s.settings),environment:s.settings.environment,
  referenceRequired:['SMK-03','SMK-05'].includes(c.id),uiCount:p.pages.filter(x=>x.bound).length,apiCount:ops.filter(x=>x.known).length,assertCount:ops.filter(x=>x.assertion).length,apiTotal:ops.length}
}
function fresh(x){
 const s=read(),c=s.cases.find(k=>k.id===x.id)
 if(!c)throw Error('用例已删除或编号错误')
 const p=require('./flow.cjs').plan(c,s)
 if(!versioned(x,p))throw Error('方案或数据版本已更新，请关闭后重新检查')
 return {s,c,p}
}
async function toolChecks(site){
 const t={ui:false,api:false,web:false,service:false}
 // No tenant information, cookies or token are read. Static browser test is isolated.
 let browser
 try{
   browser=await require('playwright').chromium.launch({channel:'msedge',timeout:10000})
   const page=await browser.newPage({serviceWorkers:'block'})
   await page.route('**/*',r=>r.abort())
   await page.setContent('<button onclick="this.textContent=\'完成\'">检查</button>')
   await page.getByRole('button',{name:'检查'}).click({timeout:2500})
   t.ui=(await page.getByRole('button').innerText({timeout:2000}))==='完成'
 }catch{}finally{await browser?.close().catch(()=>{})}
 try{
   const r=await fetch('data:application/json,%7B%22ok%22%3Atrue%7D',{signal:AbortSignal.timeout(2000)})
   t.api=r.ok&&(await r.json()).ok===true
 }catch{}
 if(site===portal){
   await Promise.all([[portal,'web'],[service+'login/public-key','service']].map(async ([url,k])=>{
     try{
       const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(12000)})
       t[k+'Status']=r.status
       t[k]=r.status===200&&(k==='web'?/text\/html/i:/application\/json/i).test(r.headers.get('content-type')||'')
       await r.body?.cancel()
     }catch{}
   }))
 }
 return t
}
const active=new Map()
async function preflight(x){
 const {p}=fresh(x),a=p.execution
 const key=p.version+':'+p.rev+':'+p.id
 if(active.has(key))return active.get(key)
 const checking=(async()=>{
   const t=await toolChecks(a.site)
   fresh(x)
   const checks=[],missing=[...new Set([...a.issues,...p.missing])]
   for(const [k,label] of Object.entries({ui:'Playwright + Edge 隔离页面点击与断言',api:'Node Fetch 本地响应解析',web:'测试门户 HTML',service:'公开公钥接口 JSON'})){
     const text=label+(t[k+'Status']?' HTTP '+t[k+'Status']:'')
     ;(t[k]?checks:missing).push(text+(t[k]?'':' 未验证'))
   }
   missing.push('实际角色、专用数据与授权需人工核对，未提交任何业务操作')
   const record={id:p.id,mode:'执行前检查',runId:randomUUID(),time:new Date().toISOString(),rev:p.rev,version:p.version,environment:a.environment,tools:t,checks,missing,status:missing.length>1?'待补充':'待人工核对'}
   db.prepare('insert into logs values(?,?,?)').run(record.time,p.id,JSON.stringify(record))
   return record
 })()
 active.set(key,checking)
 try{return await checking}finally{active.delete(key)}
}
function clean(value,max){
 if(typeof value!=='string'||value.length>max||/(?:bearer\s+\S+|(?:password|token|密码|口令|令牌)\s*[:：=]\s*\S+|\b1[3-9]\d{9}\b|\S+@\S+\.\S+)/i.test(value))throw Error('请使用简短的脱敏证据，不要填写密码、令牌、邮箱或手机号')
 return value.trim()
}
function manual(x){
 const {p,c,s}=fresh(x),a=p.execution
 if(!['通过','失败','阻塞'].includes(x.status))throw Error('执行结论无效')
 if(!/^[a-f0-9-]{36}$/.test(x.runId||'')||db.prepare('select 1 from logs where id=? and json_extract(body,\'$.runId\')=?').get(p.id,x.runId))throw Error('批次无效或已保存，请查看执行记录')
 const reference=clean(x.reference||'',100),evidence=clean(x.evidence,1500)
 if(!evidence)throw Error('请填写本轮实际结果或阻塞原因')
 const requirements=a.requirements.map((_,i)=>x.requirements?.[i]===true)
 const steps=a.steps.map((_,i)=>x.steps?.[i]===true)
 const assertions=a.expected.map((_,i)=>['符合','不符'].includes(x.assertions?.[i])?x.assertions[i]:'未核验')
 const pair=a.points?require('./chains.cjs').compare(x.points):null
 if(a.points){
   if(x.status==='通过'&&!pair?.same)throw Error('请录入同企业、同月、同范围的两端消耗积分，数值必须一致')
   const last=assertions.length-1
   if(last>=0)assertions[last]=pair?(pair.same?'符合':'不符'):'未核验'
   if(x.status==='失败'&&pair&&!pair.same&&x.points?.settled!==true)throw Error('请确认两端数据已同步后再判差异')
 }
 const prerequisites=a.site&&a.steps.length&&a.expected.length&&requirements.every(Boolean)&&(!a.referenceRequired||reference)
 if(x.status!=='阻塞'&&!prerequisites)throw Error('前置条件、测试环境或数据索引未核实，请先记阻塞')
 if(x.status==='通过'&&(!steps.every(Boolean)||assertions.some(v=>v!=='符合')))throw Error('尚有未执行步骤或未通过的断言')
 if(x.status==='失败'&&(!steps.some(Boolean)||!assertions.includes('不符')))throw Error('请勾选已执行的步骤并标明不符合的预期')
 const category=x.status==='通过'?'':x.category
 if(x.status!=='通过'&&!categories.includes(category))throw Error('请选择原因分类')
 if(x.status==='失败'&&category!=='业务偏差')throw Error('非业务偏差请先记录阻塞')
 const checks=[],missing=[]
 function record(labels,results,prefix){
   labels.forEach((label,i)=>{
     const good=results[i]===true||results[i]==='符合'
     const result=typeof results[i]==='string'?results[i]:good?'已核实':'未核实'
     ;(good?checks:missing).push(prefix+(i+1)+' · '+result+' · '+label)
   })
 }
 record(a.requirements,requirements,'前置');record(a.steps,steps,'步骤');record(a.expected,assertions,'预期')
 if(pair)(pair.same?checks:missing).push('积分核对 · 企业 '+pair.company+' · '+pair.month+' · 政府 '+pair.gov+' / 企业 '+pair.biz+' · '+(pair.same?'一致':'不一致'))
 for(const n of a.chains.nodes){
   const trace=x.observed?.[n.idx]
   if(!trace||!Number.isInteger(trace.code)||trace.code<100||trace.code>599||!Number.isFinite(trace.at))continue
   const row='网页路径观测 · '+n.idx+' '+n.key.split(' ')[1]+' · HTTP '+trace.code+' · '+new Date(trace.at).toISOString()
   ;(trace.code>=200&&trace.code<300?checks:missing).push(row)
 }
 const preflightId=x.preflightId||null
 if(preflightId&&!db.prepare("select 1 from logs where id=? and json_extract(body,'$.mode')='执行前检查' and json_extract(body,'$.version')=? and json_extract(body,'$.rev')=? and json_extract(body,'$.runId')=?").get(p.id,p.version,p.rev,preflightId))throw Error('关联的预检记录无效，请重新预检')
 const r={id:c.id,preflightId,mode:'人工执行',status:x.status,environment:a.environment,rev:s.rev,time:new Date().toISOString(),runId:x.runId,version:p.version,checks,missing,category,evidence,reference}
 c.status=({通过:'passed',失败:'failed',阻塞:'blocked'})[x.status]
 // Use the same transaction as the versioned case update. Preserve imported result.
 save(s,r)
 return r
}
async function query(x){
 const {p}=fresh(x)
 const record=await require('./chains.cjs').query(p,x)
 fresh(x)
 db.prepare('insert into logs values(?,?,?)').run(record.time,p.id,JSON.stringify(record))
 return record
}
module.exports={query,apiRoot,describe,manual,preflight,toolChecks}
