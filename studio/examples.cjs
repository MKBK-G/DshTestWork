const {caseApiChains,casePrototypePaths}=require('./seed.cjs')
const ops=caseApiChains['SMK-11'].flatMap(a=>a.operations)
const data=[['研发部'],[],{id:'mock-11',email:'qa@example.invalid'},{reset:true},{active:true},[{status:'sent'}]]
const mock=Object.fromEntries(ops.map((o,i)=>[o,{code:0,data:data[i]}]))
const html=[
'<form onsubmit="event.preventDefault();document.querySelector(\'#done\').hidden=false"><input id="name" required><input id="phone" required><input id="email" type="email" required><select><option>研发部</option></select><select><option>普通成员</option></select><button>添加并发送邮件</button></form><div hidden id="done">模拟已添加</div>',
'<button id="reset" onclick="this.textContent=\'已重置\'">重置密码</button><button id="state" onclick="this.textContent=this.textContent===\'停用\'?\'启用\':\'停用\'">停用</button>',
'<input id="email"><button onclick="if(document.querySelector(\'#email\').value===\'qa@example.invalid\')document.querySelector(\'output\').hidden=false">模拟登录</button><output hidden>工作台</output>',
'<button onclick="document.querySelector(\'output\').hidden=false">筛选已发送</button><output hidden>qa@example.invalid</output>']
const click=selector=>({type:'click',selector}),fill=(selector,value)=>({type:'fill',selector,value})
const actions=[[fill('#name','测试成员'),fill('#phone','00000000000'),fill('#email','{{employee.data.email}}'),click('button')],[click('#reset'),click('#state'),click('#state')],[fill('#email','{{employee.data.email}}'),click('button')],[click('button')]]
const ui=casePrototypePaths['SMK-11'].steps.map((s,i)=>({...s,html:html[i],actions:actions[i],visible:['#done','#reset:text-is("已重置")','output','output'][i]}))
module.exports={mock,bindings:{ui,api:Object.fromEntries(ops.map((o,i)=>[o,{as:i===2?'employee':'previous',expect:{code:0}}]))}}
