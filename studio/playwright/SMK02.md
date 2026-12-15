# SMK-02 异常登录拦截与忘记密码闭环

需求版本：`478cea182b51bfa6`（用例 rev 62 起）。只读接口文档：`src/api-reference.json`。

## 已注册脚本

- UI：`UI-1 loginGuards`、`UI-2 passwordReset`，源码 `smk02.cjs`
- 接口：`1.1 GET /login/public-key`、`1.2 GET /account/status`、`2.1 POST /portal/home/password/forgot/send-code`、`2.2 POST /portal/home/password/reset`，源码 `api02.cjs`
- 重复的登录尝试按阶段分别保留；接口节点按 1.1/1.2/2.1/2.2 顺序保留，不按路径去重。
- 页面写请求只由 UI/联合模式的页面流程触发一次；联合模式监听本轮页面响应，不二次发送验证码或重置请求。

## 执行范围

- `ui`：后台 Playwright 验证错密码与停用账号拦截、未验证码核验前原密码可用、重置后旧密码失效/新密码可登录/原在线会话下线。
- `api`：Playwright 准备登录会话，APIRequestContext 独立复核 1.1、1.2；2.1/2.2 不重放。登录提交接口未收录，因此接口模式不判定整条用例通过，结果为阻塞。
- `combined`：UI 全流程，加 1.1/1.2 独立只读复核；2.1/2.2 使用本轮页面请求的证据。
- 工作台执行使用本次弹窗授权。只在命令行兼容模式下使用环境变量。

## 工作台操作

1. 在测试环境设置中配置专用正常和停用账号，或在授权弹窗临时填写。请勿使用真实业务账号。
2. 选择 UI 或联合执行，填写绑定邮箱、新密码与确认密码，确认恢复方案后授权本轮。接口模式只核对读操作。
3. 发码成功后在工作台弹窗输入本次验证码。五分钟内未输入或取消，停止并记阻塞，不提交重置。授权不会继承到下一轮。
4. 试跑后复验会再次改密。确认已完成第一轮后，使用第一轮新密码作为本轮当前密码，核对最终密码与恢复计划。设置不会自动更新。

## 仅命令行兼容模式使用的本机资料

配置路径：`DSH_SMK02_INPUT`，默认 `Documents/DSH/SMK02.local.json`。空值样例见 `SMK02.local.example.json`，不得写入真实密码或验证码。

运行时提供：

- `DSH_SMK02_NORMAL_PASSWORD`、`DSH_SMK02_DISABLED_PASSWORD`、`DSH_SMK02_NEW_PASSWORD`
- `DSH_SMK02_CODE_FILE`：授权操作者在脚本发出验证码后写入 6 位验证码的绝对文件路径；脚本只读取该文件一次，不调用邮箱接口、不读取邮件正文。
- `DSH_SMK02_CODE_TIMEOUT_MS`：可选，默认 300000。

已知定位：统一登录账号/密码占位符与登录按钮沿用 SMK-01/05；忘记密码入口文本沿用 WEB-04。忘记密码表单具体输入框和按钮定位必须由操作者按实际测试站核实后填入 `selectors`；未填时阻塞，不猜测。

## 离线验证

```text
node studio/playwright/verify02.cjs
node studio/playwright/check-script.cjs SMK-02
```

隔离检查覆盖节点顺序、业务码正反例、重复请求保留、RSA-OAEP 加解密、配置缺失、版本漂移、授权门禁和缺失本机资料。未执行真实站点、未创建账号、未发送验证码、未修改密码。
