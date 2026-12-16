const {execFile}=require('node:child_process')
const path=require('node:path')
const crypto=require('node:crypto')
const key='windows-accounts-v1'
function clean(input){
  const out={}
  for(const env of ['测试环境','开发环境','预发布环境','生产环境']){
    for(const role of ['operations','enterprise','government','testNormal','testDisabled']){
      const a=input?.[env]?.[role]
      if(!a)continue
      const {username,password}=a
      if(typeof username!=='string'||typeof password!=='string'||username.length>1024||password.length>4096)
        throw Error('账号字段格式错误')
      if(username||password)(out[env]??={})[role]={username,password}
    }
  }
  return out
}
// Only base64 data travels through stdin/stdout. No credentials in arguments or temp files.
function dpapi(action,value){
  const script=`$ErrorActionPreference='Stop'
    Add-Type -AssemblyName System.Security
    $bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())
    $result=[System.Security.Cryptography.ProtectedData]::${action}($bytes,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)
    [Console]::Write([Convert]::ToBase64String($result))`
  return new Promise((resolve,reject)=>{
    const fail=()=>reject(Error('Windows 账号加密或解密失败，请确认使用原 Windows 用户。'))
    if(process.platform!=='win32')return fail()
    const exe=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
    const proc=execFile(exe,['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout:15000,maxBuffer:2000000},
      (err,out)=>err||!out.trim()?fail():resolve(out.trim()))
    proc.stdin.on('error',fail)
    proc.stdin.end(value)
  })
}
function current(db){return db.prepare('SELECT v FROM meta WHERE k=?').get(key)?.v||''}
function tag(s){return crypto.createHash('sha256').update(s).digest('hex')}
async function load(db){
  const data=current(db)
  const accounts=data?clean(JSON.parse(Buffer.from(await dpapi('Unprotect',data),'base64').toString('utf8'))):{}
  return {accounts,tag:tag(data)}
}
async function prepare(accounts,expected){
  const data=clean(accounts)
  const encrypted=Object.keys(data).length?await dpapi('Protect',Buffer.from(JSON.stringify(data)).toString('base64')):''
  return {tag:tag(encrypted),write(db){
    if(expected!==tag(current(db)))throw Error('其他窗口已更新账号，请刷新后重试。')
    if(encrypted)db.prepare('INSERT OR REPLACE INTO meta(k,v) VALUES(?,?)').run(key,encrypted)
    else db.prepare('DELETE FROM meta WHERE k=?').run(key)
  }}
}
module.exports={load,prepare}
