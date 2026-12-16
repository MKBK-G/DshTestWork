// 只允许在代码内注册已审核脚本，页面不能传递脚本、网址、选择器或文件路径。
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const {read,save}=require('../store.cjs')
const {plan,history,log}=require('../flow.cjs')
const gate=require('./acceptance.cjs')
const auth=require('./authorization.cjs')
const effects=c=>Object.fromEntries(Object.keys(modes).map(m=>[m,auth.risks(c,m)]))
const registry=require('../../src/run-modes.json')
const script=require('./smk05.cjs')
const modes={ui:'UI 自动化执行',api:'接口自动化执行',combined:'UI + 接口联合执行'}
const generated=require('./generated.cjs')
function analyze(id,action='analyze',draft){
 const s=read(),c=s.cases.find(a=>a.id===id)
 if(!c)throw Error('用例不存在')
 const p=plan(c,s)
 if(action==='generate')return require('./scripts.cjs').generate(c,p)
 if(action==='validate'){
   require('./scripts.cjs').check(c,p,draft)
   return {...generated.compile({...c,automationScripts:draft},s,p).info,effects:effects(c),requiredMode:gate.required(c)}
 }
 const info={...generated.compile(c,s,p).info,effects:effects(c),requiredMode:gate.required(c)}
 const rows=history(id)
 const records=rows.filter(r=>r.phase).slice(0,2).map(({runId,phase,simulated,defectDraft,trialId,scriptId})=>({runId,phase,simulated,defectDraft,trialId,scriptId}))
 return {...info,records,acceptance:gate.verdict(rows,info)}
}
const allowed=(id,mode)=>typeof id==='string'&&Object.hasOwn(registry,id)&&(mode===undefined||registry[id].modes.includes(mode))
const profile=path.resolve(__dirname,'../data/browser/gov-smk05')
let active=null
function resolvePlan(x){
 const native=Object.hasOwn(registry,x.id)
  const s=read(),c=s.cases.find(a=>a.id===x.id)
 if(!c||s.rev!==x.rev)throw Error('用例数据已更新，请刷新后再试')
 if(s.settings.environment!=='测试环境'||s.settings.baseUrl.replace(/\/?$/,'/')!==script.site)throw Error('此脚本仅允许在已核实的测试站执行')
 const p=plan(c,s)
 if(x.action==='trial'){
   if(x.mode!==gate.required(c)||x.trialId)throw Error('试跑必须覆盖用例全部链路')
   require('./scripts.cjs').check(c,p,x.draft)
   c.automationScripts=x.draft
 }
 const program=native&&!c.automationScripts?null:generated.compile(c,s,p)
 const entry=program?program.info:registry[x.id]
 if(entry.custom&&(!entry.scriptId||entry.scriptId!==x.scriptId))throw Error('请刷新后执行已保存的脚本')
 if(!entry.modes.includes(x.mode))throw Error('该用例没有已绑定的 Playwright 脚本')
 if(x.version!==p.version||p.version!==entry.version||(!program&&x.id==='SMK-05'&&c.workflow?.metric!=='governmentCompanyVisible'))
   throw Error('验收方案已变化，请复核脚本绑定后再执行')
 if(x.trialId){
   if(x.action!=='start'||!program?.info.scriptId||x.mode!==gate.required(c))throw Error('复验需要已保存的全量脚本')
   gate.prior(history(c.id),{...entry,effects:effects(c),requiredMode:gate.required(c)},x.trialId,s.rev)
   if(c.id==='SMK-02'&&x.confirmRepeat!==true)throw Error('改密复验需要单独确认本轮资料和授权')
 }
 return {s,c,p,script,program}
}
function begin(x,keepAlive=false,requestCode){
 const mode=x.mode===undefined?'combined':x.mode
 const {script,p,program,c:original,s:initial}=resolvePlan({...x,mode})
 if(active)throw Error('已有执行任务，请等待当前任务完成')
 const fields=keepAlive||x.approval||require('./suite/spec.json')[x.id]||x.id==='SMK-03'?auth.authorize({...x,mode},original):undefined
 const runId=randomUUID()
 const checkpoint=mode!=='api'&&['SMK-07','SMK-08'].includes(x.id)?require('./progress.cjs').begin(x.id,runId,x.scriptId,x.accounts?.enterprise,x.ack):null
 active={id:x.id,runId,stage:'准备'+modes[mode]}
 const work=active
 const finish=(async()=>{
   const progress=msg=>{work.stage=msg;checkpoint?.('stage',msg)}
   let result
   try{
   if(require('./suite/spec.json')[x.id])result=await require('./suite/ui.cjs').run({workflow:program.workflow,mode,accounts:x.accounts,progress,approved:!!x.approval})
   else if(x.id==='SMK-03')result=await require('./smk03/ui.cjs').run(null,{mode,accounts:x.accounts,progress,entry:original,workflow:program.workflow,fields,approved:!!x.approval})
   else if(program?.login)result=await require('./smk01.cjs').run({mode,progress,accounts:x.accounts})
   else if(program?.workflow){
      const engine=x.id==='SMK-02'?require('./smk02.cjs'):x.id==='SMK-06'?require('./smk06.cjs'):x.id==='SMK-07'?require('./smk07.cjs'):x.id==='SMK-09'?require('./smk09.cjs'):script
      result=await engine.run(null,{mode,progress,checkpoint,workflow:program.workflow,fields,requestCode,accounts:x.accounts})
    }
    else if(x.id==='SMK-02')result=await require('./smk02.cjs').run(null,{mode,progress,fields,requestCode})
    else if(x.id==='SMK-06')result=await require('./smk06.cjs').run(null,{mode,progress,accounts:x.accounts})
    else if(x.id==='SMK-07')result=await require('./smk07.cjs').run(null,{mode,progress,checkpoint,accounts:x.accounts})
    else if(x.id==='SMK-09')result=await require('./smk09.cjs').run(null,{mode,progress,accounts:x.accounts})
   else if(program)result=await generated.run(program,original,initial,mode,progress,x.accounts)
   else if(x.id!=='SMK-05')result=await require('./portal.cjs').run(x.id,progress)
   else result=await script.run(null,{mode,progress,accounts:x.accounts})
   }catch{
     result={status:'阻塞',category:'脚本待修复',checks:[],missing:[work.stage],evidence:'脚本异常 · '+work.stage}
   }
   // Persist only known phase labels, never raw browser exceptions or credentials.
   if(result.status==='阻塞'&&/^(企业端|运营端|政府端) · (启动后台浏览器|打开登录页|定位登录表单|等待登录跳转|核对登录后菜单)$/.test(work.stage)){
     result.evidence='会话准备 · '+work.stage+'未完成'
     result.missing=[result.evidence]
   }
   const {s,c}=resolvePlan({...x,mode})
   if(result.status==='通过'&&(!result.checks?.length||result.missing?.length)){
      result.status='阻塞';result.evidence='必要断言缺失，不能通过'
   }
   if(program?.info.scriptId)result.checks.push("脚本版本 "+program.info.scriptId)
   const record={...result,id:c.id,rev:s.rev,version:p.version,environment:s.settings.environment,time:new Date().toISOString(),
     runId,mode:x.mode===undefined?'页面与接口全流程':modes[mode],reference:x.id==='SMK-05'?result.reference:undefined}
   record.phase=x.action==='trial'?'trial':x.trialId?'replay':'single'
   record.scriptId=program?.info.scriptId
   record.executionMode=mode
   record.simulated=!!process.env.STUDIO_TEST
   if(x.trialId){record.trialId=x.trialId;record.readback=true;record.checks.push('复验关联试跑 '+x.trialId)}
   if(x.id==='SMK-05'&&(program?.workflow||!program))record.scope='existing'
   gate.classify(record)
   if(record.defectDraft)record.checks.push('疑似缺陷草稿 · '+record.defectDraft.title+' · 待复核，未登记')
   if(record.phase==='trial'){const saved=log({...record,mode:'试跑 · '+record.mode,trial:true});checkpoint?.('done',record);return saved}
   if(record.phase==='single'&&record.status==='通过')record.checks.push('单轮执行，未完成两轮验收')
   const status=({通过:'passed',失败:'failed',阻塞:'blocked'})[record.status]
   if(!status)throw Error('执行工具没有返回有效结论')
   if(x.id==='SMK-05'&&(program?.workflow||!program)){
     record.scope='existing';record.created={org:0,company:0};record.checks.push('已有数据复查，不更新新建验收状态')
   }else if(program&&mode!=='combined'&&(mode==='api'?original.prototypePath.steps.length||program.pages.length:original.apiChain.length||program.requests.length)){
     record.checks.push('单链路结果，仅记录本次执行')
   }else if(x.id==='SMK-05'&&mode==='api'){
     record.checks.push('仅记录接口结果，保留原用例的页面验收状态')
   }else if(!record.simulated&&(status!=='passed'||record.phase==='replay'))c.status=status
   save(s,record)
   checkpoint?.('done',record)
   return record
 })().finally(()=>{if(active===work)active=null})
 return {runId,finish}
}
function progress(id){

 return active?.id===id?{...active}:null
}
function current(id){
 const s=read(),c=s.cases.find(a=>a.id===id)
 if(!c||!allowed(id))throw Error('该用例没有已绑定的脚本')
 return {id,rev:s.rev,version:plan(c,s).version,...(c.automationScripts?{scriptId:require('./scripts.cjs').digest(c.automationScripts)}:{})}
}
module.exports={analyze,begin,progress,current,allowed}
