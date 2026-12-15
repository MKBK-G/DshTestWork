import {useState} from 'react'
import skills from './skills.json'
export default function SkillPanel({id}:{id:string}){
 const [text,set]=useState(''),[notice,n]=useState('')
 async function choose(s:typeof skills[number]){
  const value='使用 '+s.id+' 处理用例 '+id+'。'+s.example.replace('当前用例','该用例')
  set(value)
  try{await navigator.clipboard.writeText(value);n('已复制，粘贴到右侧对话即可')}
  catch{n('请选中下方指令复制到对话')}
 }
 return <section aria-label="用例技能">
 <p>在 dsh-testbench 对话中直接描述任务，或复制带编号的指令。</p>
 {skills.map(s=><details key={s.id}><summary>{s.title} · {s.id}</summary>
 <p>{s.desc}</p><p>{s.example}</p>
 <button type="button" onClick={()=>choose(s)}>复制 {id} 指令</button></details>)}
 {text&&<><p role="status">{notice}</p><textarea aria-label="技能指令" readOnly value={text} onFocus={e=>e.target.select()}/></>}
 </section>
}
