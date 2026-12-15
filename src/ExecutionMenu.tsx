import {useEffect,useLayoutEffect,useRef,useState,useId} from 'react'
import {createPortal} from 'react-dom'
import {modes,labels,supported,type RunMode} from './playwright'

const icons = {
  ui:'M3 4h18v13H3z M8 21h8 M12 17v4 M3 8h18',
  api:'M7 7l-5 5 5 5 M17 7l5 5-5 5 M14 4l-4 16',
  combined:'M5 4h14v7H5z M12 11v4 M5 18v-3h14v3 M3 18h4v3H3z M17 18h4v3h-4z'
}
const desc = {
  ui:'只检查页面操作和可见结果',
  api:'直连接口，核对业务码与数据',
  combined:'同时校验页面和接口的一致性'
}
type Props={generated?:ReturnType<typeof supported>,id:string,busy:boolean,onRun:(m:RunMode)=>void}
export default function ExecutionMenu({generated,id,busy,onRun}:Props){
 const conf=generated??supported(id)
 const [open,show]=useState(false)
 const anchor=useRef<HTMLButtonElement>(null)
 const list=useRef<HTMLDivElement>(null)
 const uid=useId()
 function dismiss(){show(false);anchor.current?.focus({preventScroll:true})}
 useLayoutEffect(()=>{
   if(!open)return
   const popup=list.current!,button=anchor.current!
   function position(){
     const box=button.getBoundingClientRect()
     const top=box.bottom+6
     popup.style.left=Math.max(8,Math.min(innerWidth-popup.offsetWidth-8,box.right-popup.offsetWidth))+'px'
     popup.style.top=Math.max(8,top+popup.offsetHeight<=innerHeight-8?top:box.top-6-popup.offsetHeight)+'px'
   }
   position()
   const first=popup.querySelector<HTMLButtonElement>('button:not(:disabled)')
   ;(first||popup).focus({preventScroll:true})
   const outside=(e:Event)=>{if(!popup.contains(e.target as Node)&&!button.contains(e.target as Node))show(false)}
   window.addEventListener('resize',position)
   window.addEventListener('scroll',position,true)
   document.addEventListener('pointerdown',outside,true)
   document.addEventListener('focusin',outside,true)
   return ()=>{
     window.removeEventListener('resize',position)
     window.removeEventListener('scroll',position,true)
     document.removeEventListener('pointerdown',outside,true)
     document.removeEventListener('focusin',outside,true)
   }
 },[open])
 useEffect(()=>{if(busy)show(false)},[busy])
 const primary=conf?.default
 const reason=conf?.editing?'请先保存或取消脚本编辑':conf?.error||(!conf?.custom?'请在链路分析中生成并保存脚本':'此模式缺少动作或断言，请检查链路分析')
 return <div className="exec-actions">
   <div className="exec-split">
    <button type="button" className="exec-launch" aria-label="执行用例" disabled={busy||!!conf?.editing}
      title={primary?'默认执行 · '+labels[primary]:reason} onClick={()=>primary?onRun(primary):show(true)}>
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 3v10l9-5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/></svg>
      {busy?'执行中…':'执行'}
    </button>
    <button ref={anchor} type="button" className="exec-more" disabled={busy} aria-label="选择执行方式" title="选择执行方式"
      aria-expanded={open} aria-haspopup="menu" aria-controls={open?uid:undefined} onClick={()=>show(!open)}
      onKeyDown={e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();show(true)}}}>
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
    </button>
   </div>
   {open&&createPortal(<div className="run-mode-menu" tabIndex={-1} ref={list} id={uid} role="menu" aria-label="执行方式" onKeyDown={e=>{
     if(e.key==='Escape'||e.key==='Tab'){dismiss();return}
     if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return
     e.preventDefault()
     const items=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
     const i=items.indexOf(document.activeElement as HTMLButtonElement)
     items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus()
   }}>
     {modes.map(m=>{
       const ok=!!conf?.modes.includes(m)
       return <button type="button" key={m} role="menuitem" tabIndex={-1} aria-label={labels[m]} disabled={!ok}
         onClick={()=>{dismiss();onRun(m)}}>
         <svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d={icons[m]}/></svg>
         <span>{labels[m]}{m===primary&&<em>默认</em>}<small>{ok?desc[m]:reason}</small></span>
       </button>
     })}
   </div>,document.body)}
 </div>
}
