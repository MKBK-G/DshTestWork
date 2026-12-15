// 本地执行工具只接受工作台同机页面签名的固定动作。不开通任意脚本执行。
const http=require('node:http')
const {createHmac,timingSafeEqual}=require('node:crypto')
const runtime=require('./runtime.cjs')
const origin='http://127.0.0.1:38474'
const port=38475
function create(secret){
 const recent=new Map(),jobs=new Map(),channels=new Map()
 return http.createServer(async(req,res)=>{
   const reply=(code,v)=>{res.writeHead(code,{'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(v))}
   if(req.headers.host!=='127.0.0.1:'+port||req.headers.origin!==origin||!['/playwright','/fixtures'].includes(req.url))return reply(403,{})
   res.setHeader('Access-Control-Allow-Origin',origin)
   if(req.method==='OPTIONS'){
     res.setHeader('Access-Control-Allow-Headers','content-type,x-replay-proof')
     res.setHeader('Access-Control-Allow-Methods','POST')
     return reply(204,{})
   }
   try{
     if(req.method!=='POST'||!secret||req.headers['content-type']!=='application/json')return reply(403,{})
     req.setEncoding('utf8')
     let body=''
     for await(const part of req){body+=part;if(body.length>(req.url==='/fixtures'?14100000:524288))return reply(413,{})}
     const check=createHmac('sha256',secret).update('dsh-playwright-v1\n'+body).digest()
     const proof=Buffer.from(req.headers['x-replay-proof']||'','hex')
     if(proof.length!==check.length||!timingSafeEqual(proof,check))return reply(403,{})
     const x=JSON.parse(body),now=Date.now()
     for(const [k,t] of recent)if(t<now-65000)recent.delete(k)
     for(const [k,j] of jobs)if(j.done&&j.done<now-900000)jobs.delete(k)
     if(!Number.isSafeInteger(x.at)||Math.abs(x.at-now)>30000||typeof x.nonce!=='string'||recent.has(x.nonce))return reply(403,{})
     recent.set(x.nonce,now)
     if(req.url==='/fixtures'){
       if(x.action!=='fixtures')return reply(400,{})
       try{
         let entry
         if(x.op==='resolve'&&x.caseId){
           entry=require('../store.cjs').read().cases.find(c=>c.id===x.caseId)
           if(!entry)throw Error('该用例不存在，请重新打开执行单')
         }
         return reply(200,await require('../fixtures.cjs').command({...x,entry}))
       }
       catch(e){return reply(400,{error:e.code?'本机资料读写失败，请检查存储目录':e.message})}
     }
     const tracked=['SMK-07','SMK-08'].includes(x.id)
     if(tracked&&x.action==='checkpoint')return reply(200,{state:require('./progress.cjs').brief(x.id)})
     if(tracked&&x.action==='recover'){
       if(channels.size)return reply(409,{error:'仍有执行任务，暂不重复登录'})
       if(require('../store.cjs').read().settings.environment!=='测试环境')return reply(409,{error:'仅支持测试环境'})
       try{return reply(200,{message:await require('./progress.cjs').lookup(x.id,x.runId,x.accounts)})}
       catch(e){return reply(400,{error:e.message})}
     }
     let runner=runtime.current()
     if(['analyze','generate','validate','trial','start'].includes(x.action)&&!channels.size){
       try{runner=runtime.latest()}
       catch{return reply(503,{error:'执行模块正在更新或加载失败，请核对模块后重试。已保存脚本未修改。'})}
     }
     if(['analyze','generate','validate'].includes(x.action)){
       try{return reply(200,runner.analyze(x.id,x.action,x.draft))}
       catch(e){return reply(400,{error:e.message})}
     }
     if(x.action==='verification'){
       const job=jobs.get(x.runId),channel=channels.get(x.runId)
       if(!job||job.id!==x.id||!channel?.answer(x))return reply(409,{error:'验证码格式不符、已使用或本轮已过期'})
       return reply(200,{ok:true})
     }
     if(x.action==='start'&&!runner.allowed(x.id)&&!runner.analyze(x.id).modes.length)return reply(400,{error:'此用例未绑定脚本'})
     if(x.action==='start'||x.action==='trial'){
       let run
       const channel=require('./authorization.cjs').verification()
       try{run=runner.begin(x,true,()=>channel.wait())}catch(e){return reply(409,{error:e.message})}
       const job={id:x.id,runId:run.runId}
       jobs.set(run.runId,job);channels.set(run.runId,channel)
       run.finish.then(result=>{job.result=result},()=>{job.error='执行期间用例或数据已变化，未覆盖原记录，请刷新后再试。'}).finally(()=>{channel.close();channels.delete(run.runId);job.done=Date.now()})
       return reply(200,job)
     }
     if(x.action==='status'){
       const job=jobs.get(x.runId)
       if(!job&&tracked){
         const result=require('../flow.cjs').history(x.id).find(r=>r.runId===x.runId&&r.phase)
         if(result)return reply(200,{result:{...result,trial:result.phase==='trial'}})
         const state=require('./progress.cjs').brief(x.id)
         if(state&&state.runId===x.runId)return reply(200,{interrupted:true,state})
       }
       if(!job||job.id!==x.id)return reply(404,{error:'没有找到本次任务，请检查执行记录'})
       const current=runner.progress(x.id)
       return reply(200,{...job,verification:channels.get(x.runId)?.state(),stage:current?.runId===job.runId?current.stage:''})
     }
     return reply(400,{})
   }catch{return reply(400,{error:'执行请求格式有误'})}
 })
}
function listen(secret){
 const server=create(secret)
 server.on('error',e=>{if(e.code!=='EADDRINUSE')console.error('Playwright 本地服务未启动')})
 return server.listen(port,'127.0.0.1')
}
module.exports={create,listen}
