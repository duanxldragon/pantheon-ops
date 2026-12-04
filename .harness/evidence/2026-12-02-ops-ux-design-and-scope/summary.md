# 实施范围和设计合同

## Candidate

Base 锁定 v0.19.1 / 7f5cc804b86394724d42a60dbbb559b610fa2279，起点 cad21479。运行栈、视口、角色和进程验证见[浏览器证据](../../../docs/audits/OPS-UX-EVIDENCE/README.md)。

## Verification

维护者授权本轮本地开发与验证，纳入 001–003。当前五个模块证据分包均已完成结构化材料；本轮核对四项 P2 问题后，未发现需要新增重复 UI 实现包的证据：001–003 已有实现，004 按 Base-first 处理。页面和状态规则沿用既有组件合同。见[页面模式地图](page-map.md)、[范围处置](scope-decisions.md)、[审查产物](../../../docs/audits/OPS-UX-ISSUES.md)和[命令记录](commands.json)。

## Open acceptance

用户已授权继续自动推进本轮验收与计划任务；未发现需要新增实施批次的 Ops finding，因此本轮不修改父任务实现树或 UX-06 依赖。独立设计抽查、维护者同候选视觉/操作终验仍未关闭；Provider/Release 由原有验收任务承担。见[证据核对](review.md)和[任务包](../../tasks/2026-12-02-ops-ux-design-and-scope/manifest.json)。

## 2026-12-03 全量真机验收补充

在 115 真实 k3s 集群与隔离本机库上完成 provider、角色矩阵与单命令 smoke 收口：`npm run test:smoke:all` exit 0（Platform 195/195、System 119/119、Business 82/82，共 396 passed / 0 failed）。四类 OBS datasource healthy（指标/日志/链路可查，告警可投递），Deploy SSH 与 FileDist 各有一条真实成功回执，Velero 同步 1 backup / 1 schedule / 1 restore / 1 location，viewer/operator/restricted 的菜单、权限与数据范围可区分。

详见 [2026-12-03 全量真机验收](../2026-12-03-ops-live-acceptance/summary.md) 与 [自审](../2026-12-03-ops-live-acceptance/review.md)。保留的显式 gap：Argo CD provider 按 12/03 维护者决定延期；Kubernetes events 无产品子视图；Velero 使用 CRD 级样本验证同步/工作台，未执行真实对象存储备份；最终人工确认由用户在运行栈上完成。
