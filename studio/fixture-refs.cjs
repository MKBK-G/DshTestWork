// Named fields are public. Old dotted references resolve to the same key.
const types=require('../src/fixture-fields.json')
const refs=new Map([['DEFAULT_LICENSE','mock.license.file']])
for(const [k,g] of Object.entries(types))for(const f of g.fields){
  if(!f.token||refs.has(f.token))throw Error('字段名缺失或重复')
  refs.set(f.token,'mock.'+k+'.'+f.key)
}
// Keep pre-merge case references usable, without offering three duplicate fields.
const addressParts=['province','city','district']
for(const k of ['company','apply'])for(const part of addressParts)
  refs.set((k+'_'+part).toUpperCase(),'mock.'+k+'.'+part)
const canonical=name=>refs.get(name)||name
const pattern=/\{\{\s*(mock\.[\w.]+|(?:GOVER|EMPLOYEE|COMPANY|APPLY|DEFAULT)_[A-Z0-9_]+)\s*\}\}/g
const one=new RegExp('^'+pattern.source+'$')
const tokens=value=>Array.from(JSON.stringify(value??'').matchAll(pattern),m=>canonical(m[1]))
const nameOf=s=>typeof s==='string'?canonical(s.match(one)?.[1]):undefined
const isFile=name=>['mock.company.license','mock.apply.license','mock.license.file'].includes(name)
const publicKeys=new Map([...refs].map(([name,ref])=>[ref,'{{'+name+'}}']))
const publicName=key=>isFile(key)?'{{DEFAULT_LICENSE}}':publicKeys.get(canonical(key))
function catalog(){
 const groups=Object.values(types).map(group=>[group.title,Object.fromEntries(group.fields.map(f=>[f.label,'{{'+f.token+'}}']))])
 return {...Object.fromEntries(groups),'默认营业执照':'{{DEFAULT_LICENSE}}'}
}
module.exports={addressParts,publicName,catalog,canonical,pattern,tokens,nameOf,isFile}
