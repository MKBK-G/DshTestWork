import {useState} from 'react'
import {inspect,simulate,report} from './smk11.mjs'
import doc from './api-reference.json'
export default function Smk11Panel({entry}:{entry:unknown}){
 const [result,setResult]=useState<any>()
 const check=inspect(entry,doc)
 function download(){
  const url=URL.createObjectURL(new Blob([report(result)],{type:'text/markdown;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download='SMK-11.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
 }
 return <section className="case-field" style={{padding:12,background:'#f6f8ff',borderRadius:8}}>
 <strong>SMK-11 · {result?.status||'执行前检查'}</strong>
 <p>邮件发放模式 · 仅本地模拟，不写入真实结果</p>
 <button type="button" disabled={!!check.problems.length} onClick={()=>setResult(simulate(entry,doc))}>运行离线模拟</button>
 {result&&<button type="button" onClick={download}>下载模拟报告</button>}
 <details><summary>真实执行受阻 · 查看条件</summary>{[...check.problems,...check.liveBlockers].map(x=><p key={x}>{x}</p>)}</details>
 {result&&<details><summary>{result.checks.length} 项模拟断言通过 · {result.events.length} 次模拟调用</summary>
 {result.error&&<p>{result.error}</p>}{result.checks.map((x:string)=><p key={x}>✓ {x}</p>)}</details>}
 </section>
}
