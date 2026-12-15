'use strict'
// Read-only coverage report. No account values, source, payloads or responses.
const {analyze}=require('./runner.cjs')
const id=process.argv[2]
if(!/^[A-Za-z0-9_-]{1,64}$/.test(id||''))throw Error('请指定用例编号')
const stored=analyze(id),draft=analyze(id,'generate'),check=analyze(id,'validate',draft)
const pending=draft.ui.filter(x=>!x.visible||x.actions.some(a=>a.type==='todo')).map(x=>x.node)
const assertions=draft.api.filter(x=>!Object.keys(x.expect).length).map(x=>x.node)
console.log(JSON.stringify({id,version:draft.version,ui:draft.ui.length,api:draft.api.length,missingUI:pending,missingAPI:assertions,generated:{scriptId:check.scriptId,modes:check.modes,error:check.error},saved:{scriptId:stored.scriptId,modes:stored.modes,error:stored.error},same:!!check.scriptId&&check.scriptId===stored.scriptId,acceptance:stored.acceptance,liveVerified:stored.acceptance?.accepted===true},null,2))