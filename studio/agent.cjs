const fs=require('fs'),{db,read,save}=require('./store.cjs'),{chromium}=require('playwright')
const [cmd,arg,file]=process.argv.slice(2),s=read(),out=x=>console.log(JSON.stringify(x,null,2))
const active=JSON.parse(db.prepare("select v from meta where k='active'").get()?.v||'{}')
const id=arg==='selected'?active.id:arg,c=s.cases.find(x=>x.id===id)
let mock=JSON.parse(s.settings.mockJson)
const input=()=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))
function resolve(x,ctx){if(typeof x!=='string')return x;return x.replace(/\{\{([\w.]+)\}\}/g,(_,p)=>{let v=p.split('.').reduce((a,k)=>a?.[k],ctx);if(v==null)throw Error('缺少参数 '+p);return String(v)})}
async function execute(mode){
const real=mode==='live',log=[],vars={},plan=c.bindings||{},ops=c.apiChain.flatMap(x=>x.operations),steps=c.prototypePath.steps
if(!ops.length&&!steps.length&&/^(WEB-0[1-4]|HTTP-01)$/.test(id)){
if(!real||s.settings.environment!=='测试环境'||file!=='--confirmed')throw Error('门户检查需要明确确认后使用 live')
let old=new (require('node:sqlite').DatabaseSync)(require('path').resolve(__dirname,'../../dsh-testbench-data/cases.db'),{readOnly:true})
let x=JSON.parse(old.prepare('select data from state').get().data).cases.find(a=>a.id===c.legacy);old.close()
if(!x||!x.URL.startsWith('https://tec.vlanddigital.com/model-hub-admin/')||x.步骤!==c.steps||x.预期结果!==c.expected)throw Error('原始步骤已变更，请重新绑定')
if(id==='HTTP-01'){let r=await fetch(x.URL,{redirect:'error',signal:AbortSignal.timeout(12000)});if(r.status!==200)throw Error('HTTP '+r.status);return ['HTTP 200']}
let b=await chromium.launch({channel:'msedge'})
try{let page=await b.newPage();page.setDefaultTimeout(15000);await page.goto(x.URL,{waitUntil:'domcontentloaded'})
for(let line of x.自动化步骤.split('\n')){let l=page.locator(line.slice(3));if(line.startsWith('可见 '))await l.waitFor();else if(line.startsWith('点击 '))await l.click();else throw Error('未识别步骤')}
await page.getByText(x.包含文本).first().waitFor();return [x.步骤,x.包含文本]}finally{await b.close()}
}
if(!ops.length&&!steps.length)throw Error('未配置路径或链路')
if(real&&(s.settings.environment!=='测试环境'||file!=='--confirmed'))throw Error('仅支持已确认的测试环境')
if(real){
if(id==='SMK-05')throw Error('跨角色审核与开通尚未绑定，请使用执行前检查或人工执行')
if(ops.length&&!require('./execution.cjs').apiRoot(s.settings))throw Error('设置中缺少已核实的测试接口基础地址')
if(ops.some(o=>!Object.keys(plan.api?.[o]?.expect||{}).length))throw Error('部分接口尚未绑定响应断言，未发出请求')
if(steps.some((x,i)=>{let b=plan.ui?.[i];return !b?.visible||b.html||b.path!==x.path||b.action!==x.action||(!i&&!b.navigate)}))throw Error('请先补全真实原型步骤选择器、起始导航和断言，未发出请求')
}
const materials=require('./fixture-input.cjs').prepare(c,s.settings,real)
const {nameOf}=require('./fixture-refs.cjs')
const fieldValue=x=>{
  if(typeof x!=='string')return x
  if(nameOf(x)&&materials)return materials.value(x)
  return x.replace(/\{\{\s*([\w.]+)\s*\}\}/g,(m,key)=>{
    if(nameOf(m)){
      if(!materials)throw Error('未绑定资料字段')
      return materials.value(m)
    }
    return resolve('{{'+key+'}}',vars)
  })
}
let browser
try{
for(let op of ops){
let [method,p]=op.split(' '),spec=plan.api?.[op],data
if(real){
if(!spec?.expect||!Object.keys(spec.expect).length)throw Error('缺少响应断言 '+op)
let url=new URL(require('./execution.cjs').apiRoot(s.settings).replace(/\/$/,'')+'/'+resolve(spec.path||p,vars).replace(/^\//,''))
if(url.origin!=='https://tec.vlanddigital.com'||!['GET','POST','PUT','PATCH','DELETE'].includes(method))throw Error('测试地址或方法不符')
let r=await fetch(url,{method,redirect:'error',signal:AbortSignal.timeout(15000),headers:{'content-type':'application/json',...(process.env.DSH_TEST_TOKEN?{Authorization:'Bearer '+process.env.DSH_TEST_TOKEN}:{})},body:spec.body?JSON.stringify(spec.body,(_,v)=>fieldValue(v)):undefined})
if(r.status!==(spec.status||200))throw Error(op+' HTTP '+r.status)
data=await r.json()
}else{if(!Object.hasOwn(mock,op))throw Error('缺少模拟数据 '+op);data=mock[op]}
for(let [k,v] of Object.entries(spec?.expect||{})){if(JSON.stringify(k.split('.').reduce((a,b)=>a?.[b],data))!==JSON.stringify(v))throw Error('断言不符 '+op+' '+k)}
vars[spec?.as||'previous']=data;log.push(op)
}
if(!real&&cmd==='example'){
const ex=require('./examples.cjs')
for(let [i,st] of steps.entries()){
const b=ex.bindings.ui[i]
if(!b||st.path!==b.path||st.action!==b.action)throw Error('示例操作与当前路径不一致')
require('./offline.cjs')(b.html,b,vars,resolve);log.push(st.title+' 离线 DOM 断言通过')}
return log}
if(steps.length&& (real||plan.ui?.length)){
browser=await chromium.launch({channel:'msedge'});let page=await browser.newPage({serviceWorkers:'block'});page.setDefaultTimeout(9000)
let origin=new URL(s.settings.prototypeUrl).origin
if(real&&!['https://modelhub.sergyyang.xyz','https://tec.vlanddigital.com'].includes(origin))throw Error('原型域名未确认')
await page.route('**/*',route=>real&&new URL(route.request().url()).origin===origin?route.continue():route.abort())
for(let [i,st] of steps.entries()){
let b=plan.ui?.[i]
if(!st.path||!st.action)throw Error('空操作路径')
if(!real&&!b){log.push('仅核对路径，未操作 '+st.title);continue}
if(!b||b.action!==st.action||b.path!==st.path)throw Error('需绑定第 '+(i+1)+' 步的原型和操作')
if(real&&b.navigate){let u=new URL(st.path,s.settings.prototypeUrl);if(u.origin!==origin)throw Error('跨域');await page.goto(u.href,{waitUntil:'domcontentloaded'})}
if(!real&&b.html)await page.setContent(b.html)
if(!b.visible)throw Error('缺少可见性断言')
for(let a of b.actions||[]){let l=page.locator(a.selector);if(a.type==='click')await l.click();else if(a.type==='fill'||a.type==='upload'){
  if(materials&&new URL(page.url()).origin!=='https://tec.vlanddigital.com')throw Error('填写资料前页面已切换，停止执行')
  if(a.type==='upload')await l.setInputFiles(materials.file(a.value))
  else await l.fill(fieldValue(a.value))
}else throw Error('未知动作')}
await page.locator(b.visible).waitFor({state:'visible'});log.push(st.title+' '+st.action)
}}
if(!real&&!plan.ui?.length)for(let st of steps){if(!st.path||!st.action)throw Error('缺少路径');log.push('仅核对路径，未操作 '+st.title)}
return log
}catch(e){
  if(materials)throw Error('引用资料的步骤执行失败，已隐藏输入内容。请核对操作路径、数据和断言')
  throw e
}finally{await browser?.close()}}
;(async()=>{
if(cmd==='fields')return out(require('./fixture-refs.cjs').catalog())
if(cmd==='list')return out(require('../src/catalog.ts').catalogCases(s.cases).filter(x=>!arg||(arg==='示例'&&x.id==='SMK-05')||[x.id,x.title,x.module,x.category].join(' ').includes(arg)).map(x=>[x.id,x.title,x.status]))
if(!c)throw Error('请选择用例或提供准确编号')
if(cmd==='fixtures')return out(require('./fixture-input.cjs').check(c))
if(cmd==='playwright'){
 const mode=process.argv[5]??'combined'
 if(file!=='--confirmed'||!require('./playwright/runner.cjs').allowed(id,mode))throw Error('请核对用例与执行方式，使用 playwright 编号 --confirmed ui|api|combined')
 const record=await require('./playwright/client.cjs').submit(id,mode)
 if(record.status!=='通过')process.exitCode=2
 return out(record)
}
if(cmd==='preflight'){
 const p=require('./flow.cjs').plan(c,s)
 return out(await require('./execution.cjs').preflight({id,rev:p.rev,version:p.version}))
}
if(cmd==='plan'||cmd==='ready'){
 const p=require('./flow.cjs').plan(c,s)
 if(id==='SMK-11')Object.assign(p,require('../src/smk11.mjs').inspect(c,require('../src/api-reference.json')))
 return out(p)
}
if(['scenario','probe'].includes(cmd)){
 const r=await require('./flow.cjs').run(id,cmd,s.rev)
 if(r.status!=='模拟通过')process.exitCode=2
 return out(r)
}
if(id==='SMK-11'&&cmd==='live'){
 const r=await require('./flow.cjs').run(id,'probe',s.rev)
 process.exitCode=2
 return out(r)
}
if(cmd==='example'){
if(id!=='SMK-11')throw Error('仅 SMK-11 有内置示例')
const ex=require('./examples.cjs')
mock={...ex.mock,...mock};c.bindings=ex.bindings
return out({mode:'离线演示，未操作平台',steps:await execute('mock')})
}
if(cmd==='get')return out({rev:s.rev,case:c,environment:s.settings.environment,webBase:s.settings.baseUrl,apiBase:require('./execution.cjs').apiRoot(s.settings),prototype:s.settings.prototypeUrl,mock:Object.fromEntries(c.apiChain.flatMap(a=>a.operations).filter(o=>Object.hasOwn(mock,o)).map(o=>[o,mock[o]]))})
if(cmd==='history')return out(db.prepare('select * from logs where id=? order by rowid desc limit 15').all(id))
if(cmd==='patch'){
let d=input();if(d.rev!==s.rev||d.id!==id)throw Error('版本或编号不一致')
for(let [k,v] of Object.entries(d.changes||{})){
if(!['title','module','priority','precondition','steps','expected','notes','apiChain','prototypePath','bindings','workflow'].includes(k))throw Error('不支持 '+k)
if(!['apiChain','prototypePath','bindings','workflow'].includes(k)&&typeof v!=='string')throw Error('需要文本')
c[k]=v}
if(d.mock){for(let k of Object.keys(d.mock))if(!/^(GET|POST|DELETE|PUT|PATCH|HEAD|OPTIONS|TRACE) \/\S*$/.test(k))throw Error('模拟数据键错误');s.settings.mockJson=JSON.stringify({...mock,...d.mock},null,2)}
let group=s.groups.find(x=>x.name===c.category);if(group&&!group.modules.includes(c.module))group.modules.push(c.module)
if(Object.keys(d.changes||{}).length){c.status='running';c.result=''}
return out({id,rev:save(s)})}
if(!['mock','live'].includes(cmd))throw Error('命令无效')
let record={mode:cmd,rev:s.rev},error
try{record.steps=await execute(cmd);record.result=cmd==='live'?'执行完成':'模拟完成，未计入真实结果'}catch(e){record.error=e.message.slice(0,400);error=e}
db.prepare('insert into logs values(?,?,?)').run(new Date().toISOString(),id,JSON.stringify(record))
if(cmd==='live'&&!error){c.status='passed';c.result='通过';save(s)}
out(record);if(error)process.exitCode=1
})().catch(e=>{console.error(e.message);process.exitCode=1})
