// API probes only run explicitly selected query nodes, never writes or email.
const doc=require('../src/api-reference.json')
const {randomUUID}=require('node:crypto')
const catalog={
 'GET /login/public-key':['public',[]],
 'GET /ops/government/statistics':['ops',[]],
 'POST /ops/government/page':['ops',['governmentName']],
 'POST /ops/government/list':['ops',['governmentName']],
 'GET /ops/account/page':['ops',['name']],
 'POST /ops/companyEntryApply/page':['ops',['companyName']],
 'GET /ops/company/page':['ops',['companyName']],
 'GET /ops/company/{id}':['ops',['id']],
 'GET /government/company/page':['gov',['keyword']],
 'POST /government/model-usage-statistics/company-usage-detail/page':['gov',['companyName','startMonth','endMonth']],
 'POST /enterprise/usage-analysis/statistics':['biz',['beginTime','endTime']]
}
const roles={ops:'运营端',portal:'未登录门户',gov:'政府端',biz:'企业端',public:'公开'}
const tokens={ops:'DSH_OPS_TEST_TOKEN',gov:'DSH_GOV_TEST_TOKEN',biz:'DSH_BIZ_TEST_TOKEN'}
function chains(c){
 const pages=c.prototypePath.steps.map((p,i)=>({title:p.title,action:p.action,index:i,role:roles[p.role]?p.role:'ops',
  route:(p.role==='gov'?p.route==='government/enterprise-information':(!p.role||p.role==='ops')&&['operation/office','platform/account','operation/enterprise'].includes(p.route))?p.route:'',verified:p.verified||''}))
 const nodes=c.apiChain.flatMap((stage,i)=>stage.operations.map((key,j)=>{
   const item=doc.operations.find(o=>o.method+' '+o.path===key)
   const [role,fields]=catalog[key]||[]
   const schema=item?.parameters?.find(x=>x.location==='body')?.schema?.$ref
   const params=doc.schemas[schema?.split('/').pop()]?.properties
   const names=params?Object.keys(params):item?.parameters?.map(x=>x.name)||[]
   return {idx:(i+1)+'.'+(j+1),stage:stage.label,note:stage.note||'',key,title:item?.title||'未收录',role,fields,params:names,
    page:pages.findIndex((p,k)=>c.prototypePath.steps[k].stage===i+1),
    direct:!!item&&!!role,identity:role&&roles[role],env:tokens[role],configured:!!role&&(role==='public'||!!process.env[tokens[role]])}
 }))
 return {pages,nodes}
}
const decimal=s=>{
 if(typeof s!=='string'||!/^\d{1,18}(?:\.\d{1,12})?$/.test(s))return null
 return s.replace(/^0+(?=\d)/,'').replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')
}
function compare(v={}){
 const gov=decimal(v.gov),biz=decimal(v.biz)
 const month=x=>/^(?:20\d\d)-(?:0[1-9]|1[0-2])$/.test(x||'')
 const ref=x=>typeof x==='string'&&/^[\w一-龥-]{1,60}$/.test(x)&&!/\b1[3-9]\d{9}\b/.test(x)
 if(!ref(v.govId)||!ref(v.bizId)||v.govId!==v.bizId||!month(v.govMonth)||v.govMonth!==v.bizMonth||v.scope!==true||gov===null||biz===null)return null
 return {same:gov===biz,month:v.govMonth,company:v.govId,gov,biz}
}
function summarize(key,data,fields){
 const status=Number.isSafeInteger(data?.code)?data.code:null
 const src=data?.data
 const out={code:status,dataPresent:src!=null}
 if(Array.isArray(src)){
   out.rows=src.length
   const name=fields.companyName?'companyName':fields.governmentName?'governmentName':null
   if(name){
     const matches=src.filter(v=>v?.[name]===fields[name])
     out.matches=matches.length
     if(matches.length===1&&(!Number.isInteger(data.total)||data.total===src.length))Object.assign(out,project(matches[0]))
   }
 }else if(key!=='GET /login/public-key'&&src&&typeof src==='object')Object.assign(out,project(src))
 return out
}
function project(row){
 const out={}
 for(const k of ['id','companyId','governmentId','pointsConsumption','auditStatus','status']){
  const n=row[k]
  if(Number.isSafeInteger(n)||typeof n==='string'&&(/^\d+(\.\d+)?$/.test(n)||/^[A-Z_]{2,32}$/.test(n))||k==='pointsConsumption'&&Number.isFinite(n))out[k]=String(n).slice(0,32)
 }
 return out
}
// Read long numeric IDs as their original JSON digits, without Number rounding.
// Other fields, including business codes and point amounts, retain their types.
function parseQueryResponse(text){
 return JSON.parse(text,(k,v,ctx)=>{
   if(['id','companyId','governmentId'].includes(k)&&typeof v==='number'&&!Number.isSafeInteger(v)){
     if(!ctx?.source||!/^[1-9]\d{0,18}$/.test(ctx.source))throw Error('无法无损解析标识')
     return ctx.source
   }
   return v
 })
}
function parameters(key,values={}){
 const fields=catalog[key]?.[1]
 if(!fields)throw Error('该操作仅从页面触发')
 const params={}
 for(const k of fields){
   const v=typeof values[k]==='string'?values[k].trim():''
   if(k==='id'){
     if(!/^[1-9]\d{0,18}$/.test(v)||BigInt(v)>9223372036854775807n||/^1[3-9]\d{9}$/.test(v))
       throw Error('请填写有效的正整数企业 ID，不填手机号')
   }else if(!v||v.length>80||/[\x00-\x1f@]|1[3-9]\d{9}/.test(v))throw Error('请填写有效的测试查询字段，不填个人信息')
   if(/Month$/.test(k)&&!/^20\d\d-(0[1-9]|1[0-2])$/.test(v))throw Error('月份格式为 YYYY-MM')
   if(/Time$/.test(k)&&(!/^20\d\d-\d\d-\d\d \d\d:\d\d:\d\d$/.test(v)||!Number.isFinite(Date.parse(v.replace(' ','T')+'+08:00'))))throw Error('时间格式为 YYYY-MM-DD HH:mm:ss')
   params[k]=v
 }
 if(params.startMonth>params.endMonth||params.beginTime>params.endTime)throw Error('起始时间不能晚于结束时间')
 if(key.endsWith('/page'))Object.assign(params,{pageNum:1,pageSize:20})
 return params
}
async function query(p,x){
 const node=p.execution.chains.nodes.find(n=>n.idx===x.idx&&n.key===x.key)
 if(!p.execution.site||!node?.direct)throw Error('仅允许当前测试环境的只读节点')
 const params=parameters(node.key,x.fields)
 const [method,path]=node.key.split(' ')
 const url=new URL(path.slice(1).replace('{id}',params.id||''),p.execution.apiRoot)
 if(method==='GET')for(const [k,v] of Object.entries(params))if(k!=='id')url.searchParams.set(k,v)
 const headers={'content-type':'application/json'}
 if(node.env){
   const token=process.env[node.env]
   if(!token)throw Error('未配置'+node.identity+'专用查询身份，请通过页面执行此步')
   headers.Authorization='Bearer '+token
 }
 let r,summary={}
 try{
   r=await fetch(url,{method,redirect:'error',headers,signal:AbortSignal.timeout(12000),body:method==='POST'?JSON.stringify(params):undefined})
   if(r.ok&&/application\/json/i.test(r.headers.get('content-type')||''))summary=summarize(node.key,parseQueryResponse(await r.text()),params)
   else await r.body?.cancel()
 }catch{throw Error('查询未完成，请检查网络、身份和返回格式')}
 return {mode:'手动接口查询',id:p.id,version:p.version,runId:randomUUID(),rev:p.rev,time:new Date().toISOString(),environment:p.execution.environment,
  status:r.ok&&summary.dataPresent?'已响应，待核验':'阻塞',checks:[node.idx+' '+node.key+' · HTTP '+r.status,'脱敏响应 '+JSON.stringify(summary)]}
}
module.exports={chains,compare,query,parameters,summarize,parseQueryResponse}
