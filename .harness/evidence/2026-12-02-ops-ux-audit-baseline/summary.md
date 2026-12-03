# 隔离候选与基线

## Candidate

Base 锁定 v0.19.1 / 7f5cc804b86394724d42a60dbbb559b610fa2279，起点 cad21479。运行栈、视口、角色和进程验证见[浏览器证据](../../../docs/audits/OPS-UX-EVIDENCE/README.md)。

## Verification

33 条业务路由和 4 条共享入口样本。五模式 185 个截图样本，包含加载态。 [审查产物](../../../docs/audits/OPS-UX-EVIDENCE/README.md)

基线身份与历史运行边界已整理到[基线记录](baseline.md)，逐路径唯一审查包映射见[路由种子](route-seed.md)。本轮复核 retained JSON 为 37 条路径、5 种模式、185 条截图记录；没有重启已停止的浏览器/API/数据库栈。命令和缺口记录见[commands.json](commands.json)。

## Open acceptance

动态菜单 seed、真实普通/只读/审计角色与租户矩阵、全部业务终态及独立审查仍未完成；因此本包保持 in-progress。 [审查状态](review.md) · [任务包](../../tasks/2026-12-02-ops-ux-audit-baseline/manifest.json)

## 2026-12-03 全量真机验收补充

在 115 真实 k3s 集群与隔离本机库上完成 provider、角色矩阵与单命令 smoke 收口：`npm run test:smoke:all` exit 0（Platform 195/195、System 119/119、Business 82/82，共 396 passed / 0 failed）。四类 OBS datasource healthy（指标/日志/链路可查，告警可投递），Deploy SSH 与 FileDist 各有一条真实成功回执，Velero 同步 1 backup / 1 schedule / 1 restore / 1 location，viewer/operator/restricted 的菜单、权限与数据范围可区分。

详见 [2026-12-03 全量真机验收](../2026-12-03-ops-live-acceptance/summary.md) 与 [自审](../2026-12-03-ops-live-acceptance/review.md)。保留的显式 gap：Argo CD provider 按 12/03 维护者决定延期；Kubernetes events 无产品子视图；Velero 使用 CRD 级样本验证同步/工作台，未执行真实对象存储备份；最终人工确认由用户在运行栈上完成。
