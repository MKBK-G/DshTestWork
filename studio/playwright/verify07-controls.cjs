'use strict'
const assert=require('node:assert/strict')
const smk=require('./smk07.cjs')
const {chromium}=require('playwright')
async function main(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
 const page=await browser.newPage({serviceWorkers:'block'})
 const models=['hy-image-v3','hy-image-v3.5-preview'].map((modelName,i)=>({id:i+1,modelName,capability:'IMAGE',authorized:true,status:'LISTED'}))
 const html=`<div><strong>选择模型</strong><div class="el-select" id="select">hy-image-v3（预估5积分/张）</div></div>
 <textarea placeholder="提示词"></textarea>
 <div><span>尺寸</span><div class="el-select">1K（较快）</div></div>
 <div><span>比例</span><div class="el-select">1:1 正方形</div></div>
 <div><span>生成张数</span><input type="number" value="1" disabled></div>
 <div id="bill"></div><button id="submit">生成</button>
 <script>
 const models=${JSON.stringify(models)}
 const count=document.querySelector('input')
 let current=0
 function render(){
   const price=current?20:5
   select.textContent=models[current].modelName+'（预估'+price+'积分/张）'
   bill.textContent='预估消耗 '+(price*count.value)+' 积分 '+price+' 积分/张 x '+count.value+' 张'
 }
 render()
 count.oninput=render
 select.onclick=()=>setTimeout(()=>models.forEach((m,i)=>{
   const option=document.createElement('div')
   option.setAttribute('role','option')
   option.textContent=m.modelName+' 预估'+(i?20:5)+'积分/张'
   option.onclick=()=>{current=i;render();document.querySelectorAll('[role=option]').forEach(o=>o.remove())}
   document.body.appendChild(option)
 }),120)
 submit.onclick=()=>fetch('/model-hub-api/admin-api/enterprise/gen/image/generate',{method:'POST',body:JSON.stringify({modelId:current+1,n:1,size:'1024x1024',prompt:document.querySelector('textarea').value})}).catch(()=>{})
 </script>`
 let forwarded=0
 await page.route('**/*',r=>{
   if(r.request().method()==='POST'){forwarded++;return r.fulfill({json:{code:200}})}
   return r.fulfill({contentType:'text/html;charset=utf-8',body:html})
 })
 for(const fixed of [true,false]){
   await page.goto(smk.site+'enterprise-aigc/imageAI')
   if(!fixed)await page.locator('input').evaluate(e=>{e.disabled=false})
   const d={...smk.defaultConfig(),modelId:1},checks=[]
   assert.equal(await smk.prepareImage(page,d,models[0],{data:[{models}]},checks),5)
   console.log(checks)
   const btn=smk.generateButton(page,d)
   await assert.rejects(smk.submitImage(page,btn,{...d,modelId:2}),/拦截/)
   assert.equal(forwarded,Number(!fixed))
   assert.equal((await smk.submitImage(page,btn,d)).status(),200)
 }
 assert.equal(forwarded,2)
 console.log('PASS offline model, price, count, wrong model rejection, synthetic submit')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
