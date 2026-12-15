// Local regression test. No network and no real accounts. Electron guest is simulated.
const fs = require('fs'), path = require('path'), assert = require('node:assert/strict')
const {chromium} = require('playwright')
const studio = 'http://127.0.0.1:38474', base = 'https://tec.vlanddigital.com/model-hub-admin/'
const plugin=fs.readFileSync(path.join(__dirname,'desktop/client.template.js'),'utf8').replace('__WORKBENCH_KEY__','test')
async function run(officeTest){
 const b = await chromium.launch({channel:'msedge'})
 try{
 const p = await b.newPage({viewport:{width:1390,height:850}})
 p.setDefaultTimeout(4300)
 await p.route('**/*',r=>{
   const u = new URL(r.request().url())
   if(u.origin==='https://desktop.invalid')return r.fulfill({contentType:'text/html',body:'<body style="margin:0"><div><div data-shell-bottom></div><div class="_centerCol" style="width:100vw;height:100vh"></div></div></body>'})
   if(u.origin===studio){
     if(u.pathname==='/load')return r.fulfill({json:{rev:1,cases:[],groups:[],bugs:[],settings:{environment:'测试环境',accounts:{},mockJson:'{}',baseUrl:base}}})
     if(r.request().method()!=='GET')return r.fulfill({json:1})
     return r.fulfill({path:(process.env.PREVIEW_DIST||__dirname+'/dist')+'/'+(u.pathname==='/'?'index.html':u.pathname.slice(1))})
   }
   return r.fulfill({contentType:'text/html',body:'<button disabled>登录中...</button>'})
 })
 const test=officeTest && await officeTest(p,b,base)
 await p.goto('https://desktop.invalid/')
 await p.evaluate(()=>{
   window.events=[];const nativeTimer=window.setTimeout.bind(window);window.setTimeout=(fn,ms,...a)=>nativeTimer(fn,ms>=15000?90:ms,...a)
   window.__ModuleLoader__={load:m=>m.factory().apply({on(){}})}
   window.dshDesktop={browser:{acquire:async()=>({lease:'lease1',partition:'partition1'}),release:async()=>events.push('release')}}
   new MutationObserver(()=>{
     for(const guest of document.querySelectorAll('webview:not([data-ready])')){
       guest.dataset.ready='yes'
       guest.loadURL=async url=>{events.push('open '+url);guest.dispatchEvent(new Event('dom-ready'))}
       guest.reload=()=>events.push('refresh')
       if(window.testResourceTiming){
         window.site='https://tec.vlanddigital.com/model-hub-admin/operation/office'
         guest.getURL=()=>window.site
         guest.executeJavaScript=window.testResourceTiming
         guest.reloadIgnoringCache=async()=>{
           events.push('refresh')
           await window.reloadFixture()
           guest.dispatchEvent(new Event('dom-ready'))
         }
       }
       guest.dispatchEvent(new Event('dom-ready'))
     }
   }).observe(document.body,{subtree:true,childList:true})
 })
 await p.addScriptTag({content:plugin})
 const outer=p.frameLocator('#tbworkspace iframe')
 const button=name=>outer.getByRole('button',{name,exact:true})
 await button('网页').click()
 await p.locator('webview').waitFor({state:'visible'}).catch(()=>{throw Error('网页仍使用嵌套框架，缺少独立浏览会话')})
 const guest=p.locator('webview')
 assert.equal(await guest.getAttribute('src'),'about:blank#lease1')
 assert.equal(await guest.getAttribute('partition'),'partition1')
 assert.equal(await outer.locator('iframe[title="网页预览"]').count(),0)
 if(test)return await test({outer,button,guest})
 await button('刷新网页').click()
 await p.waitForFunction(()=>events.includes('refresh'))
 assert.deepEqual(await p.evaluate(()=>events),['open '+base,'refresh'])
  await outer.getByText('加载较慢，可继续等待或刷新',{exact:true}).waitFor()
 assert.equal(await guest.count(),1)
 await guest.evaluate(x=>x.dispatchEvent(new Event('dom-ready')))
 await outer.getByText('独立会话',{exact:true}).waitFor()
 await p.setViewportSize({width:1200,height:790})
 await p.waitForFunction(()=>document.querySelector('webview').getBoundingClientRect().width<850)
 await p.evaluate(()=>window.postMessage({type:'tb:website',op:'hide'},'*'))
 await button('网页').click()
 assert.equal(await guest.isVisible(),true)
 await outer.getByRole('button',{name:'工作台设置',exact:true}).first().click()
 await guest.waitFor({state:'hidden'})
 await button('网页').click()
 await guest.waitFor({state:'visible'})
 assert.deepEqual(await p.evaluate(()=>events),['open '+base,'refresh'])
 await p.evaluate(()=>window.__tbCleanup())
 assert.equal(await guest.count(),0)
 assert.deepEqual(await p.evaluate(()=>events),['open '+base,'refresh','release'])
 console.log('PASS independent guest, refresh, resize, switch/back, dispose')
 } finally {await b.close()}
}
module.exports=run
if(require.main===module)run().catch(e=>{console.error(e.message.slice(0,240));process.exitCode=1})
