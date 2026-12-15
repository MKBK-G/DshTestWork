const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {verifyImages}=require('./smk07.cjs')
;(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true})
 try{
  const page=await browser.newPage()
  const png=await page.screenshot({clip:{x:0,y:0,width:2,height:2}})
  const url='https://example.org/a?sig=private'
  const responses=[]
  const fixture={evaluate:page.evaluate.bind(page),request:{get:async(target,options)=>{
   assert.equal(options.maxRedirects,0)
   const [status,bytes=png,type='application/octet-stream',location]=responses.shift()
   return {status:()=>status,body:async()=>bytes,headers:()=>({'content-type':type,location}),dispose:async()=>{}}
  }}}
  const test=(data={fileUrl:url})=>verifyImages(fixture,data)
  responses.push([302,null,null,'/b'],[200])
  assert.deepEqual(await test(),[url])
  responses.push([404],[200])
  await test()
  responses.push([403],[200])
  await test({fileUrl:url,originalUrl:'https://example.org/b'})
  responses.push([200,Buffer.from('broken'),'image/png'])
  await assert.rejects(test(),e=>e.message.includes('解码失败')&&!e.message.includes('private'))
  await assert.rejects(test({thumbnailUrl:url}),/缺少原图/)
  responses.push([302,null,null,'https://localhost/'])
  await assert.rejects(test(),/跨域/)
  assert.equal(responses.length,0)
  console.log('PASS offline Playwright image decoding, redirect, retry, original fallback, corrupt content, thumbnail, redaction')
 }finally{await browser.close()}
})()
