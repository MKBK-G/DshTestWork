process.env.STUDIO_TEST=':memory:'
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const script=require('./playwright/smk05.cjs')
const {read,save}=require('./store.cjs')
const runner=require('./playwright/runner.cjs')
const id='SMK-05',d={adminPhone:'gov-user',org:'示例机关'}
const accounts={operations:{username:'ops-user',password:'example-ops'},government:{username:d.adminPhone,password:'example-gov'}}
async function test(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const page=await browser.newPage({serviceWorkers:'block'})
  page.setDefaultTimeout(2500)
  await page.route('**/*',route=>{
    const url=route.request().url()
    if(!url.startsWith(script.site))return route.abort()
    if(!url.includes('/login'))return route.fulfill({contentType:'text/html',body:'<script>location.replace(\x22login\x22)</script>'.replace('login',script.site+'login')})
    return route.fulfill({contentType:'text/html;charset=utf-8',body:
      '<input placeholder="请输入手机号"><input type=password placeholder="请输入登录密码"><button>登录</button><script>document.querySelector("button").onclick=()=>{const [u,p]=document.querySelectorAll("input");if(u.value==="ops-user"&&p.value==="example-ops")document.body.innerHTML="<div role=menuitem>机关管理</div>";if(u.value==="gov-user"&&p.value==="example-gov")document.body.innerHTML="<div>示例机关</div>"}</script>'})
  })
  await assert.rejects(script.signIn(page,'ops',d,{operations:{username:'ops-user'}}),/设置/)
  await assert.rejects(script.signIn(page,'gov',d,{government:accounts.operations}),/不一致/)
  assert.equal(await page.locator('input[type=password]').inputValue(),'')
  const s=read()
  s.settings.baseUrl=script.site
  save(s)
  const draft=runner.analyze(id,'generate')
  const current=read()
  current.cases.find(x=>x.id===id).automationScripts=draft
  save(current)
  script.run=async (_,{accounts:bound})=>{
    assert.deepEqual(bound,accounts)
    await script.signIn(page,'ops',d,bound)
    await script.signIn(page,'gov',d,bound)
    return {status:'通过',checks:['offline'],missing:[],simulated:true}
  }
  for(const mode of ['ui','api','combined','trial']){
    const x={...runner.current(id),mode:mode==='trial'?'combined':mode,accounts,action:mode==='trial'?'trial':'start',draft}
    const task=runner.begin(x)
    const result=await task.finish
    assert.equal(result.status,'通过')
    assert(!JSON.stringify(result).includes('example-ops'))
  }
  console.log('PASS offline SMK-05 session recovery, role checks, UI/API/combined/trial')
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e.message.slice(0,200));process.exitCode=1})
