import {useEffect,useState,useRef} from 'react'
import './eyes.css'

export function useReveal(scope:string){
 const [active,set]=useState({key:'',value:''})
 const seq=useRef(0)
 const hide=()=>{seq.current++;set({key:'',value:''})}
 useEffect(()=>{
   hide()
   window.addEventListener('blur',hide)
   document.addEventListener('visibilitychange',hide)
   return ()=>{seq.current++;window.removeEventListener('blur',hide);document.removeEventListener('visibilitychange',hide)}
 },[scope])
 useEffect(()=>{
   if(!active.key)return
   const timer=setTimeout(hide,30000)
   return ()=>clearTimeout(timer)
 },[active])
 async function toggle(key:string,load?:()=>Promise<string>){
   hide()
   if(active.key===key)return
   const n=seq.current
   const value=load?await load():''
   if(seq.current===n)set({key,value})
 }
 return {...active,toggle,hide}
}
export function Eye({label,open,click}:{label:string,open:boolean,click:()=>void}){
 const title=(open?'隐藏':'显示')+label
 return <button className="dsh-eye" type="button" aria-label={title} title={title} aria-pressed={open} onClick={click}>
 <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
 <path d="M2 12Q6 4.5 12 4.5T22 12Q18 19.5 12 19.5T2 12Z"/><circle cx="12" cy="12" r="3"/>{open&&<path d="M3 3L21 21"/>}
 </svg></button>
}