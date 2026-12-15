'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {EventEmitter}=require('node:events')
const {monitor}=require('./playwright/watch.cjs')
async function test(){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'dsh-recovery-'))
 const modulePath=path.join(temp,'playwright/progress.cjs')
 fs.mkdirSync(path.dirname(modulePath))
 fs.copyFileSync(require.resolve('./playwright/progress.cjs'),modulePath)
 const p=require(modulePath),id='SMK-07'
 const checkpoint=p.begin(id,'case1','script',{username:'fake-account'})
 checkpoint('stage','生成页')
 checkpoint('sending',{prompt:'dummy prompt',modelId:1})
 delete require.cache[modulePath]
 const reload=require(modulePath)
 assert.equal(reload.brief(id).pending,true)
 assert.throws(()=>reload.begin(id,'case2','script'),/待核对/)
 const state=reload.read(id)
 assert(!JSON.stringify(state).includes('dummy prompt'))
 assert(!JSON.stringify(state).includes('fake-account'))
 const row={imageRecordId:'record',status:'SUCCEEDED',modelId:1,prompt:'dummy prompt',requestedCount:1}
 assert.match(p.match(state,[row]),/候选/)
 assert.match(p.match(state,[row,row]),/多条/)
 assert.match(p.match(state,[]),/不能证明/)
 checkpoint('received',row)
 assert.match(p.match(reload.read(id),[row]),/已匹配原任务/)
 checkpoint('done',{status:'阻塞'})
 assert.equal(p.brief(id).pending,false)
 let starts=0
 const stop=monitor({interval:10,check:async()=>false,start:()=>{starts++;return new EventEmitter()}})
 await new Promise(resolve=>setTimeout(resolve,100))
 stop()
 assert.equal(starts,1)
 console.log('PASS durable checkpoints, redaction, exact/candidate lookup, duplicate block and watchdog')
}
test().catch(e=>{console.error(e.message);process.exitCode=1})
