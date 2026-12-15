'use strict'
const {roles}=require('./smk01.cjs')
const {site}=require('./smk05.cjs')
const aliases={ops:'operations',biz:'enterprise',gov:'government'}
function roleFor(role,path=''){
  if(role==='portal'||role==='public')return ''
  const key=Object.hasOwn(aliases,role)?aliases[role]:role
  if(roles.some(([k])=>k===key))return key
  const prefix=path.replace(site,'/').replace(/^\/model-hub-admin\//,'/').split('/')[1]
  if(['operation','ops','platform'].includes(prefix))return 'operations'
  if(['navigation','enterprise','business'].includes(prefix))return 'enterprise'
  return prefix==='government'?'government':''
}
function required(pages,requests){
  const keys=nodes=>[...new Set(nodes.map(n=>n.account).filter(Boolean))]
  return {ui:keys(pages),api:keys(requests),combined:keys([...pages,...requests])}
}
function sessions(accounts,root,progress){
 const sessions=new Map()
 let browser
 async function get(key){
   if(sessions.has(key))return sessions.get(key)
   const account=key&&accounts?.[key]
   const role=roles.find(([id])=>id===key)
   if(key&&(!role||!account?.username?.trim()||!account.password))throw Error('missing account')
   browser??=await require('playwright').chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true})
   const page=await browser.newPage({serviceWorkers:'block',acceptDownloads:false})
   page.setDefaultTimeout(10000)
   let signingIn=!!key
   const headers={}
   await page.context().route('**/*',route=>{
     const req=route.request(),url=req.url()
     const read=['GET','HEAD','OPTIONS'].includes(req.method())
     if(!(url.startsWith(site)||url.startsWith(root)))return route.abort()
     if(!read&&!(signingIn&&req.method()==='POST'&&url.startsWith(root)&&
       /^((auth\/)?login|account\/status|government\/dashboard\/core-metrics|enterprise\/workbench\/statistics)(\?|$)/.test(url.slice(root.length))))return route.abort()
     if(key&&url.startsWith(root)&&req.headers().authorization)headers.authorization=req.headers().authorization
     return route.continue()
   })
   if(key){
     const [,label,prefix,menu]=role
     progress(label+' · 使用测试环境账号登录')
     await page.goto(site+'login',{waitUntil:'domcontentloaded'})
     await page.getByPlaceholder('请输入手机号',{exact:true}).waitFor()
     if(page.url().split('?')[0]!==site+'login')throw Error('unexpected login page')
     await page.getByPlaceholder('请输入手机号',{exact:true}).fill(account.username.trim())
     await page.getByPlaceholder('请输入登录密码',{exact:true}).fill(account.password)
     await page.getByRole('button',{name:'登录',exact:true}).click()
     await page.waitForURL(url=>url.href.startsWith(site+prefix+'/'),{timeout:18000})
     await page.getByRole('menuitem',{name:menu,exact:true}).first().waitFor()
     signingIn=false
   }
   const session={page,async request(url,options){
     if(!key||!url.href.startsWith(root))throw Error('invalid target')
     const response=await page.request.fetch(url.href,{method:options.method,data:options.body,
       headers:{'content-type':'application/json',...headers},maxRedirects:0,timeout:12000})
     try{return new Response(await response.body(),{status:response.status()})}
     finally{await response.dispose()}
   }}
   sessions.set(key,session)
   return session
 }
 return {get,close:async()=>{await browser?.close().catch(()=>{})}}
}
module.exports={sessions,roleFor,required}
