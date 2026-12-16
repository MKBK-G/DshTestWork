'use strict'
const {chromium}=require('playwright'),assert=require('node:assert/strict')
const ui=require('./ui.cjs'),mock=require('./fixtures.cjs'),{analyze}=require('../runner.cjs')
async function main(){
 const browser=await chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true})
 try{
 const pages=new Map()
 for(const id of Object.keys(ui.spec)){
  const workflow=analyze(id,'generate'),{refs,rows}=mock.scenario(id)
  const driver={
   fields:x=>({'对象编号':refs.order+'-'+x.node}),
   async open(x){
    if(!pages.has(x.role)){
     const page=await browser.newPage({serviceWorkers:'block'})
     await page.context().route('**/*',route=>route.abort())
     page.setDefaultTimeout(2000)
     pages.set(x.role,page)
    }
    const page=pages.get(x.role)
    await page.setContent('<label>对象编号<input></label><button></button><h2></h2><div role="status"></div>')
    await page.evaluate(({label,record,marker,key})=>{
     const button=document.querySelector('button')
     button.textContent=label
     button.onclick=()=>{
      if(document.querySelector('input').value!==key)return
      button.onclick=null
      document.querySelector('h2').textContent=marker
      document.querySelector('[role=status]').textContent=JSON.stringify(record)
     }
    },{label:x.actions[0].selector,record:{actor:x.role,node:x.node,...rows[workflow.ui.indexOf(x)]},marker:x.visible,key:refs.order+'-'+x.node})
    return page
   },
   responses:x=>workflow.api.filter(n=>n.ui===x.node).map(mock.event)
  }
  const report=await ui.replay(workflow,driver,refs)
  const bad={...driver,responses:x=>driver.responses(x).slice(1)}
  await assert.rejects(ui.replay(workflow,bad,refs),/请求次数/)
  console.log(id,report)
 }
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
