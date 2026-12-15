const {chromium}=require('playwright')
const root='https://tec.vlanddigital.com/model-hub-admin/'
const target=root+'platform/mail-record'
const placeholder=/搜索收件邮箱/
const stamp=t=>Date.parse(t.replace(' ','T')+'+08:00')
let browser,page,busy=false,expiry
function match(rows,email,start,end){
 const selected=rows.filter(a=>a[1]?.toLowerCase().split(/\s+/).includes(email.toLowerCase())&&stamp(a[0])>=start&&stamp(a[0])<=end)
 const evidence=[]
 for(const a of selected){
  const text=a[2]+' '+a[3]
  const type=/初始密码|员工开通|添加员工|新增员工|员工账号开通|员工邀请/.test(text)?'新增':/密码重置|重置密码|重设密码/.test(text)?'重置':''
  if(!type)continue
  evidence.push({time:a[0],type,status:['发送成功','发送失败'].includes(a[5])?a[5]:'待确认'})
 }
 evidence.sort((a,b)=>stamp(a.time)-stamp(b.time))
 const checks=evidence.map(x=>[x.time,x.type,x.status].join(' · '))
 const ambiguous=new Set(evidence.map(x=>x.time)).size!==evidence.length
 const ok=!ambiguous&&evidence.length===3&&evidence.map(x=>x.type).join()==='新增,重置,重置'&&evidence.every(x=>x.status==='发送成功')
 return {checks,status:ok?'三条发送记录匹配':evidence.some(x=>x.status==='发送失败')?'发现发送失败':'待核对',missing:ok?[]:['需要本批次唯一的新增及两次重置成功记录，核对时间、分页、类型和重复项']}
}
async function scan(p,email,start){
 const field=p.getByPlaceholder(placeholder)
 await field.fill(email);await field.press('Enter')
 // 只读可见表格，不获取响应体或打开邮件正文。
 let prev='',stable=0,result
 for(let i=0;i<12;i++){
  await new Promise(resolve=>setTimeout(resolve,500))
  const rows=await p.locator('tbody tr:visible').evaluateAll(rs=>rs.map(r=>Array.from(r.querySelectorAll('td'),t=>t.innerText.trim())))
  result=match(rows,email,start,Date.now())
  const sig=JSON.stringify(result)
  stable=prev===sig?stable+1:0;prev=sig
  if(stable>=3&&result.checks.length)break
 }
 if(await field.inputValue()!==email||await p.locator('.el-loading-mask:visible').count())throw Error('页面未稳定')
 if(await p.locator('button.btn-next:visible:not([disabled]):not([aria-disabled=true]),.el-pager .number:visible:not(.is-active)').count()){
  result.status='待核对';result.missing=['搜索结果跨页，请缩小页面时间范围后复核']
 }
 return result
}
async function mail(x){
 if(busy)throw Error('正在核验邮件')
 busy=true
 try{
 if(!page||page.isClosed()){
  if(browser)await browser.close()
  browser=await chromium.launch({channel:'msedge',headless:false})
  page=await browser.newPage({serviceWorkers:'block'})
  page.setDefaultTimeout(6000)
  await page.goto(target,{waitUntil:'domcontentloaded',timeout:20000})
 }
 clearTimeout(expiry);expiry=setTimeout(()=>browser?.close().catch(()=>{}),900000);expiry.unref()
 await page.getByPlaceholder(placeholder).or(page.getByPlaceholder('请输入登录密码')).first().waitFor({timeout:10000})
 if(!page.url().startsWith(root))throw Error('环境错误')
 if(new URL(page.url()).pathname.endsWith('/login'))return {status:'等待运营端登录',checks:[],missing:['在独立 Edge 窗口登录运营端，再打开平台管理 → 邮件记录，返回工作台核验']}
 if(page.url().split(/[?#]/)[0]!==target)throw Error('请切换至邮件记录')
 if(!x.email)return {status:'邮件记录页面就绪',checks:[],missing:['填写测试邮箱和本轮开始时间']}
 const start=stamp(x.start.replace('T',' ')+(x.start.length===16?':00':''))
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email)||!(start>0&&start<=Date.now()))throw Error('请检查邮箱与时间')
 return await scan(page,x.email,start)
 }catch(e){return {status:'阻塞',checks:[],missing:['请确认测试环境、运营端登录、邮件记录页面、测试邮箱及北京时间']}}
 finally{busy=false}
}
module.exports={mail,scan,match,target}
