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
 chromium.launch=async()=>browser
 const create=browser.newPage.bind(browser)
 browser.newPage=async opts=>{
   const p=await create(opts)
   const context=p.context()
   await context.route('**/*',r=>{
     const user=roles.find(([,label,prefix])=>r.request().url()===site+prefix+'/home')
     const login='<input placeholder="请输入手机号"><input type=password placeholder="请输入登录密码"><button>登录</button><script>document.querySelector("button").onclick=()=>{const [u,p]=document.querySelectorAll("input");if(p.value===u.value+"-test")location.href='+JSON.stringify(Object.fromEntries(roles.map(([key,label,prefix])=>[key,prefix])))+'[u.value]+"/home"}</script>'
     return r.fulfill({contentType:'text/html;charset=utf-8',body:user?'<div role="menuitem">'+user[3]+'</div>':login})
   })
   context.route=async()=>{}
   return p
 }
 const group=sessions(accounts,root,()=>{})
 try{
   const contexts=new Set()
   for(const [key] of roles){
     const current=await group.get(key)
     assert.equal(current,await group.get(key))
     contexts.add(current.page.context())
     await assert.rejects(current.request(new URL('https://example.invalid'),{}))
   }
   assert.equal(contexts.size,3)
   console.log('PASS isolated logins and session reuse, role mapping and origin checks')
 }finally{await group.close();await browser.close()}
}
main().catch(e=>{console.error(e.message.slice(0,200));process.exitCode=1})
