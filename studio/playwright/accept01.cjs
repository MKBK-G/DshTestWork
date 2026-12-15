'use strict'
// Headless workbench adapter. In-memory accounts only. No raw request logging.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('path')
const {read,save}=require('../store.cjs'),{plan,history}=require('../flow.cjs')
const runner=require('./runner.cjs'),{digest}=require('./scripts.cjs')
const id='SMK-01',local='http://127.0.0.1:38474',row=s=>s.cases.find(c=>c.id===id)
async function verify(accounts){
 const draft=runner.analyze(id,'generate'),hash=digest(draft)
 assert.equal(draft.version,'fdc399afb92d8150')
 const initial=read(),old=digest(row(initial).automationScripts||{})
 if(old!=='15e30589c835b319'&&old!==hash)throw Error('已有编辑，请核对')
 const dist=process.env.PREVIEW_DIST||path.resolve(__dirname,'../dist')
 const b=await chromium.launch({channel:'msedge',headless:true})
 try{
   const p=await b.newPage({viewport:{width:1440,height:900},serviceWorkers:'block'})
   p.setDefaultTimeout(12000)
   p.on('dialog',d=>/按当前全量链路|在测试站联合试跑/.test(d.message())?d.accept():d.dismiss())
   const jobs=new Map()
   let trialOK=false,finished,stopped=false,last=''
   await p.route('**/*',async r=>{
    try{
     const req=r.request(),u=new URL(req.url())
     if(u.origin===local&&req.method()==='GET'){
       const file=path.resolve(dist,'.'+(u.pathname==='/'?'/index.html':u.pathname))
       return file.startsWith(dist+path.sep)?r.fulfill({path:file}):r.abort()
     }
     if(![local,'http://127.0.0.1:38475'].includes(u.origin))return r.abort()
     const args=req.postDataJSON(),s=read(),reply=json=>r.fulfill({json})
     if(u.port==='38475'){
       if(['analyze','validate','generate'].includes(args.action))return reply(runner.analyze(args.id,args.action,args.draft))
       assert.equal(args.id,id)
       if(args.action==='status'){
         const job=jobs.get(args.runId)
         const stage=runner.progress(id)?.stage
         if(stage&&stage!==last)console.log(last=stage)
         return reply({...job,stage})
       }
       assert.equal(args.mode,'combined');assert.equal(args.scriptId,hash)
       if(args.action==='start')assert(trialOK&&digest(row(s).automationScripts)===hash)
       else assert(args.action==='trial'&&!jobs.size)
       const run=runner.begin(args),job={runId:run.runId}
       jobs.set(run.runId,job)
       run.finish.then(result=>{
         job.result=result
         console.log(args.action,result.runId,result.status,result.evidence,result.checks.length)
         if(result.trial)trialOK=result.status==='通过'
         if(result.status!=='通过')stopped=true
         else if(!result.trial)finished=result
       }).catch(()=>{stopped=true;job.error='执行中断'})
       return reply(job)
     }
     switch(u.pathname){
       case '/load':return reply(s)
       case '/rev':return reply(s.rev)
       case '/select':return reply(true)
       case '/plan':return reply(plan(row(s),s))
       case '/history':return reply(history(args.id))
       case '/save':
         assert(trialOK&&s.rev===initial.rev&&args.rev===s.rev&&digest(row(args).automationScripts)===hash)
         row(s).automationScripts=draft
         return reply(save(s))
       default:return r.abort()
     }
    }catch{stopped=true;return r.abort()}
   })
   const click=name=>p.getByRole('button',{name,exact:true}).first().click()
   await p.goto(local+'/#'+require('crypto').randomUUID())
   await click('工作台设置')
   for(const [role,label] of require('./smk01.cjs').roles){
     await p.getByLabel(label+'账号',{exact:true}).fill(accounts[role].username)
     await p.getByLabel(label+'密码',{exact:true}).fill(accounts[role].password)
   }
   await click('保存设置');await click('测试用例');await click(row(initial).title);await click('链路分析')
   await click(row(initial).automationScripts?'重新生成':'生成脚本')
   await click('试跑、保存并复验')
   for(let i=0;i<1500&&!finished&&!stopped;i++){
     await p.waitForTimeout(400)
     if(!runner.progress(id)&&await p.locator('.script-box [role=alert]').isVisible()&&i>5)break
   }
   assert(finished&&trialOK)
   await p.getByText(/联合执行 · 通过/).first().waitFor()
   assert.equal(digest(row(read()).automationScripts),hash)
   assert(history(id).some(x=>x.runId===finished.runId&&x.checks.includes('脚本版本 '+hash)))
   console.log('SAVED + VERIFIED',hash)
 }finally{await b.close()}
}
module.exports={verify}
if(require.main===module){
 const input=process.stdin
 if(!input.isTTY)throw Error('需要交互式输入')
 input.setRawMode(true);input.resume()
 console.log('READY')
 let buf=''
 input.on('data',chunk=>{
   buf+=chunk.toString()
   if(!/[\r\n]/.test(buf))return
   input.pause()
   const accounts=JSON.parse(buf.trim());buf=''
   verify(accounts).then(()=>process.exit(0),e=>{console.error(e.name,e.stack.split('\n').filter(l=>l.includes('accept01.cjs:')).at(-1));process.exit(1)})
 })
}