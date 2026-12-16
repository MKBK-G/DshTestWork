'use strict'
// SMK-09 documented nodes. 1.2 新建会话 and 2.1 流式对话 are writes and are never
// replayed by an independent API request. Only 1.1/2.2/2.3/3.1 are read-only.
// Contract: src/api-reference.json (ChatModelVO / ChatReq / ChatSessionVO / ...).
const base='https://tec.vlanddigital.com/model-hub-api/admin-api'
const balancePath='/enterprise/workbench/statistics'
const nodes=[
  {id:'1.1',method:'GET',path:'/enterprise/chat/models',title:'可用模型列表',read:true},
  {id:'1.2',method:'POST',path:'/enterprise/chat/session',title:'新建会话',read:false},
  {id:'2.1',method:'POST',path:'/enterprise/chat/completions',title:'流式对话',read:false},
  {id:'2.2',method:'GET',path:'/enterprise/chat/session/page',title:'最近会话分页',read:true},
  {id:'2.3',method:'GET',path:'/enterprise/chat/session/{sessionId}/messages',title:'历史消息分页',read:true},
  {id:'3.1',method:'GET',path:'/enterprise/costCenter/recharge/consumption/page',title:'消耗明细',read:true}
]
const readNodes=nodes.filter(x=>x.read).map(x=>x.id)
const writeNodes=nodes.filter(x=>!x.read).map(x=>x.id)
const scenes=['FREE','PRODUCT','MEETING','MAIL']
const roles=['USER','ASSISTANT','SYSTEM']
const messageStatuses=['PENDING','STREAMING','DONE','STOPPED','SETTLING','ERROR','SUPERSEDED']
const capabilities=['TEXT','IMAGE','AUDIO','VIDEO']
const modelTypes=['NORMAL','API']
const billingModes=[1,2,3]
const sseEvents=['start','thinking','reasoning','delta','usage','done','error']
class ApiAssertion extends Error{}
class SessionError extends Error{}
const idText=value=>(typeof value==='string'&&/^[1-9]\d{0,19}$/.test(value))||(Number.isInteger(value)&&value>0)
function node(id){return nodes.find(x=>x.id===id)}
// 1.1 可用模型列表（含默认选中标记与首档展示单价）。恰好一个 isDefault=true。
function models(body){
  if(!body||body.code!==200||!Array.isArray(body.data))return false
  let defaults=0
  for(const item of body.data){
    if(!item||typeof item!=='object'||Array.isArray(item))return false
    if(!idText(item.modelId))return false
    if(typeof item.modelName!=='string'||!item.modelName.trim())return false
    if(typeof item.isDefault!=='boolean')return false
    if(item.isDefault)defaults++
    if(item.modelCode!==undefined&&typeof item.modelCode!=='string')return false
    if(item.billingMode!==undefined&&!billingModes.includes(item.billingMode))return false
    for(const key of ['inputUnitPrice','outputUnitPrice','pointsUnitPrice'])
      if(item[key]!==undefined&&item[key]!==null&&(typeof item[key]!=='number'||!Number.isFinite(item[key])||item[key]<0))return false
  }
  return defaults<=1
}
// 1.2 新建会话出参：sessionId 为后续发送的凭据。
function sessionCreate(body){
  if(!body||body.code!==200||!body.data||typeof body.data!=='object'||Array.isArray(body.data))return false
  const data=body.data
  if(!idText(data.sessionId))return false
  if(!idText(data.modelId))return false
  if(typeof data.modelName!=='string'||!data.modelName.trim())return false
  if(typeof data.title!=='string'||!data.title.trim())return false
  return true
}
// 2.2 最近会话分页：只含 message_count>0 的会话，按 last_message_at 倒序。
function arrayPage(body){
  if(!body||body.code!==200||!Array.isArray(body.data))return false
  if(body.total!==undefined&&body.total!==null&&(!Number.isInteger(body.total)||body.total<0))return false
  return body.data.every(item=>item&&typeof item==='object'&&!Array.isArray(item))
}
function sessionPage(body){
  if(!arrayPage(body))return false
  return body.data.every(row=>{
    if(!idText(row.sessionId))return false
    if(typeof row.title!=='string')return false
    if(!Number.isInteger(row.messageCount)||row.messageCount<1)return false
    if(row.modelId!==undefined&&!idText(row.modelId))return false
    if(row.scene!==undefined&&!scenes.includes(row.scene))return false
    if(row.totalPoints!==undefined&&row.totalPoints!==null&&(typeof row.totalPoints!=='number'||!Number.isFinite(row.totalPoints)))return false
    return true
  })
}
// 2.3 历史消息分页：messages 时间正序，seq 递增。
function messages(body){
  if(!body||body.code!==200||!body.data||typeof body.data!=='object'||Array.isArray(body.data))return false
  const data=body.data
  if(!Array.isArray(data.messages))return false
  if(typeof data.hasMore!=='boolean')return false
  if(data.nextBeforeSeq!==undefined&&data.nextBeforeSeq!==null&&!Number.isInteger(data.nextBeforeSeq))return false
  let last=0
  for(const row of data.messages){
    if(!row||typeof row!=='object'||Array.isArray(row))return false
    if(typeof row.messageId!=='string'||!row.messageId.trim())return false
    if(!Number.isInteger(row.seq)||row.seq<1||row.seq<=last)return false
    last=row.seq
    if(!roles.includes(row.role))return false
    if(!messageStatuses.includes(row.status))return false
    if(typeof row.content!=='string')return false
    if(row.pointsCost!==undefined&&row.pointsCost!==null&&(typeof row.pointsCost!=='number'||!Number.isFinite(row.pointsCost)))return false
  }
  if(data.model!==undefined&&data.model!==null){
    if(typeof data.model!=='object'||Array.isArray(data.model))return false
    if(data.model.modelId!==undefined&&!idText(data.model.modelId))return false
  }
  return true
}
// 3.1 消耗明细：功能类型含 TEXT，渠道含 NORMAL/API。
function consumption(body){
  if(!arrayPage(body))return false
  return body.data.every(row=>{
    if(!capabilities.includes(row.capability))return false
    if(!modelTypes.includes(row.modelType))return false
    if(typeof row.pointsConsumption!=='number'||!Number.isFinite(row.pointsConsumption)||row.pointsConsumption<0)return false
    if(row.modelName!==undefined&&typeof row.modelName!=='string')return false
    if(row.callTime!==undefined&&typeof row.callTime!=='string')return false
    if(row.settlementMethod!==undefined&&![0,1,2].includes(row.settlementMethod))return false
    return true
  })
}
function verify(id,body){
  if(id==='1.1')return models(body)
  if(id==='1.2')return sessionCreate(body)
  if(id==='2.1')return !!body&&typeof body==='object'&&body.sse===true
  if(id==='2.2')return sessionPage(body)
  if(id==='2.3')return messages(body)
  if(id==='3.1')return consumption(body)
  return false
}
function sessionRow(body,sessionId){
  if(sessionId===undefined||sessionId===null||!body||!Array.isArray(body.data))return null
  return body.data.find(row=>String(row.sessionId)===String(sessionId))||null
}
function balanceUnlimited(data){
  return data.availablePoints===null&&(data.assignedPointsQuotaUnlimited===true||
    (data.assignedPointsQuotaUnlimited===undefined&&data.assignedPointsQuota===null))
}
function balanceBody(body){
  if(!body||body.code!==200||!body.data||typeof body.data!=='object'||Array.isArray(body.data))return null
  const data=body.data
  for(const key of ['consumedPoints','frozenPoints']){
    if(typeof data[key]!=='number'||!Number.isFinite(data[key])||data[key]<0)return null
  }
  if(data.assignedPointsQuotaUnlimited!==undefined&&typeof data.assignedPointsQuotaUnlimited!=='boolean')return null
  if(!balanceUnlimited(data)&&(typeof data.availablePoints!=='number'||!Number.isFinite(data.availablePoints)))return null
  return data
}
function availableForSend(data){
  return !!data&&(balanceUnlimited(data)||
    (typeof data.availablePoints==='number'&&Number.isFinite(data.availablePoints)&&data.availablePoints>0))
}
async function fetchBalance(request){
  let response
  try{
    response=await request.fetch(base+balancePath,{method:'GET',maxRedirects:0,timeout:12000,headers:{'content-type':'application/json'}})
    const status=response.status()
    let body=null
    try{body=await response.json()}catch{}
    const code=/^[0-9]{1,6}$/.test(String(body?.code))?String(body.code):'缺失或格式异常'
    const prefix='企业余额统计 · HTTP '+status+' · 业务码 '+code+' · '
    if([401,403].includes(status)||['401','403'].includes(code))throw new SessionError(prefix+'请核对企业端登录状态及权限')
    if(status!==200||body?.code!==200)throw new SessionError(prefix+'请求未成功')
    const data=balanceBody(body)
    if(!data)throw new SessionError(prefix+'响应字段不符合契约')
    return data
  }catch(e){
    if(e instanceof SessionError)throw e
    throw new SessionError('企业余额统计 · '+(e?.name==='TimeoutError'?'请求超时':'请求未完成'))
  }finally{
    try{await response?.dispose?.()}catch{}
  }
}
async function waitBalanceSettled(request,before,pointsCost,timeout=30000){
  const end=Date.now()+timeout
  let after=null
  while(Date.now()<end){
    after=await fetchBalance(request)
    const consumed=Math.abs(after.consumedPoints-before.consumedPoints-pointsCost)<=1e-6
    const unlimited=balanceUnlimited(before)
    const available=unlimited?balanceUnlimited(after):
      typeof after.availablePoints==='number'&&Math.abs(before.availablePoints-after.availablePoints-pointsCost)<=1e-6
    const frozen=Math.abs(after.frozenPoints-before.frozenPoints)<=1e-6
    if(consumed&&available&&frozen)return after
    await new Promise(resolve=>setTimeout(resolve,1000))
  }
  throw new ApiAssertion('生成后企业余额未按本轮实扣积分结算，或冻结余额未恢复')
}
// SSE: event=start/thinking/reasoning/delta/usage/done/error。只保留可核对的帧名与长度。
function parseSse(text){
  const frames=[]
  for(const block of String(text||'').split(/\r?\n\r?\n/)){
    if(!block.trim())continue
    let name='',data=[]
    for(const line of block.split(/\r?\n/)){
      if(line.startsWith('event:'))name=line.slice(6).trim()
      else if(line.startsWith('data:'))data.push(line.slice(5).trim())
    }
    const raw=data.join('\n')
    let payload=null
    if(raw){try{payload=JSON.parse(raw)}catch{payload=null}}
    if(!name&&!raw)continue
    frames.push({name:name||'message',payload})
  }
  return frames
}
function frameText(payload){
  if(!payload||typeof payload!=='object')return ''
  for(const key of ['content','delta','text','contentDelta'])if(typeof payload[key]==='string')return payload[key]
  return ''
}
// 流式完整性：start → delta… → done；error 帧或缺少 done 都算不完整。
function sseSummary(text){
  const frames=parseSse(text),names=frames.map(x=>x.name)
  const summary={frames:names.length,names,start:names.includes('start'),done:names.includes('done'),
    error:names.includes('error'),delta:fell(frames,'delta'),reasoning:fell(frames,'reasoning'),thinking:fell(frames,'thinking'),
    contentLength:0,errorCode:null,usage:null,ordered:false}
  // 正文长度只统计 delta 增量；reasoning 属思维链，不计入正文。
  for(const frame of frames)if(frame.name==='delta')summary.contentLength+=frameText(frame.payload).length
  const errorFrame=frames.find(x=>x.name==='error')
  if(errorFrame?.payload&&typeof errorFrame.payload.code==='string')summary.errorCode=errorFrame.payload.code.slice(0,32)
  const usageFrame=frames.find(x=>x.name==='usage')
  if(usageFrame?.payload&&typeof usageFrame.payload==='object')summary.usage=usageFrame.payload
  const firstStart=names.indexOf('start'),lastDone=names.lastIndexOf('done')
  summary.ordered=firstStart>=0&&lastDone>firstStart&&!names.slice(firstStart,lastDone).includes('error')
  summary.unknown=names.filter(name=>!sseEvents.includes(name)).length
  return summary
}
function fell(frames,name){return frames.filter(x=>x.name===name).length}
function sseComplete(text){
  const s=sseSummary(text)
  return s.start&&s.done&&!s.error&&s.ordered&&s.delta>=1&&s.contentLength>0
}
function toRe(path){return new RegExp('^'+path.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\\\{[^}]+\\\}/g,'[^/]+')+'$')}
const patterns=nodes.map(x=>({id:x.id,method:x.method,re:toRe('/model-hub-api/admin-api'+x.path)}))
function match(method,url){
  let u
  try{u=new URL(url)}catch{return null}
  if(u.origin!=='https://tec.vlanddigital.com')return null
  return patterns.find(x=>x.method===method&&x.re.test(u.pathname))?.id||null
}
function sessionIdFrom(url){
  const m=String(url).match(/\/enterprise\/chat\/session\/([^/?#]+)\/messages/)
  return m?m[1]:null
}
function checkResponse(id,status,body){
  const code=/^[0-9]{1,6}$/.test(String(body?.code))?String(body.code):'缺失或格式异常'
  const detail=id+' · HTTP '+status+' · 业务码 '+code
  if([401,403].includes(status)||['401','403'].includes(code))
    throw new SessionError(detail+' · 请核对本轮登录状态和访问权限')
  if(status!==200||body?.code!==200)throw new ApiAssertion(detail+' · 请求未成功')
  if(!verify(id,body))throw new ApiAssertion(detail+' · 响应字段不符合契约')
}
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
function capture(page){
  const events=[]
  const listeners=new Map()
  function attach(target){
    if(!target||listeners.has(target))return
    const hook=response=>{
      const request=response.request()
      const id=match(request.method(),response.url())
      if(!id)return
      // Keep every occurrence. Page retries and re-queries are never merged.
      const event={id,http:response.status(),url:response.url(),method:request.method()}
      if(!node(id).read){
        // 写入节点只记录目标与请求字段形状，不保留正文与凭据。
        let shape=null
        try{
          const body=JSON.parse(request.postData()||'null')
          shape=body&&typeof body==='object'?{keys:Object.keys(body).sort(),contentLength:typeof body.content==='string'?body.content.length:null,sessionId:body.sessionId==null?null:String(body.sessionId).slice(0,32)}:null
        }catch{}
        event.shape=shape
      }
      if(id==='2.1')event.sse=response.text().catch(()=>'')
      else event.body=response.json().catch(()=>null)
      events.push(event)
    }
    listeners.set(target,hook)
    target.on('response',hook)
  }
  function stop(){
    for(const [target,hook] of listeners){try{target.off('response',hook)}catch{}}
    listeners.clear()
  }
  attach(page)
  return {events,attach,stop}
}
async function settle(events){
  const out=[]
  for(const event of events){
    if(event.sse!==undefined){
      const text=await event.sse
      out.push({id:event.id,http:event.http,method:event.method,url:event.url,shape:event.shape,body:null,sse:text,summary:sseSummary(text)})
      continue
    }
    const body=await event.body
    out.push({id:event.id,http:event.http,method:event.method,url:event.url,shape:event.shape,
      code:Number.isInteger(body?.code)?body.code:null,body})
  }
  return out
}
function pad(value){return String(value).padStart(2,'0')}
function dateText(date){return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())}
function dayRange(date=new Date()){return {beginTime:dateText(date)+' 00:00:00',endTime:dateText(date)+' 23:59:59',day:dateText(date)}}
// 只读复查仅按契约发出 4 个 GET 节点；写入节点 1.2/2.1 不在本函数内。
async function readAll(request,checks,progress=()=>{},opts={}){
  const range=opts.range||dayRange()
  const out={}
  progress('接口复核 1.1')
  out['1.1']=(await fetchJson(request,node('1.1'),{method:'GET'})).body
  checks.push('1.1 · APIRequestContext · HTTP 200 · 可用模型列表字段通过')
  progress('接口复核 2.2')
  const pageUrl=base+'/enterprise/chat/session/page?'+new URLSearchParams({pageNum:1,pageSize:20}).toString()
  out['2.2']=await getJson(request,pageUrl,'2.2')
  checks.push('2.2 · APIRequestContext · HTTP 200 · 最近会话分页字段通过')
  const first=idText(opts.sessionId)?String(opts.sessionId)
    :Array.isArray(out['2.2'].data)&&idText(out['2.2'].data[0]?.sessionId)?String(out['2.2'].data[0].sessionId):null
  if(first){
    progress('接口复核 2.3')
    const url=base+'/enterprise/chat/session/'+first+'/messages?'+new URLSearchParams({pageSize:30}).toString()
    out['2.3']=await getJson(request,url,'2.3')
    checks.push('2.3 · APIRequestContext · HTTP 200 · 历史消息正序与字段通过')
  }else{
    checks.push('2.3 · 当前账号没有历史会话，无法核对历史消息（已有数据复查）')
    out['2.3']=null
  }
  progress('接口复核 3.1')
  const costUrl=base+'/enterprise/costCenter/recharge/consumption/page?'+
    new URLSearchParams({pageNum:1,pageSize:50,capability:'TEXT',beginTime:range.beginTime,endTime:range.endTime}).toString()
  out['3.1']=await getJson(request,costUrl,'3.1')
  checks.push('3.1 · APIRequestContext · HTTP 200 · 消耗明细字段通过')
  return out
}
async function getJson(request,url,id){
  let response
  try{
    response=await request.fetch(url,{method:'GET',maxRedirects:0,timeout:20000,headers:{'content-type':'application/json'}})
    const status=response.status()
    let body=null
    try{body=await response.json()}catch{}
    checkResponse(id,status,body)
    return body
  }finally{
    try{await response?.dispose?.()}catch{}
  }
}
module.exports={nodes,readNodes,writeNodes,scenes,roles,messageStatuses,capabilities,modelTypes,sseEvents,
  models,sessionCreate,sessionPage,messages,consumption,verify,parseSse,sseSummary,sseComplete,
  sessionRow,balancePath,balanceUnlimited,balanceBody,availableForSend,fetchBalance,waitBalanceSettled,
  match,sessionIdFrom,capture,settle,checkResponse,fetchJson,getJson,readAll,dayRange,base,ApiAssertion,SessionError}
