'use strict'
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const dir=path.join(__dirname,'../data/progress')
const hash=x=>crypto.createHash('sha256').update(String(x)).digest('hex')
const file=id=>{
 if(!['SMK-07','SMK-08'].includes(id))throw Error('不支持该用例')
 return path.join(dir,id+'.json')
}
function read(id){
 try{return JSON.parse(fs.readFileSync(file(id),'utf8'))}
 catch(e){if(e.code==='ENOENT')return null;throw Error('无法读取上轮执行进度，请先核对原任务')}
}
function write(state){
 const target=file(state.id),tmp=target+'.tmp'
 fs.mkdirSync(dir,{recursive:true})
 fs.writeFileSync(tmp,JSON.stringify(state),{mode:0o600,flush:true})
 fs.renameSync(tmp,target)
}
// Record only exception type and source locations. Do not swallow fatal errors.
function monitor(){
 const flag=Symbol.for('dsh.progress.monitor')
 if(process[flag]||process.env.STUDIO_TEST)return
 process[flag]=true
 process.on('uncaughtExceptionMonitor',(err,origin)=>{
  try{
   const s=read('SMK-07')
   if(!s||s.finished||s.pid!==process.pid)return
   const frames=String(err?.stack||'').split('\n').slice(1).map(line=>line.match(/(?:^|[\\/])([\w.-]+\.[cm]?js:\d+:\d+)\)?$/)?.[1]).filter(Boolean).slice(0,5)
   const name=['TypeError','RangeError','ReferenceError','SyntaxError'].includes(err?.name)?err.name:'Error'
   write({...s,crash:{at:Date.now(),origin,name,frames}})
  }catch{}
 })
}
function begin(id,runId,scriptId,account,ack){
 if(process.env.STUDIO_TEST||!['SMK-07','SMK-08'].includes(id))return
 const prev=read(id)
 if(prev?.pending&&prev.runId!==ack)throw Error('上轮生成结果待核对，请在链路分析中核对原任务，勿重复提交')
 monitor()
 const state={id,runId,scriptId,pid:process.pid,start:Date.now(),stage:'准备执行',owner:hash(account?.username?.trim()),pending:false}
 write(state)
 return (event,data={})=>{
  if(event==='stage')state.stage=String(data).slice(0,80)
  if(event==='sending'){
   Object.assign(state,{pending:true,sent:Date.now(),model:String(data.modelId),promptHash:hash(data.prompt),stage:'已尝试提交，等待生成响应'})
  }
  if(event==='headers'){
   state.http=data.status
   state.stage='收到生图响应头，等待任务明细'
  }
  if(event==='received'){
   for(const k of ['imageRecordId','taskId','recordNo','requestId'])if(data[k]!=null)state[k]=String(data[k]).slice(0,100)
   state.stage='已收到生成响应，正在核对'
   if(data.status==='SUCCEEDED')state.generated=true
  }
  if(event==='done'){
   state.finished=true
   if(state.generated||data.status==='通过')state.pending=false
  }
  write(state)
 }
}
function brief(id){
 const s=read(id)
 return s&&{runId:s.runId,stage:s.stage,pending:s.pending,finished:s.finished,generated:s.generated}
}
const stamp=t=>new Date(t+8*3600000).toISOString().slice(0,19).replace('T',' ')
function match(state,rows,onExact){
 const ids=['imageRecordId','recordNo','taskId','requestId'].filter(k=>state[k])
 const hits=rows.filter(r=>ids.length?ids.some(k=>String(r[k])===state[k])&&ids.every(k=>r[k]==null||String(r[k])===state[k]):
  r.prompt&&hash(r.prompt)===state.promptHash&&(!state.model||String(r.modelId)===state.model)&&Number(r.requestedCount)===1)
 if(hits.length!==1)return hits.length?'发现多条相似记录，无法唯一确认，勿重复提交':'未找到唯一匹配记录，不能证明未提交，请核对企业端图片生成记录'
 const r=hits[0]
 if(ids.length&&r.status==="SUCCEEDED")onExact?.(r)
 const status=['SUCCEEDED','FAILED','PENDING','PROCESSING','RUNNING','CANCELED'].includes(r.status)?r.status:'状态待确认'
 return (ids.length?'已匹配原任务':'仅按时间、提示词和参数匹配到候选，缺少原任务号')+' · '+status+
  (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/.test(r.createdAt)?' · 创建于 '+r.createdAt.slice(0,19):'')+
  (Number.isFinite(r.pointsCost)?' · 实扣 '+r.pointsCost+' 积分':'')+'。不代表用例通过'
}
async function lookup(id,runId,accounts){
 const s=read(id)
 if(!s||s.runId!==runId||id!=='SMK-07')throw Error('没有对应的生图批次')
 if(!s.sent)return '未到提交阶段 · '+s.stage
 const account=accounts?.enterprise
 if(!account?.username?.trim()||!account.password)throw Error('请在设置填写原企业测试账号，再核对原任务')
 if(s.owner&&s.owner!==hash(account.username.trim()))throw Error('请使用本轮原企业账号')
 const api=require('./api07.cjs')
 let stage='企业端登录'
 const sessions=require('./accounts.cjs').sessions({enterprise:account},api.base,msg=>{stage=msg},{
  readPost:require('./smk07.cjs').sessionPolicy.readPost
 })
 function reason(e){
  if(e instanceof api.ApiAssertion||e instanceof api.SessionError)return e.message
  if(e?.name==='TimeoutError'||/timeout/i.test(e?.message||''))return '等待超时'
  if(e?.message==='read-only API')return '查询路径被会话策略拦截'
  return e?.message?.match(/net::ERR_[A-Z_]+/)?.[0]||'请求未完成'
 }
 try{
  const session=await sessions.get('enterprise')
  async function inspect(rows){
   let exact
   const message=match(s,rows,r=>{exact=r})
   if(!exact)return message
   try{
    await require('./smk07.cjs').verifyImages(session.page,exact)
    const calls=await require('./smk07.cjs').inspectCalls(session,'',exact)
    return message+' · 原图已下载并解码成功 · '+calls
   }catch(e){return message+' · '+(e.message?.startsWith('原图校验未通过')?e.message:'原图核对未完成')}
  }
  const start=s.sent-60000,end=Math.min(Date.now(),s.end||s.sent+15*60000)
  const range={startTime:stamp(start),endTime:stamp(end)}
  const rows=[]
  let primary=''
  stage='企业端 · 生图记录分页查询'
  try{
   for(let n=1;n<=5;n++){
    const {body}=await api.fetchJson(session.api,api.nodes.find(x=>x.id==='2.1'),{timeout:12000,data:{
     pageNum:n,pageSize:50,...range
    }})
    rows.push(...body.data)
    if(body.total!=null&&rows.length>=body.total||body.total==null&&body.data.length<50)return await inspect(rows)
    if(!body.data.length)break
   }
   return '分页记录不完整，无法唯一确认，勿重复提交'
  }catch(e){
   if(e instanceof api.SessionError)throw e
   primary=reason(e)
  }
  stage='分页查询未完成（'+primary+'） · 最近 10 条记录查询'
  const {body}=await api.fetchJson(session.api,{id:'2.1',method:'POST',path:'/enterprise/record/image/latest'},{timeout:12000})
  const recent=body.data.filter(row=>{
   const raw=String(row.createdAt||'').trim()
   const time=Date.parse(/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(\.\d+)?$/.test(raw)?raw.replace(' ','T')+'+08:00':raw)
   return time>=start&&time<=end
  })
  return '备用查询（仅最近 10 条） · '+(await inspect(recent))
 }catch(e){throw Error(stage+' · '+reason(e)+'。没有重发任务')}
 finally{await sessions.close().catch(()=>{})}
}
module.exports={begin,read,brief,lookup,match}
