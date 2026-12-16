'use strict'
// Offline only. Exercise the desktop entry without saving to the workbench.
const assert=require('node:assert/strict')
const {chromium}=require('playwright'),{site}=require('./playwright/smk05.cjs')
process.env.STUDIO_TEST=':memory:'
const store=require('./store.cjs'),s=store.read(),id='SMK-10'
s.cases=[{
  "sequence": 9,
  "legacy": "SMK-10",
  "id": "SMK-10",
  "title": "余额/额度不足拦截、防重与加入「我的作品」",
  "category": "冒烟场景",
  "module": "企业端 AIGC 创作与我的作品",
  "priority": "P0",
  "date": "2026-12-10",
  "version": "",
  "status": "running",
  "precondition": "正常员工账号 + 余额/额度不足测试场景",
  "steps": "1. 在余额或个人/部门额度不足时点击生成\n2. 余额充足时对同一生成按钮快速连续双击\n3. 在已完成的图片/视频记录点击「添加到我的作品」→ 选择目标文件夹（或全部作品）→「确认添加」→ 进入「我的作品」查看与删除\n\n分阶段核验（按本轮对象关联）\n1. 建立低额度与充足余额两组基线\n2. 分开核对图片和视频不足拦截；前端拦截时不得发请求\n3. 换足额资料，快速双击并核对单次受理与扣费\n4. 从成功图片记录选择文件夹并加入作品\n5. 视频分支按原视频编号核对加入状态\n6. 仅移出本轮作品，再查原图和视频及余额",
  "expected": "1. 余额/额度不足时弹出明确原因提示并拦截，不创建收费任务、不扣费\n2. 快速双击仅生成 1 条任务、扣费 1 次\n3. 手动添加后「我的作品」可见，按钮变为已加入态；从「我的作品」删除仅移出作品库，原生成记录保留且不退积分（`[待核对：若手动加入版我的作品未上线，按实际作品列表核对]`）",
  "result": "",
  "notes": "我的作品暂未开发",
  "apiChain": [
    {
      "label": "建立低额度与充足余额两组基线",
      "operations": [
        "GET /enterprise/quota/statistics",
        "GET /enterprise/costCenter/recharge/statistics"
      ],
      "note": "生成"
    },
    {
      "label": "分开核对图片和视频不足拦截；前端拦截时不得发请求",
      "operations": [
        "POST /enterprise/gen/image/generate",
        "POST /enterprise/gen/video/submit",
        "GET /enterprise/quota/statistics",
        "GET /enterprise/costCenter/recharge/statistics"
      ],
      "note": "不足"
    },
    {
      "label": "换足额资料，快速双击并核对单次受理与扣费",
      "operations": [
        "POST /enterprise/gen/image/generate",
        "POST /enterprise/record/image/page",
        "GET /enterprise/costCenter/recharge/statistics"
      ],
      "note": "生成记录"
    },
    {
      "label": "从成功图片记录选择文件夹并加入作品",
      "operations": [
        "POST /enterprise/record/image/page"
      ],
      "note": "已加入"
    },
    {
      "label": "视频分支按原视频编号核对加入状态",
      "operations": [
        "POST /enterprise/record/video/page"
      ],
      "note": "已加入"
    },
    {
      "label": "仅移出本轮作品，再查原图和视频及余额",
      "operations": [
        "POST /enterprise/record/image/page",
        "POST /enterprise/record/video/page",
        "GET /enterprise/costCenter/recharge/statistics"
      ],
      "note": "我的作品"
    }
  ],
  "prototypePath": {
    "steps": [
      {
        "title": "企业端 / AI 图片生成",
        "path": "企业端/3AI图片生成-prototype.html",
        "role": "biz",
        "action": "建立低额度与充足余额两组基线",
        "stage": 1
      },
      {
        "title": "企业端 / AI 图片生成",
        "path": "企业端/3AI图片生成-prototype.html",
        "role": "biz",
        "action": "分开核对图片和视频不足拦截；前端拦截时不得发请求",
        "stage": 2
      },
      {
        "title": "企业端 / AI 图片生成",
        "path": "企业端/3AI图片生成-prototype.html",
        "role": "biz",
        "action": "换足额资料，快速双击并核对单次受理与扣费",
        "stage": 3
      },
      {
        "title": "企业端 / 图片生成记录",
        "path": "企业端/4图片生成记录-prototype.html",
        "role": "biz",
        "action": "从成功图片记录选择文件夹并加入作品",
        "stage": 4
      },
      {
        "title": "企业端 / 视频生成记录",
        "path": "企业端/6视频生成记录-prototype.html",
        "role": "biz",
        "action": "视频分支按原视频编号核对加入状态",
        "stage": 5
      },
      {
        "title": "企业端 / 我的作品",
        "path": "企业端/8我的作品-prototype.html",
        "role": "biz",
        "action": "仅移出本轮作品，再查原图和视频及余额",
        "stage": 6
      }
    ],
    "note": "原型展示作品流程，但用例备注记录该功能暂未开发；生成防重和扣费需在实际环境验证。"
  },
  "workflow": {
    "requirement": "原始冒烟用例、原型路径与本地接口文档。双击和作品移除使用隔离资产；作品接口未获文档确认",
    "data": "正常员工账号 + 余额/额度不足测试场景。指定资料优先；每轮生成一次 Mock，业务主键从同轮响应取得。",
    "assertions": "1. 余额/额度不足时弹出明确原因提示并拦截，不创建收费任务、不扣费\n2. 快速双击仅生成 1 条任务、扣费 1 次\n3. 手动添加后「我的作品」可见，按钮变为已加入态；从「我的作品」删除仅移出作品库，原生成记录保留且不退积分（`[待核对：若手动加入版我的作品未上线，按实际作品列表核对]`）。缺证据阻塞；按节点保留重复查询，回查不得混用其他对象。",
    "cleanup": "双击和作品移除使用隔离资产；作品接口未获文档确认。保存操作前快照；仅恢复本轮有创建或变更证据的对象并回查。"
  }
}]
s.settings.baseUrl=site;s.settings.environment='测试环境'
store.read=()=>structuredClone(s)
require('./flow.cjs').log=record=>{trialRecords.push(record);return record}
const trialRecords=[]
store.save=(_,record)=>{trialRecords.push(record)}
const runner=require('./playwright/runner.cjs'),draft=runner.analyze(id,'generate')
s.cases[0].automationScripts=draft
const info=runner.analyze(id,'validate',draft)
const accounts={enterprise:{username:'fixture',password:'offline'}}
async function main(){
 const browser=await chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true})
 let scenario,starts=0
 chromium.launch=async()=>({
  close:async()=>{},
  async newPage(options){
   starts++
   const p=await browser.newPage(options),ctx=p.context()
   const install=ctx.route.bind(ctx)
   ctx.route=async(pattern,guard)=>install(pattern,route=>guard({
    request:()=>route.request(),abort:()=>route.abort(),
    continue:()=>{
     const url=route.request().url()
     let body
     if(url===site+'login')body='<input placeholder="请输入手机号"><input placeholder="请输入登录密码"><button onclick="location.href=\'./navigation/workbench\'">登录</button>'
     else if(url===site+'navigation/workbench')body=scenario==='missing'?'<div hidden>工作台</div>':scenario==='link'?'<nav><a href="./workbench">工作台</a></nav>':'<div role="menuitem">工作台</div>'
     else if(url===site+'enterprise-aigc/imageAI')body=scenario==='page-error'?'<div class="el-message--error">错误</div>AI 图片生成':'<h1>AI 图片生成</h1>'
     else return route.abort()
     return route.fulfill({contentType:'text/html;charset=utf-8',body})
    }
   }))
   p.request.fetch=async url=>{
    assert.match(url,/statistics/)
    return {status:()=>scenario==='api-error'?500:200,json:async()=>({code:200,data:[]}),dispose:async()=>{}}
   }
   const timeout=p.setDefaultTimeout.bind(p)
   p.setDefaultTimeout=()=>timeout(1500)
   return p
  }
 })
 try{
 for(const [name,mode,pattern] of [['missing','ui',/核对登录后菜单未完成/],['page-error','combined',/UI-1/],['api-error','api',/1\.1/],['link','ui',/只读前置/],['normal','api',/只读前置/],['normal','combined',/只读前置/],['no-account','combined',/UI-1|账号/]]){
  scenario=name
  const {version,scriptId}=info
  const req={id,version,scriptId,rev:s.rev,action:mode==='combined'?'trial':'start',draft,mode,accounts:name==='no-account'?{}:accounts}
  const before=starts
  assert.throws(()=>runner.begin(req),/授权/)
  assert.equal(starts,before)
  req.approval={id,version,scriptId,phase:req.action,mode,effects:info.effects[mode]}
  const r=await runner.begin(req).finish
  assert.equal(r.status,'阻塞')
  assert.match(r.evidence,pattern)
  if(name==='no-account')assert.equal(starts,before)
  if(name==='normal'||name==='link')assert.ok(r.checks.length>1)
  console.log(name,mode,r.evidence)
 }
 assert.equal(trialRecords.length,7)
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
