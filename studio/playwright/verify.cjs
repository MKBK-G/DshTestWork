'use strict'
const assert=require('node:assert/strict')
const {recipe,run}=require('./smk05.cjs')
const {nodes}=require('./chain.cjs')
const {allowed,verify}=require('./api05.cjs')
const d={company:'企业A',companyId:'99999999999999999',reference:'CASE0001',org:'机关A',credit:'TEST12345678901234'}
const x={id:d.companyId,applicationNo:d.reference,governmentName:d.org,companyName:d.company,unifiedSocialCreditCode:d.credit}
assert.equal(recipe.length,6)
assert.equal(nodes.length,19)
assert.equal(allowed.length,10)
assert(allowed.every(id=>nodes.find(n=>n[0]===id)))
for(const id of ['1.3','2.2','3.3','3.4','4.2','5.4'])assert(!allowed.includes(id))
for(const id of ['5.1','6.2']){
  assert(verify(id,{code:200,data:[x]},d))
  assert(!verify(id,{code:500,data:[x]},d))
  assert(!verify(id,{code:200,data:[x,x]},d))
  assert(!verify(id,{code:200,data:[{...x,governmentName:'其他机关'}]},d))
  assert(!verify(id,{code:200,data:[{...x,unifiedSocialCreditCode:'OTHER'}]},d))
}
assert(!verify('5.5',{code:200,data:{...x,applicationNo:'different'}},d))
process.env.DSH_SMK05_INPUT='invalid-fixture'
run(null).then(r=>{assert.equal(r.status,'阻塞');console.log('PASS offline · scope, identity, duplicate, business code, missing input')})