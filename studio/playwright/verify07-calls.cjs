const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {inspectCalls,site}=require('./smk07.cjs')
const {base}=require('./api07.cjs')
;(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true})
 try{
  const page=await browser.newPage({serviceWorkers:'block'})
  let alert='',code=200,requests=0
  const denied=new WeakSet()
  await page.route('**/*',r=>{
   if(r.request().method()!=='GET'){denied.add(r.request());return r.abort()}
   if(r.request().url()===site+'fixture')return r.fulfill({contentType:'text/html; charset=utf-8',body:'<main>企业调用记录</main>'+alert+'<script>fetch("'+base+'/enterprise/model-call-record/page")</script>'})
   if(r.request().url()===base+'/enterprise/model-call-record/page'){
    requests++
    return r.fulfill({json:{code,data:alert.includes('CALL123')?[{callId:'CALL123'}]:[],total:1}})
   }
   return r.abort()
  })
  const run=()=>inspectCalls({page,wasDenied:req=>denied.has(req)},site+'fixture')
  alert='<div role="alert">如有异常，请联系管理员</div>'
  assert.match(await run(),/页面检查通过/)
  alert='<div role="alert">请求异常</div>'
  assert.match(await run(),/业务码 200.*错误提示.*请求异常/)
  alert='<div class="el-message--error" role="alert">异常记录</div>'
  assert.match(await run(),/错误提示/)
  await page.evaluate(()=>setTimeout(()=>document.querySelector('.el-message--error').remove(),200))
  alert='';code=500
  assert.match(await run(),/3.1.*HTTP 200.*业务码 500/)
  code=200
  alert='<script>fetch("'+base+'/enterprise/dept/list?private=1",{method:"POST"}).catch(()=>{})</script>'
  const reason=await run()
  assert.match(reason,/dept.list 工作台策略拦截/)
  assert(!reason.includes('private'))
  alert='<div role="alert">异常</div>'
  assert.match(await run(),/页面提示.*异常.*待核实/)
  alert='<table><tr><td>CALL123</td><td><span role="alert">异常</span></td></tr></table><div role="alert">正常<span hidden>异常</span></div>'
  assert.match(await run(),/表格已显示接口首笔流水.*页面检查通过/)
  assert.equal(requests,7)
  console.log('PASS isolated 3.1 static guidance, live alert, explicit error, business failure')
 }finally{await browser.close()}
})()
const {describeCall}=require('./smk07.cjs')
const gen={createdAt:'2026-12-16 05:28:01',modelCode:'fixture',generatedCount:1,pointsCost:4,taskId:'test'}
const call={callTime:'2026-12-16 05:28:02',modelCode:'fixture',imageCount:1,pointsConsumption:4,capability:'IMAGE',modelType:'NORMAL',callStatus:'SUCCESS',callId:'CALL123'}
assert.match(describeCall([call,{...call,callTime:'2026-12-16 05:22:42'}],gen),/候选流水 CALL123/)
assert.match(describeCall([call,call],gen),/无法唯一/)
assert.match(describeCall([call],{...gen,taskId:'CALL123'}),/明细一致/)
assert.match(describeCall([call],{...gen,taskId:'CALL123',pointsCost:5}),/不符/)
