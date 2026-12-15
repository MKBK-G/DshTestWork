import {useEffect,useState} from 'react'
import {fixtureRpc} from './playwright'
import {Eye,useReveal} from './Eye'
const vendors=[
 ['tencent','腾讯云 TokenHub','接入地域：广州（ap-guangzhou）','腾讯云'],
 ['aliyun','阿里云百炼','接入地域：北京（cn-beijing）','阿里云'],
 ['volcano','火山引擎方舟','接入地域：北京（cn-beijing）','火山引擎'],
 ['douxiang','斗象科技','选填，不填走公共 Key','斗象科技']
]
const fields={name:'Key名称',id:'ApiKeyId',secret:'API Key'}
type Patch=Record<string,Record<string,string>>
type List={rev:string,items:{vendor:string,name:string}[]}
export function KeyPage({onDirty,busy,lock}:{onDirty:(v:boolean)=>void,busy:boolean,lock:(v:boolean)=>void}){
 const [saved,set]=useState<List>()
 const [changes,edit]=useState<Patch>({})
 const [message,notify]=useState('')
 const [status,mark]=useState<Record<string,string>>({})
 const eye=useReveal('keys')
 useEffect(()=>{let alive=true
 fixtureRpc('keyList').then(r=>{if(alive)set(r)}).catch(()=>{if(alive)notify('读取失败，请检查本机执行服务')})
 return ()=>{alive=false}},[])
 const dirty=Object.keys(changes).length>0
 function reset(){edit({});onDirty(false);eye.hide();mark({});notify('')}
 async function submit(vendor?:string){
   if(!saved||busy)return
   if(vendor&&!window.confirm('将仅把'+vendors.find(v=>v[0]===vendor)?.[1]+' 的名称、ID 和密钥发送到海纳智算测试站进行连通测试，可能调用厂商服务。确认继续？'))return
   eye.hide();notify('');lock(true)
   try{
     if(vendor){
       const r=await fixtureRpc('keyTest',{confirmed:true,rev:saved.rev,vendor,changes:{[vendor]:changes[vendor]}})
       mark({...status,[vendor]:r.status==='PASSED'?'已连通':r.status==='INVALID'?'不可用':'异常'})
     }else{
       const r=await fixtureRpc('keySave',{rev:saved.rev,changes})
       set(r);reset();notify('已加密保存到本机')
     }
   }catch(e:any){notify(e.message);if(vendor)mark({...status,[vendor]:'未完成'})}
   finally{lock(false)}
 }
 return <>
 <div className="dedicated-keys">
 <div className="key-tip">腾讯云、阿里云、火山引擎需全部配置，斗象科技选填。一把 Key 只能配给一家企业。点击小眼睛查看，30 秒后或切出窗口自动隐藏。</div>
 {!saved&&!message&&'正在读取配置…'}
 {saved&&vendors.map(([vendor,name,region,short])=>{
 const optional=vendor==='douxiang',old=saved.items.find(i=>i.vendor===vendor),patch=changes[vendor]||{}
 const ready=['name','id','secret'].every(k=>(patch[k]??old?.name)?.trim())
 return <article key={vendor}>
 <div className="key-head"><h3>{name}</h3><small>{region}</small>
 <span data-ok={status[vendor]==='已连通'}>{status[vendor]||'未测试'}</span>
 <button type="button" title={optional?'当前接口未支持斗象科技':'仅测试当前厂商'} disabled={optional||busy||!ready} onClick={()=>submit(vendor)}>测试连通</button></div>
 {(Object.keys(fields) as (keyof typeof fields)[]).filter(f=>!optional||f!=='id').map(field=>{
 const key=vendor+field,open=eye.key===key,title=fields[field],secret=field!=='name'
 const masked=secret&&old&&patch[field]===undefined&&!open
 const value=patch[field]??(secret?(open?eye.value:''):old?.name||'')
 const label=short+(field==='id'?'Key ID':secret?'密钥':'Key名称')
 return <div className="dedicated-row" key={key}>
 <label htmlFor={key}>{!optional&&<em>*</em>}{title}</label>
 <div><div className="dsh-secret">
 <input id={key} aria-label={label} disabled={busy} maxLength={field==='name'?120:2048}
 autoComplete="off" spellCheck={false} type={secret&&!open?'password':'text'}
 placeholder={masked?'••••••••••••••••':'请输入 '+title} value={value} data-masked={!!masked}
 onChange={e=>{edit({...changes,[vendor]:{...patch,[field]:e.target.value}});onDirty(true);mark({...status,[vendor]:'未测试'});notify('')}}/>
 {secret&&<Eye label={label} open={open} click={()=>{notify('');eye.toggle(key,old&&patch[field]===undefined?async()=>(await fixtureRpc('keyShow',{vendor,field})).value:undefined).catch(()=>notify('读取字段失败，请重试'))}}/>}
 </div><small>{field==='name'?'与云厂商控制台保持一致':field==='id'?'以'+name+'控制台显示的 Key ID 为准':optional?'未配置时使用公共 Key，暂不支持连通测试':'输入新值可替换已保存的密钥，留空未修改时保留原值'}</small></div>
 </div>})}
 </article>})}
 </div>
 <footer className="key-footer">{message&&<div role="status">{message}</div>}
 <button disabled={!dirty||busy} onClick={reset}>取消</button>
 <button className="fx-primary" disabled={!dirty||busy} onClick={()=>submit()}>确认保存</button></footer>
 </>
}