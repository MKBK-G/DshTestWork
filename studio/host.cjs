const fs=require('fs'),http=require('http'),{db,read,save}=require('./store.cjs')
const port=38474,origin='http://127.0.0.1:'+port,token=fs.readFileSync(__dirname+'/../key','utf8').trim()
if(process.argv.includes('--playwright-only'))require('./playwright/server.cjs').listen(token)
else http.createServer(async(q,r)=>{try{
if(q.headers.host!=='127.0.0.1:'+port)throw Error('host')
r.setHeader('Cache-Control','no-store');r.setHeader('Referrer-Policy','no-referrer')
if(q.method==='GET'){
let file=q.url==='/'?'index.html':/^\/assets\/[\w.-]+\.(css|js)$/.test(q.url)?q.url.slice(1):null
if(!file)throw Error('404')
r.setHeader('Content-Type',({'js':'text/javascript','css':'text/css','html':'text/html'})[file.split('.').pop()]+'; charset=utf-8')
return r.end(fs.readFileSync(__dirname+'/dist/'+file))}
if(q.method!=='POST'||q.headers.origin!==origin||q.headers['x-key']!==token)throw Error('未授权')
let data=[],n=0;for await(const chunk of q){if((n+=chunk.length)>12000000)throw Error('过大');data.push(chunk)}
let x=JSON.parse(Buffer.concat(data)),v
if(q.url==='/mail-ui'){
 const s=read()
 if(x.id!=='SMK-11'||s.rev!==x.rev||s.settings.environment!=='测试环境')throw Error('请刷新版本并确认测试环境')
 const c=s.cases.find(a=>a.id===x.id)
 const a=await require('./mail-ui.cjs').mail(x)
 v={...a,mode:'运营端邮件页面',time:new Date().toISOString(),id:x.id,rev:s.rev,version:require('./flow.cjs').plan(c,s).version,runId:require('crypto').randomUUID()}
 db.prepare('insert into logs values(?,?,?)').run(v.time,x.id,JSON.stringify(v))
}
else if(q.url==='/query')v=await require('./execution.cjs').query(x)
else if(q.url==='/preflight')v=await require('./execution.cjs').preflight(x)
else if(q.url==='/manual')v=require('./execution.cjs').manual(x)
else if(q.url==='/history')v=require('./flow.cjs').history(x.id)
else if(q.url==='/plan'){let s=read();v=require('./flow.cjs').plan(s.cases.find(c=>c.id===x.id),s)}
else if(q.url==='/scenario'||q.url==='/probe')v=await require('./flow.cjs').run(x.id,q.url.slice(1),x.rev)
else if(q.url==='/account-vault')v=await require('./vault.cjs').load(db)
else if(q.url==='/settings-save'){
 const vault=await require('./vault.cjs').prepare(x.accounts,x.tag)
 const state=read()
 if(state.rev!==x.rev)throw Error('工作台已更新，请刷新后重试。')
 const {environment,baseUrl,prototypeUrl,docsUrl}=x.settings
 Object.assign(state.settings,{environment,baseUrl,prototypeUrl,docsUrl})
 v={rev:save(state,null,vault.write),tag:vault.tag}
}
else if(q.url==='/load')v=read()
else if(q.url==='/save')v=save(x)
else if(q.url==='/select'){db.prepare('insert or replace into meta values(?,?)').run('active',JSON.stringify({id:x.id,time:Date.now()}));v=true}
else if(q.url==='/rev')v=db.prepare('select max(rev) n from versions').get().n
else throw Error('404')
r.end(JSON.stringify(v))
}catch(e){r.statusCode=400;r.end(e.message)}}).listen(port,'127.0.0.1',()=>{const watch=require('./playwright/watch.cjs');watch.monitor();watch.launch().on('error',()=>{})})
