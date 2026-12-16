const fs=require('node:fs'),path=require('node:path')
const registry=path.resolve(__dirname,'../../src/run-modes.json')
function fingerprint(){
 const files=fs.readdirSync(__dirname).filter(name=>name.endsWith('.cjs')).sort().map(name=>path.join(__dirname,name))
 return [...files,...['ui.cjs','api.cjs','spec.json'].map(f=>path.join(__dirname,'suite',f)),...['ui','api'].map(n=>path.join(__dirname,'smk03',n+'.cjs')),registry].map(file=>{
   const stat=fs.statSync(file,{bigint:true})
   return file+':'+stat.mtimeNs+':'+stat.size
 }).join('|')
}
// Never replace the runner while it owns an active browser or a verification channel.
let version=fingerprint(),runner=require('./runner.cjs')
function latest(){
 const next=fingerprint()
 if(version===next)return runner
 version=null
 for(const file of Object.keys(require.cache)){
   if(path.dirname(file)===path.join(__dirname,'suite')||file===registry||((path.dirname(file)===__dirname||path.dirname(file)===path.join(__dirname,'smk03'))&&file.endsWith('.cjs')&&
      !['server.cjs','runtime.cjs'].includes(path.basename(file))))delete require.cache[file]
 }
 const updated=require('./runner.cjs')
 if(next!==fingerprint())throw Error('更新中')
 runner=updated
 version=next
 return runner
}
module.exports={latest,current:()=>runner}
