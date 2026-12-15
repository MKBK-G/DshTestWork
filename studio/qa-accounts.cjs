const assert=require('node:assert/strict')
const {roleFor,required,sessions}=require('./playwright/accounts.cjs')
const {roles}=require('./playwright/smk01.cjs')
const {site}=require('./playwright/smk05.cjs')
const {chromium}=require('playwright')
async function main(){
 const launch=chromium.launch.bind(chromium)
 const root=new URL('/model-hub-api/admin-api/',site).href
 const accounts={}
 for(const [role] of roles)accounts[role]={username:role,password:role+'-test'}
 assert.equal(roleFor('portal','/ops/page'),'')
 assert.equal(roleFor('biz'),'enterprise')
 assert.equal(roleFor(null,'/government/company/page'),'government')
 assert.deepEqual(required([{account:'enterprise'}],[{account:'operations'}]).combined,['enterprise','operations'])
 const browser=await launch({channel:'msedge',headless:true})
 chromium.launch=async()=>({newPage:opts=>browser.newPage(opts),close:async()=>{}})
 try{
 const create=browser.newPage.bind(browser)
 browser.newPage=async opts=>{
   const p=await create(opts)
   const context=p.context()
   await context.route('**/*',r=>{
     if(r.request().method()==='POST')return r.fulfill({json:{code:200}})
     const user=roles.find(([,label,prefix])=>r.request().url()===site+prefix+'/home')
     const login='<input placeholder="请输入手机号"><input type=password placeholder="请输入登录密码"><button>登录</button><script>document.querySelector("button").onclick=async()=>{await fetch("/model-hub-api/admin-api/login",{method:"POST"});const [u,p]=document.querySelectorAll("input");if(p.value===u.value+"-test")location.href='+JSON.stringify(Object.fromEntries(roles.map(([key,label,prefix])=>[key,prefix])))+'[u.value]+"/home"}</script>'
     return r.fulfill({contentType:'text/html;charset=utf-8',body:user?'<div role="menuitem">'+user[3]+'</div>':login})
   })
   // Keep production route decisions, redirect allowed traffic to the fixture.
   const register=context.route.bind(context)
   context.route=(pattern,handler)=>register(pattern,r=>handler({
     request:()=>r.request(),abort:()=>r.abort(),continue:()=>r.fallback()
   }))
   return p
 }
 for(const base of [root.slice(0,-1),root]){
 const group=sessions(accounts,base,()=>{})
 try{
   const contexts=new Set()
   for(const [key] of roles){
     const current=await group.get(key)
     assert.equal(current,await group.get(key))
     contexts.add(current.page.context())
     assert.equal(await current.page.evaluate(async url=>{
       try{await fetch(url,{method:'POST'});return true}catch{return false}
     },root+'login'),false)
     await assert.rejects(current.request(new URL('https://example.invalid'),{}))
   }
   assert.equal(contexts.size,3)
   console.log('PASS offline login, post-login denial and role isolation',base.endsWith('/')?'slash':'no slash')
 }finally{await group.close()}
 }
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e.message.slice(0,200));process.exitCode=1})
