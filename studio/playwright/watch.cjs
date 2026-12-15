'use strict'
// The host owns the monitor. A missing listener can be restarted. An unresponsive
// listener might still own a paid job, so never kill it or reissue the job.
const {spawn}=require('node:child_process')
const path=require('node:path')
async function probe(port){
 try{
  const r=await fetch('http://127.0.0.1:'+port+'/',{redirect:'error',signal:AbortSignal.timeout(1800)})
  await r.body?.cancel()
  return port===38474?r.ok:r.status===403
 }catch(e){return e.cause?.code==='ECONNREFUSED'?false:null}
}
function monitor({check=probe,start=launch,interval=3000,detached=false}={}){
 let running=false,miss=0,hostMiss=0,child,last=0
 const timer=setInterval(tick,interval)
 if(!detached)timer.unref()
 async function tick(){
  if(running)return
  running=true
  try{
   if(detached&&await check(38474)===false){
    if(++hostMiss>=3)clearInterval(timer)
    return
   }
   hostMiss=0
   const alive=await check(38475)
   if(alive!==false){miss=0;return}
   if(++miss<2||Date.now()-last<12000||child?.exitCode===null)return
   last=Date.now()
   child=start()
   child.on('error',()=>{child=null})
  }finally{running=false}
 }
 tick()
 return ()=>clearInterval(timer)
}
function launch(){
 const child=spawn(process.execPath,[path.resolve(__dirname,'../host.cjs'),'--playwright-only'],{windowsHide:true,stdio:'ignore'})
 child.unref()
 return child
}
if(require.main===module)monitor({detached:true})
module.exports={monitor,launch}
