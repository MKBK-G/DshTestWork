'use strict'
const site='https://tec.vlanddigital.com/model-hub-admin/'
const api='https://tec.vlanddigital.com/model-hub-api/admin-api'
const roles=[
 ['operations','运营端','operation','机关管理','企业管理'],
 ['enterprise','企业端','navigation','工作台','成员管理'],
 ['government','政府端','government','数据大盘','企业信息查看']
]
const nodes=[
 ['GET','/login/public-key','登录公钥'],
 ['GET','/account/status','账号状态'],
 ['GET','/enterprise/workbench/statistics','企业统计'],
 ['POST','/government/dashboard/core-metrics','政府大盘']
]
class Mismatch extends Error{}
function assert(ok){if(!ok)throw new Mismatch()}
function verify(i,x){
 assert(x?.code===200)
 const d=x.data
 if(i===0)assert(typeof d?.publicKey==='string'&&d.publicKey.trim().length>0)
 if(i===1)assert(d?.canLogin===true)
 if(i===2)assert(Number.isFinite(d?.consumedPoints)&&d.consumedPoints>=0)
 if(i===3)assert(Number.isInteger(d?.totalCompanyCount)&&d.totalCompanyCount>=0)
}
async function checkApi(page,index,requests){
 const [method,path]=nodes[index]
 if(index>0&&!requests.has(index))await page.waitForRequest(r=>r.method()===method&&r.url().split('?')[0]===api+path,{timeout:8000}).catch(()=>{})
 const req=requests.get(index)
 if(index>0&&!req)throw Error('缺少本轮大盘查询参数')
 const response=await page.request.fetch(req||api+path,{method,maxRedirects:0,timeout:12000})
 try{
   if(response.status()===401||response.status()===403||response.status()>=500)throw Error('会话或环境异常')
   assert(response.status()===200)
   verify(index,await response.json())
 }finally{await response.dispose()}
}
async function run({accounts,mode,progress=()=>{},launch=()=>require('playwright').chromium.launch({channel:'msedge',headless:true})}){
 const checks=[]
 let browser,stage='三端测试账号'
 const step=s=>{stage=s;progress(s)}
 const pass=()=>checks.push(stage)
 try{
   for(const [key,label] of roles){
     step('请在设置中配置'+label+'测试账号和密码')
     if(!accounts?.[key]?.username?.trim()||!accounts[key].password)throw Error()
   }
   step('启动后台浏览器')
   browser=await launch()
   for(const [key,label,prefix,...menus] of roles){
     const ctx=await browser.newContext({serviceWorkers:'block',acceptDownloads:false})
     try{
       const page=await ctx.newPage(),requests=new Map()
       page.setDefaultTimeout(15000)
       await ctx.route('**/*',r=>{
         const u=new URL(r.request().url())
         return u.origin===new URL(site).origin&&!/\/(sms|verify-code|send-code)(\/|$)/i.test(u.pathname)?r.continue():r.abort()
       })
       page.on('request',req=>{
         const i=nodes.findIndex(([method,path])=>req.method()===method&&req.url().split('?')[0]===api+path)
         if(i>=0)requests.set(i,req)
       })
       let pageError=false
       page.on('pageerror',()=>{pageError=true})
       step(label+' · 门户首页与统一登录')
       const home=await page.goto(site,{waitUntil:'domcontentloaded'})
       if(!home?.ok())throw Error()
       await page.getByText('登录',{exact:true}).filter({visible:true}).first().click()
       await page.getByText('统一登录',{exact:true}).first().waitFor()
       await page.waitForURL(u=>u.href.startsWith(site)&&u.pathname==='/model-hub-admin/login')
       assert(!pageError)
       pass()
       if(mode!=='ui'){
         step(label+' · 登录公钥')
         await checkApi(page,0,requests);pass()
       }
       step(label+' · 登录和角色分流')
       await page.getByPlaceholder('请输入手机号',{exact:true}).fill(accounts[key].username)
       await page.getByPlaceholder('请输入登录密码',{exact:true}).fill(accounts[key].password)
       await page.getByRole('button',{name:'登录',exact:true}).click()
       const ready=async()=>{
         step(label+' · 等待 '+prefix+' 首页')
         await page.waitForURL(u=>u.href.startsWith(site+prefix+'/')&&(key!=='enterprise'||u.pathname.endsWith('/navigation/workbench')),{timeout:18000}).catch(async()=>{
           const msg=await page.locator('body').innerText()
           const issue=['密码错误','账号或密码','密码不正确','验证码','已停用','账号不存在','登录失败','未激活','修改密码','重置密码','选择企业'].find(x=>msg.includes(x))
           const part=new URL(page.url()).pathname.split('/').filter(x=>/^[a-zA-Z-]{2,25}$/.test(x)).slice(0,3).join('/')
           step(label+' · '+(issue||'分流未完成')+' · '+part)
           throw Error()
         })
         for(const name of menus){
           step(label+' · 菜单 '+name)
           await page.getByRole('menuitem',{name,exact:true}).filter({visible:true}).first().waitFor()
         }
         assert(page.url().startsWith(site+prefix+'/')&&!pageError)
       }
       await ready();step(label+' · 登录和角色分流');pass()
       if(mode!=='api'){
         step(label+' · 刷新后会话与菜单保持')
         const url=page.url().split(/[?#]/)[0]
         await page.reload({waitUntil:'domcontentloaded'})
         await ready()
         assert(page.url().split(/[?#]/)[0]===url);step(label+' · 刷新后会话与菜单保持');pass()
       }
       if(mode!=='ui'){
         for(const i of [1,...(key==='enterprise'?[2]:key==='government'?[3]:[])]){
           step(label+' · '+nodes[i][2])
           await checkApi(page,i,requests);pass()
         }
       }
     }finally{await ctx.close()}
   }
   return {status:'通过',checks,missing:[],evidence:'三端独立登录'+(mode==='api'?'':'、角色菜单与刷新保持')+(mode==='ui'?'':'、四类接口独立请求与业务断言')}
 }catch(e){
   return {status:e instanceof Mismatch?'失败':'阻塞',checks,missing:[stage],evidence:stage+(e instanceof Mismatch?' · 页面或业务断言不符':' · 请检查配置、会话、定位或请求条件')}
 }finally{await browser?.close().catch(()=>{})}
}
module.exports={run,verify,nodes,roles}