import {spawn} from 'node:child_process'
export function apply(ctx){
  const cwd=process.env.DSH_WORK_ROOT
  if(!cwd)throw Error('Set DSH_WORK_ROOT to the dshwork checkout')
  const proc=spawn(process.env.DSH_NODE||'node',['studio/host.cjs'],{cwd,windowsHide:true,stdio:'ignore'})
  proc.on('error',e=>console.error(e.message))
  ctx.on('dispose',()=>{if(proc.exitCode===null)proc.kill()})
}
