'use strict'
process.env.STUDIO_TEST=':memory:'
const {read,save}=require('./store.cjs')
const {history,plan}=require('./flow.cjs')
const {chromium}=require('playwright'),fs=require('fs'),http=require('http'),path=require('path'),assert=require('assert/strict')
const login=require('./playwright/smk01.cjs'),runner=require('./playwright/runner.cjs')
const id='SMK-01',row=s=>s.cases.find(c=>c.id===id)
const s=read(),local='http://127.0.0.1:38474',dist=process.env.PREVIEW_DIST||path.join(__dirname,'dist')
s.settings.baseUrl=require('./playwright/smk05.cjs').site
save(s)
let deny=true,attempts=0,starts=0,trial=0
const fake=http.createServer((req,res)=>{
 const u=req.url.split('?')[0],root='/model-hub-admin/',api='/model-hub-api/admin-api'
 if(u.startsWith(api)){
   const index=login.nodes.findIndex(([m,p])=>m===req.method&&api+p===u)
   const data=[{publicKey:'test'},{canLogin:!deny},{consumedPoints:0},{totalCompanyCount:0}][index]
   res.setHeader('Content-Type','application/json')
   return res.end(JSON.stringify({code:200,data}))
 }
 res.setHeader('Content-Type','text/html;charset=utf-8')
 if(u===root)return res.end('<a href="login">登录</a>')
 if(u===root+'login'){
   attempts++
   return res.end('<div>统一登录</div><input id="role" placeholder="请输入手机号"><input type=password placeholder="请输入登录密码"><button onclick="location.href=document.getElementById(\'role\').value+(document.getElementById(\'role\').value===\'navigation\'?\'/workbench\':\'/home\')">登录</button>')
 }
 const role=login.roles.find(r=>u===root+r[2]+(r[2]==='navigation'?'/workbench':'/home'))
 if(!role)return res.end()
 res.end(role.slice(3).map(v=>'<div role="menuitem">'+v+'</div>').join('')+'<script>fetch("'+api+'/account/status");'+(role[0]==='enterprise'?'fetch("'+api+'/enterprise/workbench/statistics")':role[0]==='government'?'fetch("'+api+'/government/dashboard/core-metrics",{method:"POST",body:"{}"})':'')+'</script>')
})
async function main(){
 await new Promise(ok=>fake.listen(0,'127.0.0.1',ok))
 // Redirect only this isolated test module to the loopback fixture.
 const src=fs.readFileSync(require.resolve('./playwright/smk01.cjs'),'utf8').replaceAll('https://tec.vlanddigital.com','http://127.0.0.1:'+fake.address().port)
 const fixture={}
 new Function('module','require',src)(fixture,require)
 login.run=fixture.exports.run
 const draft=runner.analyze(id,'generate')
 assert.equal(draft.ui.length,5);assert.equal(draft.api.length,4)
 assert.deepEqual(runner.analyze(id,'validate',draft).modes,['ui','api','combined'])
 const bad=structuredClone(draft);bad.api[1].expect={}
 assert.equal(runner.analyze(id,'validate',bad).modes.length,0)
 for(const [i,d] of [{},{canLogin:false},{consumedPoints:-1},{totalCompanyCount:null}].entries())assert.throws(()=>login.verify(i,{code:200,data:d}))
 const b=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await b.newPage({viewport:{width:1320,height:840}})
  p.setDefaultTimeout(24000)
  p.on('dialog',d=>d.accept())
  const jobs=new Map()
  await p.route('**/*',async r=>{
   const req=r.request(),u=new URL(req.url())
   if(u.origin===local&&req.method()==='GET')return r.fulfill({path:path.join(dist,u.pathname==='/'?'index.html':u.pathname)})
   if(![local,'http://127.0.0.1:38475'].includes(u.origin))return r.abort()
   const args=req.postDataJSON(),reply=json=>r.fulfill({json})
   if(u.port==='38475'){
     if(['analyze','generate','validate'].includes(args.action))return reply(runner.analyze(args.id,args.action,args.draft))
     if(args.action==='status')return reply(jobs.get(args.runId))
     assert.equal(args.id,id)
     if(args.action==='trial')trial++;else starts++
     const run=runner.begin(args),job={runId:run.runId}
     jobs.set(run.runId,job)
     run.finish.then(result=>{console.log(result.status,result.evidence);job.result=result})
     return reply(job)
   }
   const x=read()
   if(u.pathname==='/save')assert(!JSON.stringify(args).includes('fictional-pass'))
   return reply(({'/save':()=>save(args),'/select':()=>true,'/rev':()=>x.rev,'/settings-save':()=>({rev:x.rev,tag:'offline'}),'/account-vault':()=>({accounts:{},tag:'offline'}),'/load':()=>x,'/history':()=>history(args.id),'/plan':()=>plan(row(x),x)})[u.pathname]())
  })
  const click=name=>p.getByRole('button',{name,exact:true}).click()
  await p.goto(local+'/#fake')
  await click('工作台设置')
  for(const [,label,prefix] of login.roles){
    await p.getByLabel(label+'账号',{exact:true}).fill(prefix)
    await p.getByLabel(label+'密码',{exact:true}).fill('fictional-pass')
  }
  await p.locator('#workbench-settings-form button[type=submit]').click();await click('测试用例');await click(row(s).title);await click('链路分析')
  await click('生成脚本')
  await click('试跑、保存并复验')
  await p.getByText(/试跑未通过，未保存/).waitFor()
  assert(!row(read()).automationScripts);assert.equal(history(id)[0].status,'失败');assert.equal(history(id)[0].phase,'trial')
  deny=false
  await click('试跑、保存并复验')
  await p.getByText(/复验 · UI \+ 接口联合执行 · 通过/).first().waitFor()
  assert.equal(trial,2);assert.equal(starts,1);assert.equal(attempts,7)
  assert.deepEqual(row(read()).automationScripts,draft)
  assert.equal(history(id).length,3);assert.equal(history(id)[0].trialId,history(id)[1].runId);assert.equal(runner.analyze(id).acceptance.accepted,false)
  assert(!JSON.stringify(history(id)).includes('fictional-pass'))
  console.log('PASS rejected wrong status, full 3-role trial, save/readback, replay, no secrets in records')
 }finally{await b.close()}
}
main().catch(e=>{console.error(e.stack.slice(0,600));process.exitCode=1}).finally(()=>fake.close())