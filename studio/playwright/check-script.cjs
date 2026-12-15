'use strict'
// Read-only coverage report. No account values, source, payloads or responses.
const {analyze}=require('./runner.cjs')
const id=process.argv[2]
if(!/^[A-Za-z0-9_-]{1,64}$/.test(id||''))throw Error('请指定用例编号')
const stored=analyze(id),draft=analyze(id,'generate'),check=analyze(id,'validate',draft)
const pending=draft.ui.filter(x=>!x.visible||x.actions.some(a=>a.type==='todo')).map(x=>x.node)
const assertions=draft.api.filter(x=>!Object.keys(x.expect).length).map(x=>x.node)
// Use a separate process so the offline fixtures never affect the runner.
function desktopCheck(){
 if(!['SMK-06','SMK-07'].includes(id)||!require('node:fs').existsSync(require('node:path').join(__dirname,'smk'+id.slice(-2)+'.cjs')))
   return {status:'not-tested',action:'按用例补等效隔离入口测试'}
 const result=require('node:child_process').spawnSync(process.execPath,
   [require.resolve('../qa-session-contract.cjs'),id,'--json'],
   {encoding:'utf8',timeout:15000,windowsHide:true})
 if([0,1].includes(result.status)){
   try{return JSON.parse(result.stdout)}catch{}
 }
 return {status:'incomplete',action:'隔离入口检查未完成，请检查夹具和依赖'}
}
const desktop=desktopCheck()
console.log(JSON.stringify({id,desktop,version:draft.version,ui:draft.ui.length,api:draft.api.length,missingUI:pending,missingAPI:assertions,generated:{scriptId:check.scriptId,modes:check.modes,error:check.error},saved:{scriptId:stored.scriptId,modes:stored.modes,error:stored.error},same:!!check.scriptId&&check.scriptId===stored.scriptId,acceptance:stored.acceptance,liveVerified:stored.acceptance?.accepted===true},null,2))