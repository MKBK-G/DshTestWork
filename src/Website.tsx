import { useEffect, useRef, useState } from 'react'

// Only the local desktop host may mount a guest. Do not send URLs, form data or
// the workbench key to the parent. Other deployments keep the ordinary preview.
const desktopSite = 'https://tec.vlanddigital.com/model-hub-admin/'
type Status = 'waiting' | 'loading' | 'slow' | 'ready' | 'error' | 'frame'
const labels: Record<Status,string> = {
  waiting: '正在连接 DSH', loading: '正在加载网页', slow: '加载较慢，可继续等待或刷新', ready: '独立会话',
  error: '加载失败，请刷新网页', frame: '网页预览',
}
export default function Website({url,visit,onTrace,onBack}:{url:string,visit?:any,onTrace?:any,onBack?:()=>void}) {
  const [observed,setObserved]=useState<any>({})
  const [candidates,setCandidates]=useState<any>({})
  const target=visit?.step?.route&&desktopSite===url.replace(/\/?$/, '/')?desktopSite+visit.step.route:url
  const slot = useRef<HTMLDivElement>(null)
  const [office,setOffice]=useState<{stats?:number[],list?:number[]}>({})
  const [serial, setSerial] = useState(0)
  const desktop = window !== window.parent && url.replace(/\/?$/, '/') === desktopSite
  const [status, setStatus] = useState<Status>(desktop ? 'waiting' : 'frame')
  const send = useRef<(op:string)=>void>(()=>{})
  useEffect(()=>{
    const node = slot.current
    if(!desktop || !node) return
    const id = crypto.randomUUID()
    let active = true
    const post = (op:string)=>{
      if(!active) return
      const {left,top,width,height}=node.getBoundingClientRect()
      window.parent.postMessage({type:'tb:website',id,op,left,top,width,height,role:visit?.step.role,route:visit?.step.route,track:!!visit},'*')
    }
    const timer = setTimeout(()=>{
      post('hide')
      active=false
      setStatus('frame')
    },2400)
    const receive=(event:MessageEvent)=>{
      if(active&&visit&&event.source===window.parent&&event.data?.id===id&&event.data.type==='tb:chain-hit'){
        const trace=onTrace?.(visit,event.data.hits)
        setObserved(trace?.observed||{})
        setCandidates(trace?.candidates||{})
        return
      }
      if(!active || event.source!==window.parent || event.data?.type!=='tb:website-state' || event.data.id!==id)return
      const state = event.data.state
      if(!['ready','loading','slow','error','frame'].includes(state))return
      clearTimeout(timer)
      if(state==='frame')active=false
      setOffice(state==='ready' ? (event.data.office || {}) : {})
      setStatus(state)
    }
    window.addEventListener('message',receive)
    send.current=post
    const place=()=>post('show')
    const observer=new ResizeObserver(place)
    observer.observe(node)
    window.addEventListener('resize',place)
    const hide=()=>post('hide')
    window.addEventListener('pagehide',hide)
    place()
    return ()=>{
      clearTimeout(timer)
      observer.disconnect()
      window.removeEventListener('pagehide',hide)
      window.removeEventListener('resize',place)
      window.removeEventListener('message',receive)
      post('hide')
      active=false
    }
  },[desktop,visit])
  const results = [['机关统计',office.stats],['机关列表',office.list]] as const
  const failed=results.filter(([,pair])=>pair?.[0]===502).map(([name])=>name)
  const details=results.filter(([,pair])=>pair).map(([name,pair])=>name+' HTTP '+pair![0]+' · '+pair![1]+' ms').join(' / ')
  const currentUrl=details?desktopSite+'operation/office':target
  return <main className="prototype-panel" aria-labelledby="preview-title">
    <header className="prototype-header website-header">
      <h2 id="preview-title">网页</h2>
      <span role="status" title={details}>{failed.length ? "接口异常" : labels[status]}</span>
      <button type="button" aria-label="刷新网页" title="刷新当前网页，保留会话" disabled={status==='waiting'}
        onClick={()=>status==='frame'?setSerial(x=>x+1):send.current('reload')}>↻ 刷新</button>
      <a href={currentUrl} target="_blank" rel="noopener noreferrer">在新标签页打开 ↗</a>
    </header>
    {visit&&<aside className="chain-banner">
      <div className="exec-top"><b>{visit.id}　{visit.step.title}</b><button onClick={onBack}>返回执行面板</button></div>
      <p>{visit.step.action}</p>
      {status==='frame'?<p role="alert">独立会话未建立，请检查身份后再操作。</p>:<div>{visit.nodes.map((n:any)=><span key={n.idx} title={n.key}>{n.idx} {n.title}　{observed[n.idx]?'HTTP '+observed[n.idx].code:'待观测'}</span>)}</div>}
      {status!=='frame'&&visit.nodes.map((n:any)=>!observed[n.idx]&&candidates[n.idx]&&
        <p key={n.idx}>{n.idx} 发现其他路径 {candidates[n.idx].path} · HTTP {candidates[n.idx].code}，请核对文档，避免重复提交。</p>)}
    </aside>}
    {failed.length>0 && <div className="website-issue" role="alert">
      <span title={details}>{failed.join('、')}返回 502，数据可能不完整</span>
      <button type="button" aria-label="重新加载当前页" title="重新载入机关管理，未保存的输入会丢失"
        onClick={()=>send.current('recover-office')}>重新加载当前页</button>
    </div>}
    <div ref={slot} className="website-slot">
      {status==='frame' ? <iframe className="prototype-frame" key={serial} src={target} title="网页预览" referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups" />
        : status==='error' ? <div className="prototype-empty">网页未能加载，请刷新重试或在新标签页打开。</div> : null}
    </div>
  </main>
}
