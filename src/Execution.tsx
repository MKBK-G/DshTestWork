import './execution.css'
const format=(time:string)=>new Date(time).toLocaleString('zh-CN',{hour12:false})
export function Readiness({plan:p,record:r,busy,onCheck}:any){
 const a=p.execution
 if(!a)return null
 const t=r?.version===p.version?r.tools:null
 const tool=(name:string,installed:boolean)=>t?(t[name]?'自检通过':'自检失败'):installed?'待自检':'未安装'
 const direct=a.chains?.nodes?.filter((n:any)=>n.direct)||[]
 const enabled=direct.filter((n:any)=>n.configured)
 const rows=[
 ['前置条件',a.deps.length?a.deps.map((d:any)=>d.id+(d.reference?' 有记录':' 待核对')).join('、'):a.pre?'待人工核对':'待补充',false],
 ['执行环境',a.site?(t?(t.web&&t.service?'测试站可达':'连接待查'):'测试环境 · 待探测'):'配置待查',t?.web&&t?.service],
 ['UI 链路',p.pages.length?'手动 '+p.pages.length+' 步 · 自动绑定 '+a.uiCount+'/'+p.pages.length:'未列页面',p.pages.length&&a.uiCount===p.pages.length],
 ['UI 工具','Playwright · '+tool('ui',a.ui),t?.ui],
 ['接口链路',a.apiTotal?'文档 '+a.apiCount+'/'+a.apiTotal+' · 自动断言 '+a.assertCount:'未列接口',a.apiTotal&&a.apiTotal===a.assertCount&&a.apiTotal===a.apiCount],
 ['接口工具','Fetch '+tool('api',a.api)+(direct.length?' · 可直查 '+enabled.length+'/'+direct.length:''),t?.api]
 ]
 return <div className="exec-check">
   <div className="exec-top"><b>执行前检查</b><button type="button" disabled={busy} onClick={onCheck}>{busy?'检查中…':'只读预检'}</button></div>
   <details><summary>检查明细 · {rows.length} 项</summary>
   {rows.map(([label,value,ok])=><div key={label} className="exec-line"><span>{label}</span><span className={ok?'good':'pending'}>{value}</span></div>)}
   <div className="exec-note">{t?'上次自检 '+format(r.time)+' · 不代表用例通过':'只检查工具、测试门户和公开公钥接口'}</div>
   </details><details><summary>前置数据与链路缺口 · {a.issues.length} 项</summary>
     <p>{a.pre||'未填写前置条件'}</p>
     {a.deps.map((d:any)=><p key={d.id}>{d.id} · {d.exists?d.reference?'最近人工通过记录索引 '+d.reference:'无可复用的通过记录':'依赖用例不存在'}</p>)}
     {direct.length>enabled.length&&<p>单步直查按调用节点统计。需要专用查询身份时，可切到「接口链路 → 通过页面执行」使用已登录的页面。</p>}
     <p>网页　{a.site||'未核实'}</p><p>接口　{a.apiRoot||'未核实'}</p>
     {a.issues.map((x:string)=><p key={x}>· {x}</p>)}
     {t&&<p>网页 HTTP {t.webStatus||'未取得'}　公钥 HTTP {t.serviceStatus||'未取得'}</p>}
   </details>
 </div>
}
export function HistoryItem({row:x,version}:any){
 const review=x.scope==="existing"||/已保留申请|Playwright 准备会话，APIRequestContext/.test(x.evidence||"")
 return <details className="exec-history">
 <summary>{x.simulated?'隔离 · ':''}{x.phase==='replay'?'复验 · ':''}{x.mode} · {review?"已有数据复查":""}{x.status} · {format(x.time)}</summary>
 {review&&<p>新增机关 0 个 · 新增企业 0 家。未执行新建、入驻、审批或改绑。</p>}
 <p>{x.environment}　{ x.version&&version!==x.version?'方案已变化，需回归':''}</p>
 {x.defectDraft&&<details><summary>疑似缺陷草稿 · 待复核</summary><p>{x.defectDraft.title}</p><p>{x.defectDraft.actual}</p><p>关联批次 {x.defectDraft.runId}</p></details>}
 {x.category&&<p>归类　{x.category}</p>}{x.reference&&<p>数据索引　{x.reference}</p>}
 {x.evidence&&<p>实际结果　{x.evidence}</p>}
 {x.checks?.length>0&&<b>已核验</b>}{x.checks?.map((v:string,i:number)=><p key={'c'+i}>{v}</p>)}
 {x.missing?.length>0&&<b>未完成或不符</b>}{x.missing?.map((v:string,i:number)=><p key={'m'+i}>{v}</p>)}
 {x.error&&<p>{x.error}</p>}{x.preflightId&&<p>关联预检　{x.preflightId}</p>}<p>批次　{x.runId}</p><p>方案　{x.version}</p>
 </details>
}
