import {useState} from 'react'
import {rpc} from './local'

const labels:Record<string,string>={governmentName:'机关名称',companyName:'企业名称',keyword:'企业关键词',name:'测试账号名称',id:'企业 ID',startMonth:'开始月份',endMonth:'结束月份',beginTime:'开始时间',endTime:'结束时间'}
const role:Record<string,string>={ops:'运营端',portal:'未登录门户',gov:'政府端',biz:'企业端'}
export function ChainSteps({tab,plan,draft,update,onVisit,busy,setBusy}:any){
 const {nodes,pages}=plan.execution.chains
 const site=plan.execution.site
 const [err,E]=useState('')
 async function run(n:any){
   E('');setBusy(true)
   try{
     const r=await rpc('query',{id:plan.id,rev:plan.rev,version:plan.version,idx:n.idx,key:n.key,fields:draft.fields||{}})
     update({queries:{...draft.queries,[n.idx]:r}})
   }catch(e:any){E(e.message)}finally{setBusy(false)}
 }
 if(tab==='UI 链路')return <section>
    <p className="exec-note">打开测试站后按指引手动操作。不同角色使用独立会话，返回后在执行单勾选核实项。</p>
    {!pages.length&&<p>请先补充页面操作路径。</p>}
    {pages.map((page:any,i:number)=><div className="chain-row" key={i} data-page={i}>
      <div className="exec-top"><b>{i+1}　{page.title}</b><button type="button" disabled={!site||busy} onClick={()=>onVisit(i)}>进入此步 ↗</button></div>
      <p>{page.action}</p>
      <p className="exec-note">{role[page.role]} · {page.route?'/'+page.route:'从门户进入'} · {page.verified||'待现场核对'}</p>
      {nodes.filter((n:any)=>n.page===i).map((n:any)=><div key={n.idx} className="chain-key"><button type="button" className="chain-jump" onClick={()=>update({node:n.idx,tab:'接口链路',anchor:i})}>{n.idx}　{n.title} ↗</button>　{draft.observed?.[n.idx]?'本轮 HTTP '+draft.observed[n.idx].code:plan.prior?.[n.idx]?'上次 HTTP '+plan.prior[n.idx]:''}</div>)}
    </div>)}
 </section>
 const n=nodes.find((v:any)=>v.idx===draft.node)||nodes[0]
 if(!n)return <p>请先补充接口链路。</p>
 const idx=nodes.indexOf(n)
 const change=(v:string)=>{E('');update({node:v})}
 const result=draft.queries?.[n.idx]
 return <section>
   <p className="exec-note">选择一个节点逐步核验。查询只返回脱敏摘要，写操作在对应页面执行。页面观测只确认路径与 HTTP 状态，方法来自文档。</p>
   <label className="exec-label">接口节点
   <select disabled={busy} value={n.idx} onChange={e=>change(e.target.value)}>{nodes.map((x:any)=><option value={x.idx} key={x.idx}>{x.idx}　{x.title} · {x.stage}</option>)}</select></label>
   <div className="exec-top chain-paging"><button disabled={busy||!idx} onClick={()=>change(nodes[idx-1].idx)}>上一个</button><span>{idx+1} / {nodes.length}</span><button disabled={busy||idx===nodes.length-1} onClick={()=>change(nodes[idx+1].idx)}>下一个</button></div>
   <div className="chain-row">
    <b>{n.stage}</b><p className="chain-key">{n.key}</p>
    <p>{n.note}</p>
    <p className="exec-note">文档参数　{n.params.join('、')||'无'}</p>
    {n.direct&&<p className="exec-note">{n.identity} · {n.configured?'支持只读查询':'独立查询身份未配置，可通过页面操作。服务端变量 '+n.env}</p>}
    {n.configured&&n.fields?.map((k:string)=><label className="exec-label" key={k}>{labels[k]||k}
      <input type="text" maxLength={80} autoComplete="off" disabled={busy} placeholder={/Month$/.test(k)?'YYYY-MM':/Time$/.test(k)?'YYYY-MM-DD HH:mm:ss':'仅输入本轮专用值'} value={draft.fields?.[k]||''} onChange={e=>update({fields:{...draft.fields,[k]:e.target.value},queries:{}})}/></label>)}
    <div className="chain-paging">{n.direct&&n.configured&&<button className="primary" type="button" disabled={!site||busy} onClick={()=>run(n)}>{busy?'查询中…':'执行只读接口'}</button>}
    {n.page>=0&&<button className={n.configured?'':'primary'} type="button" disabled={!site||busy} onClick={()=>onVisit(n.page,n.idx)}>通过页面执行 ↗</button>}</div>
    {!n.direct&&n.page<0&&<p className="exec-note">尚无单步查询工具，请核对 UI 链路。</p>}
    {plan.prior?.[n.idx]&&<p className="exec-note">上次同版本人工执行观测到 HTTP {plan.prior[n.idx]}，须重新核对。</p>}
    <p className="exec-note">{draft.observed?.[n.idx]?'页面已观测同路径 · HTTP '+draft.observed[n.idx].code:'本轮尚未观测到此路径'}</p>
    {!draft.observed?.[n.idx]&&draft.candidates?.[n.idx]&&<p className="exec-note">同一步还出现了 {draft.candidates[n.idx].path} · HTTP {draft.candidates[n.idx].code}。请核对接口文档。该记录未计入本节点的执行结果。</p>}
    {result&&<div className="chain-key"><b>{result.status}</b>{result.checks.map((s:string)=><p key={s}>{s}</p>)}</div>}
    {err&&<p role="alert" className="exec-error">{err}</p>}
   </div>
 </section>
}

function number(s:string){
 return /^\d{1,18}(?:\.\d{1,12})?$/.test(s||'')?s.replace(/^0+(?=\d)/,'').replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,''):null
}
export function pointsResult(p:any){
 const a=number(p.gov),b=number(p.biz)
 const valid=p.scope&&a!==null&&b!==null&&/^[\w一-龥-]{1,60}$/.test(p.govId||'')&&p.govId===p.bizId&&/^20\d\d-(0[1-9]|1[0-2])$/.test(p.govMonth||'')&&p.govMonth===p.bizMonth
 return valid?(a===b?'符合':'不符'):'未核验'
}
export function Points({p,change}:any){
 const verdict=pointsResult(p)
 return <div className="chain-row">
  <b>政企消耗积分核对</b><p className="exec-note">填同一企业标识和月份。两端明确的 0 可比较，空白或缺行不能填 0。</p>
  <div className="pair-cols">{['gov','biz'].map(k=><div key={k}><b>{role[k]}</b>
    {[[k+'Id','企业 ID'],[k+'Month','统计月份'],[k,'消耗积分']].map(([key,label])=><label key={key} className="exec-label">{label}
      <input aria-label={role[k]+label} type="text" maxLength={60} autoComplete="off" value={p[key]||''} placeholder={label==='统计月份'?'YYYY-MM':label} onChange={e=>change({...p,[key]:e.target.value,settled:false})}/></label>)}
  </div>)}</div>
  <label className="exec-tick"><input type="checkbox" checked={!!p.scope} onChange={e=>change({...p,scope:e.target.checked,settled:false})}/>相同时区、完整月份范围、模型渠道及全企业口径，双方数据已加载</label>
  <p>积分比对　{verdict==='未核验'?'待核实标识、月份、范围或数值':verdict==='符合'?'一致':'不一致，请先复核同步时间'}</p>
  {verdict==='不符'&&<label className="exec-tick"><input type="checkbox" checked={!!p.settled} onChange={e=>change({...p,settled:e.target.checked})}/>已刷新并确认双方统计已同步</label>}
 </div>
}
