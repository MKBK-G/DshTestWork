const fs=require('fs'),http=require('http'),{db,read,save}=require('./store.cjs')
const port=38473,origin='http://127.0.0.1:'+port,token=fs.readFileSync(__dirname+'/../key','utf8').trim()
http.createServer(async(q,r)=>{try{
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
if(q.url==='/load')v=read()
else if(q.url==='/save')v=save(x)
else if(q.url==='/select'){db.prepare('insert or replace into meta values(?,?)').run('active',JSON.stringify({id:x.id,time:Date.now()}));v=true}
else if(q.url==='/rev')v=db.prepare('select max(rev) n from versions').get().n
else throw Error('404')
r.end(JSON.stringify(v))
}catch(e){r.statusCode=400;r.end(e.message)}}).listen(port,'127.0.0.1')
