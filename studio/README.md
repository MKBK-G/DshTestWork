# DSH 本地工作台

使用 Node.js 24。在仓库根目录执行以下命令。

```sh
npm install
npm install --prefix studio
npx vite build --config vite.local.ts
node -e "require('fs').writeFileSync('key',require('crypto').randomBytes(32).toString('hex'),{flag:'wx',mode:0o600})"
node studio/host.cjs
```

已有 key 时跳过生成步骤。DSH 内嵌面板加载本机 127.0.0.1 的 38473 端口，URL 片段使用本机 key。不要分享完整地址。已有 DSH 面板需沿用对应 key。可用 plugin.mjs 作为服务启动入口，设置 DSH_WORK_ROOT 为检出路径，DSH_NODE 为 Node 可执行文件路径。手动启动和插件启动二选一。客户端菜单和面板仍需已有 DSH 集成。普通 Figma 预览只在内存中保存。

本地版本库在 studio/data。首次启动优先迁移同级目录 dsh-testbench-data 中的 studio.db 或 cases.db，否则使用仓库原有用例。旧门户自动化需要原 cases.db。个人数据库、密钥和客户端安装文件均不随仓库分发。

对话工具说明见 [DSH.md](DSH.md)。可运行 node studio/agent.cjs example SMK-11 验证离线示例，node studio/qa-suite.cjs 在独立数据库检查模拟链路。真实业务执行需单独确认环境、授权及断言。
