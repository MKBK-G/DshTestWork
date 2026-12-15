import {permission,emailCode} from './RunAuthorization'
import {rpc} from './local'

import registry from './run-modes.json'
export const modes=['ui','api','combined'] as const
export type RunMode=typeof modes[number]
export const labels={ui:'UI 自动化执行',api:'接口自动化执行',combined:'UI + 接口联合执行'}
type Binding={accountRoles?:Record<string,string[]>,effects?:Record<string,string[]>,error?:string,custom?:boolean,scriptId?:string,editing?:boolean,version:string,modes:RunMode[],default?:RunMode}
export const supported=(id:string)=>(Object.hasOwn(registry,id)?(registry as Record<string,Binding>)[id]:undefined)
export const replayId='SMK-05'
export const replayVersion=registry[replayId].version
const endpoint = 'http://127.0.0.1:38475/playwright'
const encode = (s:string) => new TextEncoder().encode(s)
const wait = (ms:number) => new Promise(resolve=>setTimeout(resolve,ms))

class Offline extends Error{}
const media=(id:string)=>['SMK-07','SMK-08'].includes(id)
async function command(data:Record<string,unknown>){
  if(location.origin!=='http://127.0.0.1:38474'||!location.hash.slice(1))throw Error('请在 DSH 桌面测试工作台中执行')
  const key=await crypto.subtle.importKey('raw',encode(location.hash.slice(1)),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  const body=JSON.stringify({...data,at:Date.now(),nonce:crypto.randomUUID()})
  const proof=await crypto.subtle.sign('HMAC',key,encode('dsh-playwright-v1\n'+body))
  const signature=Array.from(new Uint8Array(proof),v=>v.toString(16).padStart(2,'0')).join('')
  const response=await fetch(data.action==='fixtures'?'http://127.0.0.1:38475/fixtures':endpoint,{method:'POST',headers:{'content-type':'application/json','x-replay-proof':signature},
    body,redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(data.action==='recover'?150000:9000)})
    .catch(()=>{throw new Offline('未能连接本机 Playwright 执行工具，请查看执行记录或重开工作台')})
  const result=await response.json()
  if(!response.ok||result.error)throw Error(result.error||'执行工具未接受请求，请刷新工作台')
  return result
}

export async function lookupGeneration(accounts:any,runId?:string){
 const id='SMK-07'
 const state=(await command({action:'checkpoint',id})).state
 if(!state)return '没有可核对的本机进度'
 if(runId&&runId!==state.runId)throw Error('批次已变化，已停止核对')
 if(!state.finished&&!state.pending)return '上次进度 · '+state.stage
 return (await command({action:'recover',id,runId:state.runId,accounts:{enterprise:accounts?.enterprise}})).message
}
async function checkPrevious(id:string,mode:string,accounts:any){
 if(!media(id)||mode==='api')return
 const state=(await command({action:'checkpoint',id})).state
 if(!state?.pending)return
 if(id!=='SMK-07')throw Error('上轮任务待核对，禁止重复提交')
 const message=await lookupGeneration(accounts,state.runId)
 if(!window.confirm(message+'。本次将新建另一笔计费任务。仅在已核对上轮记录且确需重新生成时确认。'))throw Error('已取消，未重发。'+message)
 return state.runId
}
async function poll(id:string,runId:string,accounts:any,progress:(s:string)=>void){
 for(let i=0;;i++){
   let job
   try{job=await command({action:'status',id,runId})}
   catch(e){
     if(!(e instanceof Offline)||i>=8)throw e
     progress('连接中断，正在重查原批次 '+runId+'，不会重新提交')
     await wait(2000)
     continue
   }
   if(job.interrupted){
     const msg=job.state.pending&&id==='SMK-07'?await lookupGeneration(accounts,runId):job.state.stage
     throw Error('执行器已恢复，原批次中断 · '+msg+'。未自动重发')
   }
   return job
 }
}

export const fixtureRpc=(op:string,args:Record<string,unknown>={})=>command({...args,action:'fixtures',op})

export const scriptRequest=(action:'generate'|'validate',id:string,draft?:unknown)=>command({action,id,draft})
export const analyze=(id:string)=>command({action:"analyze",id})
export async function replay(id:string,rev:number,progress:(message:string)=>void,mode:RunMode='combined',generated?:Binding,accounts?:any,trialId?:string){
  const plan=await rpc('plan',{id})
  const binding=generated??supported(id)
  if(!binding?.modes.includes(mode)||plan.rev!==rev||plan.version!==binding.version)
    throw Error('当前用例有更新，请刷新后核对脚本与验收方案')
  const ack=await checkPrevious(id,mode,accounts)
  const approval=await permission(id,mode,binding,accounts,trialId?'replay':'start')
  if(!approval&&!trialId&&generated&&(id==='SMK-02'||generated.custom||!supported(id))&&!window.confirm(id==='SMK-02'&&mode!=='api'?'本次将发送验证码并重置专用测试账号密码。确认具备授权、专用资料和恢复方案？':'仅在测试环境运行已核对的'+labels[mode]+'，请确认页面操作和接口查询范围。'))throw Error('已取消执行')
  const {runId}=await command({ack,id,rev,version:plan.version,mode,scriptId:binding.scriptId,action:'start',approval,trialId,confirmRepeat:!!trialId&&id==='SMK-02',accounts:executionAccounts(id,accounts,binding,mode)})
  const deadline=Date.now()+(id===replayId?7200000:media(id)?1200000:600000)
  while(Date.now()<deadline){
    await wait(800)
    const job=await poll(id,runId,accounts,progress)
    if(job.verification){
     const {challenge,until}=job.verification
     const code=await emailCode(id,until)
     if(Date.now()<until)await command({action:'verification',id,runId,challenge,...(code?{code}:{cancel:true})})
     continue
   }
   if(job.result){
      const saved=(await rpc('history',{id})).find((r:any)=>r.runId===runId&&r.version===plan.version&&r.mode===labels[mode])
      if(!saved)throw Error('未确认本次结果已保存，请核查执行记录')
      if(trialId&&(job.result.trialId!==trialId||!job.result.readback||job.result.scriptId!==binding.scriptId||job.result.runId===trialId))
        throw Error('无法证明复验使用了同一脚本，请核查执行记录')
      if(trialId&&job.result.status==='通过'&&!job.result.simulated){
        const info=await analyze(id)
        if(!info.acceptance?.accepted||info.acceptance.runId!==runId||info.acceptance.trialId!==trialId)
          throw Error('复验记录未通过服务端核对，不能标记验收完成')
      }
      return {...saved,...job.result}
    }
    if(job.stage)progress(job.stage)
  }
  throw Error('暂未收到执行结果，请在执行记录中核对本批次')
}

function executionAccounts(id:string,accounts:any,binding:Binding,mode:RunMode){
 const labels={operations:'运营端',enterprise:'企业端',government:'政府端'}
 const roles=id==='SMK-01'?Object.keys(labels):id==='SMK-05'?['operations','government']:binding.accountRoles?.[mode]||[]
 const selected:Record<string,{username:string,password:string}>={}
 for(const [role,label] of Object.entries(labels)){
   if(!roles.includes(role))continue
   const item=accounts?.[role]
   // SMK-05 can reuse a still valid dedicated session without a fresh password.
   if(id==='SMK-05'&&!item?.username?.trim()&&!item?.password)continue
   if(id!=='SMK-05'&&(!item?.username?.trim()||!item.password))
     throw Error('请先在设置 → 测试环境填写'+label+'账号和密码')
   selected[role]={username:item.username?.trim(),password:item.password}
 }
 return Object.keys(selected).length?selected:undefined
}
export async function trial(id:string,draft:any,binding:any,accounts:any,progress:(s:string)=>void){
 const {rev,version}=await rpc('plan',{id})
 const ack=await checkPrevious(id,binding.requiredMode,accounts)
 const approval=await permission(id,binding.requiredMode,binding,accounts,'trial')
 const {runId}=await command({ack,approval,action:'trial',mode:binding.requiredMode,id,rev,version,draft,scriptId:binding.scriptId,accounts:executionAccounts(id,accounts,binding,binding.requiredMode)})
 const deadline=Date.now()+(media(id)?1200000:600000)
 while(Date.now()<deadline){
   await wait(800)
   const job=await poll(id,runId,accounts,progress)
   if(job.verification){
     const {challenge,until}=job.verification
     const code=await emailCode(id,until)
     if(Date.now()<until)await command({action:'verification',id,runId,challenge,...(code?{code}:{cancel:true})})
     continue
   }
   if(job.result){
     if(!job.result.trial||job.result.status!=='通过')throw Error('试跑未通过，未保存。'+job.result.evidence)
     if(job.result.scriptId!==binding.scriptId||job.result.version!==version||job.result.runId!==runId)throw Error('试跑版本不一致')
     return {rev,runId}
   }
   if(job.stage)progress('试跑 · '+job.stage)
 }
 throw Error('试跑超时，未保存')
}
