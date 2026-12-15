import {useEffect,useState,useRef} from 'react'
import {rpc} from './local'
import {lookupGeneration,trial,replay,scriptRequest,labels,type RunMode} from './playwright'
const pretty=(x:any)=>JSON.stringify(x,null,2)
const format=(x:any)=>x?{ui:pretty(x.ui),api:pretty(x.api),version:x.version}:null
// Compare only with the exact former template. Preserve manual edits for review.
function previousTemplate(current:any){
 const old=structuredClone(current)
 delete old.ui[0].source
 delete old.api[0].source
 for(const node of old.api){
   node.transport='page-response'
   node.when=['1.3','2.2','3.1','3.2','3.3','3.4','4.2','5.4'].includes(node.node)?'首次按需':'查询核验'
 }
 return old
}
function difference(data:any,base:any){
 for(const k of ['ui','api']){
   for(const [i,node] of base[k].entries()){
     const candidate=data[k]?.[i]
     if(!candidate)return node.node+' 节点缺失'
     for(const name of new Set([...Object.keys(node),...Object.keys(candidate)])){
       if(JSON.stringify(candidate[name])!==JSON.stringify(node[name]))return node.node+' 的 '+name+' 字段有改动'
     }
   }
 }
 return '节点内容或数量不同'
}
export default function ScriptEditor({entry,accounts,onAttempt,onVerified,analysis,afterSave,update,onDirty}:any){
 const [open,toggle]=useState(false)
 const [lookup,setLookup]=useState('')
 const saved=entry.automationScripts
 const [edits,set]=useState<any>(null)
 const draft=edits??format(saved)
 const [notice,show]=useState('')
 useEffect(()=>{show('')},[entry.id])
 const [error,fail]=useState(''),[busy,lock]=useState(false)
 const current=useRef(true)
 useEffect(()=>{current.current=true;return()=>{current.current=false}},[])
 const dirty=!!draft&&JSON.stringify(draft)!==JSON.stringify(format(saved))
 useEffect(()=>{onDirty(dirty||busy)},[dirty,busy])
 const counts=[entry.prototypePath.steps.length,entry.apiChain.reduce((n:number,x:any)=>n+x.operations.length,0)]
 const [task,setTask]=useState('')
 function ask(reason:string){
   const id=entry.id
   if(!/^[A-Za-z0-9_-]{1,64}$/.test(id))return fail('请在 DSH 对话中指定当前用例')
   const prompt='请在 dsh-testbench 重新读取 .dsh/skills/case-script/SKILL.md 全文（含桌面执行入口检查），按 SMK-05 标准处理 '+id+'。先用 agent.cjs get 和 plan 核对最新版本，再用 case-ui、case-api、case-data、case-assert 检查全量节点与依赖。'+reason+' 先运行 node studio/playwright/check-script.cjs '+id+'，报告 desktop.status、启动阻塞与默认页面会话拦截项。same=true 只表示内容一致。缺本机 JSON 属于脚本依赖缺陷，必须修复并重测，禁止要求用户配文件。账号取设置，数据用用例或 Mock，路由和定位由脚本负责。无法确认账号时标为未知。核对 POST 查询和写入授权，禁止全局放行。请生成或修复两份脚本，保留重复请求，使用隔离正反例验证，回读脚本摘要。只用后台 Playwright 和接口框架，禁止手工操作或直接请求。按 check-script.cjs 的验收状态核实两轮批次，只有 acceptance.accepted 为真才可报告对应范围复验通过。未经授权不实测。'
   setTask(prompt)
   if(window.parent!==window)window.parent.postMessage({type:'tb:script-draft',prompt},'*')
 }
 async function handle(save:boolean,verify=false,resume=false){
   if(!save&&draft&&!window.confirm('按当前全量链路重新生成两份脚本？未保存的编辑将被替换。'))return
   lock(true);fail('');show('')
   try{
     await afterSave()
     if(save){
       const parse=(k:string)=>{try{return JSON.parse(draft[k])}catch{throw Error((k==='ui'?'UI':'接口')+' 脚本 JSON 格式有误')}}
       let data={version:draft.version,ui:parse('ui'),api:parse('api')}
       let migrated=false
       const special=entry.id==='SMK-05'&&Array.isArray(data.api)&&data.api.some((x:any)=>x?.transport==='page-response')
       if(special){
         const latest=await scriptRequest('generate',entry.id)
         const old=previousTemplate(latest)
         if(JSON.stringify(format(data))!==JSON.stringify(format(old)))
           throw Error('检测到旧版页面监听草稿，'+difference(data,old)+'。已保留编辑，请与已保存脚本核对。')
         data=latest
         migrated=true
       }
       const result=await scriptRequest('validate',entry.id,data)
       if(!current.current)return
       if(result.error){
         if(entry.id==='SMK-05'){
           const base=await scriptRequest('generate',entry.id)
           throw Error(result.error+'。'+difference(data,base)+'，未覆盖已保存版本。')
         }
         throw Error(result.error)
       }
       let first
       if(resume){
         if(dirty||!analysis?.acceptance?.trialId||analysis.scriptId!==result.scriptId)throw Error("试跑版本不符")
         first={runId:analysis.acceptance.trialId}
       }else if(verify){
         if(!result.requiredMode||!result.modes.includes(result.requiredMode))throw Error('存在未绑定动作或断言，无法覆盖完整链路')
         const warning=entry.id==='SMK-02'?'此用例会发送验证码、修改专用测试账号密码并验证旧会话失效。请确认已有专用资料、授权及恢复方案。本次只确认第一轮。':'试跑通过后保存，回读同一版本后再次执行。确认两轮均可执行？'
         if(!result.effects?.[result.requiredMode]?.length&&!window.confirm('在测试站'+labels[result.requiredMode as RunMode]+'。'+warning))return
         first=await trial(entry.id,data,result,accounts,show)
         if(!current.current)return
         if((await rpc('plan',{id:entry.id})).rev!==first.rev)throw Error('试跑期间版本发生变化，请重新生成')
       }
       if(!resume)await update(data)
       if(verify&&first){
         set(null)
         if(resume&&!result.effects?.[result.requiredMode]?.length&&!window.confirm('确认在测试站复验已保存版本？'))return
         const id=entry.id, binding=await scriptRequest('validate',id,data)
         if(binding.scriptId!==result.scriptId)throw Error('保存版本不一致，停止复跑')
         const run=await replay(id,(await rpc('plan',{id})).rev,(msg)=>show('复跑 · '+msg),result.requiredMode,binding,accounts,first.runId)
         onVerified({snapshot:await rpc('load'),run})
         if(run.status!=='通过')throw Error('已保存，复验'+run.status+'。'+run.evidence)
         show(run.simulated?'隔离验证完成，不计入验收':'复验通过 · '+binding.scriptId+' · '+run.evidence)
         return
       }
       if(!current.current)return
       set(null)
       show((migrated?'旧版已升级，':'')+'已保存并回读核对 · '+(result.scriptId||data.version))
     }else{
       const data=await scriptRequest('generate',entry.id)
       if(!current.current)return
       if(!data.ui.length&&!data.api.length)throw Error('请先在编辑用例中关联原型路径或接口链路')
       const check=await scriptRequest('validate',entry.id,data)
       if(!check.modes?.length||check.error)ask('当前链路仍缺少可执行动作或断言。')
       else setTask('')
       set(JSON.stringify(format(data))===JSON.stringify(format(saved))?null:format(data));toggle(true)
     }
   }catch(e:any){
     show('');fail(e.message)
     if(verify&&/定位|脚本异常|未绑定动作/.test(e.message))ask('请按 case-triage 核对最新失败批次，修复脚本后在同一范围重新试跑。不要降低断言。')
   }finally{if(verify&&current.current)onAttempt();lock(false)}
 }
 const report=!dirty&&analysis?.custom?analysis:null
 return <section className="script-box">
 <div className="script-bar"><button className="expand-script" type="button" aria-expanded={open} onClick={()=>toggle(!open)}><span aria-hidden="true">{open?"▾":"▸"}</span> 自动化脚本</button><button type="button" disabled={busy} onClick={()=>handle(false)}>{draft?'重新生成':'生成脚本'}</button></div>
 <button type="button" disabled={busy} onClick={()=>ask(error?'上次脚本校验或试跑未完成，请核对失败阶段。':'请检查已保存脚本和当前缺口。')}>交给 DSH 生成或修复</button>
 {task&&<details open><summary>DSH 对话任务 · 请核对后发送</summary><textarea aria-label="脚本生成提示词" readOnly rows={5} value={task}/><button onClick={()=>navigator.clipboard.writeText(task).then(()=>show('任务已复制')).catch(()=>fail('请选中提示词复制'))}>复制任务</button></details>}
 {entry.id==="SMK-01"&&<p>三端分别登录。联合验证将检查刷新后的菜单和会话，并独立请求四类接口。账号取自本次会话的测试环境设置。</p>}
 {entry.id==="SMK-05"&&draft?.ui.includes("organization")&&<p>已有数据复查 · 不新增机关或企业，不重复提交和审批。</p>}
 {!dirty&&analysis?.acceptance&&<p>验收状态 · {analysis.acceptance.label}</p>}
 {entry.id==='SMK-07'&&<><button type="button" disabled={busy} onClick={async()=>{
   lock(true);setLookup('正在核对上次生图记录，不会提交生成')
   try{setLookup(await lookupGeneration(accounts))}catch(e:any){setLookup(e.message)}finally{lock(false)}
 }}>只读核对上次生图</button>{lookup&&<p role="status">{lookup}</p>}</>}
 <div hidden={!open}>
 {!draft&&<small>原型操作路径 {counts[0]} 步 · 接口链路 {counts[1]} 次调用</small>}
 {!draft&&<p>UI 自动化脚本 · 接口自动化脚本</p>}
 {draft&&<>
 {entry.id==='SMK-05'&&<p>专用脚本须与已审核版本一致。保存时核对全部节点和源码。</p>}
 {(['ui','api'] as const).map((k,i)=>{let source='';try{source=JSON.parse(draft[k])[0]?.source||''}catch{};return <div className="script-code" key={k}>
 <label htmlFor={'script-'+k}>{i?'接口自动化脚本':'UI 自动化脚本'}<small>{counts[i]} 个节点</small></label>
 {source&&<details><summary>查看已绑定源码</summary><pre style={{maxHeight:360,overflow:"auto",whiteSpace:"pre-wrap",fontSize:12,color:"#181923"}}>{source}</pre></details>}
 <textarea id={'script-'+k} aria-label={i?'接口自动化脚本':'UI 自动化脚本'} disabled={busy} rows={counts[i]?11:2} value={draft[k]} spellCheck={false} autoComplete="off" onChange={e=>{fail('');show('');set({...draft,[k]:e.target.value})}}/>
 </div>})}
 <details><summary>编辑说明</summary><p>url 指向测试站页面。actions 支持 click、fill、upload，selector 填定位，value 填数据，visible 填可见元素断言。请将 todo 替换为实际动作。</p>
 <p>query 填查询串，body 填请求体，as 保存响应，status 校验 HTTP，expect 校验业务字段。保持来源字段和节点顺序不变。涉及写入操作需专用执行器。</p></details>
 <div className="script-bar">
 <button disabled={busy||!dirty} onClick={()=>{set(null);fail('');show('')}}>取消编辑</button>
 <button disabled={busy} onClick={()=>handle(true)}>保存脚本</button></div>
 <button disabled={busy} onClick={()=>handle(true,true)}>试跑、保存并复验</button>
 {!dirty&&report?.acceptance?.trialId&&!report.acceptance.accepted&&<button disabled={busy} onClick={()=>handle(true,true,true)}>继续复验已保存版本</button>}
 {notice&&<p role="status">{notice}</p>}
 {!notice&&!dirty&&saved&&report?.scriptId&&<small>已保存版本 · {report.scriptId}</small>}
 {error&&saved&&<button disabled={busy} onClick={()=>{if(!dirty||window.confirm('放弃当前未保存编辑并载入已保存版本？')){set(null);fail('');show('')}}}>载入已保存版本</button>}
 {dirty?<p>待保存。保存后执行使用此版本，缺项会阻止对应模式执行。</p>:report&&!report.error&&<p role="status">当前脚本 · {report.modes.length?report.modes.map((m:RunMode)=>labels[m]).join('、'):'待补充，暂不可执行'}</p>}
 {report&&!report.error&&(['ui','api'] as const).map(k=><details key={k}><summary>{k==='ui'?'UI':'接口'} 节点检查</summary>{report[k].map((line:string,i:number)=><p key={i}>{i+1}. {line}</p>)}</details>)}
 {saved&&!dirty&&<button disabled={busy} onClick={()=>{if(window.confirm('解除绑定并恢复原有执行方式？已保存的自定义脚本将被移除。')){lock(true);update(undefined).then(()=>{set(null);fail('');show('')}).catch((e:any)=>fail(e.message)).finally(()=>lock(false))}}}>解除脚本绑定</button>}
 </>}
 </div>
 {(error||(!dirty&&report?.error))&&<p role="alert">{error||report.error}</p>}
 </section>
}