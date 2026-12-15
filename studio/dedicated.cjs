'use strict'
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process')
const memory=process.env.STUDIO_TEST===':memory:'
const file=path.join(process.env.LOCALAPPDATA,'DSH-Testbench','dedicated.dpapi')
const ids=['tencent','volcano','aliyun']
let fixture
function crypt(data,mode){
 const command="$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security; $v=[Convert]::FromBase64String([Console]::In.ReadToEnd());$r=[Security.Cryptography.ProtectedData]::"+mode+"($v,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);[Console]::Write([Convert]::ToBase64String($r))"
 const result=spawnSync(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',command],{input:data.toString('base64'),windowsHide:true,timeout:8000})
 if(result.status!==0||!result.stdout.length)throw Error('本机加密服务不可用')
 return Buffer.from(result.stdout.toString(),'base64')
}
function install(rows){
 if(rows.length!==3||!rows.every((r,i)=>r.vendor===ids[i]&&r.id&&r.secret&&r.name))throw Error('配置不完整')
 if(memory){fixture=rows;return}
 const plain=Buffer.from(JSON.stringify(rows))
 const sealed=crypt(plain,'Protect')
 if(!crypt(sealed,'Unprotect').equals(plain))throw Error('加密校验失败')
 fs.mkdirSync(path.dirname(file),{recursive:true})
 fs.writeFileSync(file,sealed,{flag:'wx'})
 if(!fs.readFileSync(file).equals(sealed))throw Error('写入校验失败')
}
const types={tencent:'TENCENT_CLOUD',aliyun:'ALIYUN',volcano:'VOLCENGINE'}
const known=[...ids,'douxiang']
const hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex')
function merge(rows,changes){
 return known.flatMap(vendor=>{
   const old=rows.find(x=>x.vendor===vendor)
   const patch=changes?.[vendor]||{}
   const r={vendor}
   for(const k of vendor==='douxiang'?['name','secret']:['name','id','secret']){
     const val=Object.hasOwn(patch,k)?patch[k]:old?.[k]||''
     if(typeof val!=='string'||val.length>2048||/[\r\n]/.test(val))throw Error('字段内容不符合要求')
     r[k]=val.trim()
   }
   if(vendor==='douxiang'&&!r.secret&&!r.name)return []
   return [r]
 })
}
const valid=r=>r?.name&&r.secret&&(r.vendor==='douxiang'||r.id)
async function test(r){
 const type=types[r?.vendor]
 if(!type||!valid(r))throw Error('请补齐支持测试的厂商字段')
 if(memory||!process.env.DSH_TEST_TOKEN)throw Error('未配置运营端测试身份')
 const root=require('./execution.cjs').apiRoot(require('./store.cjs').read().settings)
 if(!root)throw Error('仅限已核实的测试环境')
 try{
  const res=await fetch(root+'ops/company/vendor-key/test',{method:'POST',redirect:'error',signal:AbortSignal.timeout(5400),headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.DSH_TEST_TOKEN},body:JSON.stringify({vendorKeyConfigs:{[type]:{apiKeyId:r.id,keyName:r.name,apiKey:r.secret}}})})
  const body=await res.json()
  const result=body?.data?.results?.[type]
  const status=typeof result==='string'?result:result?.status
  if(!res.ok||body.code!==200||!['PASSED','INVALID','ERROR'].includes(status))throw Error()
  return {status}
 }catch{throw Error('连通测试未完成，请检查测试身份和服务状态')}
}
function command({op,vendor,field,changes,rev,confirmed}){
 const sealed=memory?Buffer.from(JSON.stringify(fixture||[])):fs.existsSync(file)?fs.readFileSync(file):Buffer.alloc(0)
 const version=hash(sealed)
 const rows=memory?fixture||[]:sealed.length?JSON.parse(crypt(sealed,'Unprotect').toString()):[]
 const list=(data,rev)=>({rev,items:data.map(({vendor,name})=>({vendor,name}))})
 if(op==='keyList')return list(rows,version)
 if(op==='keySave'||op==='keyTest'){
   if(rev!==version)throw Error('本机配置已更新，请重开专属 Key 页面')
   const next=merge(rows,changes)
   if(op==='keyTest'){
     if(confirmed!==true)throw Error('请先确认测试范围')
     return test(next.find(x=>x.vendor===vendor))
   }
   if(!next.every(valid))throw Error('请补齐必填字段，选填厂商需同时填写名称和密钥')
   if(memory){fixture=next;return list(next,hash(JSON.stringify(next)))}
   const plain=Buffer.from(JSON.stringify(next)),cipher=crypt(plain,'Protect')
   if(!crypt(cipher,'Unprotect').equals(plain))throw Error('加密校验失败')
   fs.mkdirSync(path.dirname(file),{recursive:true})
   const tmp=file+'.'+require('node:crypto').randomUUID()+'.tmp'
   fs.writeFileSync(tmp,cipher,{flag:'wx'})
   try{fs.renameSync(tmp,file)}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
   return list(next,hash(cipher))
 }
 const r=rows.find(v=>v.vendor===vendor)
 if(op!=='keyShow'||!r||!['id','secret'].includes(field)||!r[field])throw Error('未找到专属 Key')
 return {value:r[field]}
}
module.exports={command,install}