import {useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import './run-authorization.css'

function dialog(view:(done:(result:any)=>void)=>any):Promise<any>{
 const el=document.createElement('div')
 document.body.appendChild(el)
 const root=createRoot(el)
 return new Promise(resolve=>{
   let closed=false
   root.render(view(value=>{
     if(closed)return
     closed=true
     root.unmount()
     el.remove()
     resolve(value)
   }))
 })
}
function Modal({title,done,children}:any){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const d=ref.current!;d.showModal();return()=>d.close()},[])
 return <dialog ref={ref} className="run-auth" aria-label={title} onCancel={e=>{e.preventDefault();done(null)}}>
   <header><strong>{title}</strong><button type="button" aria-label="关闭授权窗口" onClick={()=>done(null)}>×</button></header>
   {children}
 </dialog>
}
function Secret({label,value,set}:any){
 const [visible,toggle]=useState(false)
 return <label>{label}<span className="ra-secret"><input required aria-label={label} value={value} type={visible?'text':'password'} onChange={e=>set(e.target.value)} autoComplete="new-password" onBlur={()=>toggle(false)}/>
 <button type="button" onMouseDown={e=>e.preventDefault()} aria-label={(visible?'隐藏':'显示')+label} onClick={()=>toggle(!visible)}><svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.7"><path d="M2 12Q12 -4 22 12Q12 28 2 12Z"/><circle cx="12" cy="12" r="3"/>{visible&&<path d="M3 3L21 21"/>}</svg></button></span></label>
}
function Approval({id,mode,phase,effects,accounts={},done}:any){
 const login=id==='SMK-02',reset=login&&mode!=='api'
 const [normal,N]=useState(accounts.testNormal?.username||''),[password,P]=useState(phase==='replay'?'':accounts.testNormal?.password||'')
 const [disabled,D]=useState(accounts.testDisabled?.username||''),[disabledPass,DP]=useState(accounts.testDisabled?.password||'')
 const [email,E]=useState(''),[next,Next]=useState(''),[confirm,C]=useState(''),[error,fail]=useState('')
 function account(label:string,user:string,setUser:any,pw:string,setPw:any,slot:string){
   const configured=accounts[slot]?.username
   return <fieldset><legend>{label}</legend>
     {configured&&<button className="ra-pick" type="button" onClick={()=>{setUser(configured);setPw(slot==='testNormal'&&phase==='replay'?'':accounts[slot]?.password||'')}}>使用设置中的{label}</button>}
     <div className="ra-pair"><label>登录账号<input aria-label={label+'登录账号'} required value={user} onChange={e=>{setUser(e.target.value);setPw('')}}/></label>
     <Secret label={label+'当前密码'} value={pw} set={setPw}/></div>
   </fieldset>
 }
 return <Modal title={'执行授权 · '+id} done={done}>
 <form autoComplete="off" onSubmit={e=>{
   e.preventDefault()
   if(reset&&normal.trim()===disabled.trim())return fail('请分别使用正常和停用的专用测试账号')
   if(reset&&(next.length<8||!/[a-z]/i.test(next)||!/[0-9]/.test(next)||next===password))return fail('新密码至少 8 位，须包含字母和数字，且不同于当前密码')
   if(reset&&next!==confirm)return fail('两次新密码不一致')
   done({effects,fields:login?{normalUser:normal.trim(),normalPassword:password,...(reset?{normalEmail:email.trim(),disabledUser:disabled.trim(),disabledPassword:disabledPass,next}:{})}:undefined})
 }}>
 <p>测试环境 · {phase==='trial'?'试跑':phase==='replay'?'保存后复验':'执行'} · 仅本轮有效</p>
 {login&&!reset&&<p className="ra-warn">只核对只读接口，不发码或改密。此模式不能单独验收完整用例。</p>}
 <ul>{effects.map((v:string)=><li key={v}>{v}</li>)}</ul>
 {reset&&<p className="ra-warn">{phase==='replay'?'这是第二轮改密。请用上一轮的新密码作为当前密码，并准备新的验证码。':'只使用获准的专用测试账号。重置后原密码失效，设置中的密码不会自动更新。'}</p>}
 {login&&account('正常账号',normal,N,password,P,'testNormal')}
 {reset&&<>
 <label>正常账号绑定邮箱<input type="email" required value={email} onChange={e=>E(e.target.value)}/></label>
 {account('停用账号',disabled,D,disabledPass,DP,'testDisabled')}
 <div className="ra-pair"><Secret label="新密码" value={next} set={Next}/><Secret label="确认新密码" value={confirm} set={C}/></div>
 </>}
 <label className="ra-consent"><input required type="checkbox"/>我已确认本轮操作范围{reset?'、专用测试身份及恢复方案':''}</label>
 {error&&<p role="alert">{error}</p>}
 <footer><button type="button" onClick={()=>done(null)}>取消</button><button type="submit">授权并执行</button></footer>
 </form></Modal>
}
export async function permission(id:string,mode:string,binding:any,accounts:any,phase:string){
 const effects=binding.effects?.[mode]||[]
 if(!effects.length){
   if(id==='SMK-02')throw Error('授权组件尚未加载，请刷新工作台并检查执行服务')
   return undefined
 }
 const answer=await dialog(done=><Approval {...{id,mode,phase,effects,accounts,done}}/>)
 if(!answer)throw Error('已取消本轮授权，未启动执行')
 return {...answer,id,version:binding.version,scriptId:binding.scriptId,mode,phase}
}
function Code({done,id,until}:any){
 const [seconds,tick]=useState(Math.ceil((until-Date.now())/1000))
 useEffect(()=>{const timer=setInterval(()=>{const left=Math.ceil((until-Date.now())/1000);if(left<=0)done(null);else tick(left)},500);return()=>clearInterval(timer)},[until])
 return <Modal title={id+' · 邮箱验证'} done={done}>
 <form autoComplete="off" onSubmit={e=>{e.preventDefault();done(new FormData(e.currentTarget).get('code'))}}>
 <p>请填写本轮邮件中的 6 位验证码。取消或超时将终止本轮，不提交重置。</p>
 <label>邮箱验证码<input name="code" autoFocus type="text" inputMode="numeric" autoComplete="off" maxLength={6} required pattern="[0-9]{6}" placeholder="6 位数字"/></label>
 <p>剩余 {Math.max(0,seconds)} 秒</p>
 <footer><button type="button" onClick={()=>done(null)}>取消重置</button><button type="submit">继续执行</button></footer>
 </form></Modal>
}
export const emailCode=(id:string,until:number)=>dialog(done=><Code {...{id,until,done}}/>)