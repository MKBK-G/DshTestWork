// DSH 对话命令和工作台按钮共用同一执行器，避免抢占同一个专用 Edge 目录。
const {randomUUID,createHmac}=require('node:crypto')
const runner=require('./runner.cjs')
const fs=require('node:fs')
function signedClient(){
  if(process.env.STUDIO_TEST)throw Error('隔离测试不能提交真实任务')
  const key=fs.readFileSync(__dirname+'/../../key','utf8').trim()
  const command=async args=>{
    const body=JSON.stringify({...args,nonce:randomUUID(),at:Date.now()})
    const proof=createHmac('sha256',key).update('dsh-playwright-v1\n'+body).digest('hex')
    const response=await fetch('http://127.0.0.1:38475/playwright',{method:'POST',body,redirect:'error',
      headers:{Origin:'http://127.0.0.1:38474','content-type':'application/json','x-replay-proof':proof},
      signal:AbortSignal.timeout(7000)})
    const j=await response.json()
    if(!response.ok||j.error)throw Error(j.error||'工作台未接受请求，请核对执行记录')
    return j
  }
  return command
}
async function submit(id,mode='combined',notify=()=>{}){
  const plan={...runner.current(id),mode}
  const command=signedClient()
  let task
  try{task=await command({...plan,action:'start'})}
  catch(e){
    // 仅在工作台未启动、连接明确被拒绝时使用命令行独占模式，超时不重试。
    if(e.cause?.code==='ECONNREFUSED')return runner.begin(plan).finish
    throw e
  }
  notify({runId:task.runId})
  const end=Date.now()+(['SMK-07','SMK-08'].includes(id)?1200000:390000)
  while(Date.now()<end){
    await new Promise(resolve=>setTimeout(resolve,800))
    const job=await command({action:'status',id,runId:task.runId})
    notify(job)
    if(job.result?.runId===task.runId&&job.result.version===plan.version&&job.result.id===id)return job.result
  }
  throw Error('等待工作台返回结果超时，请按批次核对执行记录')
}
module.exports={submit,inspectBinding:id=>signedClient()({id,action:'analyze'})}
