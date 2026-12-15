// Explicit case references, never infer a data requirement from title, module or case ID.
const {canonical,pattern,publicName,tokens,nameOf,isFile}=require('./fixture-refs.cjs')
function inputs(c){
  const refs=new Set(),plan=c.bindings||{}
  let withFile=false,hasUI=false
  for(const [i,op] of c.apiChain.flatMap(a=>a.operations).entries()){
    const spec=plan.nodes?.[i]??plan.api?.[op]
    if(tokens(spec?.path||op).length)throw Error('资料字段不能写入 URL')
    for(const r of tokens(spec?.body)){
      if(isFile(r))throw Error('营业执照请绑定到页面上传步骤')
      refs.add(r)
    }
  }
  for(const [i,step] of c.prototypePath.steps.entries()){
    const binding=plan.ui?.[i]
    if(tokens(step.path).length)throw Error('资料字段不能写入 URL')
    for(const a of binding?.actions||[]){
      if(a.type!=='fill'&&a.type!=='upload')continue
      if(a.type==='upload'&&!isFile(nameOf(a.value)))throw Error('请引用默认营业执照')
      for(const r of tokens(a.value)){
        if(isFile(r)&&a.type!=='upload')throw Error('营业执照需要文件上传动作')
        hasUI=true;refs.add(r)
        if(a.type==='upload')withFile=true
      }
    }
  }
  return {refs:[...refs],withFile,hasUI}
}
function check(c){
  const refs=[...new Set([...tokens([c.precondition,c.steps,c.expected]),...inputs(c).refs])]
  if(!refs.length)return {id:c.id,ready:[],missing:[]}
  const {data,missing}=require('./fixtures.cjs').command({op:'resolve',refs,entry:c})
  return {id:c.id,ready:[...new Set(Object.keys(data).map(publicName))],missing}
}
function prepare(c,settings,real){
  const {refs,hasUI,withFile}=inputs(c)
  if(!refs.length)return null
  if(!real||settings.environment!=='测试环境')throw Error('本机表单资料限已确认的测试环境使用，模拟请使用合成样本')
  if(hasUI&&new URL(settings.prototypeUrl).origin!=='https://tec.vlanddigital.com')throw Error('表单资料只允许填写到测试站')
  const {data,missing}=require('./fixtures.cjs').command({op:'resolve',refs,withFile,entry:c})
  if(missing.length)throw Error('请在 Mock 数据中补充 '+missing.join('、'))
  return {
    value(x){
      const r=nameOf(x)
      if(r&&Array.isArray(data[r]))return data[r]
      return typeof x==='string'?x.replace(pattern,(_,name)=>{
        const k=canonical(name)
        if(!Object.hasOwn(data,k)||typeof data[k]!=='string')throw Error('请核对资料字段类型')
        return data[k]
      }):x
    },
    file(token){
      const m=data[nameOf(token)]
      if(!m?.base64)throw Error('缺少默认营业执照')
      return {name:m.name,mimeType:m.mime,buffer:Buffer.from(m.base64,'base64')}
    }
  }
}
module.exports={check,prepare}
