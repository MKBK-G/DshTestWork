// Local form fixtures. Never merge with the case snapshot or the API response mocks.
const {DatabaseSync}=require('node:sqlite')
const {randomUUID}=require('node:crypto')
const path=require('node:path')
const types=require('../src/fixture-fields.json')
const {materialize,contacts}=require('./fixture-defaults.cjs')
const {canonical,nameOf,isFile,addressParts}=require('./fixture-refs.cjs')
const memory=process.env.STUDIO_TEST===':memory:'
let db
function database(){
  if(db)return db
  db=new DatabaseSync(memory?':memory:':path.join(__dirname,'data','fixtures.db'))
  db.exec('PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS field_defaults(kind TEXT PRIMARY KEY, rev INTEGER NOT NULL, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS license(id INTEGER PRIMARY KEY, rev INTEGER NOT NULL, name TEXT, mime TEXT, bytes BLOB)')
  return db
}
const fail=message=>{throw Error(message)}
const schema=k=>typeof k==='string'&&Object.hasOwn(types,k)?types[k]:fail('未知的资料类别')
function splitAddress(value){
  const parts=value.split(/[/／]/).map(s=>s.trim())
  if(parts.length!==3||parts.some(s=>!s))fail('注册地址请按「省 / 市 / 区县」填写')
  return parts
}
function clean(k,values){
  const fields=schema(k).fields,result={}
  if(!values||typeof values!=='object'||Array.isArray(values))fail('表单数据有误')
  for(const [key,value] of Object.entries(values)){
    const f=fields.find(x=>x.key===key&&x.kind!=='file')
    if(!f)fail('只允许保存原型表单字段')
    if(f.kind==='multi'){
      if(!Array.isArray(value)||value.some(v=>!f.options.includes(v)))fail('请选择有效的使用场景')
      if(value.length)result[key]=[...new Set(value)]
      continue
    }
    if(f.generate)fail('随机字段无需保存')
    if(typeof value!=='string')fail('请检查'+f.label)
    const v=value.trim()
    if(!v)continue
    if(f.min&&v.length<f.min)fail(f.label+'至少需要 '+f.min+' 个字')
    if(k==='apply'&&key==='phone'&&!/^1[3-9]\d{9}$/.test(v))fail('请填写 11 位中国大陆手机号')
    if(v.length>(f.max||120))fail(f.label+'超出长度限制')
    if(f.kind==='choice'&&!f.options.includes(v))fail('请选择有效的'+f.label)
    if(f.kind==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))fail('请检查邮箱格式')
    if(f.kind==='mobile'&&!/^1\d{10}$/.test(v))fail('请输入 11 位手机号')
    if(f.kind==='tel'&&!/^(1\d{10}|0\d{2,3}-?\d{7,8})$/.test(v))fail('请填写手机号或带区号的座机')
    if(f.kind==='credit'&&!/^[a-zA-Z0-9]{18}$/.test(v))fail('统一社会信用代码应为 18 位字母或数字')
    result[key]=f.kind==='address'?splitAddress(v).join(' / '):v
  }
  if(result.industry!=='其他')delete result.industryOther

  return result
}
function fixed(k){
  const fields=schema(k).fields,conn=database()
  const saved=conn.prepare('SELECT rev, body FROM field_defaults WHERE kind=?').get(k)
  // Project only fields that are still fixed. Formerly saved contacts must not
  // overwrite a generated preview, even when the user has not re-saved defaults.
  let stored
  if(saved)stored=JSON.parse(saved.body)
  else{
    const legacy=conn.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='packs'").get()
    const row=legacy&&conn.prepare('SELECT active,records FROM packs WHERE kind=?').get(k)
    stored=row&&JSON.parse(row.records).find(x=>x.id===row.active)?.values
  }
  const values={}
  for(const f of fields)if(!f.generate&&stored?.[f.key]!==undefined)values[f.key]=stored[f.key]
  if(!values.address&&fields.some(f=>f.kind==='address')&&addressParts.every(k=>stored?.[k]?.trim())){
    const old=addressParts.map(k=>stored[k].trim()).join(' / ')
    // Replace the old out-of-box region but keep custom locations.
    if(old!=='天津市 / 市辖区 / 河北区')values.address=old
  }
  return {rev:saved?.rev??0,values}
}
function preview(kind){
  const id=randomUUID()
  return Object.fromEntries(schema(kind).fields.map(f=>[f.key,materialize(f,kind,id)]))
}
function view(kind){
  const {values,rev}=fixed(kind),defaults=preview(kind)
  return {rev,defaults,values:{...defaults,...values}}
}
function license(include=false){
  const r=database().prepare('SELECT rev,name,mime,length(bytes) AS size'+(include?',bytes':'')+' FROM license WHERE id=1').get()
  if(!r?.size)return {rev:r?.rev||0}
  const {bytes,...meta}=r
  return include?{...meta,base64:Buffer.from(bytes).toString('base64')}:meta
}
function changeLicense(x){
  if(license().rev!==x.rev)fail('执照已有更新，请重新打开')
  let name=null,mime=null,bytes=null
  if(x.op==='upload'){
    const {base64}=x
    if(typeof base64!=='string'||!base64.length||base64.length>13981016)fail('请选择 10 MB 内的文件')
    bytes=Buffer.from(base64,'base64')
    const head=bytes.subarray(0,8).toString('hex')
    const ext=head==='89504e470d0a1a0a'?'png':head.startsWith('ffd8ff')?'jpg':head.startsWith('255044462d')?'pdf':''
    if(!ext||bytes.length>10485760||typeof x.name!=='string'||x.name.length>200||/[\\/\x00-\x1f:]/.test(x.name)||x.name.split('.').pop().toLowerCase().replace('jpeg','jpg')!==ext)fail('请检查文件内容、格式和大小')
    mime=ext==='pdf'?'application/pdf':'image/'+(ext==='jpg'?'jpeg':'png')
    name=x.name
  }
  db.prepare('INSERT OR REPLACE INTO license VALUES(1,?,?,?,?)').run(x.rev+1,name,mime,bytes)
  return license()
}
function write(x){
  if(['upload','removeLicense'].includes(x.op))return changeLicense(x)
  const k=x.kind
  if(x.op!=='save'||Object.hasOwn(x,'id'))fail('界面已更新，请重新加载')
  if(fixed(k).rev!==x.rev)fail('资料有更新，请重新打开后编辑')
  const values=clean(k,x.values)
  db.prepare('INSERT OR REPLACE INTO field_defaults VALUES(?,?,?)').run(k,x.rev+1,JSON.stringify(values))
  return view(k)
}
function resolve(refs,withFile=false,runId,entry){
  if(!Array.isArray(refs)||refs.length>128)fail('引用列表无效')
  if(runId!==undefined&&(typeof runId!=='string'||!runId||runId.length>128))fail('执行批次无效')
  const lookup=r=>nameOf(r)||canonical(r)
  const data={},missing=[],cache={},overrides=entry?contacts(entry,refs.map(lookup)):{}
  const batch=runId||randomUUID()
  let attachment
  for(const requested of new Set(refs)){
    const ref=lookup(requested)
    if(typeof ref!=='string'||!/^mock\.[a-z]+\.[a-zA-Z]+$/.test(ref))fail('请检查 Mock 字段引用')
    const [,k,key]=ref.split('.')
    if(isFile(ref)){
      attachment??=license(withFile)
      if(attachment.size)data[requested]=attachment
      else if(!missing.includes('默认营业执照'))missing.push('默认营业执照')
      continue
    }
    if(['mock.employee.role','mock.employee.department','mock.company.agency'].includes(ref))fail('请在用例步骤中指定部门、角色或机关，并移除旧引用 '+ref)
    const part=addressParts.indexOf(key)
    const s=schema(k),f=s.fields.find(f=>f.key===(part<0?key:'address'))
    if(!f)fail('无效的引用 '+ref)
    if(!f.generate&&!cache[k]){
      cache[k]=fixed(k).values
    }
    const value=overrides[ref]??materialize(f,k,batch,cache[k]?.[f.key])
    const v=part<0?value:splitAddress(value)[part]
    if(v==null)missing.push(s.title+' · '+f.label)
    else data[requested]=v
  }
  return {data,missing}
}
function command(x){
  if(['keyList','keyShow','keySave','keyTest'].includes(x.op))return require('./dedicated.cjs').command(x)
  if(x.op==='read')return view(x.kind)
  if(x.op==='preview')return preview(x.kind)
  if(x.op==='license')return license(!!x.include)
  const read=x.op==='resolve'
  if(!read&&!['save','upload','removeLicense'].includes(x.op))fail('操作无效')
  const conn=database()
  conn.exec(read?'BEGIN':'BEGIN IMMEDIATE')
  try{
    const result=read?resolve(x.refs,x.withFile===true,x.runId,x.entry):write(x)
    conn.exec('COMMIT')
    return result
  }catch(e){conn.exec('ROLLBACK');throw e}
}
module.exports={command}
