'use strict'
const assert=require('node:assert/strict')
const os=require('os'),fs=require('fs'),path=require('path')
const home=fs.mkdtempSync(path.join(os.tmpdir(),'case03-'))
os.homedir=()=>home
delete process.env.DSH_SMK03_INPUT
const shared=require('../accounts.cjs'),api=require('./api.cjs'),ui=require('./ui.cjs')
const {chromium}=require('playwright'),auth=require('../authorization.cjs')
const accounts={operations:{username:'fixture',password:'offline'}}
const d={companyName:'样本企业',unifiedSocialCreditCode:'TEST12345678901234',contactPhone:'00000000000',industry:'软件',registeredProvince:'甲',registeredCity:'乙',districtCounty:'丙',contactName:'测试',contactEmail:'demo@example.invalid',licenseRef:'fixture',reference:'MOCK-03'}
const row={...d,entryMode:'SELF_APPLY',auditStatus:'PENDING_REVIEW',id:'500',companyId:'500',applicationNo:d.reference}
const data=()=>({...d,file:'mock',challengeAnswer:'fixture',sms:'fixture',confirmed:true})
function exchange(n,x){
 const b={code:200},input={}
 switch(n.as){
 case 'before':case 'after':input.companyName=x.companyName;b.data=n.as==='after'?[row]:[];b.total=b.data.length;break
 case 'licenseChallenge':case 'smsChallenge':Object.assign(b,{uuid:n.node,img:'fixture',captchaEnabled:true});break
 case 'license':input.file=true;break
 case 'sms':Object.assign(input,{mobile:d.contactPhone,captchaUuid:x.uuid,captchaCode:'fixture'});break
 case 'application':Object.assign(input,d,{smsCode:'fixture',businessLicense:x.licenseRef});b.data=12;break
 case 'detail':input.keyword=x.reference;b.data=row;break
 }
 return {input,status:200,body:b}
}
async function verify(){
 global.fetch=()=>{throw Error('no network')}
 const initial=shared.sessions
 const startup={},blocked=[],denied=[],effective=[]
 let reached=false
 const workflow={ui:ui.stages.map(selector=>({actions:[{selector}]}))}
 const fixture=require('../../fixture-input.cjs')
 fixture.prepare=()=>({value:t=>t==='{{APPLY_ADDRESS}}'?'甲 / 乙 / 丙':d[Object.keys(ui.refs).find(k=>'{{'+ui.refs[k]+'}}'===t)],file:()=>({buffer:Buffer.from('mock')})})
 shared.sessions=()=>({get:async key=>{assert.equal(key,'operations');reached=true;throw Error('offline')},close:async()=>{}})
 for(const mode of ['ui','api','combined']){
  const o={mode,accounts,approved:true,workflow,entry:{apiChain:[{operations:['POST /ops/companyEntryApply/page']}],prototypePath:{steps:[{}]}}}
  reached=false
  for(const bad of [{accounts:{}},{approved:false},{workflow:{ui:[]}}]){
   assert.equal((await ui.run(null,{...o,...bad})).status,'阻塞');assert(!reached)
  }
  await ui.run(null,o)
  startup[mode]=reached?'合成资料已到达运营会话入口':'会话前阻塞'
  if(!reached)blocked.push(mode)
 }
 shared.sessions=initial
 const loc={waitFor:async()=>{},fill:async()=>{},click:async()=>{},first:()=>loc}
 let intercept
 const page={setDefaultTimeout(){},context:()=>({route:(_,fn)=>{intercept=fn}}),goto:async()=>{},getByPlaceholder:()=>loc,getByRole:()=>loc,waitForURL:async()=>{},url:()=>require('../smk05.cjs').site+'login'}
 chromium.launch=async()=>({newPage:async()=>page,close:async()=>{}})
 for(const policy of [undefined,ui.sessionPolicy]){
  const s=initial(accounts,api.root,()=>{},policy)
  for(const role of ['ops','portal']){
   await s.get(role==='ops'?'operations':'')
   const allowed=async n=>intercept({request:()=>({url:()=>api.root+n.path,method:()=>n.method,headers:()=>({})}),continue:()=>true,abort:()=>false})
   for(const n of api.nodes.filter(n=>n.role===role)){
    if(!await allowed(n))(policy?effective:denied).push(n.node+' '+n.method+' '+n.path)
   }
   assert(!await allowed({method:'POST',path:'/ops/companyEntryApply/audit'}))
   assert(!await allowed({method:'POST',path:api.page+'/extra'}))
  }
  await s.close()
 }
 assert.deepEqual(effective.map(k=>k.split(' ')[0]),['2.2','3.2','4.1'])
 const c={id:'SMK-03'}
 assert.throws(()=>auth.authorize({mode:'combined'},c),/未获授权/)
 for(const n of api.nodes.filter(n=>n.write)){
  const once=api.singleRun()
  assert.throws(()=>once(n,false));once(n,true);assert.throws(()=>once(n,true))
 }
 assert.deepEqual(await api.contract(data(),exchange,true),api.nodes.map(n=>n.node))
 for(const k of ['sms','confirmed','challengeAnswer','file','licenseRef','reference']){
  const x=data();delete x[k];await assert.rejects(api.contract(x,exchange,true),api.Block)
 }
 assert.equal((await api.contract(data(),exchange,true,true)).length,7)
 await assert.rejects(api.contract(data(),exchange,false))
 for(const n of api.nodes)for(const failure of [{status:503},{body:{code:500}}])
  await assert.rejects(api.contract(data(),(k,x)=>({...exchange(k,x),...k===n?failure:{}}),true),api.Failure)
 for(const variant of [{companyId:'999'},{auditStatus:'APPROVED'},{entryMode:'INVITE_CODE'},{unifiedSocialCreditCode:'bad'}])
  assert.throws(()=>api.verify(api.nodes[7],{...d,companyId:'500'},d,200,{code:200,total:1,data:[{...row,...variant}]}))
 assert.throws(()=>api.verify(api.nodes[0],d,d,200,{code:200,total:1,data:[row]}),/重复提交/)
 assert.throws(()=>api.verify(api.nodes[0],d,d,200,{code:200,total:2,data:[]}),/分页/)
 assert.throws(()=>api.verify(api.nodes[3],{uuid:'A'},d,200,{code:200,uuid:'A',img:'a',captchaEnabled:true}))
 assert.throws(()=>api.verify(api.nodes[6],d,{keyword:'12'},200,{code:200,data:row}))
 console.log(JSON.stringify({status:blocked.length?'blocked':'review',startup,blocked,defaultPagePolicyDenied:denied,effectivePagePolicyDenied:effective,accounts:'未知',scope:'隔离入口及契约验证。上传、短信、提交保留拦截；独立接口仅查重。'}))
}
verify().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmdirSync(home))
