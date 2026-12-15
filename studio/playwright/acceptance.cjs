'use strict'
// Both records come from the local runner. Never accept a client-supplied verdict.
function required(c){
 const ui=c.prototypePath.steps.length>0,api=c.apiChain.some(g=>g.operations.length)
 return ui&&api?'combined':api?'api':ui?'ui':null
}
function succeeded(row){
 return row?.status==='通过'&&row.checks?.length>0&&!row.missing?.length&&!!row.runId
}
function matching(row,info){
 return !!info.scriptId&&row.scriptId===info.scriptId&&row.version===info.version&&
   row.id===info.id&&row.environment==='测试环境'&&row.executionMode===info.requiredMode
}
function prior(rows,info,runId,rev){
 const row=rows.find(r=>r.phase)
 if(!row||row.phase!=='trial'||!succeeded(row)||!matching(row,info)||row.runId!==runId||
    ![row.rev,row.rev+1].includes(rev)||!Number.isFinite(Date.parse(row.time))||Date.now()-Date.parse(row.time)>3600000)
   throw Error('试跑凭据已失效或版本不符，停止复验，请重新试跑')
 return row
}
function verdict(rows,info){
 const recent=rows.filter(r=>r.phase)
 const last=recent[0]
 const state={accepted:false,label:info.scriptId?'已保存，待试跑':'未保存'}
 if(!last)return state
 if(last.simulated)return {...state,label:'隔离验证，不计入验收'}
 if(!matching(last,info))return {...state,label:last.version===info.version&&last.phase==='trial'?'草稿试跑'+last.status+'，未验收':state.label}
 if(!succeeded(last))return {...state,label:(last.phase==='trial'?'试跑':'执行')+last.status,reason:last.evidence}
 if(last.phase==='trial'&&Date.now()-Date.parse(last.time)>3600000)return {...state,label:'试跑已过期，待重新试跑'}
 if(last.phase==='trial')return {...state,label:'试跑通过，待复验',trialId:last.runId}
 const first=recent[1]
 if(last.phase!=='replay'||!matching(first||{},info)||first.phase!=='trial'||last.trialId!==first.runId||
    first.runId===last.runId||!succeeded(first)||!last.readback||first.simulated||last.simulated)
   return {...state,label:last.simulated?'隔离验证，不计入验收':'单轮完成，未验收'}
 return {accepted:true,label:last.scope==='existing'?'已有数据复验通过':'复验通过',trialId:first.runId,runId:last.runId,scope:last.scope||'case'}
}
function classify(row){
 if(row.status==='通过')return
 if(row.status==='失败'&&!row.simulated&&!/HTTP (?:401|403|429|5\d\d)/.test(row.evidence)){
   row.category='疑似缺陷，待复核'
   row.defectDraft={title:row.id+' · '+row.mode+'断言不符',source:row.id,runId:row.runId,actual:row.evidence,version:row.version}
 }else if(/超时|网络|环境不可用|HTTP 5/.test(row.evidence))row.category='网络或环境阻塞'
 else if(/脚本异常|定位|选择器|动作未绑定/.test(row.evidence))row.category='脚本待修复'
 else if(/授权|资料|账号|验证码|配置/.test(row.evidence))row.category='待补执行条件'
 else row.category=row.category||'待核查'
}
module.exports={prior,required,verdict,classify}