const fs=require('node:fs')
const assert=require('node:assert/strict')
const p=require('./progress.cjs'),shared=require('./accounts.cjs')
const id='SMK-07'
const row={createdAt:'2026-12-16 04:44:05',requestedCount:1,prompt:require('./smk07.cjs').defaultConfig().prompt,status:'SUCCEEDED'}
const state={id,legacy:true,runId:'offline',sent:Date.parse(row.createdAt.replace(' ','T')+'+08:00'),promptHash:require('node:crypto').createHash('sha256').update(row.prompt).digest('hex')}
const read=fs.readFileSync
fs.readFileSync=(file,...args)=>String(file).endsWith('SMK-07.json')?JSON.stringify(state):read(file,...args)
const lookup=()=>p.lookup(id,state.runId,{enterprise:{username:'fixture',password:'fixture'}})
const stub=(reply)=>{
 const calls=[]
 shared.sessions=(_,base,progress,policy)=>({get:async()=>{
  progress('企业端 · 打开登录页')
  if(!reply)throw Error('private')
  return {api:{async fetch(url,opts){
   const path=url.slice(base.length)
   assert(policy.readPost.some(re=>re.test(path)))
   assert.equal(opts.method,'POST')
   calls.push(path)
   const body=reply(path,opts)
   return {status:()=>200,json:async()=>body,dispose:async()=>{}}
  }}}
 },close:async()=>{}})
 return calls
}
;(async()=>{
 assert(state.legacy)
 let calls=stub((_,o)=>({code:200,total:null,data:o.data.pageNum===1?Array(50).fill({prompt:'other'}):[row]}))
 assert.match(await lookup(),/候选.*SUCCEEDED/)
 assert.equal(calls.length,2)
 calls=stub(path=>path.endsWith('/page')?{code:500}:{code:200,data:[row,{...row,createdAt:'2026-12-15 04:44:05'}]})
 assert.match(await lookup(),/备用查询.*候选/)
 assert.equal(calls.length,2)
 calls=stub(()=>({code:401}))
 await assert.rejects(lookup(),/业务码 401/)
 assert.equal(calls.length,1)
 stub(null)
 await assert.rejects(lookup(),e=>e.message.includes('打开登录页')&&!e.message.includes('private'))
 assert.deepEqual(p.read(id),state)
 console.log('PASS isolated old batch: null total, second page, recent fallback, time filter, expired login, redaction, unchanged checkpoint')
})()
