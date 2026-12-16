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
function sessions(accounts,root,progress,policy={}){
 // Match on a path boundary. Dedicated modules omit the final slash;
 // the generic runner includes it. Policy paths always start with '/'.
 root=root.replace(/\/+$/,'')+'/'
 const sessions=new Map()
 const writeCount=new Map()
 const readPost=policy.readPost||[]
 const writeOnce=policy.writeOnce||[]
 let browser
 async function get(key){
   if(sessions.has(key))return sessions.get(key)
   const account=key&&accounts?.[key]
   const role=roles.find(([id])=>id===key)
   if(key&&(!role||!account?.username?.trim()||!account.password))throw Error('missing account')
   if(key)progress(role[1]+' · 启动后台浏览器')
   browser??=await require('playwright').chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true})
   const page=await browser.newPage({serviceWorkers:'block',acceptDownloads:false})
   page.setDefaultTimeout(10000)
   let signingIn=!!key
   const headers={}
   const denied=new WeakSet()
   await page.context().route('**/*',route=>{
     const req=route.request(),url=req.url()
     const read=['GET','HEAD','OPTIONS'].includes(req.method())
     if(!(url.startsWith(site)||url.startsWith(root)))return route.abort()
     if(!read){
      const relative=url.startsWith(root)?url.slice(root.length-1):''
      const signing=signingIn&&req.method()==='POST'&&url.startsWith(root)&&
        /^\/((auth\/)?login|account\/status|government\/dashboard\/core-metrics|enterprise\/workbench\/statistics)(\?|$)/.test(relative)
      const scoped=(key==='enterprise'&&relative.startsWith('/enterprise/'))||
        (key==='operations'&&relative.startsWith('/ops/'))
      const postQuery=scoped&&req.method()==='POST'&&readPost.some(rule=>rule.test(relative))
      let write=false
      if(!signingIn&&scoped&&req.method()==='POST'){
        const rule=writeOnce.find(item=>item.test(relative))
        if(rule&&!(writeCount.get(rule)>=1)){writeCount.set(rule,(writeCount.get(rule)||0)+1);write=true}
      }
      if(!signing&&!postQuery&&!write){denied.add(req);return route.abort()}
    }
     if(key&&url.startsWith(root)&&req.headers().authorization)headers.authorization=req.headers().authorization
     return route.continue()
   })
   if(key){
     const [,label,prefix,menu]=role
     progress(label+' · 打开登录页')
     await page.goto(site+'login',{waitUntil:'domcontentloaded'})
     progress(label+' · 定位登录表单')
     await page.getByPlaceholder('请输入手机号',{exact:true}).waitFor()
     if(page.url().split('?')[0]!==site+'login')throw Error('unexpected login page')
     await page.getByPlaceholder('请输入手机号',{exact:true}).fill(account.username.trim())
     await page.getByPlaceholder('请输入登录密码',{exact:true}).fill(account.password)
     await page.getByRole('button',{name:'登录',exact:true}).click()
     progress(label+' · 等待登录跳转')
     await page.waitForURL(url=>url.href.startsWith(site+prefix+'/'),{timeout:18000})
     progress(label+' · 核对登录后菜单')
     const primary=page.getByRole('menuitem',{name:menu,exact:true})
     try{
       await primary.first().waitFor({state:'visible'})
     }catch(error){
       // A collapsed enterprise sidebar may use a navigation link instead.
       // Require the same label, trusted route and a unique visible link.
       if(key!=='enterprise'||!page.url().startsWith(site+prefix+'/'))throw error
       const link=page.locator('nav,aside,[role="navigation"]').getByRole('link',{name:menu,exact:true}).filter({visible:true})
       if(await link.count()!==1)throw error
       const href=await link.getAttribute('href')
       if(!href||new URL(href,page.url()).href!==site+'navigation/workbench')throw error
     }
     signingIn=false
     // A later page/API failure must not be attributed to the login menu.
     progress(label+' · 登录后菜单已确认')
   }
   // APIRequestContext shares cookies but does not inherit the SPA's request headers.
   const api={async fetch(target,{method='GET',data,timeout=20000}={}){
     const url=new URL(target)
     if(!key||!url.href.startsWith(root)||url.username||url.password)throw Error('invalid target')
     const relative=url.href.slice(root.length-1)
     const scoped=(key==='enterprise'&&relative.startsWith('/enterprise/'))||
       (key==='operations'&&relative.startsWith('/ops/'))
     if(method!=='GET'&&!(method==='POST'&&scoped&&readPost.some(rule=>rule.test(relative))))
       throw Error('read-only API')
     return page.request.fetch(url.href,{method,data,timeout,maxRedirects:0,
       headers:{'content-type':'application/json',...headers}})
   }}
   const session={page,api,wasDenied:req=>denied.has(req),async request(url,options){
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
