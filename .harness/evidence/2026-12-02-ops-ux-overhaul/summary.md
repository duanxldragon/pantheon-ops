# 全局审查与本轮优化

## Candidate

Base 锁定 v0.19.1 / 7f5cc804b86394724d42a60dbbb559b610fa2279，起点 cad21479。运行栈、视口、角色和进程验证见[浏览器证据](../../../docs/audits/OPS-UX-EVIDENCE/README.md)。

## Verification

本轮登记 001–003。业务详情只在成功确认主对象后请求关联数据。失效或拒绝后提供可达的退出入口。共享翻译键 004 按 Base 边界记录。 [审查产物](../../../docs/audits/OPS-UX-GLOBAL-AUDIT.md)

## Open acceptance

完整角色、环境终态和维护者最终验收分别留有任务。 [任务包](../../tasks/2026-12-02-ops-ux-overhaul/manifest.json)

## 本地候选结果

- 五种组合各三条失效深链，共 15 个样本。桌面 1440×900、中间 768×1024、手机 390×844，覆盖浅色和暗色。只发主对象请求、无重复 toast、键盘可返回。 [截图与回执](../../../docs/audits/OPS-UX-EVIDENCE/README.md)
- 仅详情许可的两条 403 分支均用 Playwright 断言个人中心出口。文件分发上传、存在的任务详情和删除清理的定向重跑均通过。实际文件分发数据范围由 MySQL handler 测试验证。
- 前端 453 个单测、lint、类型检查和构建，业务 overlay 合同与锁定 Base 重建通过。
- 初轮扩展 smoke 62 通过、3 失败。文件删除断言因提前 reload 取消本地请求，补了等待并复测。另两个场景依赖隔离环境未注册的 Velero 集群及既有实验主机，保持原验收归属。
- Windows MinGW CGO 全量 race 已跑完，文件分发和 Kubernetes 集群测试通过。部署包的 `TestOwnershipBlockedMySQLLockCancelsBeforeRunnerReturns` 在初次获取锁时超时，全量测试退出码为 1。部署模块、测试及 Go 依赖无本轮差异，该用例定向 race 重跑 5 次均通过。
- 首轮 GitHub CI 的 K8s smoke 暴露了测试权限夹具不一致。进入个人中心后，资料接口会更新会话权限。两处接口对齐受限角色并等待资料请求后，本地 CI 模式下 K8s smoke 18 项全通过，两条 403 回访截图已重采。 [首轮 CI 日志](https://github.com/duanxldragon/pantheon-ops/actions/runs/46815334218/job/143235498847)
- [独立复核](review.md) · [命令回执](commands.json)
