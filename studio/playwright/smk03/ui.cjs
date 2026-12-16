'use strict'
const api=require('./api.cjs')
const {need,check,nodes,root}=api
const {site}=require('../smk05.cjs')
const sessionPolicy={readPost:[/^\/ops\/companyEntryApply\/page$/]}
const stages=['before','portal','company','contact','submit','detail','after']
const visible=['未发现冲突申请','申请表单可见','必填校验与执照上传成功','专用手机完成验证','两项协议及可复制申请编号','同一申请待审','运营端唯一待审行']
const refs={companyName:'APPLY_NAME',unifiedSocialCreditCode:'APPLY_CREDIT_CODE',industry:'APPLY_INDUSTRY',region:'APPLY_ADDRESS',contactName:'APPLY_CONTACT',contactPhone:'APPLY_PHONE',contactEmail:'APPLY_EMAIL'}
function material(entry,mode){
 const tokens=Object.entries(refs).filter(([k])=>mode!=='api'||['companyName','unifiedSocialCreditCode'].includes(k))
 const c={...entry,bindings:{nodes:[{body:tokens.map(([,k])=>'{{'+k+'}}')}],ui:mode==='api'?[]:[{actions:[{type:'upload',value:'{{DEFAULT_LICENSE}}'}]}]}}
 const m=require('../../fixture-input.cjs').prepare(c,{environment:'测试环境',prototypeUrl:site},true)
 const data=Object.fromEntries(tokens.map(([k,v])=>[k,m.value('{{'+v+'}}')]))
 if(mode!=='api'){
  const parts=Array.isArray(data.region)?data.region:data.region.split(/\s*\/\s*/)
  ;[data.registeredProvince,data.registeredCity,data.districtCounty]=parts
  data.file=m.file('{{DEFAULT_LICENSE}}')
 }
 return data
}
async function one(loc){
 const v=loc.filter({visible:true})
 await v.first().waitFor({state:'visible',timeout:10000})
 need(await v.count()===1,'页面定位不唯一')
 return v
}
const label=(p,t)=>one(p.getByLabel(t,{exact:true}))
const click=async(p,t)=>(await one(p.getByText(t,{exact:true}))).click()
async function record(p,n,act,match=()=>true){
 const found=p.waitForResponse(r=>{
  const req=r.request()
  try{return r.url().split('?')[0]===root+n.path&&req.method()===n.method&&match(req)}catch{return false}
 },{timeout:15000}).catch(()=>null)
 await act()
 const r=await found
 need(r,n.node+' 未观察到本轮请求')
 const req=r.request()
 const input=n.node==='2.2'?{file:/multipart\/form-data/.test(req.headers()['content-type']||'')}:n.method==='POST'?req.postDataJSON():Object.fromEntries(new URL(req.url()).searchParams)
 return {input,status:r.status(),body:api.parse(await r.text())}
}
async function review(p,d,after){
 const n=after?nodes[7]:nodes[0]
 await p.goto(site+'operation/enterprise',{waitUntil:'domcontentloaded'})
 const f=await one(p.getByPlaceholder(/搜索企业名称/))
 const hit=await record(p,n,async()=>{await f.fill(d.companyName);await f.press('Enter')},q=>q.postDataJSON().companyName===d.companyName)
 api.verify(n,d,hit.input,hit.status,hit.body)
 if(after){
  const row=await one(p.locator('tbody tr').filter({hasText:d.companyName}).filter({hasText:d.unifiedSocialCreditCode}))
  await one(row.getByText(/^(待审核|待审)$/))
 }
}
async function company(p,d){
 await p.goto(site,{waitUntil:'domcontentloaded'})
 const links=p.getByText('申请入驻',{exact:true}).filter({visible:true})
 await links.first().waitFor()
 await click(await links.count()===1?p:p.locator('header'),'申请入驻')
 const next=await one(p.getByText('下一步',{exact:true}))
 const name=await label(p,'企业名称')
 need(!(await name.inputValue()),'非空表单，须确认是否已有申请')
 if(!await next.isDisabled()){
  await next.click()
  await one(p.getByText(/请输入企业名称|企业名称不能为空/))
 }
 for(const [field,k] of [['企业名称','companyName'],['统一社会信用代码','unifiedSocialCreditCode']]){
  const f=await label(p,field);await f.fill(d[k]);check(await f.inputValue()===d[k],'企业信息回读不符')
 }
 for(const [field,k] of [['所属行业','industry'],['省','registeredProvince'],['市','registeredCity'],['区','districtCounty']]){
  const f=await label(p,field)
  if(await f.evaluate(e=>e.tagName==='SELECT'))await f.selectOption({label:d[k]})
  else {await f.click();await click(p.locator('[role=listbox]:visible,.el-cascader-panel:visible'),d[k])}
 }
}
// Operates only with an injected, isolated human-step adapter. No consent/captcha automation.
async function finish(p,ops,d,human,checks){
 need(human,'2.1/2.2 上传验证、专用资料及人工协议确认通道尚未接入，未写入')
 const consume=async(i,act)=>{
  const event=await record(p,nodes[i],act)
  if(i===2)d.licenseRef=await human.uploadReference(p)
  api.verify(nodes[i],d,event.input,event.status,event.body)
  checks.push(nodes[i].node+' 证据匹配')
 }
 const choose=()=>p.locator('input[type=file]').setInputFiles(d.file)
 if(human.uploadChallenge){await consume(1,choose);await consume(2,()=>human.validateUpload(p))}
 else {need(human.directConfirmed,'未确认直接上传分支');await consume(2,choose)}
 await one(p.getByText('上传成功',{exact:true}))
 await click(p,'下一步')
 for(const [t,k] of [['联系人姓名','contactName'],['手机号','contactPhone'],['邮箱','contactEmail']])await (await label(p,t)).fill(d[k])
 await consume(3,()=>click(p,'获取验证码'))
 await consume(4,()=>human.validatePhone(p))
 await human.enterSms(p)
 const submit=await one(p.getByText('提交申请',{exact:true}))
 for(const missing of ['用户协议','免责声明']){
  await human.review(p,missing)
  for(const t of ['用户协议','免责声明'])check(await (await label(p,t)).isChecked()===(t!==missing),'协议状态不符')
  check(await submit.isDisabled(),'协议缺失时未禁用提交，需核实点击拦截')
 }
 await human.review(p,null)
 for(const t of ['用户协议','免责声明'])need(await (await label(p,t)).isChecked(),'未获本人确认')
 await consume(5,()=>submit.click())
 const number=await one(p.getByText(/^申请编号[：:]/))
 d.reference=(await number.innerText()).replace(/^申请编号[：:]\s*/,'').trim()
 await click(p,'复制')
 check(d.reference&&await human.copied(p)===d.reference,'申请编号复制不一致')
 await p.goto(site,{waitUntil:'domcontentloaded'})
 await click(p,'查询申请进度')
 await (await label(p,'申请编号')).fill(d.reference)
 await consume(6,()=>click(p,'查询'))
 await one(p.getByText(/^(待审核|待审)$/))
 await one(p.getByText(d.companyName,{exact:true}))
 await review(ops,d,true)
 checks.push('6.1 运营端待审记录匹配')
}
async function run(_,o,offline){
 const checks=[],events=[]
 let sessions,stage='执行授权'
 try{
  need(o.approved===true,'本轮操作未授权')
  need(o.workflow?.ui?.map(a=>a.actions[0].selector).join()===stages.join(),'页面阶段不完整')
  need(o.accounts?.operations?.username?.trim()&&o.accounts.operations.password,'本轮未收到运营端账号')
  stage='本轮企业资料'
  const d=module.exports.material(o.entry,o.mode)
  need(d.companyName&&/^[0-9A-Z]{18}$/.test(d.unifiedSocialCreditCode),'企业或信用代码资料不完整')
  sessions=require('../accounts.cjs').sessions(o.accounts,root,o.progress,sessionPolicy)
  stage='运营端登录与查重'
  const ops=await sessions.get('operations')
  if(o.mode==='api'){
   await api.query(ops,d);checks.push('1.1 独立只读查重')
   throw new api.Block('未重放上传、短信及申请写入；缺少本轮人工验证和编号，不计全链路通过')
  }
  await review(ops.page,d,false)
  checks.push('1.1 运营端查重无冲突')
  stage='匿名门户表单与必填校验'
  const {page}=await sessions.get('')
  await company(page,d)
  checks.push('匿名门户必填校验及资料填写')
  stage='上传和人工确认'
  // The desktop runner never accepts an adapter from the submitted workflow.
  const adapter=offline?.isolated===true?offline.human:null
  await finish(page,ops.page,d,adapter,checks)
  return {status:'模拟完成',simulated:true,checks,events,missing:['真实人工确认与写入未执行'],evidence:'仅隔离测试'}
 }catch(e){
  const known=e instanceof api.Block||e instanceof api.Failure
  const evidence=known?e.message:stage+'未完成，请核对本轮 Mock、角色或页面证据'
  return {status:e instanceof api.Failure?'失败':'阻塞',evidence,checks,events,missing:[evidence]}
 }finally{await sessions?.close()}
}
module.exports={run,sessionPolicy,stages,visible,material,finish,company,review,refs}
