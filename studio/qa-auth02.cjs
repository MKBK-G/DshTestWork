'use strict'
process.env.STUDIO_TEST=':memory:'
const assert=require('node:assert/strict'),http=require('http'),path=require('path'),{randomUUID}=require('crypto')
const {chromium}=require('playwright')
const {read,save}=require('./store.cjs'),{plan,history}=require('./flow.cjs')
const {verification,risks}=require('./playwright/authorization.cjs')
const runner=require('./playwright/runner.cjs')
const id='SMK-02',local='http://127.0.0.1:38474',secret=randomUUID()
const dist=process.env.PREVIEW_DIST||path.join(__dirname,'dist')
const row=s=>s.cases.find(x=>x.id===id)
const state=read();state.settings.baseUrl=require('./playwright/smk05.cjs').site;save(state)
const draft=runner.analyze(id,'generate'),stored=read()
row(stored).automationScripts=draft;save(stored)
const server=require('./playwright/server.cjs').create(secret)
let calls=0
require('./playwright/smk02.cjs').run=async(_,args)=>{
 calls++
 assert.equal(args.fields.normalUser,'normal001')
 if(args.mode==='api')return {status:'阻塞',checks:[],missing:['partial'],evidence:'只读查询'}
 assert.equal(args.fields.disabledUser,'disabled002')
 assert.equal(args.fields.next,'uniqueExample123')
 const code=await args.requestCode()
 if(!code)return {status:'阻塞',evidence:'取消验证',missing:['取消'],checks:[]}
 assert.equal(code,'023456')
 return {status:'通过',checks:['offline'],evidence:'offline',missing:[]}
}
async function test(){
 assert.deepEqual(risks({id:'A',prototypePath:{steps:[{action:'新增后删除'}]},apiChain:[]},'ui'),['新增或创建','删除数据'])
 const ch=verification(100),w=ch.wait(),challenge=ch.state().challenge
 assert(!ch.answer({challenge:'wrong',code:'012345'}));assert(!ch.answer({challenge,code:'1'}))
 assert(ch.answer({challenge,code:'012345'}));assert(!ch.answer({challenge,code:'012345'}));assert.equal(await w,'012345')
 assert.equal(await verification(10).wait(),null)
 const binding=runner.analyze(id)
 assert.throws(()=>runner.begin({id,version:draft.version,scriptId:binding.scriptId,rev:stored.rev,mode:'combined',action:'start'},true),/未获授权/)
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
 const b=await chromium.launch({headless:true,channel:'msedge'})
 try{
  const p=await b.newPage({viewport:{width:1024,height:750}})
  p.setDefaultTimeout(9000)
  await p.route('**/*',async r=>{
    const req=r.request(),u=new URL(req.url())
    if(u.port==='38475')return new Promise((resolve,reject)=>{
      const q=http.request({hostname:'127.0.0.1',port:server.address().port,method:req.method(),path:u.pathname,headers:{...req.headers(),host:u.host,origin:local}},res=>{
        let data='';res.on('data',x=>data+=x);res.on('end',async()=>{
          assert(!/uniqueExample123|023456|fictional-pass/.test(data))
          await r.fulfill({status:res.statusCode,headers:res.headers,body:data});resolve()
        })
      });q.on('error',reject);q.end(req.postData()||'')
    })
    if(u.origin!==local)return r.abort()
    if(req.method()==='GET')return r.fulfill({path:path.join(dist,u.pathname==='/'?'index.html':u.pathname)})
    const a=req.postDataJSON(),s=read()
    return r.fulfill({json:({'/load':()=>s,'/plan':()=>plan(row(s),s),'/rev':()=>s.rev,'/history':()=>history(a.id),'/save':()=>save(a),'/select':()=>true})[u.pathname]()})
  })
  const click=name=>p.getByRole('button',{name,exact:true}).first().click()
  await p.goto(local+'/#'+secret)
  await click('工作台设置')
  for(const [name,user] of [['专用正常账号','normal001'],['专用停用账号','disabled002']]){
    await p.getByLabel(name,{exact:true}).fill(user)
    await p.getByLabel(name+'密码',{exact:true}).fill('fictional-pass')
  }
  await p.locator('#workbench-settings-form button[type=submit]').click()
  await click('测试用例');await click(row(state).title)
  const d=p.getByRole('dialog')
  await click('执行用例');await d.getByText('取消',{exact:true}).click()
  assert.equal(calls,0)
  const authorize=async()=>{
   await d.getByLabel('正常账号绑定邮箱').fill('mock@example.invalid')
   await d.getByLabel('新密码',{exact:true}).fill('uniqueExample123')
   await d.getByLabel('确认新密码',{exact:true}).fill('uniqueExample123')
   await d.getByRole('checkbox').check()
   await d.getByText('授权并执行').click()
  }
  await click('执行用例');await authorize()
  await d.getByText('取消重置').click()
  await p.getByText(/取消验证/).first().waitFor()
  await click('执行用例');await authorize()
  await d.getByLabel('邮箱验证码').fill('023456')
  await d.getByText('继续执行').click()
  await p.getByText(/联合执行 · 通过/).first().waitFor()
  await click('选择执行方式')
  await p.getByRole('menuitem',{name:'接口自动化执行',exact:true}).click()
  await d.getByText('登录正常测试账号并只读查询').waitFor()
  assert.equal(await d.getByLabel('新密码',{exact:true}).count(),0)
  await d.getByText('取消',{exact:true}).click()
  assert.equal(calls,2)
  await click('链路分析')
  await click('自动化脚本')
  await click('试跑、保存并复验')
  await authorize()
  await d.getByLabel('邮箱验证码').fill('023456')
  await d.getByText('继续执行').click()
  await d.getByText(/这是第二轮改密/).waitFor()
  assert.equal(await d.getByLabel('正常账号当前密码',{exact:true}).inputValue(),'')
  await d.getByText('取消',{exact:true}).click()
  assert.equal(calls,3)
  assert.equal(history(id)[0].phase,'trial')
  assert(!/uniqueExample123|023456|fictional-pass/.test(JSON.stringify([read(),history(id)])))
  console.log('PASS signed authorization, dedicated settings, cancellation, one-time code, expiry, privacy, read-only API')
 }finally{await b.close()}
}
test().catch(e=>{console.error(e.stack.slice(0,400));process.exitCode=1}).finally(()=>server.close())