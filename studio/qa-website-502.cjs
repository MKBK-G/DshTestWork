// A local, network-isolated Edge page supplies actual HTTP resource timings.
// Only the Electron bridge is simulated. No real site traffic or credentials.
const assert=require('node:assert/strict')
const run=require('./qa-website.cjs')
run(async(p,b,base)=>{
 const web=await b.newPage({serviceWorkers:'block'})
 const codes={statistics:502,page:502,edit:502}
 const requests=[]
 await web.route('**/*',r=>{
   const url=new URL(r.request().url())
   if(r.request().resourceType()==='document'){
     return r.fulfill({contentType:'text/html',body:'<main>Test</main>'})
   }
   const name=url.pathname.split('/').pop()
   if(!Object.hasOwn(codes,name))return r.abort()
   requests.push(name)
   return r.fulfill({status:codes[name],contentType:'application/json',body:'{}'})
 })
 const query=(names)=>web.evaluate(async names=>{
   for(const name of names){
     const reply=await fetch('/model-hub-api/admin-api/ops/government/'+name+'?ignored=1',{method:name==='statistics'?'GET':'POST'})
     await reply.text()
   }
 },names)
 await web.goto(base+'operation/office')
 await query(['statistics','page'])
 await p.exposeFunction('testResourceTiming',src=>web.evaluate(src))
 await p.exposeFunction('reloadFixture',async()=>{
   codes.page=200
   await web.reload()
   await query(['statistics','page','edit'])
 })
 return async({outer,button,guest})=>{
   const notice=outer.getByRole('alert')
   await notice.filter({hasText:'502'}).waitFor({timeout:4500}).catch(()=>{throw Error('两项同时 502，工作台未提供恢复入口')})
   const combined=await notice.innerText()
   assert.match(combined,/统计/)
   assert.match(combined,/列表/)
   assert.doesNotMatch(combined,/\?|ignored/)
   assert.deepEqual(await p.evaluate(()=>events),['open '+base])
   assert.deepEqual(requests,['statistics','page'])
   codes.statistics=200
   await query(['statistics'])
   await notice.filter({hasText:'列表',hasNotText:'统计'}).waitFor()
   await button('重新加载当前页').click()
   await notice.waitFor({state:'hidden'})
   await outer.locator('span[role=status][title*="机关列表 HTTP 200"]').waitFor()
   assert.deepEqual(await p.evaluate(()=>events),['open '+base,'refresh'])
   assert.equal(await notice.count(),0)
   await p.evaluate(()=>{window.site='https://tec.vlanddigital.com/model-hub-admin/operation/enterprise';document.querySelector('webview').dispatchEvent(new Event('did-navigate-in-page'))})
   await outer.locator('span[role=status][title=""]').waitFor()
   assert.equal(await notice.count(),0)
   await p.evaluate(()=>window.__tbCleanup())
   assert.equal(await guest.count(),0)
   console.log('PASS Edge HTTP 502 records, partial failure, refresh, no replay, navigation')
 }
}).catch(e=>{console.error(e.message.slice(0,265));process.exitCode=1})
