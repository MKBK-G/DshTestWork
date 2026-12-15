'use strict'
// Offline positive/negative checks for SMK-02. No browser, network, store write, or real account.
const assert=require('node:assert/strict')
const crypto=require('node:crypto')
const os=require('node:os')
const path=require('node:path')
const api=require('./api02.cjs')
const smk=require('./smk02.cjs')
const scripts=require('./scripts.cjs')
const generated=require('./generated.cjs')
const runner=require('./runner.cjs')
const {read}=require('../store.cjs')
const {plan}=require('../flow.cjs')

async function main(){
  assert.deepEqual(api.nodes.map(x=>x.id),['1.1','1.2','2.1','2.2'])
  assert.deepEqual(api.read,['1.1','1.2'])
  assert.deepEqual(api.writes,['2.1','2.2'])
  assert.equal(api.match('GET',api.base+'/login/public-key?x=1'),'1.1')
  assert.equal(api.match('GET','https://example.invalid/login/public-key'),null)

  const publicKey={code:200,data:{publicKey:'FAKE-PUBLIC-KEY',algorithm:'RSA/ECB/OAEPWithSHA-256AndMGF1Padding',hash:'SHA-256'}}
  assert(api.verify('1.1',publicKey))
  assert(!api.verify('1.1',{code:500,data:publicKey.data}))
  assert(!api.verify('1.1',{code:200,data:{publicKey:''}}))
  assert(api.verify('1.2',{code:200,data:{canLogin:true}}))
  assert(api.verify('1.2',{code:200,data:{canLogin:false}},{canLogin:false}))
  assert(!api.verify('1.2',{code:200,data:{canLogin:false}},{canLogin:true}))
  assert(api.verify('2.1',{code:200,data:{cooldownSeconds:60,expireMinutes:5}}))
  assert(api.verify('2.1',{code:200,data:{}}))
  assert(!api.verify('2.1',{code:200,data:{cooldownSeconds:0,expireMinutes:5}}))
  assert(!api.verify('2.1',{code:400,data:{cooldownSeconds:60,expireMinutes:5}}))
  assert(api.verify('2.2',{code:200,data:{}}))
  assert(api.verify('2.2',{code:200,data:null}))
  assert(!api.verify('2.2',{code:409,data:{}}))

  const fakeApiResponse=(status,body)=>({status:()=>status,json:async()=>body,dispose:async()=>{}})
  const okRequest={async fetch(url){
    if(url.endsWith('/login/public-key'))return fakeApiResponse(200,{code:200,data:{publicKey:'FAKE-PUBLIC-KEY'}})
    if(url.endsWith('/account/status'))return fakeApiResponse(200,{code:200,data:{canLogin:true}})
    throw Error('unexpected read')
  }}
  const readChecks=[]
  assert.deepEqual(await api.runRead(okRequest,readChecks),['1.1','1.2'])
  assert.equal(readChecks.length,2)
  await assert.rejects(()=>api.runRead({async fetch(){return fakeApiResponse(200,{code:500,data:{}})}},[]),api.ApiAssertion)
  await assert.rejects(()=>api.runRead({async fetch(){return fakeApiResponse(401,{code:401})}},[]),error=>!(error instanceof api.ApiAssertion))

  // Repeated page requests must stay in the captured list.
  const handlers=[]
  const page={on:(event,fn)=>{if(event==='response')handlers.push(fn)},off:()=>{}}
  const capture=api.capture(page)
  const fakeResponse=(url,method,body)=>({url:()=>url,status:()=>200,request:()=>({method:()=>method}),json:()=>Promise.resolve(body)})
  const sendUrl=api.base+'/portal/home/password/forgot/send-code'
  const sendBody={code:200,data:{cooldownSeconds:60,expireMinutes:5}}
  handlers[0](fakeResponse(sendUrl,'POST',sendBody))
  handlers[0](fakeResponse(sendUrl,'POST',sendBody))
  handlers[0](fakeResponse(api.base+'/account/status','GET',{code:200,data:{canLogin:true}}))
  assert.equal(capture.events.length,3)
  assert.deepEqual(capture.events.map(x=>x.id),['2.1','2.1','1.2'])
  const settled=await api.settle(capture.events)
  assert.deepEqual(settled.map(x=>[x.id,x.code]),[['2.1',200],['2.1',200],['1.2',200]])
  capture.stop()

  assert.equal(smk.parseCode('123456'),'123456')
  assert.throws(()=>smk.parseCode('12345'))
  assert.throws(()=>smk.parseCode('abcdef'))
  assert(smk.isUuidV4(smk.makeIdempotencyKey()))
  assert(!smk.isUuidV4('not-a-key'))

  // Local synthetic RSA key pair; no live public key is used.
  const pair=crypto.generateKeyPairSync('rsa',{modulusLength:2048})
  const pem=pair.publicKey.export({type:'spki',format:'pem'})
  const der=pair.publicKey.export({type:'spki',format:'der'})
  for(const keyText of [pem,der.toString('base64')]){
    const cipher=smk.encryptPassword('Synthetic-New-Password',keyText,'sha256')
    const clear=crypto.privateDecrypt({key:pair.privateKey,padding:crypto.constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(cipher,'base64')).toString('utf8')
    assert.equal(clear,'Synthetic-New-Password')
  }

  const validConfig={
    normalUser:'synthetic-user',
    normalEmail:'qa@example.invalid',
    disabledUser:'synthetic-disabled-user',
    selectors:{loginError:'#error',forgotEmail:'#email',sendCode:'#send',code:'#code',newPassword:'#new',confirmPassword:'#confirm',resetSubmit:'#submit'}
  }
  assert.equal(smk.validateInput(validConfig),validConfig)
  assert.throws(()=>smk.validateInput({...validConfig,normalUser:''}))
  assert.throws(()=>smk.validateInput({...validConfig,selectors:{...validConfig.selectors,forgotEmail:''}}))
  const passwords={DSH_SMK02_NORMAL_PASSWORD:'synthetic-old',DSH_SMK02_DISABLED_PASSWORD:'synthetic-disabled',DSH_SMK02_NEW_PASSWORD:'synthetic-new'}
  assert.equal(smk.credentials(passwords).next,'synthetic-new')
  assert.throws(()=>smk.credentials({DSH_SMK02_NORMAL_PASSWORD:'x'}))
  assert.equal(smk.credentials({DSH_SMK02_NORMAL_PASSWORD:'x'},{apiOnly:true}).normal,'x')

  assert(smk.noSession({http:401}))
  assert(smk.noSession({http:403}))
  assert(!smk.noSession({http:200,code:200,canLogin:true}))
  assert(smk.usableSession({http:200,code:200,canLogin:true}))
  assert(!smk.usableSession({http:200,code:200,canLogin:false}))
  assert(smk.sessionEndedOrDisabled({http:401}))
  assert(smk.sessionEndedOrDisabled({http:200,code:200,canLogin:false}))
  assert(!smk.sessionEndedOrDisabled({http:200,code:200,canLogin:true}))

  const s=read(),c=s.cases.find(x=>x.id==='SMK-02')
  assert(c,'SMK-02 missing')
  s.settings.baseUrl=require('./smk05.cjs').site
  const p=plan(c,s)
  assert.equal(p.version,'478cea182b51bfa6')
  const draft=scripts.generate(c,p)
  assert.equal(draft.ui.length,2)
  assert.equal(draft.api.length,4)
  assert(draft.ui.every(x=>x.role==='portal'&&x.actions.length===1&&x.actions[0].type==='stage'))
  assert(draft.ui.every(x=>x.visible.trim().length>0))
  assert(draft.ui[0].source.includes('class Stop'))
  assert(draft.api[0].source.includes('const nodes'))
  assert.deepEqual(draft.api.map(x=>x.node),['1.1','1.2','2.1','2.2'])
  assert(draft.api.every(x=>x.expect&&x.expect.code===200))
  assert.deepEqual(draft.api.map(x=>x.transport),['APIRequestContext','APIRequestContext','not-replayed','not-replayed'])
  assert.equal(scripts.check(c,p,draft),true)
  assert.throws(()=>scripts.check(c,{...p,version:'0000000000000000'},draft))
  const info=generated.compile({...c,automationScripts:draft},s,p).info
  assert.equal(info.error,undefined)
  assert.deepEqual(info.modes,['ui','api','combined'])
  assert.equal(info.scriptId,scripts.digest(draft))
  const native=generated.compile({...c,automationScripts:undefined},s,p).info
  assert.equal(native.error,undefined)
  assert.deepEqual(native.modes,['ui','api','combined'])
  assert(runner.allowed('SMK-02','combined'))
  assert.equal(smk.flow.filter(x=>x.includes('password')).length,4)

  const saved={authorized:process.env.DSH_SMK02_AUTHORIZED,input:process.env.DSH_SMK02_INPUT}
  try{
    process.env.DSH_SMK02_AUTHORIZED=''
    let result=await smk.run(null,{mode:'api'})
    assert.equal(result.status,'阻塞')
    assert(result.evidence.includes('授权'))
    assert.equal(result.checks.length,0)
    process.env.DSH_SMK02_AUTHORIZED='1'
    process.env.DSH_SMK02_INPUT=path.join(os.tmpdir(),'smk02-missing-'+crypto.randomUUID()+'.json')
    result=await smk.run(null,{mode:'api'})
    assert.equal(result.status,'阻塞')
    assert(result.evidence.includes('缺少本机资料'))
  }finally{
    if(saved.authorized===undefined)delete process.env.DSH_SMK02_AUTHORIZED
    else process.env.DSH_SMK02_AUTHORIZED=saved.authorized
    if(saved.input===undefined)delete process.env.DSH_SMK02_INPUT
    else process.env.DSH_SMK02_INPUT=saved.input
  }
  console.log('PASS offline · nodes, business codes, duplicates, RSA, config, version drift, authorization gate, missing input')
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
