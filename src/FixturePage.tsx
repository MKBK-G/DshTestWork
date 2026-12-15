import {useEffect,useState} from 'react'
import {fixtureRpc} from './playwright'
import {parseMockData} from './SettingsPage'
import raw from './fixture-fields.json'
import './fixtures.css'

type Field={key:string,token:string,label:string,kind:string,generate?:string,required:boolean,max?:number,options?:string[],hint?:string,when?:string}
type Values=Record<string,string|string[]>
type FileMeta={name?:string,size?:number,mime?:string,base64?:string,rev:number}
type Fields={values:Values,rev:number,defaults:Values}
const groups:Record<string,{title:string,source:string,fields:Field[]}>={...raw,license:{title:'默认营业执照',source:'',fields:[{key:'file',token:'DEFAULT_LICENSE',label:'营业执照',kind:'file',required:true}]}}
const categories=Object.keys(groups)
import {KeyPage} from './Keys'
const tabs=[...categories,'keys']
const title=(k:string)=>k==='keys'?'专属 Key':groups[k]?.title||(k==='api'?'接口响应':'默认营业执照')
const ref=(f:Field)=>'{{'+f.token+'}}'
const names=new Map<string,{k:string,f:Field}>()
for(const [k,g] of Object.entries(groups))for(const f of g.fields){
  names.set(f.token,{k,f})
  names.set('mock.'+k+'.'+f.key,{k,f})
}
for(const old of ['mock.company.license','mock.apply.license'])names.set(old,names.get('DEFAULT_LICENSE')!)
const pattern=/\{\{\s*(mock\.[\w.]+|(?:GOVER|COMPANY|EMPLOYEE|APPLY|DEFAULT)_[A-Z0-9_]+)\s*\}\}/g
const tokenOf=(key:string)=>names.get(key)?.f.token||key
const discard=()=>window.confirm('还有未保存的内容，放弃本次修改吗？')
const size=(n=0)=>n>1048576?(n/1048576).toFixed(2)+' MB':Math.ceil(n/1024)+' KB'
const dataUrl=(m:FileMeta)=>'data:'+m.mime+';base64,'+m.base64

export default function FixturePage({mockJson,onMock}:{mockJson:string,onMock:(v:string)=>void}){
  const [tab,T]=useState('company'),[dirty,D]=useState(false),[busy,B]=useState(false)
  useEffect(()=>{
    const rail=document.querySelector('.workspace .rail')
    const guard=(event:Event)=>{
      if(!(event.target instanceof Element)||!event.target.closest('button:not(.rail-current)'))return
      if(busy||(dirty&&!discard())){event.stopPropagation();event.preventDefault()}
    }
    rail?.addEventListener('click',guard,true)
    return ()=>rail?.removeEventListener('click',guard,true)
  },[dirty,busy])
  const switchTab=(key:string)=>{
    if(tab===key||busy||(dirty&&!discard()))return
    D(false);T(key)
  }
  return <section className="fx" aria-label="Mock 数据管理">
    <header><h2>Mock 数据</h2><span>仅保存在本机</span><button aria-pressed={tab==='api'} disabled={busy} onClick={()=>switchTab(tab==='api'?'company':'api')}>接口响应</button></header>
    <nav aria-label="数据类型">{tabs.map(k=><button key={k} aria-pressed={tab===k} disabled={busy} onClick={()=>switchTab(k)}>{title(k)}</button>)}</nav>
    {tab==='keys'?<KeyPage onDirty={D} busy={busy} lock={B}/>:tab==='api'?<Responses value={mockJson} save={onMock} dirty={D}/>:
    tab==='license'?<License dirty={D} busy={busy} lock={B}/>:
    <Form key={tab} kind={tab} dirty={dirty} onDirty={D} busy={busy} lock={B}/>}
  </section>
}
type Control={busy:boolean,lock:(b:boolean)=>void}
function Form({kind,dirty,onDirty,busy,lock}:Control&{kind:string,dirty:boolean,onDirty:(b:boolean)=>void}){
  const g=groups[kind], [fieldsState,P]=useState<Fields>(),[values,R]=useState<Values>({})
  const [message,M]=useState(''),[error,E]=useState('')
  const editable=g.fields.some(f=>!f.generate)
  const fields=g.fields.filter(f=>!f.when||values.industry===f.when)
  useEffect(()=>{
    let current=true
    fixtureRpc('read',{kind}).then(p=>{if(current){P(p);R(p.values)}}).catch(e=>{if(current)E(e.message)})
    return ()=>{current=false}
  },[kind])
  async function sample(){
    lock(true)
    try{
      const preview=await fixtureRpc('preview',{kind})
      const random=Object.fromEntries(g.fields.filter(f=>f.generate).map(f=>[f.key,preview[f.key]]))
      R(old=>({...old,...random}));M('');E('')
    }catch(e){E((e as Error).message)}finally{lock(false)}
  }
  async function save(){
    if(!fieldsState||busy||!dirty)return
    lock(true);E('');M('')
    try{
      const fixed=Object.fromEntries(fields.filter(f=>!f.generate).map(f=>[f.key,values[f.key]]))
      const p=await fixtureRpc('save',{kind,rev:fieldsState.rev,values:fixed})
      P(p);R(p.values);onDirty(false);M('固定值已保存')
    }catch(e){E((e as Error).message)}finally{lock(false)}
  }
  if(!fieldsState)return <p className="fx-wait" role="status">{error||'正在读取本机资料…'}</p>
  return <div className="fx-main">
    <form onSubmit={e=>{e.preventDefault();save()}} noValidate>
      <div className="fx-scroll">
        <div className="fx-title"><h3>{g.source}</h3>
          <button type="button" disabled={busy} onClick={sample}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 4v6h-6M4 20v-6h6M4.6 9a8 8 0 0 1 14.9-.7L20 10M4 14l.6 1.7A8 8 0 0 0 19.5 15"/></svg>换一组预览</button>
        </div>
        <p>点击字段名复制到用例。执行时自动取值，同一字段在本轮保持一致，用例指定的手机号和邮箱优先。</p>
        <fieldset disabled={busy}>
          {fields.map(f=>{
            const value=values[f.key]??''
            const update=(v:string|string[])=>{
              R({...values,[f.key]:v})
              M('');E('');onDirty(true)
            }
            return <div key={f.key} className={['memo','multi'].includes(f.kind)?'fx-wide':''}>
              <div className="fx-label">
                <label htmlFor={'fx-'+f.key}>{f.label}{(f.required||f.when)&&<i> *</i>}</label>
                {f.generate&&<small>随机</small>}
              </div>
              <button type="button" className="fx-ref" title={'复制 '+ref(f)} aria-label={'复制'+f.label+'引用'} onClick={async()=>{
                try{await navigator.clipboard.writeText(ref(f));M('已复制 '+ref(f))}catch{M(ref(f))}
              }}><code>{ref(f)}</code><svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" strokeWidth="1.6" fill="none"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V3H3v12h2"/></svg></button>
              {f.generate?<input id={'fx-'+f.key} readOnly title="本次预览值，执行时重新生成" value={value}/>:
              f.kind==='multi'?<div className="fx-multi">{f.options?.map(item=><label key={item}><input type="checkbox" checked={value.includes(item)} onChange={e=>update(e.target.checked?[...value,item]:[...value].filter(v=>v!==item))}/>{item}</label>)}</div>:
              f.kind==='choice'?<select id={'fx-'+f.key} value={value} onChange={e=>update(e.target.value)}>{f.options?.map(v=><option key={v}>{v}</option>)}</select>:
              f.kind==='memo'?<textarea id={'fx-'+f.key} value={value} rows={3} maxLength={f.max} onChange={e=>update(e.target.value)}/>:
              <><input id={'fx-'+f.key} autoComplete="off" value={value} placeholder={f.hint||'请输入'+f.label} maxLength={f.max||120} list={f.kind==='list'?'fx-options':undefined} onChange={e=>update(e.target.value)}/>
                {f.kind==='list'&&<datalist id="fx-options">{f.options?.map(v=><option key={v}>{v}</option>)}</datalist>}</>}
            </div>
          })}
        </fieldset>
        {kind==='apply'&&<p>原型要求企业名称含中文。如果测试站也有此限制，可在用例中给名称引用加中文前缀。</p>}
      </div>
      <footer>
        <span role="status" className={error?'fx-error':''}>{error||message||(editable?'固定项可编辑，留空后恢复默认值。':'执行时自动生成，无需保存。')}</span>
        {editable&&<button type="button" disabled={busy} onClick={()=>{R({...fieldsState.defaults});M('');E('');onDirty(true)}}>恢复默认</button>}
        {editable&&<button className="fx-primary" disabled={busy||!dirty}>保存资料</button>}
      </footer>
    </form>
  </div>
}


function License({dirty,lock,busy}:Control&{dirty:(v:boolean)=>void}){
  const [saved,S]=useState<FileMeta>(),[file,F]=useState<FileMeta>(),[info,I]=useState('')
  useEffect(()=>{fixtureRpc('license',{include:true}).then(S).catch(e=>I(e.message))},[])
  const current=file||saved
  async function choose(f?:File){
    if(!f)return
    I('');F(undefined);dirty(false)
    if(!f.size||f.size>10485760||!/\.(jpe?g|png|pdf)$/i.test(f.name))return I('请选择 10 MB 以内的 JPG、PNG 或 PDF 文件')
    const reader=new FileReader()
    lock(true)
    reader.onload=()=>{
      F({name:f.name,size:f.size,mime:/\.pdf$/i.test(f.name)?'application/pdf':/\.png$/i.test(f.name)?'image/png':'image/jpeg',base64:String(reader.result).split(',')[1],rev:saved!.rev})
      dirty(true);I('待保存')
    }
    reader.onerror=()=>I('文件读取失败')
    reader.onloadend=()=>lock(false)
    reader.readAsDataURL(f)
  }
  async function commit(remove:boolean){
    if(!saved||busy||(!remove&&!file))return
    if(remove&&!confirm('移除企业和自主入驻共用的默认营业执照？'))return
    lock(true)
    try{
      const m=await fixtureRpc(remove?'removeLicense':'upload',remove?{rev:saved.rev}:file!)
      S({...m,base64:remove?undefined:file?.base64});F(undefined);dirty(false);I(remove?'已移除':'已保存默认营业执照')
    }catch(e){I((e as Error).message)}finally{lock(false)}
  }
  return <div className="fx-scroll fx-extra">
    <h3>默认营业执照</h3>
    <button type="button" className="fx-ref" title="复制执照引用" onClick={async()=>{try{await navigator.clipboard.writeText('{{DEFAULT_LICENSE}}');I('已复制 {{DEFAULT_LICENSE}}')}catch{I('{{DEFAULT_LICENSE}}')}}}><code>{'{{DEFAULT_LICENSE}}'}</code> 复制</button>
    <p>企业和自主入驻共用一份文件。仅在用例引用营业执照时提供给该步骤，保存不会提交到业务平台。</p>
    <div className="fx-file">
      {current?.base64&&current.mime!=='application/pdf'&&<img src={dataUrl(current)} alt="营业执照预览"/>}
      <strong>{current?.name?current.name+' · '+size(current.size):'暂未设置营业执照'}</strong>
      <p>支持 JPG、PNG、PDF，单个文件最大 10 MB</p>
      <label className="fx-choose">{current?.name?'重新选择':'选择文件'}<input type="file" aria-label="选择营业执照" disabled={!saved||busy} accept=".jpg,.jpeg,.png,.pdf" onChange={e=>{choose(e.target.files?.[0]);e.target.value=''}}/></label>
    </div>
    <footer>{saved?.name&&<button disabled={busy} className="fx-remove" onClick={()=>commit(true)}>移除</button>}<span role="status">{info}</span><button className="fx-primary" disabled={!file||busy} onClick={()=>commit(false)}>保存执照</button></footer>
  </div>
}

function Responses({value,save,dirty}:{value:string,save:(s:string)=>void,dirty:(v:boolean)=>void}){
  const [text,T]=useState(value),[info,I]=useState('')
  function apply(commit:boolean){
    try{
      const result=JSON.stringify(parseMockData(text),null,2)
      T(result)
      if(commit){save(result);dirty(false);I('已提交保存')}else{dirty(result!==value);I('已格式化')}
    }catch(e){I(e instanceof SyntaxError?'JSON 格式有误，请检查引号、括号和逗号':(e as Error).message)}
  }
  return <div className="fx-scroll fx-extra">
    <h3>接口 Mock 响应</h3><p>以请求方法和路径为键，例如 GET /portal/home/company/progress。仅用于模拟响应，不计入真实业务通过率。</p>
    <textarea className="fx-json" aria-label="Mock 数据 JSON" spellCheck={false} value={text} onChange={e=>{T(e.target.value);dirty(e.target.value!==value);I('')}}/>
    <footer><span role="status">{info}</span><button onClick={()=>apply(false)}>格式化</button><button className="fx-primary" onClick={()=>apply(true)}>保存响应</button></footer>
  </div>
}

type Destination='precondition'|'steps'|'expected'
export function FixturePicker({onInsert}:{onInsert:(key:Destination,token:string)=>void}){
  const [k,K]=useState('company'),[field,F]=useState('name'),[target,T]=useState<Destination>('precondition')
  const f=groups[k].fields.find(v=>v.key===field)!
  return <details className="case-editor-section fx-picker">
    <summary>引用 Mock 数据</summary>
    <div>
      <select aria-label="资料类别" value={k} onChange={e=>{K(e.target.value);F(groups[e.target.value].fields[0].key)}}>{categories.map(c=><option key={c} value={c}>{title(c)}</option>)}</select>
      <select aria-label="资料字段" value={field} onChange={e=>F(e.target.value)}>{groups[k].fields.map(v=><option key={v.key} value={v.key}>{v.label}</option>)}</select>
      <select aria-label="插入位置" value={target} onChange={e=>T(e.target.value as Destination)}><option value="precondition">前置条件</option><option value="steps">操作步骤</option><option value="expected">预期结果</option></select>
      <button type="button" onClick={()=>onInsert(target,ref(f))}>插入引用</button>
    </div>
    <p>{ref(f)}　用例只保存字段名，执行时按需取值。</p>
  </details>
}

type Entry={id:string,precondition:string,steps:string,expected:string}
export function useFixtureData(entry:Entry,runId?:string){
  const refs=[...new Set(Array.from([entry.precondition,entry.steps,entry.expected].join(' ').matchAll(pattern),m=>tokenOf(m[1])))]
  const [data,V]=useState<Record<string,string|string[]|FileMeta>>({}),[msg,M]=useState(''),[busy,B]=useState(false)
  const refKey=refs.join('|')
  const [hidden,H]=useState(false)
  const [retry,again]=useState(0)
  useEffect(()=>{
    V({});M('');H(false)
    if(!runId||!refKey)return
    let current=true
    B(true)
    fixtureRpc('resolve',{refs:refKey.split('|'),caseId:entry.id,runId}).then(({data,missing})=>{
      if(!current)return
      V(data);M(missing.length?'请在 Mock 数据中补充 '+missing.join('、'):'')
    }).catch(e=>{if(current)M(e.message)}).finally(()=>{if(current)B(false)})
    return ()=>{current=false}
  },[runId,entry.id,refKey,retry])
  async function download(r:string){
    try{
      const result=await fixtureRpc('resolve',{refs:[r],withFile:true})
      const m=result.data[r]
      if(!m||m.rev!==(data[r] as FileMeta)?.rev)throw Error('营业执照已变化，请重新取数')
      const a=document.createElement('a');a.href=dataUrl(m);a.download=m.name;a.click()
    }catch(e){M((e as Error).message)}
  }
  const display=(text:string)=>hidden?text:text.replace(pattern,(literal,key)=>{
    const value=data[tokenOf(key)]
    if(Array.isArray(value))return value.join('、')
    return typeof value==='string'?value:value?.name||literal
  })
  const panel=!refs.length?null:<div className="fx-use">
    <button type="button" aria-expanded={!hidden} onClick={()=>H(!hidden)}>{hidden?'展开':'收起'}本次数据（{refs.length}）</button>
    {busy&&<span>正在取数…</span>}
    {msg&&<button type="button" disabled={busy} onClick={()=>again(n=>n+1)}>重新读取</button>}
    {!hidden&&Object.entries(data).map(([r,v])=>
      <div key={r}><code>{'{{'+r+'}}'}</code>{typeof v==='string'||Array.isArray(v)?
        <b>{Array.isArray(v)?v.join('、'):v}</b>:<button type="button" onClick={()=>download(r)}>下载 {v.name}</button>}</div>)}
    {msg&&<p role="status">{msg}</p>}
  </div>
  return {panel,display}
}
