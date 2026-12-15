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

async function command(data:Record<string,unknown>){
  if(location.origin!=='http://127.0.0.1:38474'||!location.hash.slice(1))throw Error('请在 DSH 桌面测试工作台中执行')
  const key=await crypto.subtle.importKey('raw',encode(location.hash.slice(1)),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  const body=JSON.stringify({...data,at:Date.now(),nonce:crypto.randomUUID()})
  const proof=await crypto.subtle.sign('HMAC',key,encode('dsh-playwright-v1\n'+body))
  const signature=Array.from(new Uint8Array(proof),v=>v.toString(16).padStart(2,'0')).join('')
  const response=await fetch(data.action==='fixtures'?'http://127.0.0.1:38475/fixtures':endpoint,{method:'POST',headers:{'content-type':'application/json','x-replay-proof':signature},
    body,redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9000)})
    .catch(()=>{throw Error('未能连接本机 Playwright 执行工具，请查看执行记录或重开工作台')})
  const result=await response.json()
  if(!response.ok||result.error)throw Error(result.error||'执行工具未接受请求，请刷新工作台')
  return result
}

export const fixtureRpc=(op:string,args:Record<string,unknown>={})=>command({...args,action:'fixtures',op})

export const scriptRequest=(action:'generate'|'validate',id:string,draft?:unknown)=>command({action,id,draft})
export const analyze=(id:string)=>command({action:"analyze",id})
export async function replay(id:string,rev:number,progress:(message:string)=>void,mode:RunMode='combined',generated?:Binding,accounts?:any,trialId?:string){
  const plan=await rpc('plan',{id})
  const binding=generated??supported(id)
  if(!binding?.modes.includes(mode)||plan.rev!==rev||plan.version!==binding.version)
    throw Error('当前用例有更新，请刷新后核对脚本与验收方案')
  const approval=await permission(id,mode,binding,accounts,trialId?'replay':'start')
  if(!approval&&!trialId&&generated&&(id==='SMK-02'||generated.custom||!supported(id))&&!window.confirm(id==='SMK-02'&&mode!=='api'?'本次将发送验证码并重置专用测试账号密码。确认具备授权、专用资料和恢复方案？':'仅在测试环境运行已核对的'+labels[mode]+'，请确认页面操作和接口查询范围。'))throw Error('已取消执行')
  const {runId}=await command({id,rev,version:plan.version,mode,scriptId:binding.scriptId,action:'start',approval,trialId,confirmRepeat:!!trialId&&id==='SMK-02',accounts:executionAccounts(id,accounts,binding,mode)})
  const deadline=Date.now()+(id===replayId?7200000:600000)
  while(Date.now()<deadline){
    await wait(800)
    const job=await command({id,runId,action:'status'})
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
 const approval=await permission(id,binding.requiredMode,binding,accounts,'trial')
 const {runId}=await command({approval,action:'trial',mode:binding.requiredMode,id,rev,version,draft,scriptId:binding.scriptId,accounts:executionAccounts(id,accounts,binding,binding.requiredMode)})
 const deadline=Date.now()+600000
 while(Date.now()<deadline){
   await wait(800)
   const job=await command({action:'status',id,runId})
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
