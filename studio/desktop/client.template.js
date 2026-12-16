window.__ModuleLoader__.load({id:"dsh-testbench",factory:()=>({inject:[],apply(ctx){
window.__tbCleanup?.()
for(const x of document.querySelectorAll('body>div,body>button'))if((x.style.zIndex==='9999'&&x.querySelector('iframe[src^="http://127.0.0.1:38474/"]')&&x.querySelector('button')?.textContent==='关闭工作台 ×')||(x.style.zIndex==='9998'&&x.textContent==='测试工作台'))x.remove()
document.querySelectorAll('#tbmenu,#tbworkspace').forEach(x=>x.remove())
const el=(tag,txt='')=>{const x=document.createElement(tag);x.textContent=txt;return x}
const style=el('style',`
.tb-center{position:relative!important;box-sizing:border-box!important;padding-left:var(--tb-width)!important}
.tb-center.tb-wide{padding-left:0!important}
#tbworkspace{position:absolute;inset:0 auto 0 0;width:var(--tb-width);display:flex;flex-direction:column;background:var(--dsw-alias-bg-base,#202125);color:inherit;z-index:8;border-right:1px solid #8885;box-sizing:border-box}
#tbworkspace[hidden]{display:none}#tbworkspace *{-webkit-app-region:no-drag}
#tbworkspace header{display:flex;align-items:center;gap:5px;padding:7px 11px;font:13px system-ui;border-bottom:1px solid #8883}
#tbworkspace button,#tbmenu{font:inherit;color:inherit;background:transparent;cursor:pointer;padding:5px 8px;border-radius:7px;border:0}
#tbworkspace button:hover,#tbmenu:hover,#tbmenu[aria-pressed=true]{background:#6688ff26;color:#7394ff}
#tbworkspace iframe{width:100%;flex:1;min-height:0;border:none;background:white}
#tbmenu{display:flex;align-items:center;gap:8px;width:100%;margin:0;padding:5px 10px;text-align:left;min-height:32px;flex-shrink:0;box-sizing:border-box;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary,inherit);font:inherit;cursor:pointer}
#tbmenu.fallback{position:fixed;bottom:12px;left:72px;background:#3859c5;color:white;width:auto;z-index:9998}
#tbdrag{position:absolute;right:-4px;top:0;bottom:0;width:8px;cursor:col-resize;touch-action:none}
#tbdrag:hover{background:#547dff66}
`)
document.head.append(style)
const menu=el('button','▤　测试工作台'),panel=el('div'),bar=el('header'),frame=el('iframe'),drag=el('div'),title=el('strong','DSH')
menu.id='tbmenu';panel.id='tbworkspace';drag.id='tbdrag';frame.title='海纳智算测试工作台';title.style.marginRight='auto'
bar.append(title);panel.append(bar,frame,drag)
let center,open=localStorage.tbOpen!=='0',wide=false,ratio=Number(localStorage.tbRatio)||.72
function button(label,fn){let b=el('button',label);b.onclick=fn;bar.append(b);return b}
const toggle=button('收起对话',()=>{wide=!wide;layout()})
button('关闭工作台',()=>show(false))
function layout(){
if(!center)return
let w=center.clientWidth,full=wide||w<700
center.classList.toggle('tb-center',open);center.classList.toggle('tb-wide',open&&full)
center.style.setProperty('--tb-width',(full?w:Math.min(w-310,Math.max(378,Math.round(w*ratio))))+'px')
drag.hidden=full;toggle.hidden=w<700;toggle.textContent=wide?'恢复对话':'收起对话'
panel.hidden=!open;menu.setAttribute('aria-pressed',String(open))
if(open&&!frame.src)frame.src='http://127.0.0.1:38474/#__WORKBENCH_KEY__'
}
function show(v){open=v;localStorage.tbOpen=v?'1':'0';layout()}
menu.onclick=()=>show(!open)
drag.onpointerdown=e=>{drag.setPointerCapture(e.pointerId);frame.style.pointerEvents='none'}
drag.onpointermove=e=>{if(drag.hasPointerCapture(e.pointerId)){ratio=Math.max(.25,Math.min(.82,(e.clientX-center.getBoundingClientRect().left)/center.clientWidth));layout()}}
drag.onlostpointercapture=()=>{frame.style.pointerEvents='';localStorage.tbRatio=String(ratio)}
const resize=new ResizeObserver(layout)
function mount(){
const bottom=document.querySelector('[data-shell-bottom]')
let root=bottom?.parentElement
let c=root?.querySelector(':scope > [class*="_centerCol"]')
if(!c){c=document.querySelector('[class*="_centerCol"]');root=c?.parentElement||null}
const side=root?.querySelector(':scope > [class*="_sidebarCol"]')||document.querySelector('[class*="_sidebarCol"]')
if(!c)return
if(c!==center||!panel.isConnected){resize.disconnect();center=c;c.append(panel);resize.observe(c);layout()}
let anchor=[...(side?.querySelectorAll('button,a,[role=button]')||[])].find(x=>x.textContent.trim()==='自动化任务'||x.getAttribute('aria-label')==='自动化任务')
if(anchor){
 menu.classList.remove('fallback')
 const row=anchor.closest('[class*="_panelEntry"]')||anchor
 if(menu.parentElement!==row.parentElement||menu.previousElementSibling!==row)row.after(menu)
}
else if(!menu.isConnected){menu.classList.add('fallback');document.body.append(menu)}
}
const timer=setInterval(mount,800);mount()
// website-guest-start
// Mounted by the DSH workbench plugin in the authenticated desktop renderer.
function installWebsite(panel,frame){
  const origin='http://127.0.0.1:38474'
  const home='https://tec.vlanddigital.com/model-hub-admin/'
  const api=window.dshDesktop?.browser
  const office=home+'operation/office'
  // Read resource timings for these two queries only. No request bodies, headers
  // or document content are accessed. No API calls are made by the monitor.
  function readOfficeResults(){
    const host='https://tec.vlanddigital.com'
    if(location.origin!==host||location.pathname!=='/model-hub-admin/operation/office')return null
    const latest={}
    for(const item of performance.getEntriesByType('resource')){
      if(!['xmlhttprequest','fetch'].includes(item.initiatorType))continue
      const url=new URL(item.name)
      if(url.origin!==host)continue
      const match=/^\/model-hub-api\/admin-api\/ops\/government\/(statistics|page|list)\/?$/.exec(url.pathname)
      if(!match)continue
      const key=match[1]==='statistics'?'stats':'list'
      if(!latest[key] || latest[key].start<=item.startTime)
        latest[key]={start:item.startTime,code:item.responseStatus,ms:Math.round(item.duration)}
    }
    const result={}
    for(const name of ['stats','list']){
      const item=latest[name]
      if(item&&item.code)result[name]=[item.code,item.ms]
    }
    return result
  }
  // Record only document path templates, HTTP status and timestamp for a user-opened step.
  // No request or response bodies, query strings, headers or authentication data.
  function readChain(){
    if(location.origin!=='https://tec.vlanddigital.com'||!location.pathname.startsWith('/model-hub-admin/'))return []
    const paths=["/ops/government/statistics","/ops/government/page","/ops/government/add","/ops/account/page","/ops/account/add","/captchaImage","/common/upload","/potral/home/company/verify-code","/potral/home/company","/ops/companyEntryApply/page","/ops/companyEntryApply/audit","/ops/company/page","/ops/government/list","/ops/company/{id}","/ops/company/edit","/login/public-key","/government/company/page","/government/model-usage-statistics/company-usage-detail/page","/enterprise/usage-analysis/statistics"]
    // The portal and the reference may use different spellings. These paths
    // remain separate from exact hits. Never rewrite a path or replay a POST.
    const portalAlternates=['/portal/home/company/verify-code','/portal/home/company','/system/sms/verify-code']
    const hits=[]
    for(const r of performance.getEntriesByType('resource')){
      if(!['fetch','xmlhttprequest'].includes(r.initiatorType))continue
      const u=new URL(r.name)
      const prefix='/model-hub-api/admin-api'
      if(u.origin!==location.origin||!u.pathname.startsWith(prefix+'/'))continue
      let path=u.pathname.slice(prefix.length).replace(/\/$/,'').replace(/^\/ops\/company\/\d+$/,'/ops/company/{id}')
      if((paths.includes(path)||portalAlternates.includes(path))&&r.responseStatus)hits.push([path,r.responseStatus,Math.floor(performance.timeOrigin+r.startTime)])
    }
    return hits.slice(-80)
  }
  const traceCode='('+readChain.toString()+')()'
  const probe='('+readOfficeResults.toString()+')()'
  function observeOffice(g){
    const view=g.view
    if(typeof view.executeJavaScript!=='function'||typeof view.getURL!=='function')return
    let running=false
    async function tick(){
      if(current!==g||running||!request||panel.hidden||g.state!=='ready')return
      running=true
      try{
        const url=view.getURL().split(/[?#]/)[0]
        const data=url===office?await view.executeJavaScript(probe):null
        if(request?.track&&url.startsWith(home)){
          const id=request.id, hits=await view.executeJavaScript(traceCode)
          if(current===g&&request?.id===id&&Array.isArray(hits)){
            const safe=hits.filter(t=>Array.isArray(t)&&t.length===3&&/^[\/\w{}-]{1,110}$/.test(t[0])&&Number.isInteger(t[1])&&Number.isFinite(t[2])&&t[2]>=request.since)
            if(safe.length)frame.contentWindow?.postMessage({type:'tb:chain-hit',id,hits:safe},origin)
          }
        }
        if(current!==g||g.state!=='ready'||view.getURL().split(/[?#]/)[0]!==url)return
        const summary={}
        for(const name of ['stats','list']){
          const pair=data?.[name]
          if(Array.isArray(pair)&&Number.isInteger(pair[0])&&pair[0]>=100&&pair[0]<600&&Number.isFinite(pair[1]))
            summary[name]=[pair[0],Math.min(999999,Math.max(0,Math.round(pair[1])))]
        }
        if(JSON.stringify(g.summary)!==JSON.stringify(summary)){
          g.summary=summary
          status(g.state)
        }
      }catch{
        // A navigation may have destroyed the JavaScript context.
      }finally{running=false}
    }
    g.watch=setInterval(tick,1400)
    g.tick=tick
    view.addEventListener('did-navigate-in-page',()=>{
      if(current!==g)return
      g.summary={}
      status(g.state)
      tick()
    })
  }
  const views=new Map()
  const roleKeys=['ops','portal','gov','biz']
  const routes=['operation/office','platform/account','operation/enterprise']
  let current=null, request=null, disposed=false
  function status(state){
    if(request)frame.contentWindow?.postMessage({type:'tb:website-state',id:request.id,state,office:state==='ready'?current?.summary:undefined},origin)
  }
  function release(lease){
    if(lease)Promise.resolve(api.release(lease)).catch(()=>{})
  }
  function close(){
    const g=current
    current=null
    if(!g)return
    views.delete(g.role)
    clearTimeout(g.timer)
    clearInterval(g.watch)
    g.removeOpen?.()
    g.view?.remove()
    release(g.lease)
  }
  function fail(g){
    if(current!==g)return
    close()
    status('error')
  }
  function place(){
    const view=current?.view
    if(!view)return
    if(!request){view.style.display='none';return}
    const {left,top,width,height}=request
    Object.assign(view.style,{
      display:'flex',position:'absolute',background:'white',zIndex:'1',border:'0',
      top:(frame.offsetTop+top)+'px',left:(frame.offsetLeft+left)+'px',
      width:Math.max(0,Math.min(frame.clientWidth-left,width))+'px',
      height:Math.max(0,Math.min(frame.clientHeight-top,height))+'px'
    })
  }
  function busy(g){
    g.summary={}
    g.state='loading'
    status(g.state)
    clearTimeout(g.timer)
    g.timer=setTimeout(()=>{
      if(current!==g)return
      if(!g.attached){fail(g);return}
      g.state='slow'
      status(g.state)
    },18000)
  }
  async function create(){
    const g=current={role:request.role}
    views.set(g.role,g)
    busy(g)
    try{
      const {lease,partition}=await api.acquire('dsh-testbench:website:'+home+(g.role==='ops'?'':'#'+g.role))
      if(current!==g){views.delete(g.role);release(lease);return}
      if(!partition||[...views.values()].some(v=>v!==g&&v.partition===partition)){release(lease);fail(g);return}
      g.partition=partition
      g.lease=lease
      const view=g.view=document.createElement('webview')
      view.setAttribute('partition',partition)
      view.setAttribute('src','about:blank#'+lease)
      const open=url=>{
        if(current!==g)return
        Promise.resolve(view.loadURL(url)).catch(err=>{if(err?.code!=='ERR_ABORTED')fail(g)})
      }
      g.open=open
      g.removeOpen=api.onOpenRequested?.(lease,url=>{
        if(typeof url==='string'&&url.startsWith(home))open(url)
      })
      view.addEventListener('dom-ready',()=>{
        if(current!==g)return
        if(!g.attached){
          g.attached=true
          open(home+(request?.route||''))
          return
        }
        clearTimeout(g.timer)
        g.summary={}
        g.state='ready'
        if(!g.watch)observeOffice(g)
        g.tick?.()
        status(g.state)
      })
      view.addEventListener('did-fail-load',e=>{
        if(e.isMainFrame && e.errorCode!==-3)fail(g)
      })
      view.addEventListener('render-process-gone',()=>fail(g))
      place()
      panel.append(view)
    }catch{fail(g)}
  }
  function receive(e){
    if(disposed||e.origin!==origin||e.source!==frame.contentWindow)return
    const msg=e.data
    if(msg?.type!=='tb:website'||typeof msg.id!=='string'||msg.id.length>64)return
    if(msg.op==='hide'){
      if(request?.id===msg.id){request=null;place()}
      return
    }
    if(msg.op==='recover-office'){
      const g=current
      if(request?.id!==msg.id||g?.state!=='ready'||!Object.values(g.summary||{}).some(pair=>pair[0]===502))return
      try{
        if(g.view.getURL().split(/[?#]/)[0]!==office)return
        busy(g)
        g.view.reloadIgnoringCache()
      }catch{fail(g)}
      return
    }
    if(msg.op==='reload'){
      if(request?.id!==msg.id)return
      if(!current?.attached){close();create();return}
      const g=current
      busy(g)
      try{g.view.reload()}catch{fail(g)}
      return
    }
    if(msg.op!=='show'||![msg.top,msg.left,msg.width,msg.height].every(x=>Number.isFinite(x)&&x>=0))return
    const starting=request?.id!==msg.id
    const role=roleKeys.includes(msg.role)?msg.role:'ops'
    if(current&&current.role!==role){
      if(!current.attached||current.state!=='ready')close()
      else {current.view.style.display='none';current=null}
    }
    current=views.get(role)||null
    request={...msg,role,route:(role==='gov'?msg.route==='government/enterprise-information':role==='ops'&&routes.includes(msg.route))?msg.route:'',track:msg.track===true,
      since:starting?Date.now()-10:request.since}
    if(!api?.acquire){status('frame');return}
    if(current){
      place()
      if(starting&&request.track&&request.route&&current.attached&&current.state==='ready'){
        const desired=home+request.route
        if(current.view.getURL?.().split(/[?#]/)[0]!==desired){busy(current);current.open(desired)}
      }
      status(current.state)
      current.tick?.()
    }
    else create()
  }
  const reset=()=>{request=null;for(const v of [...views.values()]){current=v;close()}}
  window.addEventListener('message',receive)
  frame.addEventListener('load',reset)
  return ()=>{
    disposed=true
    window.removeEventListener('message',receive)
    frame.removeEventListener('load',reset)
    reset()
  }
}
const disposeWebsite=installWebsite(panel,frame)
// website-guest-end
// script-draft-start
// Workbench to DSH. Fill an empty composer only. Never send or replace existing content.
function scriptDraft(e){
 if(e.source!==frame.contentWindow||e.origin!=='http://127.0.0.1:38474'||e.data?.type!=='tb:script-draft')return
 const text=e.data.prompt
 if(typeof text!=='string'||!['使用','重新读取'].some(verb=>text.startsWith('请在 dsh-testbench '+verb+' .dsh/skills/case-script/SKILL.md'))||text.length>650||/[\r\n]/.test(text))return
 wide=false;layout()
 requestAnimationFrame(()=>{
   const targets=Array.from(center.querySelectorAll('textarea,[contenteditable="true"]')).filter(el=>!panel.contains(el)&&el.getClientRects().length&&!el.disabled&&!el.readOnly&&!el.closest('[role="dialog"]'))
   if(targets.length!==1)return
   const el=targets[0]
   if((el.value??el.innerText).trim()||el.querySelector('img,[contenteditable=false]'))return
   el.focus()
   if(el.tagName==='TEXTAREA'){
     Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,text)
     el.dispatchEvent(new Event('input',{bubbles:true}))
   }else document.execCommand('insertText',false,text)
 })
}
// script-draft-end
const receive=e=>{scriptDraft(e);if(e.source===frame.contentWindow&&e.origin==='http://127.0.0.1:38474'&&e.data==='tb:close')show(false)}
window.addEventListener('message',receive)
ctx.on('dispose',window.__tbCleanup=()=>{disposeWebsite();window.removeEventListener('message',receive);clearInterval(timer);resize.disconnect();center?.classList.remove('tb-center','tb-wide');center?.style.removeProperty('--tb-width');[style,panel,menu].forEach(x=>x.remove())})
}})})
