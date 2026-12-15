const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
async function test(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try {
  const page=await browser.newPage({viewport:{width:1500,height:900}})
  page.setDefaultTimeout(6000)
  await page.route('**/*',r=>{
   const u=new URL(r.request().url())
   if(u.origin==='https://shell.invalid')return r.fulfill({contentType:'text/html;charset=utf-8',body:
    '<body style="margin:0"><div style="display:flex"><aside class="_sidebarCol" style="width:250px"><button>自动化任务</button>工作区</aside><main class="_centerCol" style="flex:1;height:100vh"><textarea style="width:100%;box-sizing:border-box"></textarea></main><div data-shell-bottom></div></div>'})
   if(u.origin!=='http://127.0.0.1:38474')return r.abort()
   if(u.pathname==='/load')return r.fulfill({json:{rev:1,cases:[],groups:[],bugs:[],settings:{environment:'测试环境',accounts:{},mockJson:'{}',baseUrl:''}}})
   if(r.request().method()!=='GET')return r.fulfill({json:1})
   return r.fulfill({path:path.join(__dirname,'dist',u.pathname==='/'?'index.html':u.pathname)})
  })
  await page.goto('https://shell.invalid')
  await page.evaluate(()=>window.__ModuleLoader__={load:m=>m.factory().apply({on(){}})})
  await page.addScriptTag({path:process.argv[2]||path.join(__dirname,'desktop/client.template.js')})
  await page.locator('aside #tbmenu').waitFor()
  await page.frameLocator('#tbworkspace iframe').getByText('测试工作台',{exact:true}).first().waitFor()
  async function check(){
   const [a,b,c]=await Promise.all(['aside','#tbworkspace','textarea'].map(x=>page.locator(x).boundingBox()))
   assert(a.width>0&&a.x+a.width<=b.x&&b.width>=378&&b.x+b.width<=c.x&&c.width>=310)
  }
  await check()
  await page.getByText('收起对话').click()
  await page.getByText('恢复对话').click()
  await check()
  await page.getByText('关闭工作台').click()
  await page.locator('#tbmenu').click()
  await check()
  console.log('PASS three columns, collapse, restore, reopen')
 } finally {await browser.close()}
}
test().catch(e=>{console.error(e.message.slice(0,160));process.exitCode=1})
