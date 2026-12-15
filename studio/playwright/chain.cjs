'use strict'
// 仅观察页面本轮请求。不记录请求头、正文、查询串或原始响应。
const base = 'https://tec.vlanddigital.com/model-hub-api/admin-api'
const nodes = [
  ['1.1','GET','/ops/government/statistics'],
  ['1.2','POST','/ops/government/page'],
  ['1.3','POST','/ops/government/add'],
  ['1.4','POST','/ops/government/page'],
  ['2.1','GET','/ops/account/page'],
  ['2.2','POST','/ops/account/add'],
  ['3.2','POST','/common/upload'],
  ['3.1','GET','/captchaImage'],
  ['3.3','POST','/potral/home/company/verify-code'],
  ['3.4','POST','/potral/home/company'],
  ['4.1','POST','/ops/companyEntryApply/page'],
  ['4.2','POST','/ops/companyEntryApply/audit'],
  ['5.1','GET','/ops/company/page'],
  ['5.2','POST','/ops/government/list'],
  ['5.3','GET','/ops/company/{id}'],
  ['5.4','POST','/ops/company/edit'],
  ['5.5','GET','/ops/company/{id}'],
  ['6.1','GET','/login/public-key'],
  ['6.2','GET','/government/company/page']
]
function watch(page, stage, log, api) {
  const plan=api?api.map(x=>[x.node,x.method,x.path]):nodes
  const pending = []
  let added = false, edited = false, companyId
  const observe = response => {
    const url = response.url().split('?')[0]
    const method = response.request().method()
    const match = url.match(/^https:\/\/tec\.vlanddigital\.com\/model-hub-api\/admin-api\/ops\/company\/(\d+)$/)
    const path = match ? '/ops/company/{id}' : url.slice(base.length)
    if (!url.startsWith(base + '/')) return
    const node = plan.find(([id,m,p]) => id.startsWith(stage+'.') && m===method && p===path)
    if (!node) return
    let id = node[0]
    if (id==='1.2' && added) id='1.4'
    if (id==='1.3') added=true
    if (id==='5.3') {
      if (edited) id='5.5'
      companyId ??= match[1]
    }
    if (id==='5.4') edited=true
    const event = {id, http:response.status(), business:false}
    if (match && match[1]!==companyId) event.changedId=true
    log.push(event)
    pending.push(response.json().then(body => { event.business=body?.code===(api?.find(x=>x.node===id)?.expect.code??200) }).catch(()=>{}))
  }
  page.on('response',observe)
  return async () => {
    page.off('response',observe)
    await Promise.all(pending)
  }
}
module.exports={nodes,watch}