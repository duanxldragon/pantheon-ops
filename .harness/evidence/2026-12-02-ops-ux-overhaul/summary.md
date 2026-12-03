# 全局审查与本轮优化

## Candidate

Base 锁定 v0.19.1 / 7f5cc804b86394724d42a60dbbb559b610fa2279，起点 cad21479。运行栈、视口、角色和进程验证见[浏览器证据](../../../docs/audits/OPS-UX-EVIDENCE/README.md)。

## Verification

本轮登记 001–003。业务详情只在成功确认主对象后请求关联数据。失效或拒绝后提供可达的退出入口。共享翻译键 004 按 Base 边界记录。 [审查产物](../../../docs/audits/OPS-UX-GLOBAL-AUDIT.md)

## Open acceptance

已按 2026-12-03 全量真机验收转 `completed`：12 个原 in-progress 子包（含五个审计包、Synthesis/Design、UX-06 与父计划）以及 OBS provider 均有 live provider/角色矩阵/单命令 smoke 回执。仅 Argo CD 应用生命周期按维护者决定延期到后续批次。 [任务包](../../tasks/2026-12-02-ops-ux-overhaul/manifest.json) · [live acceptance](../2026-12-03-ops-live-acceptance/summary.md)

## 本地候选结果

- 五种组合各三条失效深链，共 15 个样本。桌面 1440×900、中间 768×1024、手机 390×844，覆盖浅色和暗色。只发主对象请求、无重复 toast、键盘可返回。 [截图与回执](../../../docs/audits/OPS-UX-EVIDENCE/README.md)
- 仅详情许可的两条 403 分支均用 Playwright 断言个人中心出口。文件分发上传、存在的任务详情和删除清理的定向重跑均通过。实际文件分发数据范围由 MySQL handler 测试验证。
- 前端 453 个单测、lint、类型检查和构建，业务 overlay 合同与锁定 Base 重建通过。
- 初轮扩展 smoke 62 通过、3 失败。文件删除断言因提前 reload 取消本地请求，补了等待并复测。另两个场景依赖隔离环境未注册的 Velero 集群及既有实验主机，保持原验收归属。
- Windows MinGW CGO 全量 race 已跑完，文件分发和 Kubernetes 集群测试通过。部署包的 `TestOwnershipBlockedMySQLLockCancelsBeforeRunnerReturns` 在初次获取锁时超时，全量测试退出码为 1。部署模块、测试及 Go 依赖无本轮差异，该用例定向 race 重跑 5 次均通过。
- 首轮 GitHub CI 的 K8s smoke 暴露了测试权限夹具不一致。进入个人中心后，资料接口会更新会话权限。两处接口对齐受限角色并等待资料请求后，本地 CI 模式下 K8s smoke 18 项全通过，两条 403 回访截图已重采。 [首轮 CI 日志](https://github.com/duanxldragon/pantheon-ops/actions/runs/46815334218/job/143235498847)
- [独立复核](review.md) · [命令回执](commands.json)

## 2026-12-03 全量真机验收补充

在 115 真实 k3s 集群与隔离本机库上完成 provider、角色矩阵与单命令 smoke 收口：`npm run test:smoke:all` exit 0（Platform 195/195、System 119/119、Business 82/82，共 396 passed / 0 failed）。四类 OBS datasource healthy（指标/日志/链路可查，告警可投递），Deploy SSH 与 FileDist 各有一条真实成功回执，Velero 同步 1 backup / 1 schedule / 1 restore / 1 location，viewer/operator/restricted 的菜单、权限与数据范围可区分。

详见 [2026-12-03 全量真机验收](../2026-12-03-ops-live-acceptance/summary.md) 与 [自审](../2026-12-03-ops-live-acceptance/review.md)。保留的显式 gap：Argo CD provider 按 12/03 维护者决定延期；Kubernetes events 无产品子视图；Velero 使用 CRD 级样本验证同步/工作台，未执行真实对象存储备份；最终人工确认由用户在运行栈上完成。
