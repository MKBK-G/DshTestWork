'use strict'
// SMK-07 documented nodes. Only read-only nodes are replayed independently.
// The image generation node is a write and is never replayed by the API mode.
const a06=require('./api06.cjs')
const base='https://tec.vlanddigital.com/model-hub-api/admin-api'
const nodes=[
  {id:'1.1',method:'GET',path:'/model-plaza/catalog',title:'模型目录'},
  {id:'1.2',method:'POST',path:'/enterprise/gen/image/generate',title:'生成图片'},
  {id:'2.1',method:'POST',path:'/enterprise/record/image/page',title:'分页查询生图记录'},
  {id:'3.1',method:'GET',path:'/enterprise/model-call-record/page',title:'分页查询调用记录'},
  {id:'3.2',method:'GET',path:'/enterprise/costCenter/recharge/consumption/page',title:'消耗明细'},
  {id:'3.3',method:'POST',path:'/enterprise/usage-analysis/statistics',title:'用量统计'},
  {id:'4.1',method:'POST',path:'/ops/model-call-record/page',title:'调用流水列表'},
  {id:'4.2',method:'POST',path:'/ops/cost-reconciliation/model-gross-profit-details',title:'模型毛利明细'},
  {id:'4.3',method:'POST',path:'/ops/vendor-reconciliation/overview',title:'L1 月度对账总览'}
]
const readNodes=['1.1','2.1','3.1','3.2','3.3','4.1','4.2','4.3']
class ApiAssertion extends Error{}
class SessionError extends Error{}
function checkResponse(id,status,body){
  const code=/^[0-9]{1,6}$/.test(String(body?.code))?String(body.code):'缺失或格式异常'
  const detail=id+' · HTTP '+status+' · 业务码 '+code
  if([401,403].includes(status)||['401','403'].includes(code))
    throw new SessionError(detail+' · 请核对本轮登录状态和访问权限')
  if(status!==200||body?.code!==200)throw new ApiAssertion(detail+' · 请求未成功')
  if(!verify(id,body)){
    const reason=id==='1.1'?(!Array.isArray(body.data)?'模型目录 data 应为数组':'模型分组、数量或模型属性不符合约定'):'响应字段不符合约定'
    throw new ApiAssertion(detail+' · '+reason)
  }
}
function node(id){return nodes.find(x=>x.id===id)}
function arrayPage(body){
  if(!body||body.code!==200||!Array.isArray(body.data))return false
  if(body.total!==undefined&&(!Number.isInteger(body.total)||body.total<0))return false
  return body.data.every(x=>x&&typeof x==='object'&&!Array.isArray(x))
}
function usage(body){
  if(!body||body.code!==200||!body.data||typeof body.data!=='object'||Array.isArray(body.data))return false
  const data=body.data
  if(!['pointsConsumption','totalCallCount','averageDailyCallCount','activeEmployeeCount'].some(k=>Object.hasOwn(data,k)))return false
  for(const key of ['pointsConsumption','totalCallCount','averageDailyCallCount','activeEmployeeCount','activeEmployeeCountChange'])
    if(Object.hasOwn(data,key)&&typeof data[key]!=='number')return false
  return true
}
function vendorRecon(body){
  if(!body||body.code!==200||!body.data||typeof body.data!=='object'||Array.isArray(body.data))return false
  const data=body.data
  if(typeof data.connected!=='boolean')return false
  if(data.connected&&data.reconStatus!==undefined&&!['BALANCED','HAS_DIFF'].includes(data.reconStatus))return false
  return true
}
function grossProfit(body){
  if(!arrayPage(body))return false
  return body.data.every(row=>{
    if(!row||typeof row!=='object')return false
    if(row.netGrossProfit!==null&&row.netGrossProfit!==undefined&&typeof row.income==='number'&&typeof row.cost==='number'&&Math.abs(row.netGrossProfit-(row.income-row.cost))>1e-6)return false
    return true
  })
}
function verify(id,body){
  if(id==='1.1')return a06.catalog(body)
  if(id==='1.2')return !!body&&body.code===200&&!!body.data&&typeof body.data==='object'&&typeof body.data.status==='string'
  if(id==='2.1')return arrayPage(body?.total===null?{...body,total:undefined}:body)
  if(id==='3.1')return arrayPage(body)
  if(id==='3.2')return arrayPage(body)
  if(id==='3.3')return usage(body)
  if(id==='4.1')return arrayPage(body)
  if(id==='4.2')return grossProfit(body)
  if(id==='4.3')return vendorRecon(body)
  return false
}
function generationSuccess(body){return verify('1.2',body)&&body.data.status==='SUCCEEDED'}
function parseUrls(value){
  if(Array.isArray(value))return value.filter(x=>typeof x==='string'&&x.trim())
  if(typeof value!=='string'||!value.trim())return []
  try{
    const parsed=JSON.parse(value)
    if(Array.isArray(parsed))return parsed.filter(x=>typeof x==='string'&&x.trim())
    if(typeof parsed==='string'&&parsed.trim())return [parsed]
  }catch{}
  return /^https?:\/\//i.test(value.trim())?[value.trim()]:[]
}
function imageUrls(data){
  if(!data||typeof data!=='object')return []
  for(const key of ['fileUrl','originalUrl','thumbnailUrl']){
    const urls=parseUrls(data[key])
    if(urls.length)return urls
  }
  return []
}
function match(method,url){
  let u
  try{u=new URL(url)}catch{return null}
  if(u.origin!=='https://tec.vlanddigital.com')return null
  return nodes.find(x=>x.method===method&&u.pathname==='/model-hub-api/admin-api'+x.path)?.id||null
}
function capture(page){
  const events=[]
  const hook=response=>{
    const id=match(response.request().method(),response.url())
    if(!id)return
    // Keep every occurrence. Page retries and re-queries are not deduplicated.
    events.push({id,http:response.status(),body:response.json().catch(()=>null)})
  }
  page.on('response',hook)
  return {events,stop:()=>page.off('response',hook)}
}
async function settle(events){
  const out=[]
  for(const event of events){
    const body=await event.body
    out.push({id:event.id,http:event.http,code:Number.isInteger(body?.code)?body.code:null,body})
  }
  return out
}
function pad(value){return String(value).padStart(2,'0')}
function dateText(date){return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())}
function dateTimeText(date){return dateText(date)+' '+pad(date.getHours())+':'+pad(date.getMinutes())+':'+pad(date.getSeconds())}
function hourText(date){return dateText(date)+'T'+pad(date.getHours())+':'+pad(date.getMinutes())}
function dayRange(date=new Date()){return {beginTime:dateText(date)+' 00:00:00',endTime:dateText(date)+' 23:59:59',day:dateText(date)}}
function hourRange(date=new Date()){const start=new Date(date);start.setMinutes(0,0,0);const end=new Date(start);end.setMinutes(59,59,999);return {rangeStart:hourText(start),rangeEnd:hourText(end)}}
function billMonth(date=new Date()){return date.getFullYear()+'-'+pad(date.getMonth()+1)}
async function fetchJson(request,item,options){
  let response
  try{
    response=await request.fetch(base+item.path,{method:item.method,maxRedirects:0,timeout:20000,headers:{'content-type':'application/json'},...options})
    const status=response.status()
    let body=null
    try{body=await response.json()}catch{}
    checkResponse(item.id,status,body)
    return {id:item.id,body,http:status}
  }finally{
    try{await response?.dispose?.()}catch{}
  }
}
async function readAll(requestFor,checks,progress=()=>{},opts={}){
  const range=opts.range||dayRange()
  const hour=opts.hour||hourRange()
  const month=opts.month||billMonth()
  const vendor=opts.vendor||'TENCENT_CLOUD'
  const platform=opts.platform??1
  const out={}
  const specs=[
    ['1.1',{method:'GET'}],
    ['2.1',{method:'POST',data:{pageNum:1,pageSize:50,status:'SUCCEEDED',startTime:range.beginTime,endTime:range.endTime}}],
    ['3.1',{method:'GET',url:base+'/enterprise/model-call-record/page?'+new URLSearchParams({pageNum:1,pageSize:50,modelType:'NORMAL',beginTime:range.beginTime,endTime:range.endTime}).toString()}],
    ['3.2',{method:'GET',url:base+'/enterprise/costCenter/recharge/consumption/page?'+new URLSearchParams({pageNum:1,pageSize:50,modelType:'NORMAL',beginTime:range.beginTime,endTime:range.endTime}).toString()}],
    ['3.3',{method:'POST',data:{pageNum:1,pageSize:50,beginTime:range.beginTime,endTime:range.endTime,modelType:'NORMAL'}}],
    ['4.1',{method:'POST',data:{pageNum:1,pageSize:50,modelType:'NORMAL',startTime:range.beginTime,endTime:range.endTime}}],
    ['4.2',{method:'POST',data:{granularity:'HOUR',rangeStart:hour.rangeStart,rangeEnd:hour.rangeEnd,modelType:'NORMAL',pageNum:1,pageSize:100}}],
    ['4.3',{method:'POST',data:{cloudVendor:vendor,platform,billMonth:month}}]
  ]
  for(const [id,options] of specs){
    progress('接口复核 '+id)
    const item=node(id)
    const request=typeof requestFor==='function'?requestFor(id):requestFor
    // GET with query must use the supplied URL; POST uses data.
    const requestOptions={method:options.method}
    if(options.data!==undefined)requestOptions.data=options.data
    if(options.url)requestOptions.url=options.url
    let result
    if(options.url){
      const response=await request.fetch(options.url,{method:'GET',maxRedirects:0,timeout:20000,headers:{'content-type':'application/json'}})
      let body=null
      try{body=await response.json()}catch{}
      const status=response.status()
      try{await response?.dispose?.()}catch{}
      checkResponse(id,status,body)
      result={id,body,http:status}
    }else result=await fetchJson(request,item,requestOptions)
    if(id==='4.3'&&!result.body.data.connected){
      checks.push('4.3 · 厂商月度对账未接入或未同步，条件跳过')
      out[id]=result.body
      continue
    }
    checks.push(id+' · APIRequestContext · HTTP 200 · 业务码和字段通过')
    out[id]=result.body
  }
  return out
}
module.exports={checkResponse,SessionError,nodes,readNodes,verify,generationSuccess,imageUrls,parseUrls,match,capture,settle,readAll,fetchJson,dayRange,hourRange,billMonth,base,ApiAssertion}
