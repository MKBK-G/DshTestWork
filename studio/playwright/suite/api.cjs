'use strict'
const doc=require('../../../src/api-reference.json')
const root='https://tec.vlanddigital.com/model-hub-api/admin-api'
const reads=new Set(['enterprise/gen/video/query','enterprise/record/video/page','enterprise/record/image/page','enterprise/usage-analysis/statistics','ops/model-call-record/page','ops/cost-reconciliation/model-gross-profit-details','ops/vendor-reconciliation/overview','enterprise/dept/list','enterprise/employee/page','enterprise/model-scope/dept/list','enterprise/quota/dept/list','enterprise/open-api-key/employee/page','enterprise/open-api-key/page','ops/government/page'].map(x=>'/'+x))
const expand=s=>doc.schemas[s?.$ref?.split('/').pop()]||s
const requireValue=(ok,reason)=>{if(!ok)throw Error(reason)}
function describe(c,x,rule,index){
 const op=doc.operations.find(o=>o.path===x.path&&o.method===x.method)
 requireValue(op,'接口文档缺失 '+x.node)
 const body=expand(op.parameters.find(a=>a.location==='body')?.schema)
 const data=expand(op.responses.find(a=>a.code==='200')?.schema)?.properties?.data
 const fields=op.parameters.filter(a=>a.location!=='header'&&a.location!=='body')
 const params=[...new Set([...fields.map(a=>a.name),...Object.keys(body?.properties||{})])]
 const required=[...new Set([...fields.filter(a=>a.required).map(a=>a.name),...body?.required||[]])]
 const path=x.path,mail=path.includes('/mail-record/'),gateway=path.startsWith('/v1/')
 const kind=mail?'page-only':x.method==='GET'||reads.has(path)?'query':'write'
 const role=path.startsWith('/ops/')?'ops':path.startsWith('/enterprise/')&&rule.role==='ops'?'biz':rule.role
 if(gateway)params.push('model','messages')
 const essential='keyword applicationNo companyName governmentId contactPhone contactName contactEmail unifiedSocialCreditCode businessLicense governmentName id ids status passed userId modelId prompt deptId deptName employeeId assignedPointsQuota apiKeyName all rechargeRecordId rechargeAmount transferVoucher file model messages phone name email role'.split(' ')
 for(const key of params)if((kind==='write'&&essential.includes(key)||['keyword','rechargeRecordId'].includes(key))&&!required.includes(key))required.push(key)
 const negative=(c.id==='SMK-15'&&gateway&&rule.assertions.includes('denied'))||
   (['SMK-10','SMK-13'].includes(c.id)&&path.includes('/gen/')&&/charge[d]?=0/.test(rule.assertions))
 const name='n'+x.node.replace('.','_')
 const source=k=>['pageNum','pageSize'].includes(k)?(k==='pageNum'?1:20):'{{'+name+'.'+k+'}}'
 const isBody=x.method==='POST'&&!mail
 const mapping=Object.fromEntries(params.filter(k=>!path.includes('{'+k+'}')).map(k=>[k,source(k)]))
 return {...x,role,kind,as:name,params,required,body:isBody?mapping:null,query:x.method==='GET'&&params.length?'?'+Object.entries(mapping).map(([k,v])=>k+'='+v).join('&'):'',
  when:rule.assertions,ui:index,transport:mail?'仅运营端邮件页面':gateway?'文档候选 · 隔离网关':kind==='write'?'仅观察授权页面响应；不重放':'会话只读查询',
  expect:mail?{pageEvidence:true}:negative?{businessDenied:true}:gateway?{responseRequired:true}:{code:200,...data?.type==='array'?{list:true}:{}}}
}
function validate(n,event){
 requireValue(event&&n.node===event.node&&event.role===n.role,n.node+' 缺证据或身份不匹配')
 if(n.kind==='page-only'){requireValue(event.pageEvidence===true&&!event.request,n.node+' 仅接受邮件页面证据');return}
 if(n.expect.businessDenied&&event.prevented===true){requireValue(!event.request&&event.created===0&&event.charged===0,n.node+' 页面拦截证据不足');return}
 const req=event.request
 requireValue(req&&req.method===n.method&&req.path===n.path,n.node+' 请求不匹配')
 for(const k of n.required)requireValue(req.values?.[k]!=null&&req.values[k]!=='',n.node+' 缺参数 '+k)
 if(n.expect.businessDenied){
  requireValue(event.http===200&&event.body?.code!=null&&event.body.code!==200&&event.deniedForExpectedReason===true||event.http===403&&event.deniedForExpectedReason===true,n.node+' 无明确业务拒绝')
  return
 }
 requireValue(event.http===200&&event.body!=null,n.node+' HTTP 或响应异常')
 if(n.expect.code)requireValue(event.body.code===n.expect.code,n.node+' 业务码异常')
 if(n.expect.list)requireValue(Array.isArray(event.body.data),n.node+' 缺列表')
 if(n.expect.responseRequired)requireValue(event.body.choices?.[0]?.message?.content?.trim(),n.node+' 缺网关结果')
}
async function query(n,session,values){
 requireValue(n.kind==='query'&&!n.path.includes('{')&&!n.path.includes('mail-record')&&
  (n.method==='GET'||reads.has(n.path))&&['ops','biz'].includes(n.role),n.node+' 不允许独立调用')
 const req={method:n.method,path:n.path,values}
 for(const key of n.required)requireValue(values[key]!=null,n.node+' 缺参数 '+key)
 const url=root+n.path+(n.method==='GET'?'?'+new URLSearchParams(values):'')
 const r=await session.api.fetch(url,{method:n.method,...n.method==='POST'?{data:values}:{}})
 try{validate(n,{node:n.node,role:n.role,http:r.status(),body:await r.json(),request:req})}finally{await r.dispose()}
}
function verifyTrace(nodes,events){
 requireValue(events.length===nodes.length,'请求次数不一致')
 nodes.forEach((n,i)=>validate(n,events[i]))
}
module.exports={describe,validate,query,root,verifyTrace,reads}
