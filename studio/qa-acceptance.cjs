'use strict'
process.env.STUDIO_TEST=':memory:'
const assert=require('node:assert/strict')
const gate=require('./playwright/acceptance.cjs')
const {history}=require('./flow.cjs')
const runner=require('./playwright/runner.cjs')
const {read,save}=require('./store.cjs')
const info={id:'LOCAL',version:'v1',requiredMode:'combined',scriptId:'s1'}
const first={...info,executionMode:'combined',phase:'trial',status:'通过',environment:'测试环境',checks:['ok'],time:new Date().toISOString(),rev:10,runId:'a'}
const second={...first,phase:'replay',trialId:'a',runId:'b',rev:11,readback:true}
const accepted=(x,y)=>gate.verdict([x,y],info).accepted
assert(accepted(second,first))
for(const change of [{simulated:true},{status:'失败'},{scriptId:'s2'},{version:'v2'},{id:'OTHER'},{executionMode:'ui'},{checks:[]},{missing:['x']},{environment:'生产环境'}]){
 assert(!accepted({...second,...change},first));assert(!accepted(second,{...first,...change}))
}
for(const change of [{readback:false},{phase:'single'},{runId:'a'},{trialId:'missing'}])assert(!accepted({...second,...change},first))
assert.throws(()=>gate.prior([second,first],info,'a',11))
assert.throws(()=>gate.prior([first],info,'a',12))
assert.throws(()=>gate.prior([{...first,time:'2001-01-01'}],info,'a',11))
const bug={...second,status:'失败',evidence:'断言不符'}
gate.classify(bug);assert.equal(bug.defectDraft.runId,'b')
for(const row of [{status:'阻塞',evidence:'缺少授权'},{status:'失败',evidence:'HTTP 503'},{status:'失败',simulated:true}]){gate.classify(row);assert(!row.defectDraft)}
console.log('PASS two-run proof, mixed versions, mock exclusion, expiry, defect triage')
;(async()=>{
 const s=read(),id='SMK-02'
 s.settings.baseUrl=require('./playwright/smk05.cjs').site
 save(s)
 const draft=runner.analyze(id,'generate'),binding=runner.analyze(id,'validate',draft)
 process.env.DSH_SMK02_AUTHORIZED=''
 const args={action:'trial',id,draft,mode:'combined',rev:s.rev,version:draft.version,scriptId:binding.scriptId}
 assert.throws(()=>runner.begin({...args,mode:'api'}))
 const r=await runner.begin(args).finish
 assert.equal(r.status,'阻塞')
 assert.match(r.evidence,/授权/)
 assert.equal(history(id)[0].phase,'trial')
 assert.equal(read().rev,s.rev)
 assert.equal(runner.analyze(id).acceptance.accepted,false)
 console.log('PASS SMK-02 unauthorized trial blocked before browser, logged without replacing script')
})().catch(e=>{console.error(e.message);process.exitCode=1})