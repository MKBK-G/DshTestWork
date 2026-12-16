'use strict'
const root='https://tec.vlanddigital.com/model-hub-api/admin-api'
const page='/ops/companyEntryApply/page',upload='/common/upload',captcha='/captchaImage',submit='/potral/home/company'
const keys=['companyName','unifiedSocialCreditCode','industry','registeredProvince','registeredCity','districtCounty','contactName','contactPhone','contactEmail']
const nodes=[
 ['1.1','POST',page,'before',['companyName','pageNum','pageSize'],'查重：完整页，无同名或同信用代码'],
 ['2.1','GET',captcha,'licenseChallenge',[],'条件：本版上传有图形验证；人工核验'],
 ['2.2','POST',upload,'license',['file'],'写入一次；文件来自默认执照，上传结果与表单联动待实证'],
 ['3.1','GET',captcha,'smsChallenge',[],'短信专用挑战，禁止复用已消费的 uuid'],
 ['3.2','POST',submit+'/verify-code','sms',['mobile','captchaUuid','captchaCode'],'写入一次；专用手机号及当次挑战'],
 ['4.1','POST',submit,'application',[...keys,'businessLicense','smsCode'],'写入一次；提交整数不代替页面申请编号'],
 ['5.1','GET',submit+'/detail','detail',['keyword'],'本轮申请编号 → 企业主键、待审状态'],
 ['6.1','POST',page,'after',['companyName','pageNum','pageSize'],'相同全名复查，唯一待审及企业主键一致']
].map(([node,method,path,as,params,when])=>({node,method,path,as,params,when,role:path===page?'ops':'portal',write:method==='POST'&&path!==page}))
class Block extends Error{}
class Failure extends Error{}
function need(ok,msg){if(!ok)throw new Block(msg)}
function check(ok,msg){if(!ok)throw new Failure(msg)}
function parse(text){return JSON.parse(text,(_,v,ctx)=>typeof v==='number'&&!Number.isSafeInteger(v)&&ctx?.source?ctx.source:v)}
function singleRun(){
 const sent=new Set()
 return (n,allowed)=>{
  if(!n.write)return
  need(allowed===true&&!sent.has(n.node),n.node+' 写入未授权或重复提交')
  sent.add(n.node)
 }
}
function verify(n,d,input,http,b){
 const id=n.node
 need(http&&b&&b.code!=null,id+' 响应证据不完整')
 check(http===200&&b.code===200,id+' HTTP 或业务码异常')
 const x=b.data
 if(n.path===page){
  need(input.companyName===d.companyName&&!input.auditStatus&&Array.isArray(x)&&Number.isInteger(b.total)&&b.total===x.length,id+' 查询条件或分页证据不足')
  const rows=x.filter(r=>r.companyName===d.companyName||r.unifiedSocialCreditCode===d.unifiedSocialCreditCode)
  if(id==='1.1')need(!rows.length,'1.1 已有同名或同信用代码申请，禁止重复提交')
  else{
   need(d.companyId,'缺少详情主键')
   check(rows.length===1&&String(rows[0].companyId)===d.companyId&&same(rows[0],d),'6.1 待审行不唯一或企业不符')
  }
 }else if(n.path===captcha){
  need(b.captchaEnabled===true&&b.uuid&&b.img,id+' 图形验证开关或凭据待核对')
  check(!d.uuid||b.uuid!==d.uuid,'重复使用图形挑战')
  d.uuid=b.uuid
 }else if(id==='2.2'){
  need(input.file&&d.licenseRef,'上传文件或回填标识未确认')
 }else if(id==='3.2'){
  check(input.mobile===d.contactPhone&&!!d.uuid&&input.captchaUuid===d.uuid&&!!input.captchaCode,'短信接收方或挑战不符')
 }else if(id==='4.1'){
  check(keys.every(k=>d[k]&&input[k]===d[k])&&!!d.licenseRef&&input.businessLicense===d.licenseRef&&!!input.smsCode,'申请资料不一致')
  check(Number.isInteger(x)||typeof x==='string'&&/^\d+$/.test(x),'提交响应缺少文档约定的整数')
 }else{
  need(d.reference&&input.keyword===d.reference&&x?.id!=null,'5.1 申请编号或企业主键缺失')
  check(x.applicationNo===d.reference&&same(x,d),'5.1 申请详情或状态不符')
  d.companyId=String(x.id)
 }
}
function same(x,d){return x.companyName===d.companyName&&x.unifiedSocialCreditCode===d.unifiedSocialCreditCode&&x.auditStatus==='PENDING_REVIEW'&&x.entryMode==='SELF_APPLY'}
async function query(session,d){
 const data=request(nodes[0],d)
 const r=await session.api.fetch(root+page,{method:'POST',data})
 try{verify(nodes[0],d,data,r.status(),parse(await r.text()))}finally{await r.dispose()}
}
// Transport is an isolated fixture only. Live API mode never reconstructs a write.
function request(n,d){
 switch(n.as){
 case 'before':case 'after':return {companyName:d.companyName,pageNum:1,pageSize:50}
 case 'license':need(d.file,'缺少本轮执照');return {file:d.file}
 case 'sms':need(d.contactPhone&&d.uuid&&d.challengeAnswer,'缺专用手机或短信挑战');return {mobile:d.contactPhone,captchaUuid:d.uuid,captchaCode:d.challengeAnswer}
 case 'application':
  need(keys.every(k=>d[k])&&d.licenseRef&&d.sms&&d.confirmed===true,'资料、执照、短信或协议确认不完整')
  return {...Object.fromEntries(keys.map(k=>[k,d[k]])),businessLicense:d.licenseRef,smsCode:d.sms}
 case 'detail':need(d.reference,'缺少页面申请编号');return {keyword:d.reference}
 default:return {}
 }
}
async function contract(d,exchange,permit,skip=false){
 const once=singleRun(),seen=[]
 for(const n of nodes){
  if(skip&&n.node==='2.1')continue
  once(n,permit)
  const input=request(n,d)
  const {status,body}=await exchange(n,d,input)
  verify(n,d,input,status,body)
  seen.push(n.node)
 }
 return seen
}
module.exports={request,root,nodes,page,keys,verify,need,check,parse,singleRun,query,contract,Block,Failure}
