'use strict'
// SMK-02 documented nodes. 1.1/1.2 may be replayed through APIRequestContext after a
// Playwright-prepared session. 2.1/2.2 are page-triggered writes and are never replayed
// by the interface mode; listening to a page response is not counted as an API pass.
const base='https://tec.vlanddigital.com/model-hub-api/admin-api'
const nodes=[
  {id:'1.1',method:'GET',path:'/login/public-key',title:'登录公钥'},
  {id:'1.2',method:'GET',path:'/account/status',title:'查询当前账号是否可登录'},
  {id:'2.1',method:'POST',path:'/portal/home/password/forgot/send-code',title:'发送邮箱验证码'},
  {id:'2.2',method:'POST',path:'/portal/home/password/reset',title:'重置密码'}
]
const read=['1.1','1.2']
const writes=['2.1','2.2']
class ApiAssertion extends Error{}
function node(id){return nodes.find(x=>x.id===id)}
function verify(id,body,opts={}){
  if(!body||body.code!==200)return false
  const data=body.data
  if(id==='1.1')return typeof data?.publicKey==='string'&&data.publicKey.trim().length>0
  if(id==='1.2')return typeof data?.canLogin==='boolean'&&(opts.canLogin===undefined||data.canLogin===opts.canLogin)
  if(id==='2.1')return !!data&&typeof data==='object'&&(data.cooldownSeconds===undefined||(Number.isInteger(data.cooldownSeconds)&&data.cooldownSeconds>0))&&(data.expireMinutes===undefined||(Number.isInteger(data.expireMinutes)&&data.expireMinutes>0))
  if(id==='2.2')return data===null||typeof data==='object'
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
    const pageId=match(response.request().method(),response.url())
    if(!pageId)return
    // Keep every occurrence. Repeated calls are evidence, not deduplicated.
    events.push({id:pageId,http:response.status(),body:response.json().catch(()=>null)})
  }
  page.on('response',hook)
  return {events,stop:()=>page.off('response',hook)}
}
async function settle(events){
  const out=[]
  for(const event of events){
    const body=await event.body
    out.push({id:event.id,http:event.http,code:Number.isInteger(body?.code)?body.code:null})
  }
  return out
}
async function runRead(request,checks,opts={}){
  const actual=[]
  for(const id of read){
    const item=node(id)
    let response
    try{
      response=await request.fetch(base+item.path,{method:item.method,maxRedirects:0,timeout:12000,headers:{'content-type':'application/json'}})
      const status=response.status()
      let body=null
      try{body=await response.json()}catch{}
      if([401,403].includes(status))throw Error('接口身份未就绪')
      if(status!==200||!verify(id,body,id==='1.2'?{canLogin:opts.canLogin??true}:{}))throw new ApiAssertion(id+' 只读接口断言不符')
      checks.push(id+' · APIRequestContext · HTTP 200 · 业务码和字段通过')
      actual.push(id)
    }finally{
      await response?.dispose().catch(()=>{})
    }
  }
  return actual
}
module.exports={nodes,read,writes,verify,capture,settle,runRead,match,ApiAssertion,base}
