'use strict'
const {randomUUID}=require('node:crypto')
function risks(c,mode){
 const scenario=require('./suite/spec.json')[c.id]
 if(scenario)return ['只读前置检查，禁止业务写入。'+scenario.risk]
 if(c.id==='SMK-03')return mode==='api'?['运营端只读查重，不重放写入']:['运营端只读查重','匿名门户校验表单；上传、短信和提交须另行确认，当前不放行']
 if(c.id==='SMK-05')return []
 if(c.id==='SMK-02')return mode==='api'?['登录正常测试账号并只读查询']:['验证异常登录拦截','发送一封验证码邮件','重置正常测试账号密码','校验原会话失效及新密码登录']
 if(c.id==='SMK-07')return mode==='api'?['企业端与运营端测试账号只读查询']:['提交一张 AI 图片生成任务并消耗测试积分','读取生成记录、费用中心与运营侧计费数据']
 if(c.id==='SMK-09')return mode==='api'?['企业端测试账号只读查询']:['新建一条 AI 文本会话','发送一次文本对话并消耗测试积分','读取刷新后的历史会话与费用中心消耗明细']
 const text=[mode==='api'?'':c.prototypePath.steps.map(x=>x.action).join(' '),mode==='ui'?'':c.apiChain.flatMap(x=>x.operations).join(' ')].join(' ')
 return [['新增或创建',/新增|创建|\/(add|create)\b/i],['删除数据',/删除|DELETE |\/(remove|delete)\b/i],['修改密码',/改密|重置密码|\/password\/reset/i],['发送通知',/发送|获取验证码|\/send/i],['审批',/审核|审批|\/audit/i],['修改业务数据',/提交|编辑|保存|启用|停用|\/(edit|update|disable|enable)\b/i]].filter(([,p])=>p.test(text)).map(([label])=>label)
}
function authorize(x,c){
 const expected=risks(c,x.mode)
 if(!expected.length)return
 const a=x.approval
 if(!a||a.id!==c.id||a.version!==x.version||a.mode!==x.mode||a.scriptId!==x.scriptId||a.phase!==(x.trialId?'replay':x.action)||JSON.stringify(a.effects)!==JSON.stringify(expected))
   throw Error('本次操作未获授权，请重新打开执行授权窗口')
 if(c.id!=='SMK-02')return
 const f=a.fields
 if(!f?.normalUser?.trim()||!f.normalPassword)throw Error('请填写专用测试账号及密码')
 if(x.mode!=='api'){
   if(!f.disabledUser?.trim()||!f.disabledPassword||f.disabledUser.trim()===f.normalUser.trim())throw Error('请使用另一个已停用的专用测试账号')
   if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.normalEmail||''))throw Error('请填写正常测试账号绑定的邮箱')
   if(!f.next||f.next.length<8||!/[a-z]/i.test(f.next)||!/\d/.test(f.next)||f.next===f.normalPassword)throw Error('新密码须包含字母和数字，至少 8 位且不同于当前密码')
 }
 return f
}
// Only the challenge identifier and expiry may appear in status responses.
function verification(timeout=300000){
 let pending
 return {
   wait(){
     if(pending)throw Error('已有验证请求')
     return new Promise(resolve=>{
       const finish=value=>{clearTimeout(pending.timer);pending=undefined;resolve(value)}
       pending={challenge:randomUUID(),until:Date.now()+timeout,finish,timer:setTimeout(()=>finish(null),timeout)}
     })
   },
   state(){return pending?{challenge:pending.challenge,until:pending.until}:undefined},
   answer({challenge,cancel,code}){
     if(!pending||pending.challenge!==challenge||Date.now()>=pending.until)return false
     if(cancel!==true&&(typeof code!=='string'||!/^\d{6}$/.test(code)))return false
     pending.finish(cancel===true?null:code)
     return true
   },
   close(){pending?.finish(null)}
 }
}
module.exports={risks,authorize,verification}