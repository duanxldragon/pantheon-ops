# 实施范围和设计合同

## Candidate

Base 锁定 v0.19.1 / 7f5cc804b86394724d42a60dbbb559b610fa2279，起点 cad21479。运行栈、视口、角色和进程验证见[浏览器证据](../../../docs/audits/OPS-UX-EVIDENCE/README.md)。

## Verification

维护者授权本轮本地开发与验证，纳入 001–003。当前五个模块证据分包均已完成结构化材料；本轮核对四项 P2 问题后，未发现需要新增重复 UI 实现包的证据：001–003 已有实现，004 按 Base-first 处理。页面和状态规则沿用既有组件合同。见[页面模式地图](page-map.md)、[范围处置](scope-decisions.md)、[审查产物](../../../docs/audits/OPS-UX-ISSUES.md)和[命令记录](commands.json)。

## Open acceptance

用户已授权继续自动推进本轮验收与计划任务；未发现需要新增实施批次的 Ops finding，因此本轮不修改父任务实现树或 UX-06 依赖。独立设计抽查、维护者同候选视觉/操作终验仍未关闭；Provider/Release 由原有验收任务承担。见[证据核对](review.md)和[任务包](../../tasks/2026-12-02-ops-ux-design-and-scope/manifest.json)。
