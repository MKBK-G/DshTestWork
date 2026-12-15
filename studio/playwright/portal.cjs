// 门户只读冒烟用例。仅允许审核过的入口及动作，独立临时会话，不使用政府端配置。
const {site}=require('./smk05.cjs')
async function run(id,progress){
 const checks=[]
 const verdict=(status,evidence)=>({status,checks,evidence,missing:status==='通过'?[]:[evidence]})
 let browser
 try{
   if(id==='HTTP-01'){
     progress('请求门户首页')
     const response=await fetch(site,{redirect:'error',signal:AbortSignal.timeout(12000)})
     await response.body?.cancel()
     checks.push('GET 门户首页 · HTTP '+response.status)
     return response.status===200?verdict('通过','门户首页返回 HTTP 200。'):verdict('失败','门户状态码与预期 200 不符。')
   }
   if(!/^WEB-0[1-4]$/.test(id))throw Error()
   progress('打开独立的门户测试窗口')
   browser=await require('playwright').chromium.launch({channel:'msedge',headless:false,chromiumSandbox:true})
   const page=await browser.newPage({serviceWorkers:'block',acceptDownloads:false})
   page.setDefaultTimeout(12000)
   await page.route('**/*',route=>{
     const req=route.request()
     if(req.isNavigationRequest()&&!req.url().startsWith(site))return route.abort()
     return route.continue()
   })
   const r=await page.goto(site+(id==='WEB-04'?'login':''),{waitUntil:'domcontentloaded'})
   if(!r?.ok())return verdict('阻塞','门户页面未正常加载。')
   const login=page.locator('a:text-is("登录")')
   const expected={'WEB-01':'申请入驻','WEB-02':'统一登录','WEB-03':'入驻流程','WEB-04':'忘记密码？'}[id]
   progress('检查门户控件和页面文案')
   if(id==='WEB-02')await login.click()
   const el=id==='WEB-01'?login:id==='WEB-03'?page.locator('a.btn-ghost:text-is("查询申请进度")'):page.locator('input[type=password]')
   await el.first().waitFor({state:'visible'})
   await page.getByText(expected).first().waitFor({state:'visible'})
   checks.push('目标控件可见','页面显示「'+expected+'」')
   return verdict('通过','已核对门户控件和「'+expected+'」文案。')
 }catch{return verdict('阻塞','门户、网络或目标控件未就绪，请核对页面。')}
 finally{await browser?.close().catch(()=>{})}
}
module.exports={run}
