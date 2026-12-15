// Default values are resolved per run, never written back as user-supplied values.
const {createHmac,randomBytes,randomUUID}=require('node:crypto')
const seed=randomBytes(32)
const surnames='赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦许何刘张黄徐林郭罗梁宋唐'
const names=['子涵','思远','佳宁','明宇','浩然','雨桐','文静','嘉欣','知行','一帆','晨曦','俊杰','梓萱','云舒','星辰','若琳','昕然','浩宇','嘉琪','明轩','欣怡','若晨','安宁','志明','宇航','晓晴','子墨','文博','可欣','佳怡','云帆','泽宇']
function materialize(f,kind,runId,stored){
  if(!f.generate)return stored!==undefined&&stored!==''?stored:f.default
  const id=runId||randomUUID()
  const digest=createHmac('sha256',seed).update(JSON.stringify([id,kind,f.key])).digest()
  const number=(n,pos=0)=>digest.readUInt32BE(pos)%n
  switch(f.generate){
    case 'creditCode':{
      // Follow the credit code alphabet and checksum in the self-registration form.
      const chars='0123456789ABCDEFGHJKLMNPQRTUWXY'
      const weights=[1,3,9,27,19,26,16,17,20,29,25,13,8,24,10,30,28]
      const region='110105'
      const base='91'+region+Array.from({length:9},(_,i)=>chars[digest[i]%31]).join('')
      const sum=weights.reduce((n,w,i)=>n+w*chars.indexOf(base[i]),0)
      return base+chars[(31-sum%31)%31]
    }
    case 'phone':return '1'+(3+number(7))+String(number(1000000000,4)).padStart(9,'0')
    case 'email':return 'workbench+'+(100000+number(900000))+'@example.invalid'
    case 'contact':return surnames[number(surnames.length)]+names[number(names.length,4)]
    default:return f.generate+(10000+number(90000))
  }
}
// Only consider expressly labelled values. Never infer contact data from a login ID,
// an unrelated role's address, notification history, or a string of arbitrary digits.
function contacts(c,refs){
  const values={},kinds={company:'企业',employee:'员工',agency:'机关',apply:'自主入驻'}
  const text=[c.precondition,c.steps,c.notes].filter(Boolean).join('\n')
  const parts=text.split(/[\n，,；;。]/)
  const wanted=new Set(refs)
  for(const key of ['phone','email']){
    const target=Object.keys(kinds).filter(k=>wanted.has('mock.'+k+'.'+key))
    if(!target.length)continue
    const label=key==='phone'?'(?:手机号码?|联系电话|电话)':'(?:电子邮箱|邮箱地址|邮箱|邮件地址|email)'
    const literal=key==='phone'?'(1[3-9]\\d{9}|0\\d{2,3}-?\\d{7,8})(?!\\d)':'([a-z0-9._%+-]+@[a-z0-9.-]+\\.[a-z]{2,})'
    const pattern=new RegExp('(?:^|[\\s，,；;。])(?:(自主入驻|入驻|机关|企业|员工)(?:的)?(?:联系人)?)?\\s*(?:指定|测试|默认)?'+label+'\\s*(?:为|使用|填写|指定为|填入|[:：=])?\\s*[「“"\\x27]?'+literal,'gi')
    for(const line of parts){
      for(const m of line.trim().matchAll(pattern)){
        const role=m[1]==='入驻'?'自主入驻':m[1]
        const k=role?target.find(k=>kinds[k]===role):target.length===1?target[0]:null
        if(!k){
          if(!role)throw Error('请为用例中的手机号或邮箱标明所属对象')
          continue
        }
        const ref='mock.'+k+'.'+key
        if(values[ref]&&values[ref]!==m[2])throw Error('用例中有多个不同的'+kinds[k]+(key==='phone'?'手机号':'邮箱')+'，请明确本次使用的值')
        values[ref]=m[2]
      }
    }
  }
  return values
}
module.exports={materialize,contacts}
