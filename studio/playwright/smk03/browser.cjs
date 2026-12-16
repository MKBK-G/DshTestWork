'use strict'
// Synthetic UI only. Every request is intercepted; no local credentials or service.
const {chromium}=require('playwright'),assert=require('node:assert/strict')
const ui=require('./ui.cjs'),api=require('./api.cjs'),{site}=require('../smk05.cjs')
const d={companyName:'离线样本',unifiedSocialCreditCode:'TEST12345678901234',industry:'软件',registeredProvince:'甲',registeredCity:'乙',districtCounty:'丙',contactName:'测试',contactPhone:'00000000000',contactEmail:'qa@example.invalid',file:{name:'mock.txt',mimeType:'text/plain',buffer:Buffer.from('fixture')}}
const item={...d,file:undefined,id:'841',companyId:'841',entryMode:'SELF_APPLY',auditStatus:'PENDING_REVIEW',applicationNo:'DEMO03'}
const form=`<header><button onclick="form1.hidden=false">申请入驻</button></header><footer>申请入驻</footer>
<div id="form1" hidden><input aria-label="企业名称"><input aria-label="统一社会信用代码">
${['所属行业','省','市','区'].map((t,i)=>'<select aria-label="'+t+'"><option>'+['软件','甲','乙','丙'][i]+'</option></select>').join('')}
<input type="file" onchange="fetch('/model-hub-api/admin-api/captchaImage')"><button onclick="document.querySelector('#two').hidden=false" disabled id="next">下一步</button>
<button onclick="upload()">模拟文件确认</button><span id="uploaded"></span></div>
<div id="two" hidden><input aria-label="联系人姓名"><input aria-label="手机号"><input aria-label="邮箱">
<button onclick="fetch('/model-hub-api/admin-api/captchaImage')">获取验证码</button>
<button onclick="post('/potral/home/company/verify-code',{mobile:'00000000000',captchaCode:'mock',captchaUuid:'challenge2'})">模拟人工确认</button>
<input aria-label="模拟短信"><input type="checkbox" aria-label="用户协议" id="a"><input type="checkbox" aria-label="免责声明" id="b">
<button disabled id="send">提交申请</button></div><div id="result"></div>
<button onclick="progressForm.hidden=false">查询申请进度</button>
<div hidden id="progressForm"><input aria-label="申请编号" id="keyword"><button onclick="lookup()">查询</button></div>
<script>
const base=${JSON.stringify(api.root)}
const post=(path,data)=>fetch(base+path,{method:'POST',body:JSON.stringify(data)})
async function upload(){let f=new FormData();f.append('file',document.querySelector('[type=file]').files[0]);await fetch(base+'/common/upload',{method:'POST',body:f});uploaded.innerText='上传成功';next.disabled=false}
a.onchange=b.onchange=()=>send.disabled=!(a.checked&&b.checked)
send.onclick=async()=>{const keys=${JSON.stringify(api.keys)}; const payload=Object.fromEntries([...document.querySelectorAll('[aria-label]')].slice(0,9).map((e,i)=>[keys[i],e.value]));await post('/potral/home/company',{...payload,businessLicense:'mock-file',smsCode:document.querySelector('[aria-label=模拟短信]').value});result.innerHTML='<span>申请编号：DEMO03</span><button onclick="window.copied=true">复制</button>'}
async function lookup(){let r=await fetch(base+'/potral/home/company/detail?keyword='+keyword.value);result.innerHTML='<div>'+(await r.json()).data.companyName+'</div><div>待审</div>'}
</script>`
const ops=`<input placeholder="搜索企业名称"><table><tbody></tbody></table><script>
document.querySelector('input').onkeydown=async e=>{if(e.key!=='Enter')return
let r=await fetch('${api.root+api.page}',{method:'POST',body:JSON.stringify({companyName:e.target.value})})
for(const x of (await r.json()).data)document.querySelector('tbody').innerHTML='<tr><td>'+x.companyName+'</td><td>'+x.unifiedSocialCreditCode+'</td><td>待审</td></tr>'}
</script>`
async function main(){
 const b=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await b.newPage({serviceWorkers:'block'}),o=await b.newPage({serviceWorkers:'block'})
  let index=0,problem
  for(const tab of [p,o]){
   tab.setDefaultTimeout(3000)
   await tab.route('**/*',async route=>{
    const q=route.request()
    if(q.isNavigationRequest()&&q.url()===(tab===p?site:site+'operation/enterprise'))return route.fulfill({contentType:'text/html; charset=utf-8',body:tab===p?form:ops})
    const n=api.nodes[index]
    if(!n||q.method()!==n.method||q.url().split('?')[0]!==api.root+n.path||((tab===o)!==(n.role==='ops'))){problem='unexpected';return route.abort()}
    index++
    const json={code:200}
    if(n.path===api.page){json.data=index===1?[]:[item];json.total=json.data.length}
    if(n.path==='/captchaImage')Object.assign(json,{uuid:index===2?'challenge1':'challenge2',img:'mock',captchaEnabled:true})
    if(index===6)json.data=42
    if(index===7)json.data=item
    await route.fulfill({json})
   })
  }
  const shared=require('../accounts.cjs')
  const flow={ui:ui.stages.map(selector=>({actions:[{selector}]}))}
  const args={workflow:flow,accounts:{operations:{username:'offline',password:'example'}},approved:true}
  ui.material=()=>({...d})
  shared.sessions=()=>({get:async role=>({page:role?o:p,api:{fetch:async(url,opt)=>{
    assert.equal(url,api.root+api.page);assert.equal(opt.data.companyName,d.companyName)
    return {status:()=>200,text:async()=>'{"code":200,"data":[],"total":0}',dispose:async()=>{}}
  }}}),close:async()=>{}})
  const ro=await ui.run(null,{...args,mode:'api'})
  assert.equal(ro.status,'阻塞');assert(ro.checks[0].includes('独立只读查重'))
  await ui.review(o,d,false)
  await ui.company(p,d)
  await assert.rejects(ui.finish(p,o,d,null,[]),/未写入/)
  assert.equal(index,1)
  for(const mode of ['ui','combined']){
  index=0
  const result=await ui.run(null,{...args,mode},{isolated:true,human:{uploadChallenge:true,validateUpload:t=>t.getByText('模拟文件确认').click(),uploadReference:async()=>'mock-file',
   validatePhone:t=>t.getByText('模拟人工确认').click(),enterSms:t=>t.getByLabel('模拟短信').fill('offline'),
   review:async(t,missing)=>{for(const k of ['用户协议','免责声明'])await t.getByLabel(k).setChecked(k!==missing)},
   copied:async t=>await t.evaluate(()=>window.copied)?'DEMO03':''}})
  assert.equal(result.status,'模拟完成',result.evidence)
  assert.equal(index,8);assert(!problem)
  }
  console.log('PASS offline Edge: 7 stages, 8 events, 2 contexts, no network')
 }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
