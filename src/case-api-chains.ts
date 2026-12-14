export type Stage = { label: string; operations: string[]; note?: string };

function stage(label: string, operations: string[], note?: string): Stage {
  return { label, operations, note };
}

const creationBilling = stage("企业侧核对消耗", [
  "GET /enterprise/model-call-record/page",
  "GET /enterprise/costCenter/recharge/consumption/page",
  "POST /enterprise/usage-analysis/statistics",
]);
const operationsBilling = stage(
  "运营侧核对流水和毛利",
  [
    "POST /ops/model-call-record/page",
    "POST /ops/cost-reconciliation/model-gross-profit-details",
    "POST /ops/vendor-reconciliation/overview",
  ],
  "对账仅适用于已同步厂商账单等满足用例前置条件的场景。",
);
const signIn = stage(
  "登录前置与账号状态参考",
  ["GET /login/public-key", "GET /account/status"],
  "文档未收录登录提交、刷新会话或退出接口；具体请求以实际录制为准。",
);

export const caseApiChains: Record<string, Stage[]> = {
  "SMK-01": [
    signIn,
    stage(
      "分流后的页面数据参考",
      ["GET /enterprise/workbench/statistics", "POST /government/dashboard/core-metrics"],
      "分流本身由登录后的角色与前端路由决定，运营首页及刷新后的真实请求待确认。",
    ),
  ],
  "SMK-02": [
    signIn,
    stage(
      "忘记密码与重置",
      ["POST /portal/home/password/forgot/send-code", "POST /portal/home/password/reset"],
      "以实际测试环境是否开放该找回入口为准。",
    ),
  ],
  "SMK-03": [
    stage(
      "安全验证及凭证上传",
      ["GET /captchaImage", "POST /common/upload"],
      "通用上传是文档候选；实际上传入口与图形校验联动待确认。",
    ),
    stage("联系人验证与提交申请", [
      "POST /potral/home/company/verify-code",
      "POST /potral/home/company",
    ]),
  ],
  "SMK-04": [
    stage("查询申请进度", ["GET /portal/home/company/progress", "GET /potral/home/company/detail"]),
    stage("修正并重新提交", ["POST /potral/home/company/reapply"]),
  ],
  "SMK-05": [
    stage("定位待审核申请", ["POST /ops/companyEntryApply/page", "POST /ops/government/list"]),
    stage(
      "通过审核和通知跟进",
      ["POST /ops/companyEntryApply/audit", "POST /ops/companyEntryApply/follow-up"],
      "通知跟进是文档候选，激活链接或初始密码流程需按环境核对。",
    ),
    signIn,
  ],
  "SMK-06": [
    stage(
      "加载企业工作台和能力目录",
      ["GET /enterprise/workbench/statistics", "GET /model-plaza/catalog"],
      "点击能力卡片通常是前端路由切换；各卡片详情请求待录制。",
    ),
  ],
  "SMK-07": [
    stage("加载模型并提交生图", [
      "GET /model-plaza/catalog",
      "POST /enterprise/gen/image/generate",
    ]),
    stage(
      "查询生图记录",
      ["POST /enterprise/record/image/page"],
      "预览与下载可能直接使用资源 URL；文档未确认专用接口。",
    ),
    creationBilling,
    operationsBilling,
  ],
  "SMK-08": [
    stage(
      "提交生视频任务并查询进度",
      [
        "POST /enterprise/gen/video/submit",
        "POST /enterprise/gen/video/query",
        "POST /enterprise/record/video/page",
      ],
      "播放和下载可能直接使用资源 URL。",
    ),
    creationBilling,
    operationsBilling,
  ],
  "SMK-09": [
    stage("选择模型并建立会话", ["GET /enterprise/chat/models", "POST /enterprise/chat/session"]),
    stage("流式生成与刷新历史", [
      "POST /enterprise/chat/completions",
      "GET /enterprise/chat/session/page",
      "GET /enterprise/chat/session/{sessionId}/messages",
    ]),
    stage("查看消耗明细", ["GET /enterprise/costCenter/recharge/consumption/page"]),
  ],
  "SMK-10": [
    stage(
      "额度校验与生成",
      [
        "GET /enterprise/quota/statistics",
        "POST /enterprise/gen/image/generate",
        "POST /enterprise/gen/video/submit",
      ],
      "生图和视频是备选分支；防重校验不是已确认的独立接口。",
    ),
    stage(
      "从生成记录加入作品",
      ["POST /enterprise/record/image/page", "POST /enterprise/record/video/page"],
      "当前文档未找到「我的作品」添加、文件夹和删除接口。",
    ),
  ],
  "SMK-11": [
    stage("准备部门并创建员工", [
      "POST /enterprise/dept/list",
      "POST /enterprise/employee/page",
      "POST /enterprise/employee/add",
    ]),
    stage(
      "重置密码与账号启停",
      ["POST /enterprise/employee/reset-password", "POST /enterprise/employee/status"],
      "登录验证与通知投递可能走独立链路。",
    ),
    stage("邮件记录核对", ["POST /ops/mail-record/page"]),
  ],
  "SMK-12": [
    stage("创建和维护部门", ["POST /enterprise/dept/add", "POST /enterprise/dept/edit"]),
    stage("配置并核对可见模型", [
      "POST /enterprise/model-scope/dept/list",
      "POST /enterprise/model-scope/dept/config",
      "GET /model-plaza/catalog",
    ]),
  ],
  "SMK-13": [
    stage(
      "加载额度并按维度调整",
      [
        "GET /enterprise/quota/statistics",
        "POST /enterprise/quota/dept/list",
        "POST /enterprise/quota/dept/adjust",
        "POST /enterprise/quota/employee/adjust",
      ],
      "部门和个人调整是不同分支。",
    ),
    stage(
      "核对余额并尝试生成",
      [
        "GET /enterprise/costCenter/recharge/statistics",
        "POST /enterprise/gen/image/generate",
        "POST /enterprise/gen/video/submit",
      ],
      "实际生成端点取决于所选能力。",
    ),
  ],
  "SMK-14": [
    stage("选择员工、开通并授权", [
      "POST /enterprise/open-api-key/employee/page",
      "POST /enterprise/open-api-key/add",
      "POST /enterprise/open-api-key/models",
    ]),
    stage("查看列表和我的 API", [
      "POST /enterprise/open-api-key/page",
      "GET /enterprise/my-api/key",
      "GET /enterprise/my-api/model/list",
    ]),
    stage("重置和停用", [
      "POST /enterprise/open-api-key/reset/{id}",
      "POST /enterprise/open-api-key/status",
    ]),
  ],
  "SMK-15": [
    stage(
      "查询已授权模型及网关文档",
      ["GET /enterprise/my-api/model/list", "GET /enterprise/my-api/api-doc/{modelId}"],
      "网关调用地址随授权模型变化，需以所选模型的文档为准。",
    ),
    stage("核对调用记录、用量和积分", [
      "GET /enterprise/my-api/call-record/page",
      "GET /enterprise/my-api/call-statistics",
      "GET /enterprise/costCenter/recharge/consumption/page",
    ]),
  ],
  "SMK-16": [
    stage(
      "加载当前账号和费用中心",
      ["GET /enterprise/employee/current", "GET /enterprise/costCenter/recharge/statistics"],
      "汇款备注的来源待录制确认。",
    ),
    stage(
      "上传凭证及提交",
      ["POST /common/upload", "POST /enterprise/costCenter/recharge/apply"],
      "上传为通用接口候选。",
    ),
    stage("核对两端充值列表", [
      "GET /enterprise/costCenter/recharge/page",
      "GET /ops/rechargeRecord/page",
    ]),
  ],
  "SMK-17": [
    stage("读取充值列表和详情", ["GET /ops/rechargeRecord/page", "GET /ops/rechargeRecord/detail"]),
    stage(
      "确认到账并核对余额",
      ["POST /ops/rechargeRecord/check", "GET /enterprise/costCenter/recharge/statistics"],
      "勾选确认属于界面状态；重复触发不代表有单独的防重接口。",
    ),
  ],
  "SMK-18": [
    stage("进入记录并驳回", ["GET /ops/rechargeRecord/detail", "POST /ops/rechargeRecord/check"]),
    stage(
      "重新上传和提交",
      ["POST /common/upload", "POST /enterprise/costCenter/recharge/reuploadVoucher"],
      "上传为通用接口候选。",
    ),
    stage("复核记录及确认到账", [
      "GET /ops/rechargeRecord/detail",
      "POST /ops/rechargeRecord/check",
    ]),
  ],
  "SMK-19": [
    stage("查询积分并调整", [
      "GET /ops/pointsAdjustRecord/company",
      "POST /ops/pointsAdjustRecord",
    ]),
    stage(
      "复核调整流水",
      ["GET /ops/pointsAdjustRecord/page", "GET /ops/pointsAdjustRecord/statistics"],
      "调增、冲正或调减在同一调整业务下核对，具体请求以实际页面为准。",
    ),
  ],
  "SMK-20": [
    stage(
      "新增机关并核对账号",
      ["POST /ops/government/add", "POST /ops/government/page", "GET /ops/account/page"],
      "不据此推断后端自动开通账号的内部接口。",
    ),
    stage("新增企业及状态切换", [
      "POST /ops/company/add",
      "POST /ops/company/status",
      "GET /account/status",
    ]),
  ],
  "SMK-21": [
    stage(
      "查看模型和 API 模型",
      ["POST /ops/model/page", "GET /ops/model/{id}"],
      "具体模型类型由页面筛选区分。",
    ),
    stage("调整上下架和可见范围", [
      "POST /ops/model/status",
      "POST /ops/model/whitelist",
      "GET /model-plaza/catalog",
      "GET /enterprise/open-api-key/model-plaza",
    ]),
    stage("调价与查询记录", ["POST /ops/model/edit", "GET /ops/model/price-adjust-records/{id}"]),
  ],
  "SMK-22": [
    stage(
      "查看模型、企业和节点限流配置",
      [
        "POST /ops/model-rate-limit/page",
        "POST /ops/rate-limit/company/page",
        "POST /ops/rate-limit/channel/page",
      ],
      "节点并发保护与限流通道的页面对应关系待确认。",
    ),
    stage(
      "修改规则并回查",
      [
        "POST /ops/model-rate-limit/edit",
        "POST /ops/rate-limit/company/edit",
        "POST /ops/rate-limit/channel/edit",
      ],
      "按所选页签择一使用；运行期返回码需另行记录。",
    ),
  ],
  "SMK-24": [
    stage("加载政府大盘指标", [
      "POST /government/dashboard/core-metrics",
      "POST /government/dashboard/industry-distribution",
      "POST /government/dashboard/cloud-vendor-usage",
      "POST /government/dashboard/company-token-top10",
    ]),
    stage(
      "切换时间范围或趋势指标",
      [
        "POST /government/dashboard/token-trend",
        "POST /government/dashboard/image-gen-trend",
        "POST /government/dashboard/video-gen-trend",
      ],
      "不同指标按页面选择加载，并非固定串行调用。",
    ),
  ],
  "SMK-25": [
    stage("查看企业详情和导出", [
      "GET /government/company/page",
      "GET /government/company/detail/{id}",
      "GET /government/company/export",
    ]),
    stage("查看用量与费用", [
      "POST /government/model-usage-statistics/company-usage-detail/page",
      "POST /government/cost-overview/statistics",
    ]),
    stage("账号管理与主账号保护", [
      "GET /government/account/page",
      "POST /government/account",
      "GET /government/account/current-primary",
      "PUT /government/account/disable/{id}",
      "PUT /government/account",
    ]),
  ],
  "SMK-26": [
    stage(
      "会话与账号状态文档参考",
      ["GET /login/public-key", "GET /account/status"],
      "文档未收录退出或会话失效接口；会话拦截结果应通过受控测试记录确认。",
    ),
  ],
  "SMK-27": [
    stage(
      "三端身份和角色上下文参考",
      [
        "GET /account/status",
        "GET /enterprise/employee/current",
        "GET /government/account/current-primary",
      ],
      "仅用于识别正常身份上下文；实际授权判定由服务端策略决定。",
    ),
  ],
  "SMK-28": [
    stage(
      "核对各业务域的正常查询文档",
      [
        "GET /enterprise/model-call-record/page",
        "GET /enterprise/costCenter/recharge/bill/page",
        "GET /enterprise/my-api/key",
        "GET /government/company/page",
      ],
      "数据归属和隔离结果需由授权测试记录确认；文档未找到个人作品正文或文件夹接口。",
    ),
  ],
};
