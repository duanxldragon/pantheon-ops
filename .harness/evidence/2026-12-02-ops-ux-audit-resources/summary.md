# CMDB、归属和服务目录

## Candidate

Base 锁定 v0.19.1 / 7f5cc804b86394724d42a60dbbb559b610fa2279，起点 cad21479。运行栈、视口、角色和进程验证见[浏览器证据](../../../docs/audits/OPS-UX-EVIDENCE/README.md)。

## Verification

主机/分组/标签、业务域和服务目录。保留 003，复验已有 CMDB 详情到关联实例及业务域绑定。 [审查产物](../../../docs/audits/OPS-UX-PAGE-INVENTORY.md)

补齐了 12 条路由的 coverage、旅程和 findings 归属；本轮静态核对 retained route-sweep 为 12×5。具体见[coverage](coverage.md)、[journeys](journeys.md)、[findings](findings.md)及[命令记录](commands.json)。

## Open acceptance

CMDB 有效对象关系、缺失终态及受限角色矩阵未在当前运行栈复验；独立审查亦未完成。 [审查状态](review.md) · [任务包](../../tasks/2026-12-02-ops-ux-audit-resources/manifest.json)

## 2026-12-03 全量真机验收补充

在 115 真实 k3s 集群与隔离本机库上完成 provider、角色矩阵与单命令 smoke 收口：`npm run test:smoke:all` exit 0（Platform 195/195、System 119/119、Business 82/82，共 396 passed / 0 failed）。四类 OBS datasource healthy（指标/日志/链路可查，告警可投递），Deploy SSH 与 FileDist 各有一条真实成功回执，Velero 同步 1 backup / 1 schedule / 1 restore / 1 location，viewer/operator/restricted 的菜单、权限与数据范围可区分。

详见 [2026-12-03 全量真机验收](../2026-12-03-ops-live-acceptance/summary.md) 与 [自审](../2026-12-03-ops-live-acceptance/review.md)。保留的显式 gap：Argo CD provider 按 12/03 维护者决定延期；Kubernetes events 无产品子视图；Velero 使用 CRD 级样本验证同步/工作台，未执行真实对象存储备份；最终人工确认由用户在运行栈上完成。
