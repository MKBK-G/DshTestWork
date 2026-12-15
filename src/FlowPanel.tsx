import {replayId} from './playwright'
import {Readiness,HistoryItem} from './Execution'
import {useEffect,useState} from 'react'
import {rpc} from './local'
import {report} from './smk11.mjs'
import './flow.css'
import ScriptEditor from './ScriptEditor'
import {analyze} from './playwright'
export default function FlowPanel(props:any){return props.enabled?<Panel {...props}/>:props.children}
function Panel({entry:c,accounts,onVerified,updateScripts,afterSave,onSave,lastRun,chains,children,onBinding}:any){
 const [analysis,A]=useState<any>()
 const [editingScripts,editScripts]=useState(false)
 useEffect(()=>{
   onBinding(editingScripts?{id:c.id,modes:[],editing:true}:analysis??{id:c.id,modes:[],error:'正在检查脚本版本…'})
 },[analysis,editingScripts,c])


 const [tab,T]=useState('执行前检查'),[p,P]=useState<any>(),[rows,H]=useState<any[]>([]),[error,E]=useState(''),[busy,B]=useState(false),[r,R]=useState<any>()
 const [email,Email]=useState(''),[start,Start]=useState('')
 const smk=c.id==='SMK-11'
 const [draft,D]=useState(c.workflow||{})
 const recent=rows.filter((r,i)=>!r.tools&&r.mode!=='执行前检查'&&(!r.runId||rows.findIndex(x=>x.runId===r.runId)===i)).slice(0,2).map(row=>({...row,...analysis?.records?.find((x:any)=>x.runId===row.runId)}))
 useEffect(()=>{
   let live=true
   A(null)
   Promise.resolve().then(afterSave).then(()=>analyze(c.id)).then(info=>{if(live){A(info)}}).catch(()=>{if(live)A({id:c.id,modes:[],error:'无法读取脚本，请检查本机执行服务'})})
   return ()=>{live=false}
 },[c])
 const refresh=async()=>{const x={id:c.id};P(await rpc('plan',x));H(await rpc('history',x))}
 useEffect(()=>{let ignore=false;const timer=setTimeout(()=>{if(!ignore)refresh().catch(e=>E(e.message))},350);return()=>{ignore=true;clearTimeout(timer)}},[c])
 useEffect(()=>{if(lastRun){T('执行记录');refresh().catch(e=>E(e.message))}},[lastRun])
 async function inspectTools(){
  B(true);E('')
  try{await rpc('preflight',{id:c.id,rev:p.rev,version:p.version});await refresh()}
  catch(e:any){E(e.message)}finally{B(false)}
 }
 async function run(mode:string){
  B(true);E('');R(null)
  try{const result=await rpc(mode,{id:c.id,rev:p.rev,...(mode==='mail-ui'?{email:email.trim(),start}:{})});R(result);await refresh()}
  catch(e:any){E(e.message)}finally{B(false)}
 }
 function download(){
 const url=URL.createObjectURL(new Blob([r.events?report(r):['# SMK-11 '+r.mode+' · 仅核验页面证据',r.time,r.status,...r.checks,...r.missing,r.error].join('\n\n'),'\n\n批次 '+r.runId+' · 版本 '+r.version],{type:'text/markdown;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download='SMK-11-'+r.runId+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
 }
 return <section className="qa-flow">
 <nav>{['执行前检查','链路分析','测试用例','执行记录'].map(k=><button key={k} type="button" aria-pressed={tab===k} onClick={()=>{T(k);refresh().catch(e=>E(e.message))}}>{k}</button>)}</nav>

 {error&&<p role="alert">{error}</p>}
 {tab==='执行前检查'&&p?.api&&<>
 <Readiness plan={p} record={rows.find(x=>x.tools&&x.version===p.version)} busy={busy} onCheck={inspectTools}/>
 {smk&&<><button disabled={busy} onClick={()=>run('scenario')}>运行离线模拟</button><button disabled={busy} onClick={()=>run('probe')}>真实只读预检</button>
 <details><summary>运营端邮件核验 · 仅页面</summary>
 <p>先打开运营端登录，再按邮箱核验本轮的新增及两次重置。只判断发送状态，不确认收件。独立窗口闲置 15 分钟后关闭。</p>
 <label>专用测试邮箱<input type="email" value={email} onChange={e=>Email(e.target.value)} /></label>
 <label>本轮开始时间（北京时间）<input type="datetime-local" step="1" value={start} onChange={e=>Start(e.target.value)} /></label>
 <button disabled={busy||!!email&&!start} onClick={()=>run('mail-ui')}>{email?'核验邮件记录':'打开运营端邮件页面'}</button></details>
 {busy&&<p>正在检查，请稍候…</p>}
 {r&&<><p>{r.mode} · {r.status} {r.error}</p>
 <details><summary>{r.checks.length} 项{r.events?'模拟断言通过':'页面检查完成'}</summary>
 {[...r.checks,...(r.missing||[])].map((x:string)=><p key={x}>{x}</p>)}</details>
 <button onClick={download}>{r.events?'下载模拟报告':r.mode==='运营端邮件页面'?'下载邮件核验报告':'下载预检报告'}</button></>}</>}
 </>}
 <div hidden={tab!=='链路分析'}>
 <ScriptEditor onAttempt={()=>{refresh().catch(()=>{});analyze(c.id).then(A).catch(()=>{})}} accounts={accounts} onVerified={onVerified} entry={c} analysis={analysis} afterSave={afterSave} update={updateScripts} onDirty={editScripts}/>
 {tab==='链路分析'&&chains}</div>
 {tab==='测试用例'&&<>{children}<details><summary>需求与数据</summary>
 <p>{c.id===replayId?'修改方案后需重新核对脚本绑定。':'供评审使用，执行器仍需单独绑定。'}勿填写密码或令牌。</p>
 {Object.entries({requirement:'需求来源与版本',data:'数据准备',assertions:'验收断言',cleanup:'清理与复核'}).map(([k,label])=><label key={k}>{label}<textarea maxLength={3000} value={draft[k]||''} placeholder={k==='assertions'?c.expected:label} onChange={e=>D({...draft,[k]:e.target.value})}/></label>)}
 <button onClick={()=>D({...draft,assertions:c.expected})}>引用原预期</button>
 <button disabled={JSON.stringify(draft)===JSON.stringify(c.workflow||{})} onClick={()=>onSave(draft)}>保存方案</button></details></>}
 {tab==='执行记录'&&<>{analysis?.acceptance&&<p>验收状态 · {analysis.acceptance.label}</p>}{!recent.length&&<p>暂无记录</p>}{recent.map((x,i)=><HistoryItem row={x} version={p?.version} key={x.runId||i}/>)}</>}
 </section>
}
