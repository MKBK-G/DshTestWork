process.env.STUDIO_TEST=':memory:'
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'dsh-reload-'))
async function test(){
 const lib=path.join(tmp,'studio','playwright')
 fs.mkdirSync(lib,{recursive:true})
 fs.mkdirSync(path.join(tmp,'src'))
 fs.writeFileSync(path.join(tmp,'src/run-modes.json'),'{}')
 for(const name of ['server.cjs','runtime.cjs','authorization.cjs']){
   const src=path.join(__dirname,'playwright',name)
   if(fs.existsSync(src))fs.copyFileSync(src,path.join(lib,name))
 }
 const file=path.join(lib,'runner.cjs')
 fs.writeFileSync(file,"exports.analyze=()=>({error:'UI-1 字段格式有误'})")
 const secret=crypto.randomUUID()
 const server=require(path.join(lib,'server.cjs')).create(secret)
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
 try{
   async function analyze(){
     const body=JSON.stringify({action:'analyze',id:'SMK-06',nonce:crypto.randomUUID(),at:Date.now()})
     const proof=crypto.createHmac('sha256',secret).update('dsh-playwright-v1\n'+body).digest('hex')
     return new Promise((ok,fail)=>{
       const req=require('node:http').request({host:'127.0.0.1',port:server.address().port,path:'/playwright',method:'POST',
         headers:{host:'127.0.0.1:38475',origin:'http://127.0.0.1:38474','x-replay-proof':proof,'content-type':'application/json'}},res=>{
         let out='';res.on('data',c=>out+=c);res.on('end',()=>ok(JSON.parse(out)))
       })
       req.on('error',fail);req.end(body)
     })
   }
   assert.equal((await analyze()).error,'UI-1 字段格式有误')
   fs.writeFileSync(file,"exports.analyze=()=>({modes:['ui','api','combined']})")
   assert.deepEqual((await analyze()).modes,['ui','api','combined'])
   fs.writeFileSync(file,'broken(')
   assert.ok((await analyze()).error)
   fs.writeFileSync(file,"exports.analyze=()=>({modes:['api']})")
   assert.deepEqual((await analyze()).modes,['api'])
   console.log('PASS signed service detects new modules and recovers from partial update')
 }finally{server.close()}
}
test().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}))
