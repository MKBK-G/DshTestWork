const pages = {
  portal: ["门户首页", "门户首页-prototype.html"],
  login: ["门户 / 统一登录", "登录弹框.html"],
  apply: ["门户 / 企业入驻申请", "申请入驻弹框.html"],
  progress: ["门户 / 查询申请进度", "查询进度弹框.html"],
  workbench: ["企业端 / 员工工作台", "企业端/1企业端-工作台-prototype.html"],
  adminWorkbench: ["企业端 / 管理员工作台", "企业端/1企业端-管理员工作台-prototype.html"],
  text: ["企业端 / AI 文本生成", "企业端/2AI文本生成-prototype.html"],
  image: ["企业端 / AI 图片生成", "企业端/3AI图片生成-prototype.html"],
  imageRecords: ["企业端 / 图片生成记录", "企业端/4图片生成记录-prototype.html"],
  video: ["企业端 / AI 视频生成", "企业端/5AI视频生成-prototype.html"],
  videoRecords: ["企业端 / 视频生成记录", "企业端/6视频生成记录-prototype.html"],
  works: ["企业端 / 我的作品", "企业端/8我的作品-prototype.html"],
  members: ["企业端 / 成员管理", "企业端/9成员管理-prototype.html"],
  departments: ["企业端 / 部门管理", "企业端/10企业部门管理-prototype.html"],
  modelScope: ["企业端 / 模型范围控制", "企业端/11企业模型范围控制-prototype.html"],
  modelPlaza: ["企业端 / 企业模型广场", "企业端/7企业模型广场-prototype.html"],
  quotas: ["企业端 / 额度管理", "企业端/12企业额度管理-prototype.html"],
  cost: ["企业端 / 费用中心", "企业端/13企业费用中心-prototype.html"],
  usage: ["企业端 / 用量分析", "企业端/14企业用量分析-prototype.html"],
  calls: ["企业端 / 企业调用记录", "企业端/企业调用记录.html"],
  api: ["企业端 / API 管理", "企业端/16企业API管理-prototype.html"],
  myApi: ["企业端 / 我的 API", "企业端/17我的API-prototype.html"],
  dashboard: ["政府端 / 数据大盘", "政府端/政府数据大盘-prototype.html"],
  governmentCompanies: ["政府端 / 企业信息查看", "政府端/政府企业信息查看-prototype.html"],
  governmentUsage: ["政府端 / 模型用量统计", "政府端/政府模型用量统计-prototype.html"],
  governmentCosts: ["政府端 / 费用概览", "政府端/政府费用概览-prototype.html"],
  governmentAccounts: ["政府端 / 账号管理", "政府端/政府账号管理-prototype.html"],
  companies: ["运营端 / 政企服务 / 企业管理", "运营后台/1政企服务-企业管理.html"],
  agencies: ["运营端 / 政企服务 / 机关管理", "运营后台/1政企服务-机关管理.html"],
  models: ["运营端 / 供给管理 / 模型管理", "运营后台/2供给管理-模型管理.html"],
  apiModels: ["运营端 / 供给管理 / API 模型管理", "运营后台/2供给管理-API模型管理.html"],
  recharge: ["运营端 / 资金运营 / 充值管理", "运营后台/3资金运营-充值管理.html"],
  reconcile: ["运营端 / 资金运营 / 对账管理", "运营后台/3资金运营-对账管理.html"],
  ledger: ["运营端 / 资金运营 / 调用流水", "运营后台/3资金运营-调用流水.html"],
  grossProfit: ["运营端 / 资金运营 / 毛利分析", "运营后台/3资金运营-毛利分析.html"],
  adjustment: ["运营端 / 资金运营 / 积分调整", "运营后台/3资金运营-积分调整.html"],
  accounts: ["运营端 / 平台管理 / 账号管理", "运营后台/4平台管理-账号管理.html"],
  limits: ["运营端 / 平台管理 / 模型调用限流", "运营后台/4平台管理-模型调用限流.html"],
  mail: ["运营端 / 平台管理 / 邮件记录", "运营后台/4平台管理-邮件记录.html"],
} as const;

type PrototypeStep = { title: string; path: string; action: string };

function step(page: keyof typeof pages, action: string): PrototypeStep {
  const [title, path] = pages[page];
  return { title, path, action };
}

const generationChecks = [
  step("calls", "选择模型和时间 → 核对调用记录"),
  step("cost", "消耗明细 → 核对积分扣减"),
  step("usage", "选择相同时间范围及产品 → 核对用量"),
  step("ledger", "按模型与时间找到对应调用流水"),
  step("grossProfit", "模型毛利明细 → 核对同口径数据"),
  step("reconcile", "选择对应云厂商及账期 → 核对已同步账单（适用时）"),
];

export type PrototypePath = { steps: PrototypeStep[]; note?: string };

export const casePrototypePaths: Record<string, PrototypePath> = {
  "SMK-01": {
    steps: [
      step("portal", "点击页头「登录」"),
      step("login", "填写手机号与登录密码 → 登录 → 核对对应端入口"),
      step("workbench", "企业端入口 → 查看工作台"),
      step("companies", "运营端示例入口 → 查看企业管理"),
      step("dashboard", "政府端入口 → 查看数据大盘"),
    ],
    note: "三端页面是分别进入的分支；刷新后会话保持需在实际环境验证。",
  },
  "SMK-02": {
    steps: [
      step("portal", "点击「登录」"),
      step("login", "核对错误凭据提示 → 忘记密码 → 填绑定邮箱 → 获取验证码 → 确认重置"),
    ],
    note: "账号冻结和重置后的登录结果需使用已授权测试账号验证。",
  },
  "SMK-03": {
    steps: [
      step("portal", "点击「申请入驻」"),
      step("apply", "企业信息 → 上传营业执照 → 联系人信息和短信验证码 → 勾选协议 → 提交申请"),
    ],
    note: "上传时的图形安全验证是否启用，以实际环境为准。",
  },
  "SMK-04": {
    steps: [
      step("portal", "点击「查询申请进度」"),
      step("progress", "输入申请编号或登记手机号 → 查询 → 查看已驳回状态及原因"),
      step("apply", "从驳回结果重新申请 → 修正企业资料 → 提交"),
    ],
  },
  "SMK-05": {
    steps: [
      step("companies", "入驻审核 → 待审核 → 选择申请 → 通过审核"),
      step("login", "完成开通后，由企业管理员进入统一登录"),
    ],
    note: "用例备注指出审核原型没有单独的「绑定机关」操作；账号激活方式以实际环境为准。",
  },
  "SMK-06": {
    steps: [
      step("workbench", "查看 AIGC 服务卡片及数量 → 逐一点击「开始创作」"),
      step("adminWorkbench", "如使用管理员账号，查看「我的创作」中的能力入口"),
    ],
  },
  "SMK-07": {
    steps: [
      step("image", "选模型 → 输入提示词 → 选尺寸和张数 → 查看预估积分 → 生成"),
      step("imageRecords", "筛选已成功记录 → 打开结果 → 预览和下载"),
      ...generationChecks,
    ],
  },
  "SMK-08": {
    steps: [
      step("video", "选模型 → 输入提示词 → 设置时长和分辨率 → 生成"),
      step("videoRecords", "刷新生成记录 → 查看任务状态 → 打开创作详情 → 播放或下载"),
      ...generationChecks,
    ],
  },
  "SMK-09": {
    steps: [
      step("text", "新建会话 → 选择文本模型 → 输入问题并发送 → 回看历史会话"),
      step("cost", "消耗明细 → 筛选 AI 文本调用"),
    ],
  },
  "SMK-10": {
    steps: [
      step("image", "查看预估积分和额度提示 → 核对生成按钮反馈"),
      step("imageRecords", "打开已成功记录 → 添加到我的作品 → 选文件夹 → 确认添加"),
      step("videoRecords", "视频分支可在创作详情中进入「添加到我的作品」"),
      step("works", "浏览文件夹或全部作品 → 查看作品 → 批量管理"),
    ],
    note: "原型展示作品流程，但用例备注记录该功能暂未开发；生成防重和扣费需在实际环境验证。",
  },
  "SMK-11": {
    steps: [
      step("members", "添加员工 → 填姓名、手机号、邮箱、部门和角色 → 添加并发送邮件"),
      step("members", "选择成员 → 编辑、重置密码或停用／启用"),
      step("login", "使用授权测试账号验证首次登录和重置后登录"),
      step("mail", "按发送状态筛选 → 查看邮件记录"),
    ],
    note: "原型按钮为「添加并发送邮件」，初始密码发放方式以实际环境为准。",
  },
  "SMK-12": {
    steps: [
      step("departments", "新建部门 → 保存 → 重命名或设主管"),
      step("modelScope", "部门模型范围 → 展开部门 → 更改模型勾选 → 完成"),
      step("modelPlaza", "以对应员工角色查看模型可见范围"),
      step("modelScope", "恢复模型勾选"),
    ],
  },
  "SMK-13": {
    steps: [
      step("quotas", "部门用量或个人额度入口 → 调整额度 → 填写月额度 → 保存"),
      step("cost", "查看余额与充值，核对企业余额"),
      step("image", "以员工身份查看生成时的额度提示"),
      step("quotas", "调高额度或恢复不限额度"),
    ],
  },
  "SMK-14": {
    steps: [
      step("api", "开通 API Key → 选择员工及授权模型 → 提交"),
      step("myApi", "核对本人 Key 状态及「可用模型」"),
      step("api", "回到列表 → 执行重置或停用"),
    ],
  },
  "SMK-15": {
    steps: [
      step("myApi", "可用模型 → 接入文档 → 确认当前模型的接口说明"),
      step("calls", "切换 API 端 → 查看调用记录及状态"),
      step("cost", "消耗明细 → 选择 API 端 → 核对积分"),
      step("myApi", "本人用量 → 核对模型、状态和积分消耗"),
    ],
    note: "原型只提供查阅入口；不会从原型执行网关请求或使用真实 Key。",
  },
  "SMK-16": {
    steps: [
      step("cost", "发起充值 → 核对汇款信息 → 填申报金额并上传凭证 → 提交"),
      step("cost", "余额与充值 → 查看充值记录"),
      step("recharge", "充值记录 → 待核对 → 查看同一申请"),
    ],
  },
  "SMK-17": {
    steps: [
      step("recharge", "凭证核对台 → 打开待核对记录 → 查看凭证 → 勾选核对 → 确认到账"),
      step("recharge", "充值记录 → 已确认 → 查看处理结果"),
      step("cost", "余额与充值 → 核对余额与充值记录"),
    ],
    note: "实际防重复入账由业务环境验证；原型路径仅定位页面和控件。",
  },
  "SMK-18": {
    steps: [
      step("recharge", "凭证核对台 → 驳回 → 填写驳回原因 → 确认驳回"),
      step("cost", "余额与充值 → 找到原充值记录 → 重新上传凭证并提交"),
      step("recharge", "查看原单和最新凭证 → 重新核对"),
    ],
  },
  "SMK-19": {
    steps: [
      step("adjustment", "企业积分总览 → 新建调整 → 选择企业、数量和原因 → 保存"),
      step("adjustment", "调整流水台账 → 核对调整前后余额 → 按需要使用冲正分类"),
    ],
  },
  "SMK-20": {
    steps: [
      step("agencies", "新增机关 → 填名称和联系人信息 → 保存"),
      step("accounts", "按政府端筛选 → 核对对应账号"),
      step("companies", "创建企业 → 填统一社会信用代码 → 保存 → 在企业列表检查启停状态"),
    ],
    note: "机关是否自动开通政府账号、企业停用后的业务反馈需在实际环境核对。",
  },
  "SMK-21": {
    steps: [
      step("models", "筛选模型列表 → 查看上下架、可见范围、调价和操作记录"),
      step("apiModels", "单独筛选 API 模型列表 → 检查其上下架、白名单及调价"),
      step("modelPlaza", "切换授权的企业角色核对模型可见性"),
      step("myApi", "查看授权 API 模型及其文档"),
    ],
    note: "普通模型与 API 模型为两个独立管理入口，不能把一个列表的状态当作另一个列表的状态。",
  },
  "SMK-22": {
    steps: [
      step("limits", "切换「模型限流」「企业限流」「节点并发保护」→ 查看各 Tab 配置"),
      step("limits", "编辑对应规则 → 保存 → 刷新核对 → 恢复测试值"),
    ],
    note: "规则实际生效及超限返回码需在受控测试环境核对。",
  },
  "SMK-24": {
    steps: [
      step("dashboard", "切换本月／近3月／近12月 → 对比核心指标"),
      step("dashboard", "切换趋势图的 Token／图片生成数／视频生成数 → 核对趋势及时间范围"),
    ],
  },
  "SMK-25": {
    steps: [
      step("governmentCompanies", "筛选企业 → 查看详情 → 导出名录"),
      step("governmentUsage", "切换按企业、按模型和按云厂商的统计"),
      step("governmentCosts", "查看费用概览和企业费用汇总"),
      step("governmentAccounts", "新增成员 → 查看主账号相关操作限制"),
    ],
  },
  "SMK-26": {
    steps: [
      step("portal", "打开门户入口 → 进入统一登录"),
      step("workbench", "企业端页面参考"),
      step("dashboard", "政府端页面参考"),
      step("companies", "运营端页面参考"),
    ],
    note: "原型只演示页面；未登录拦截、退出后的会话失效应以实际环境为准。",
  },
  "SMK-27": {
    steps: [
      step("accounts", "运营端账号管理页面参考"),
      step("members", "企业端成员管理页面参考"),
      step("cost", "企业端费用中心页面参考"),
      step("api", "企业端 API 管理页面参考"),
      step("governmentAccounts", "政府端账号管理页面参考"),
    ],
    note: "这些是各角色的正常页面入口。原型菜单展示不能证明服务端访问权限。",
  },
  "SMK-28": {
    steps: [
      step("calls", "企业端调用记录页面参考"),
      step("cost", "企业端账单与费用页面参考"),
      step("myApi", "员工个人 API 页面参考"),
      step("governmentCompanies", "政府端企业信息页面参考"),
      step("works", "员工个人作品和文件夹原型参考"),
    ],
    note: "数据隔离需在实际环境验证；用例备注记录「我的作品」暂未开发。",
  },
};
