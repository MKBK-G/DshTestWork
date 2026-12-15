'use strict'
// Headless workbench UI adapter. Frontend backed by the real store and signed Playwright client.
// Only the current SMK-05 automationScripts field can be changed.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {read,save}=require('../store.cjs')
const {plan,history}=require('../flow.cjs')
const runner=require('./runner.cjs'),{submit}=require('./client.cjs')
const id='SMK-05',local='http://127.0.0.1:38474'
const get=s=>s.cases.find(c=>c.id===id)
const current=()=>get(read())
const {digest}=require('./scripts.cjs')
async function main(){
 const b=await chromium.launch({channel:'msedge',headless:true})
 const dist=path.resolve(__dirname,'../dist')
 const generated=runner.analyze(id,'generate'),hash=digest(generated)
 let job,mode,problem,state
 try{
  const p=await b.newPage({viewport:{width:1440,height:900},serviceWorkers:'block'})
  p.setDefaultTimeout(12000)
  p.on('dialog',d=>/按当前全量链路|仅在测试环境/.test(d.message())?d.accept():d.dismiss())
  await p.route('**/*',async r=>{
   try{
    const req=r.request(),u=new URL(req.url())
    if(u.origin===local&&req.method()==='GET'){
      const file=path.resolve(dist,'.'+(u.pathname==='/'?'/index.html':u.pathname))
      if(!file.startsWith(dist+path.sep)||!fs.existsSync(file))return r.abort()
      return r.fulfill({path:file})
    }
    if(![local,'http://127.0.0.1:38475'].includes(u.origin))return r.abort()
    const args=req.postDataJSON(),s=read(),c=get(s)
    const reply=json=>r.fulfill({json})
    if(u.port==='38475'){
      if(args.action==='analyze'&&args.id!==id)return reply(runner.analyze(args.id))
      assert.equal(args.id,id)
      if(['generate','validate','analyze'].includes(args.action))return reply(runner.analyze(id,args.action,args.draft))
      if(args.action==='start'){
        assert.equal(args.mode,mode);assert.equal(args.scriptId,hash);assert.equal(args.rev,s.rev)
        assert.equal(digest(c.automationScripts),hash)
        assert(!job)
        state=null
        job=submit(id,mode,x=>{state=x})
        while(!state)await Promise.race([job.then(v=>{state={runId:v.runId,result:v}}),new Promise(ok=>setTimeout(ok,50))])
        return reply({runId:state.runId})
      }
      if(args.action==='status')return reply(state)
      return r.abort()
    }
    switch(u.pathname){
      case '/load':return reply(s)
      case '/rev':return reply(s.rev)
      case '/select':return reply(true)
      case '/history':return reply(history(args.id))
      case '/plan':return reply(plan(s.cases.find(x=>x.id===args.id),s))
      case '/save':{
        assert.equal(args.rev,s.rev)
        const draft=get(args).automationScripts
        assert.equal(digest(draft),hash)
        const report=runner.analyze(id,'validate',draft)
        assert.deepEqual(report.modes,['ui','api','combined'])
        c.automationScripts=draft
        return reply(save(s))
      }
      default:return r.abort()
    }
   }catch(e){problem=e.name;console.log('adapter',problem,e.stack.split('\n').filter(l=>l.includes('accept05.cjs:')).at(0),new URL(r.request().url()).pathname);await r.abort().catch(()=>{})}
  })
  const btn=name=>p.getByRole('button',{name,exact:true})
  await p.goto(local+'/#'+require('crypto').randomUUID())
  await btn(current().title).click()
  await btn('链路分析').click()
  await btn('自动化脚本').click()
  const editor=k=>p.getByLabel(k+'自动化脚本',{exact:true})
  if(process.argv.includes('--save')&&digest(current().automationScripts||{})!==hash){
    await btn(current().automationScripts?'重新生成':'生成脚本').click()
    await btn('保存脚本').click()
    for(let i=0;i<40&&digest(current().automationScripts||{})!==hash;i++)await p.waitForTimeout(250)
    assert.equal(digest(current().automationScripts),hash)
    console.log('SAVED',hash)
    await p.reload()
    await btn(current().title).click();await btn('链路分析').click();await btn('自动化脚本').click()
  }
  for(const [name,k] of [['UI ','ui'],['接口','api']]){
    const items=JSON.parse(await editor(name).inputValue())
    assert.equal(digest(items),digest(generated[k]))
    console.log('READBACK',k,items.length,digest(items[0].source))
  }
  await p.getByText(/当前脚本 · UI/).waitFor()
  for(mode of process.argv.slice(2).filter(x=>['ui','api','combined'].includes(x))){
    job=null;problem=null
    await btn('选择执行方式').click()
    const name={ui:'UI 自动化执行',api:'接口自动化执行',combined:'UI + 接口联合执行'}[mode]
    await p.getByRole('menuitem',{name,exact:true}).click()
    for(let i=0;i<50&&!job&&!problem;i++)await p.waitForTimeout(200)
    assert(job)
    const result=await job
    console.log(mode,result.runId,result.status,result.evidence,result.checks.at(-1))
    assert.equal(result.status,'通过')
    assert(result.checks.includes('脚本版本 '+hash))
    assert(history(id).some(x=>x.runId===result.runId))
    await p.locator('.exec-history').first().getByText(name+' · 已有数据复查通过',{exact:false}).waitFor()
    await p.waitForFunction(()=>!document.querySelector('[aria-label="执行用例"]').disabled)
    console.log('HISTORY OK',mode)
  }
 }finally{await b.close()}
}
main().catch(e=>{console.error(e.name,e.stack.split('\n').filter(x=>x.includes('accept05.cjs:')).slice(-2),e.name==='TimeoutError'?e.message.split('\n')[2]?.slice(0,90):'');process.exitCode=1})