const {JSDOM}=require('jsdom')
module.exports=(html,b,vars,resolve)=>{
const dom=new JSDOM(html,{runScripts:'dangerously',url:'about:blank'})
try{
const doc=dom.window.document
const one=selector=>{let [css,text]=selector.split(':text-is('),l=doc.querySelectorAll(css)
if(l.length!==1||text&&l[0].textContent!==JSON.parse(text.slice(0,-1)))throw Error('元素不符合预期 '+selector)
return l[0]}
for(let a of b.actions){let e=one(a.selector);if(a.type==='click')e.click();else e.value=resolve(a.value,vars)}
if(one(b.visible).closest('[hidden]'))throw Error('目标不可见')
}finally{dom.window.close()}
}
