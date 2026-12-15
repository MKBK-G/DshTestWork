'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const shared=require('./accounts.cjs')
const smk=require('./smk07.cjs')
const os=require('node:os')
os.homedir=()=>require('node:path').join(os.tmpdir(),require('node:crypto').randomUUID())
delete process.env.DSH_SMK07_INPUT
async function main(){
 const browser=await chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true})
 const original=shared.sessions
 try{
  const page=await browser.newPage({serviceWorkers:'block'})
  let html='<body><script>setTimeout(()=>document.body.innerHTML="AI 图片生成",450);setTimeout(()=>document.body.innerHTML+="<button>生成</button>",850)</script>'
  let writes=0
  let fixtureStatus=200
  await page.route('**/*',r=>{
    if(r.request().url().includes('/enterprise/record/image/latest?'))return r.fulfill({status:fixtureStatus,json:{}})
    if(r.request().method()!=='GET')writes++
    return r.fulfill({contentType:'text/html;charset=utf-8',body:html})
  })
  const catalog=[{capability:'IMAGE',capabilityName:'图片',modelCount:1,models:[{id:7,modelName:'示例',status:'LISTED',capability:'IMAGE',authorized:true}]}]
  const fixture={page,api:{async fetch(url,{method}){
    assert.equal(method,'GET')
    const data=url.endsWith('/catalog')?catalog:{consumedPoints:0,availablePoints:1,frozenPoints:0}
    return {status:()=>200,json:async()=>({code:200,data}),dispose:async()=>{}}
  }}}
  shared.sessions=()=>({get:async()=>fixture,close:async()=>{}})
  const account={username:'fixture',password:'fixture'}
  const r=await smk.run(null,{mode:'combined',accounts:{enterprise:account,operations:account}})
  console.log('delayed render:',r.evidence)
  assert.match(r.evidence,/模型选择控件/)
  assert.equal(writes,0)
  html='<div class="el-loading-mask">加载中</div><button>开始生成</button><script>setTimeout(()=>document.querySelector("div").remove(),300)</script>'
  await page.goto(smk.site+'enterprise-aigc/imageAI')
  await smk.pageReady(page,'示例',smk.generateButton(page,{}),2000)
  assert.equal(await page.locator('.el-loading-mask').count(),0)
  for(const [body,reason] of [['<body></body>',/白屏/],['<div class="el-loading-mask">加载中</div>',/加载超时/],['<div role="alert">接口异常</div>',/错误提示/],['<button>生成记录</button>',/生成按钮未就绪/],['<script>history.replaceState(null,"","/model-hub-admin/login")</script>',/登录/]]){
    html=body

    await page.goto(smk.site+'enterprise-aigc/imageAI')
    await assert.rejects(smk.pageReady(page,'示例',smk.generateButton(page,{}),300),reason)
  }
  assert.equal(writes,0)
  html='<div role="alert" class="el-alert--info">失败不扣费</div><button>生成</button>'
  await page.goto(smk.site+'enterprise-aigc/imageAI')
  await smk.pageReady(page,'示例',smk.generateButton(page,{}),500)
  fixtureStatus=502
  html=`<body><script>fetch("/model-hub-api/admin-api/enterprise/record/image/latest?private=fixture",{method:"POST"}).then(()=>document.body.innerHTML='<div role="alert">系统接口502异常 fixture</div>')</script>`
  const error=await smk.run(null,{mode:'combined',accounts:{enterprise:account,operations:account}})
  assert.equal(error.status,'阻塞')
  assert.match(error.evidence,/POST .*latest HTTP 502/)
  assert.doesNotMatch(error.evidence,/private|fixture/)
  console.log(error.evidence)
  assert.equal(writes,0)
  console.log('PASS offline delayed rendering, blank, loading, error, missing button, login redirect')
 }finally{shared.sessions=original;await browser.close()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
