process.env.STUDIO_TEST = ':memory:'
const {chromium} = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const state = require('./store.cjs').read()
const origin = 'http://127.0.0.1:38474'
async function test() {
  const browser = await chromium.launch({channel:'msedge', headless:true})
  try {
    const page = await browser.newPage({viewport:{width:1360,height:900}})
    page.setDefaultTimeout(3500)
    const bug = id => {
      const c = state.cases.find(x=>x.id===id)
      return {...c, id:'BUG-'+id, sourceId:id, status:'open'}
    }
    state.bugs = ['SMK-01','SMK-05','SMK-21'].map(bug)
    state.cases[0].category = '运营端'
    const errors = []
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*', r=>{
      const url = new URL(r.request().url())
      if(url.origin!==origin)return r.abort()
      if(url.pathname==='/load')return r.fulfill({json:state})
      if(url.pathname==='/save')errors.push('unexpected save')
      if(r.request().method()!=='GET')return r.fulfill({json:0})
      return r.fulfill({path:path.join(__dirname,'dist',url.pathname==='/'?'index.html':url.pathname)})
    })
    await page.goto(origin)
    const rows = page.locator('.case-row')
    const check = async (total,example) => {
      await page.locator('.module-group-heading').first().waitFor()
      assert.deepEqual(await page.locator('.module-group-heading .module-count').allTextContents(),
        ['0','0','0',String(total),'0','0',String(example)])
      assert.equal(await rows.count(),total)
    }
    const pull = async name=>{
      await page.getByLabel('选择'+name+'的全部模块',{exact:true}).check()
      await page.locator('.pull').click()
    }
    await check(20,1)
    await pull('示例')
    assert.equal(await rows.count(),1)
    assert.match(await rows.first().innerText(),/SMK-05/)
    await page.locator('.rail [aria-label="缺陷"]').click()
    await check(2,1)
    await pull('示例')
    assert.equal(await rows.count(),1)
    assert.match(await rows.first().innerText(),/BUG-SMK-05/)
    await pull('冒烟场景')
    await check(2,1)
    await page.locator('.rail [aria-label="测试用例"]').click()
    assert.equal(await rows.count(),1)
    await pull('冒烟场景')
    await check(20,1)
    state.bugs = [bug('SMK-21')]
    await page.reload()
    await page.locator('.rail [aria-label="缺陷"]').click()
    await check(0,0)
    assert.deepEqual(errors,[])
    console.log('PASS smoke cases, bugs, empty folders, example, independent filters, no writes')
  } finally {await browser.close()}
}
test().catch(e=>{console.error(e.message.slice(0,350));process.exitCode=1})
