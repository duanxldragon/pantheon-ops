# 001 环境交付预检

在 Node.js 24 下运行。把 plan.json 和 inventory.json 分别复制为目标与现场清单。二者只填写非敏感标识，放在可信本地磁盘，避免网络映射盘、链接和自动同步目录。不传密码或令牌。工具不执行实际变更。

```sh
node scripts/environment-plan.mjs .harness/tasks/2026-12-30-ops-delivery-001/plan.json .harness/tasks/2026-12-30-ops-delivery-001/inventory.json
node --test tests/scripts/environment-plan.test.mjs
```

样例预期复用 2 项、拟创建 7 项。退出 0 表示静态检查通过，退出 1 表示输入无效，退出 2 表示存在阻断。详见 docs/designs/BUSINESS_ENVIRONMENT_DELIVERY.md 第 8 节。现场数据真实性、实际账号权限、镜像拉取、配置访问与应用健康必须另行验证。

## 验证记录

- 基线 02f72f93，锁定 pantheon-base-v0.26.11。准入、方法消费、任务模板、文档前置元数据检查通过。修正 4 个历史任务包合同路径中的 Markdown 引号。
- npm run verify:slice 按实际变更选择 10 步，322 项脚本测试通过。纯离线 CLI 无后端、数据库、网页、菜单、语言资源或权限变更，未选择 Go race、浏览器及真实服务写入。
- CLI 样例返回 0，移除现场 namespace 后返回 2，3 个下游阻断，独立的 Nacos 分支仍可查看。受限及身份错配、重复键和网络路径反例包含在 8 项专项测试中。显式网络路径已阻断，但不能探测所有挂载盘的物理位置。
- npm run rebuild:from-base -- --target .tmp/verify-delivery-001-final 和重建目录的 8 项专项测试通过。沿用本地正式缓存并由仓库校验，首次下载超时已停止。overlay 65 项通过。
- 重建目录第一次漂移检查发现旧快照。按 v0.26.11 升级要求在重建目录运行 node frontend/scripts/export-i18n-builtin-snapshot.mjs 后加 --check 验证，通过。与主树 SHA-256 一致。check:shared-drift 比对 965 项，954 项一致、11 项原有允许差异、0 非法漂移。后续继承工具应自动刷新派生快照，本任务不修改重建器。
- 本结果仅覆盖 001，后续 002–015 见执行队列。
