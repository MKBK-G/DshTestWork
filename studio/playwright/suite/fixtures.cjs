'use strict'
const base=100,price=3,rate=10,amount=5,second=7,points=2
function scenario(id){
 const refs={base,price,rate,amount,second,points,raised:base+points,after:base-price,credited:base+rate*(id==='SMK-18'?second:amount),input:'A1',rejected:'A2',original:'C1',task:'V1',baseline:0,aggregate:3,call:'T1',margin:1,vendorBill:2,videoId:'V2',department:'D1',employee:'E1',renamed:'研发',originalSet:'M1,M2',low:1,oldDept:10,oldPerson:8,selected:2,granted:'M1',company:'C1',order:'R1',reason:'凭证不清',government:'G1'}
 const rows={
 '04':[{anonymous:true},{ref:'A1',timeline:true},{ref:'A2',reason:'资料缺失'},{company:'C1',submits:1},{company:'C1',count:1},{count:0,disclosure:false}],
 '08':[{authorized:true,affordable:true},{submits:1,recordNo:'V1'},{recordNo:'V1',status:'SUCCEEDED',played:true,bytes:512},{recordNo:'V1',count:1,charge:3},{charge:3,frozen:0,settlement:true},{usage:3},{callId:'T1',charge:3},{profit:3-2},{bill:2}],
 10:[{baseline:'low/high'},{created:0,charged:0},{created:1,debits:1},{added:1},{video:'V2'},{library:0,originals:2,refund:0}],
 11:[{duplicates:0},{count:1,dept:'D1',role:'EMPLOYEE'},{delivery:true},{firstLogin:true},{employee:'E1'},{delivery:true},{employee:'E1'},{notices:3},{oldValid:false,newValid:true},{enabled:false},{login:false},{enabled:true,dept:'D1'},{login:true}],
 12:[{count:1,dept:'D1'},{dept:'D1',name:'研发'},{selected:false},{available:false,requests:0},{models:'M1,M2'},{available:true}],
 13:[{balance:100},{department:1,personal:1},{balance:100},{priority:true,charge:0},{department:10,personal:8},{created:1}],
 14:[{occupied:false},{fake:false},{delta:2,unique:true},{models:'M1',owner:'E1'},{rotated:true},{oldValid:false},{active:false},{active:false}],
 15:[{authorized:true},{calls:1,response:'示例'},{channel:'API',count:1},{charge:3,balance:97},{delta:3},{denied:true,charge:0}],
 16:[{owner:'C1',duplicates:0},{remark:'C1',submits:1},{order:'R1',amount:5,balance:100},{order:'R1',count:1,amount:5}],
 17:[{balance:100,rate:10},{disabled:true,order:'R1'},{commits:1},{order:'R1',repeatBlocked:true},{credits:1,balance:150,stable:true}],
 18:[{emptyBlocked:true},{reason:'凭证不清',balance:100},{order:'R1',round:2},{order:'R1',amount:7},{count:1,credits:1,balance:170}],
 19:[{balance:100},{balance:102},{delta:2,count:1},{net:0,balance:100,rows:2}],
 20:[{count:1,government:'G1'},{government:'G1',admins:1},{duplicateBlocked:true,count:1},{active:false},{canLogin:false,jobs:0},{active:true},{canLogin:true,balance:100}]
 }[id.slice(-2)]
 return {refs,rows}
}
function event(n){
 const e={node:n.node,role:n.role}
 if(n.kind==='page-only')return {...e,pageEvidence:true}
 const values=Object.fromEntries(n.required.map(k=>[k,({model:'M1',messages:[{role:'user',content:'示例'}],email:'mock@example.invalid',keyword:'A2',rechargeRecordId:'R1',applicationNo:'A2',deptId:'D1',phone:'00000000000'})[k]??1]))
 const body=n.expect.businessDenied?{code:403}:n.expect.responseRequired?{choices:[{message:{content:'示例'}}]}:{code:200,data:[]}
 return {...e,request:{method:n.method,path:n.path,values},body,http:200,deniedForExpectedReason:!!n.expect.businessDenied}
}
module.exports={scenario,event}
