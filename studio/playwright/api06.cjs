'use strict'
// SMK-06 documented read-only nodes. Both requests require an enterprise session.
const base='https://tec.vlanddigital.com/model-hub-api/admin-api'
const nodes=[
  {id:'1.1',method:'GET',path:'/enterprise/workbench/statistics',title:'统计数据'},
  {id:'1.2',method:'GET',path:'/model-plaza/catalog',title:'模型目录'}
]
const capabilities=['TEXT','IMAGE','AUDIO','VIDEO']
const statuses=['LISTED','UNLISTED']
const numericFields=['assignedPointsQuota','consumedPoints','frozenPoints','availablePoints','monthlyQuotaUsageProgressPercent','monthlyTokenUsage','monthlyTokenUsageChangePercent','monthlyTextTokenUsage','monthlyTextTokenUsageChangePercent','monthlyImageGenerationCount','monthlyImageGenerationCountChangePercent','monthlyVideoGenerationCount','monthlyVideoGenerationCountChangePercent']
const integerFields=new Set(['monthlyTokenUsage','monthlyTextTokenUsage','monthlyImageGenerationCount','monthlyVideoGenerationCount'])
const nonNegativeFields=new Set(['assignedPointsQuota','consumedPoints','frozenPoints','monthlyTokenUsage','monthlyTextTokenUsage','monthlyImageGenerationCount','monthlyVideoGenerationCount'])
class ApiAssertion extends Error{}
function node(id){return nodes.find(x=>x.id===id)}
function statistics(body){
  if(!body||body.code!==200||!body.data||typeof body.data!=='object'||Array.isArray(body.data))return false
  const data=body.data
  if(!['consumedPoints','availablePoints','monthlyTokenUsage','monthlyImageGenerationCount','monthlyVideoGenerationCount'].some(key=>Object.hasOwn(data,key)))return false
  if(Object.hasOwn(data,'assignedPointsQuotaUnlimited')&&typeof data.assignedPointsQuotaUnlimited!=='boolean')return false
  for(const key of numericFields){
    if(!Object.hasOwn(data,key))continue
    const value=data[key]
    if(key==='availablePoints'&&value===null)continue
    if(typeof value!=='number'||!Number.isFinite(value))return false
    if(integerFields.has(key)&&!Number.isInteger(value))return false
    if(nonNegativeFields.has(key)&&value<0)return false
  }
  return true
}
function catalog(body){
  if(!body||body.code!==200||!Array.isArray(body.data))return false
  for(const group of body.data){
    if(!group||typeof group!=='object'||!capabilities.includes(group.capability))return false
    if(typeof group.capabilityName!=='string'||!group.capabilityName.trim())return false
    if(!Number.isInteger(group.modelCount)||group.modelCount<0||!Array.isArray(group.models)||group.modelCount!==group.models.length)return false
    for(const model of group.models){
      if(!model||typeof model!=='object')return false
      if(typeof model.modelName!=='string'||!model.modelName.trim())return false
      if(!capabilities.includes(model.capability)||model.capability!==group.capability)return false
      if(!statuses.includes(model.status))return false
      if(typeof model.authorized!=='boolean')return false
      if(model.modelType!==undefined&&!['NORMAL','API'].includes(model.modelType))return false
    }
  }
  return true
}
function verify(id,body){
  if(id==='1.1')return statistics(body)
  if(id==='1.2')return catalog(body)
  return false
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
    // Keep every occurrence. Repeated catalog or statistics requests are evidence.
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
async function read(request,checks,progress=()=>{}){
  const actual=[]
  for(const item of nodes){
    progress('接口复核 '+item.id)
    let response
    try{
      response=await request.fetch(base+item.path,{method:item.method,maxRedirects:0,timeout:12000,headers:{'content-type':'application/json'}})
      const status=response.status()
      let body=null
      try{body=await response.json()}catch{}
      if([401,403].includes(status))throw Error('接口身份未就绪')
      if(status!==200||!verify(item.id,body))throw new ApiAssertion(item.id+' 只读接口断言不符')
      checks.push(item.id+' · APIRequestContext · HTTP 200 · 业务码和字段通过')
      actual.push(item.id)
    }finally{
      try{await response?.dispose?.()}catch{}
    }
  }
  return actual
}
module.exports={nodes,verify,statistics,catalog,match,capture,settle,read,ApiAssertion,base,capabilities}
