'use strict'
const {site}=require('../smk05.cjs'),api=require('./api.cjs')
const spec=require('./spec.json'),fs=require('node:fs'),path=require('node:path')
const assert=(ok,msg)=>{if(!ok)throw Error(msg)}
const buttons={
 '04':'查询申请进度|查询|查看详情|重新提交|查询|查询',
 '08':'视频生成|生成|下载视频|查询|消耗明细|用量分析|查询|毛利分析|对账管理',
 10:'图片生成|生成|生成|加入作品|加入作品|移出作品',
 11:'查询|添加员工|查询|登录|重置密码|查询|重置密码|查询|登录|停用|登录|启用|登录',
 12:'新增部门|编辑|保存|模型广场|保存|模型广场',
 13:'查询|保存|费用中心|生成|保存|生成',
 14:'查询|我的 API|批量开通|我的 API|重置|我的 API|停用|我的 API',
 15:'接入文档|发送|查询|消耗明细|本人用量|发送',
 16:'余额与充值|提交|查询|查询',17:'费用中心|查看详情|确认到账|查询|刷新',
 18:'驳回|确认驳回|重新提交|确认到账|刷新',19:'查询|确认调整|查询|确认调整',
 20:'新增机关|查询|新增企业|停用|登录|启用|登录'
}
// Isolated DOM replay. The fixture driver supplies state, never credentials or URLs.
async function replay(workflow,driver,refs){
 const events=[]
 for(const x of workflow.ui){
  const page=await driver.open(x)
  assert(page.url()==='about:blank','仅允许隔离页面')
  for(const [label,value] of Object.entries(driver.fields(x)))await page.getByLabel(label,{exact:true}).fill(String(value))
  const target=await unique(page.getByRole('button',{name:x.actions[0].selector,exact:true}))
  if(x.instruction.includes('双击'))await target.dblclick()
  else await target.click()
  await observe(page,x)
  const actual=JSON.parse(await page.getByRole('status').innerText())
  evidence(x,actual,refs)
  events.push(...await driver.responses(x))
 }
 api.verifyTrace(workflow.api,events)
 return {pages:workflow.ui.length,events:events.length}
}
function generate(c,p,ui,requests){
 const plan=spec[c.id],controls=buttons[c.id.slice(-2)].split('|')
 assert(controls.length===ui.length,'页面操作数量不符')
 assert(plan.version===p.version&&plan.rules.length===ui.length,'用例或环境版本变化，请复核专用脚本')
 plan.rules.forEach((r,i)=>{
  const x=ui[i]
  x.url=r.path===null?'':site+r.path
  x.visible=r.screen
  x.actions=[{type:'stage',selector:controls[i],menu:r.menu,role:r.role,operation:x.instruction,assert:r.assertions}]
 })
 const nodes=requests.map(x=>{
  const i=plan.rules.findIndex(r=>r.stage===Number(x.node.split('.')[0]))
  return api.describe(c,x,plan.rules[i],ui[i].node)
 })
 ui[0].source=fs.readFileSync(__filename,'utf8')
 nodes[0].source=fs.readFileSync(path.join(__dirname,'api.cjs'),'utf8')
 return {version:p.version,ui,api:nodes}
}
function evidence(x,actual,refs){
 assert(actual?.node===x.node&&actual.actor===x.role,x.node+' 页面或角色不一致')
 for(const pair of x.actions[0].assert.split(' ')){
  const [k,rule]=pair.split('='),v=actual[k]
  const expect=rule[0]==='$'?refs[rule.slice(1)]:/^(\d+|true|false)$/.test(rule)?JSON.parse(rule):rule
  assert(v!=null&&expect!=null&&(rule==='positive'?typeof v==='number'&&v>0:rule==='nonempty'?typeof v==='string'&&v.trim():v===expect),x.node+' 断言未满足 '+k)
 }
}
async function unique(loc){
 const target=loc.filter({visible:true})
 await target.first().waitFor({state:'visible',timeout:12000})
 assert(await target.count()===1,'定位不唯一')
 return target
}
async function navigate(page,x){
 if(x.url){
  assert(x.url.startsWith(site),'站点不符')
  const response=await page.goto(x.url,{waitUntil:'domcontentloaded'})
  assert(response?.ok(),'页面加载失败')
 }else{
  await (await unique(page.getByText(x.actions[0].menu,{exact:true}))).click()
 }
 if(x.role==='portal'&&x.page==='门户首页'){
  const links=page.getByText('查询申请进度',{exact:true}).filter({visible:true})
  await links.first().waitFor()
  await (await unique(await links.count()===1?links:page.locator('header').getByText('查询申请进度',{exact:true}))).click()
 }
 await page.locator('.el-loading-mask:visible').first().waitFor({state:'hidden',timeout:15000})
 assert(!page.url().includes('/login')||x.role==='employee','会话失效')
}
async function observe(page,x){
 await page.getByText(x.visible,{exact:false}).filter({visible:true}).first().waitFor({state:'visible',timeout:12000})
 assert(!await page.locator('.el-message--error:visible').count(),'出现页面错误')
}
function rulesFor(workflow){
 const allowed=new Set(workflow.api.filter(n=>n.method==='POST'&&n.kind==='query'&&api.reads.has(n.path)).map(n=>n.path))
 return {readPost:[...allowed].map(x=>new RegExp('^'+x+'$'))}
}
const account=r=>({ops:'operations',biz:'enterprise',portal:''})[r]
// The live entry only checks safely accessible reads. Never infer a business result from a loaded page.
async function run({workflow,accounts,mode,progress,approved}){
 let pool,at='授权'
 const checks=[],missing=[]
 try{
  assert(approved,'未授权')
  pool=require('../accounts.cjs').sessions(accounts,api.root,progress,rulesFor(workflow))
  if(mode!=='api'){
   const seen=new Set()
   for(const x of workflow.ui){
    const role=account(x.role)
    if(role===undefined||!x.url||seen.has(x.url))continue
    seen.add(x.url);at=x.node+' '+x.page
    const {page}=await pool.get(role)
    await navigate(page,x)
    const marker=x.role==='portal'?x.visible:x.actions[0].menu
    await observe(page,{...x,visible:marker})
    checks.push(x.node+' 已打开页面，不代表业务完成')
   }
  }
  if(mode!=='ui'){
   for(const n of workflow.api){
    if(n.kind!=='query'||n.required.length||n.role!=='biz'&&n.role!=='ops'||!/(\/statistics|\/catalog|\/current|\/dept\/list)$/.test(n.path))continue
    if(workflow.api.some(a=>a.kind==='write'&&workflow.api.indexOf(a)<workflow.api.indexOf(n)))break
    at=n.node+' 只读前置查询'
    await api.query(n,await pool.get(account(n.role)),{})
    checks.push(at+' HTTP 和业务响应已核对')
   }
  }
  missing.push('仅完成可用的只读前置检查；缺本轮业务对象、操作授权与写后证据，未执行写入')
 }catch{missing.push(at+'：请核对角色、资料、定位、权限或响应')}
 finally{await pool?.close()}
 return {status:'阻塞',checks,missing,events:[],evidence:missing[0]}
}
module.exports={replay,generate,evidence,navigate,observe,run,rulesFor,spec}
