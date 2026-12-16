const {DatabaseSync}=require('node:sqlite'),path=require('path')
const dir=path.resolve(__dirname,'../../dsh-testbench-data')
const local=path.join(__dirname,'data','studio.db')
require('fs').mkdirSync(path.dirname(local),{recursive:true})
if(!process.env.STUDIO_TEST&&!require('fs').existsSync(local)&&require('fs').existsSync(dir+'/studio.db')){
require('fs').mkdirSync(path.dirname(local),{recursive:true})
const source=new DatabaseSync(dir+'/studio.db',{readOnly:true})
source.prepare('vacuum into ?').run(local);source.close()
}
const db=new DatabaseSync(process.env.STUDIO_TEST||local)
db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS versions(rev INTEGER PRIMARY KEY,body TEXT);CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v TEXT);CREATE TABLE IF NOT EXISTS logs(time TEXT,id TEXT,body TEXT)')
const read=()=>JSON.parse(db.prepare('select body from versions order by rev desc limit 1').get()?.body||'null')
function save(s,record,writeAccounts){
if(!Array.isArray(s.cases)||new Set(s.cases.map(c=>c.id)).size!==s.cases.length)throw Error('用例编号重复')
for(const c of s.cases){if(!c.id||!c.title||!Array.isArray(c.apiChain)||c.apiChain.some(a=>typeof a.label!=='string'||!Array.isArray(a.operations)||a.operations.some(o=>typeof o!=='string'))||!Array.isArray(c.prototypePath?.steps)||c.prototypePath.steps.some(x=>['title','path','action'].some(k=>typeof x[k]!=='string')))throw Error('链路或路径格式有误 '+c.id)}
let m=JSON.parse(s.settings.mockJson);if(!m||typeof m!=='object'||Array.isArray(m))throw Error('模拟数据应为对象')
s.settings.accounts={}
db.exec('BEGIN IMMEDIATE')
try{if((read()?.rev||0)!==s.rev)throw Error('存在更新，请重新加载后再编辑')
if(writeAccounts)writeAccounts(db)
s.rev++;db.prepare('insert into versions values(?,?)').run(s.rev,JSON.stringify(s));if(record)db.prepare('insert into logs values(?,?,?)').run(record.time,record.id,JSON.stringify(record));db.exec('COMMIT');return s.rev}catch(e){db.exec('ROLLBACK');throw e}}
if(!read()){
let raw
if(require('fs').existsSync(dir+'/cases.db')){
let old=new DatabaseSync(dir+'/cases.db',{readOnly:true});raw=JSON.parse(old.prepare('select data from state').get().data);old.close()
}else raw={bugs:[],runs:[],cases:require('./seed.cjs').original.map(c=>({id:c.id,标题:c.id+' · '+c.title,产品:'',模块:c.module,优先级:c.priority,版本:c.version,前置条件:c.precondition,步骤:c.steps,预期结果:c.expected,备注:c.notes}))}
let {caseApiChains,casePrototypePaths,original}=require('./seed.cjs')
let cases=raw.cases.map((x,i)=>{
let [prefix,...parts]=x.标题.split(' · '),id=/^[A-Z]+-\d+$/.test(prefix)?prefix:x.产品.includes('待评审')?'DRAFT-'+i:'DEMO-'+i
let row=original.find(a=>a.id===id),last=raw.runs.find(r=>r.id===x.id),status=last?(last.结果==='通过'?'passed':'failed'):'running'
return {sequence:i,legacy:x.id,id,title:id===prefix?parts.join(' · '):x.标题,category:x.产品.includes('待评审')?'待评审':x.产品==='示例商城'?'示例商城':id.startsWith('REG')?'回归场景':['运营端','企业端','政府端'].find(v=>x.产品.endsWith(v))||'冒烟场景',module:x.模块,priority:x.优先级,date:row?.date||'',version:x.版本,status,precondition:x.前置条件,steps:x.步骤,expected:x.预期结果,result:last?.结果||'',notes:x.备注||row?.notes||'',apiChain:caseApiChains[id]||[],prototypePath:casePrototypePaths[id]||{steps:[]}}
}).sort((a,b)=>a.id.startsWith('DEMO')-b.id.startsWith('DEMO'))
if(!raw.runs.length && !require('fs').existsSync(dir+'/cases.db')){
const prerequisites={
  'SMK-01':'已有运营、企业、政府有效测试账号；未登录状态',
  'SMK-02':'1 个正常绑定邮箱的测试账号 + 1 个已停用/冻结账号',
  'SMK-06':'企业测试账号已登录',
  'SMK-07':'员工账号，企业余额充足，至少 1 个图片模型已上架并授权',
}
for(const c of cases)if(Object.hasOwn(prerequisites,c.id))
  c.precondition=prerequisites[c.id]+'\n\n原表记录（12/10/26） 通过'
Object.assign(cases.find(c=>c.id==='SMK-05')||{},require('./smk05-plan.json').changes)
}
let bugs=raw.bugs.map((r,i)=>({...cases.find(x=>x.legacy===r.id),id:'BUG-'+String(i+1).padStart(3,'0'),sourceId:cases.find(x=>x.legacy===r.id)?.id,status:r.状态==='已关闭'?'resolved':'open',result:r.说明}))
save({rev:0,cases,bugs,groups:['运营端','企业端','政府端','冒烟场景','回归场景','待评审','示例商城'].map(name=>({name,modules:[...new Set(cases.filter(c=>c.category===name).map(c=>c.module))]})),settings:{environment:'测试环境',baseUrl:'',prototypeUrl:'https://modelhub.sergyyang.xyz/',docsUrl:'',mockJson:'{}',accounts:{}}})
for(let r of raw.runs)db.prepare('insert into logs values(?,?,?)').run(r.时间,cases.find(x=>x.legacy===r.id)?.id||r.id,JSON.stringify(r))
}
module.exports={db,save,read}
