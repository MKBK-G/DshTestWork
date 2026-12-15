// Isolated Playwright + workbench integration. No live test site, no persistent records.
process.env.STUDIO_TEST=':memory:'
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {run,site,runApi}=require('./playwright/smk05.cjs')
const {read,save}=require('./store.cjs')
const {plan,history}=require('./flow.cjs')
const crypto=require('node:crypto'),path=require('node:path')
const fs=require('node:fs')
const dist=process.env.PREVIEW_DIST||path.join(__dirname,'dist')
const state=read(),entry=state.cases.find(c=>c.id==='SMK-05')
Object.assign(entry,require('./smk05-plan.json').changes)
state.settings.baseUrl=site;state.settings.environment='测试环境'
save(state)
const version=plan(entry,state).version
assert.equal(version,'f5d529db391e34e8')
const local='http://127.0.0.1:38474',fakeKey=crypto.randomUUID()
async function main(){
 const runner=require('./playwright/runner.cjs')
 process.env.DSH_SMK05_INPUT='invalid-fixture'
 assert.equal((await run(null)).status,'阻塞')
 assert.equal(require('./playwright/api05.cjs').allowed.length,10)
 const b=await chromium.launch({channel:'msedge'})
 try {
  const p=await b.newPage({viewport:{width:1050,height:780}})
  p.setDefaultTimeout(6000)
  const errs=[]
  p.on('pageerror',e=>errs.push(e.message))
  for(let i=1;i<=3;i++){
    const s=read()
    save(s,{id:'SMK-05',rev:s.rev,runId:'earlier-'+i,version,mode:'历史样本'+i,time:new Date().toISOString(),status:'通过'})
  }
  let starts=0,result,used
  const labels={ui:'UI 自动化执行',api:'接口自动化执行',combined:'UI + 接口联合执行'}
  await p.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url())
    if(u.port==='38475'){
      const body=req.postData(),args=req.postDataJSON(),h=req.headers()
      if(['generate','validate','analyze'].includes(args.action)){
        try{return r.fulfill({json:require('./playwright/runner.cjs').analyze(args.id,args.action,args.draft)})}catch(e){return r.fulfill({status:400,json:{error:e.message}})}
      }
      assert.equal(args.id,'SMK-05')
      assert.equal(h['x-replay-proof'],crypto.createHmac('sha256',fakeKey).update('dsh-playwright-v1\n'+body).digest('hex'))
      assert(!h['x-key']&&!body.includes(fakeKey))
      if(args.action==='start'){
        assert.deepEqual(Object.keys(args.accounts).sort(),['government','operations'])
        assert.equal(args.accounts.operations.password,'运营端-example')
        assert.equal(args.accounts.government.username,'政府端-user')
        starts++;result=null;used=args.mode;assert.equal(args.version,version);return r.fulfill({json:{runId:'offline-'+starts}})}
      if(!result){
        const s=read()
        result={id:'SMK-05',rev:s.rev,runId:'offline-'+starts,version,mode:labels[used],time:new Date().toISOString(),checks:['模拟目标行'],missing:[],status:'通过',evidence:'隔离测试，仅内存'}
        s.cases.find(c=>c.id===result.id).status='passed'
        save(s,result)
      }
      return r.fulfill({json:{result}})
    }
    if(u.origin!==local)return r.abort()
    if(req.method()==='GET')return r.fulfill({path:path.join(dist,u.pathname==='/'?'index.html':u.pathname)})
    const args=req.postDataJSON(),s=read()
    if(u.pathname==='/save')assert.deepEqual(args.settings.accounts,{})
    const routes={'/save':()=>save(args),'/select':()=>true,'/rev':()=>s.rev,'/load':()=>s,'/history':()=>history(args.id),'/plan':()=>plan(s.cases.find(c=>c.id===args.id),s)}
    if(!routes[u.pathname])return r.abort()
    return r.fulfill({json:routes[u.pathname]()})
  })
  await p.goto(local+'/#'+fakeKey)
  const button=name=>p.getByRole('button',{name,exact:true})
  await button('工作台设置').click()
  for(const label of ['运营端','政府端','企业端']){
    await p.getByLabel(label+'账号',{exact:true}).fill(label+'-user')
    await p.getByLabel(label+'密码',{exact:true}).fill(label+'-example')
  }
  await p.locator('#workbench-settings-form button[type=submit]').click()
  await button('测试用例').click()
  await button(entry.title).click()
  const more=button('选择执行方式')
  assert.deepEqual(await p.locator('.qa-flow>nav button').allTextContents(),['执行前检查','链路分析','测试用例','执行记录'])
  await p.locator('.exec-check summary').first().waitFor()
  assert.equal(await p.locator('.exec-line').first().isVisible(),false)
  await p.locator('.exec-check summary').first().click()
  assert.equal(await p.locator('.exec-line:visible').count(),6)
  await button('链路分析').click()
  await button('生成脚本').click()
  {const ui=p.getByLabel('UI 自动化脚本',{exact:true}),api=p.getByLabel('接口自动化脚本',{exact:true})
  const us=JSON.parse(await ui.inputValue()),as=JSON.parse(await api.inputValue())
  assert.equal(us.length,6);assert.equal(as.length,19)
  assert.deepEqual(as.map(x=>x.method+' '+x.path),entry.apiChain.flatMap(a=>a.operations))
  await api.fill(JSON.stringify(as.slice(1)))
  await button('保存脚本').click()
  await p.getByText(/节点数量与用例不一致/).waitFor()
  await button('取消编辑').click()
  console.log('PASS full UI 6 + API 19, missing node rejected')}
  assert.equal(await p.locator('.path-review').count(),2)
  assert.equal(await p.locator('.manual-alt').count(),0)
  assert.equal(await p.locator('.path-review[open]').count(),0)
  await p.locator('.path-review summary').filter({hasText:'页面链路'}).click()
  await p.locator('.path-review summary').filter({hasText:'接口链路'}).click()
  assert.equal(await p.locator('.path-review[open]').count(),2)
  assert.equal(await p.locator('.path-review .case-api-stages>li ul>li').count(),19)
  console.log('PASS page/api disclosures with repeated calls, no extra manual button')
  await p.locator('.qa-flow>nav').getByText('测试用例').click()
  await p.locator('.qa-flow .case-field').first().waitFor()
  assert.equal(await p.locator('.path-review').count(),0)
  assert.equal(await p.getByText('需求与数据',{exact:true}).count(),0)
  assert.equal(await button('保存方案').count(),0)
  const texts=p.locator('.qa-flow .case-field-value')
  assert.ok(await texts.count()>=4)
  assert.ok(await texts.evaluateAll(nodes=>nodes.every(e=>getComputedStyle(e).color==='rgb(0, 0, 0)')))
  await texts.nth(1).hover()
  assert.equal(await texts.nth(1).evaluate(e=>getComputedStyle(e).color),'rgb(0, 0, 0)')
  console.log('PASS black case text')
  console.log('PASS four tabs and collapsed checks')
  await button('编辑用例').click()
  await button('保存用例').click()
  await p.getByRole('form',{name:'编辑用例'}).waitFor({state:'hidden'})
  await p.waitForFunction(()=>document.querySelector('[aria-label="执行用例"]')?.title.includes('默认执行'))
  assert.equal(runner.analyze(entry.id).version,version)
  await more.click()
  const menu=p.getByRole('menu',{name:'执行方式'})
  await menu.waitFor()
  assert.equal(await menu.getByRole('menuitem').count(),3)
  if(process.env.SCREEN_DIR)await p.screenshot({path:path.join(process.env.SCREEN_DIR,'menu.png')})
  await p.keyboard.press('Escape')
  await menu.waitFor({state:'hidden'})
  assert.equal(starts,0)
  await button('执行用例').click()
  await p.locator('.exec-history').first().getByText(/联合执行 · 通过/).waitFor()
  assert.equal(used,'combined')
  assert.equal(starts,1)
  assert.equal(await p.locator('.exec-history').count(),2)
  assert.match(await p.locator('.exec-history').nth(1).innerText(),/历史样本3/)
  assert.equal(history('SMK-05').length,4)
  assert.equal(await p.getByRole('dialog').count(),0)
  await p.waitForFunction(()=>document.querySelector('select[aria-label="用例状态"]')?.value==='passed')
  for(const m of ['ui','api','combined']){
    await more.click()
    const item=menu.getByRole('menuitem',{name:labels[m],exact:true})
    if(m==='api'){await p.keyboard.press('ArrowDown');await p.keyboard.press('Enter')}
    else await item.click()
    await p.locator('.exec-history').first().getByText(labels[m]+' · 通过',{exact:false}).waitFor()
    assert.equal(used,m)
    assert.equal(await p.locator('.exec-history').count(),2)
    await p.waitForFunction(()=>!document.querySelector('[aria-label="执行用例"]').disabled)
    assert.equal(await menu.isVisible(),false)
  }
  assert.equal(starts,4)
  await button(state.cases.find(c=>c.id==='SMK-01').title).click()
  await more.click()
  assert.equal(await menu.locator('button:disabled').count(),3)
  await p.keyboard.press('Escape')
  await button(entry.title).click()
  await button('链路分析').click()
  await button('生成脚本').click()
  const editor=p.getByLabel('接口自动化脚本',{exact:true})
  const edited=JSON.parse(await editor.inputValue())
  edited[0].expect={code:201}
  await editor.fill(JSON.stringify(edited))
  await button('保存脚本').click()
  await p.getByText(/专用阶段与已审核链路不一致/).waitFor()
  edited[0].expect={code:200}
  await editor.fill(JSON.stringify(edited))
  await button('保存脚本').click()
  await p.getByText(/当前脚本 · UI/).waitFor()
  assert.equal(read().cases.find(c=>c.id===entry.id).automationScripts.api[0].expect.code,200)
  assert.deepEqual(runner.analyze(entry.id).modes,['ui','api','combined'])
  await p.reload()
  await button(entry.title).click()
  await button('链路分析').click()
  await button('自动化脚本').click()
  assert.ok(await editor.isVisible())
  assert.equal(JSON.parse(await editor.inputValue())[0].expect.code,200)
  const uiEditor=p.getByLabel('UI 自动化脚本',{exact:true})
  const old={ui:JSON.parse(await uiEditor.inputValue()),api:JSON.parse(await editor.inputValue())}
  const versionHash=runner.analyze(entry.id).scriptId
  assert(await button('保存脚本').isEnabled())
  await button('保存脚本').click()
  await p.getByText('已保存并回读核对 · '+versionHash,{exact:true}).waitFor()
  delete old.ui[0].source
  delete old.api[0].source
  for(const x of old.api){
    x.transport='page-response'
    x.when=['1.3','2.2','3.1','3.2','3.3','3.4','4.2','5.4'].includes(x.node)?'首次按需':'查询核验'
  }
  await uiEditor.fill(JSON.stringify(old.ui))
  old.api[0].expect.code=201
  await editor.fill(JSON.stringify(old.api))
  await button('保存脚本').click()
  await p.getByText(/旧版页面监听草稿，1.1 的 expect/).waitFor()
  assert.equal(runner.analyze(entry.id).scriptId,versionHash)
  old.api[0].expect.code=200
  await editor.fill(JSON.stringify(old.api))
  await button('保存脚本').click()
  await p.getByText('旧版已升级，已保存并回读核对 · '+versionHash,{exact:true}).waitFor()
  assert.equal(JSON.parse(await editor.inputValue())[0].transport,'APIRequestContext')
  console.log('PASS unchanged re-save, preserve modified legacy draft, upgrade exact page-response, verify stored hash')
  await button('自动化脚本').click();assert.equal(await editor.isVisible(),false)
  assert.deepEqual(errs,[])
  console.log('PASS one click, history, case status, automation only')
 }finally{await b.close()}
}
main().catch(e=>{console.error(e.message.slice(0,500));process.exitCode=1})
