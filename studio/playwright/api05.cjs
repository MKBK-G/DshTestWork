'use strict'
// Playwright APIRequestContext. Only read operations, in the originating role's context.
const base='https://tec.vlanddigital.com/model-hub-api/admin-api'
const {nodes}=require('./chain.cjs')
const allowed=['1.1','1.2','1.4','2.1','4.1','5.1','5.3','5.5','6.1','6.2']
function verify(id,body,d){
  const data=body?.data
  if(body?.code!==200)return false
  if(id==='6.1')return !!data?.publicKey
  if(id==='1.1')return Number(data?.totalGovernmentCount)>0
  if(id==='5.3'||id==='5.5')return data?.id===d.companyId&&data.applicationNo===d.reference&&data.governmentName===d.org&&data.unifiedSocialCreditCode===d.credit
  if(!Array.isArray(data))return false
  return data.filter(x=>{
    if(id==='1.2'||id==='1.4')return x.governmentName===d.org&&x.contactPhone===d.orgPhone&&x.contactEmail===d.orgEmail
    if(id==='2.1')return x.loginPhone===d.adminPhone&&x.organizationName===d.org
    if(x.companyName!==d.company||x.unifiedSocialCreditCode!==d.credit)return false
    if(id==='4.1')return x.companyId===d.companyId&&x.submitTime===d.submitted
    if(id==='5.1')return x.applicationNo===d.reference&&x.id===d.companyId&&x.governmentName===d.org
    return id==='6.2'&&(!x.governmentName||x.governmentName===d.org)
  }).length===1
}
function capture(page,d,map){
  const hook=req=>{
    const u=new URL(req.url())
    const query=[...u.searchParams.values()]
    for(const [id,method,path] of nodes){
      if(!allowed.includes(id)||req.method()!==method||u.origin+u.pathname!==base+path.replace('{id}',d.companyId))continue
      const key={'1.2':d.org,'1.4':d.org,'2.1':d.adminPhone,'4.1':d.company,'5.1':d.company,'6.2':d.credit}[id]
      if(key&&!query.includes(key)&&!(req.postData()||'').includes(key))continue
      if((id==='1.4'||id==='5.5')&&!map.has(id==='1.4'?'1.2':'5.3'))continue
      if(map.has(id))continue
      map.set(id,{page,req})
      break
    }
  }
  page.on('request',hook)
  return ()=>page.off('request',hook)
}
async function runApi(ctx,checks) {
  const actual=[]
  for(const id of allowed){
    const spec=ctx.workflow?.api.find(x=>x.node===id)
    const saved=ctx.requests.get(id)
    if(!saved&&id!=='6.1')throw Error('missing '+id)
    ctx.progress('接口复核 '+id)
    let response
    try{
      response=id==='6.1'?await ctx.gov.request.get(base+'/login/public-key',{maxRedirects:0,timeout:12000}):
        await saved.page.request.fetch(saved.req,{timeout:12000,maxRedirects:0})
      const body=await response.json()
      if(response.status()!==(spec?.status??200)||body.code!==(spec?.expect.code??200)||!verify(id,body,ctx.d))throw Error()
      checks.push(id+' · APIRequestContext · HTTP 200 · 业务码和字段通过')
      actual.push(id)
    }catch{throw Error('assert '+id)}
    finally{await response?.dispose().catch(()=>{})}
  }
  return actual
}
module.exports={runApi,capture,allowed,verify}