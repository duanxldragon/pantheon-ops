# Plan：2026-12-26-ops-roadmap-program

## 目标

按 workspace 路线图将 Pantheon Base/Ops 的 S0–S8 与 BASE-M 全部任务 ID 纳入可追踪执行计划；当前完成 S0/S1 只读审查与 backlog 映射，之后按维护者批准顺序逐项建包、实施、验收、留证。

## 阶段与顺序

1. **第一批（只读审查，已完成）**：S0 PLAN-001～008（`2026-12-26-ops-s0-baseline-audit`）与 S1 ARCH-001～010（`2026-12-26-ops-s1-architecture-audit`）。
2. **维护者 Gate**：确认基线、P1/P2 清单、ARCH-F-01/02 裁决、WinRM 是否继续搁置。
3. **S2 CMDB Phase 4 验收与冻结**：CMDB-001→016 验收，CMDB-017 缺陷修复，CMDB-018 冻结评审。
4. **S3 核心业务闭环**：FLOW-001→022（主机链路、K8s、Deploy、告警）。
5. **S4 模块治理运行时**：MOD-001→012。
6. **S5 安全权限审计**：SEC-001→010。
7. **S6 交付成熟度**：REL-001→014。
8. **S7 交互收敛**：UX-001→008。
9. **S8 RC1**：RC1-001→012。
10. **Base 维护（并行、限界）**：BASE-M-001→006，在 `pantheon-base` 分支与 PR 独立执行。

## 当前交付（S0/S1 收尾）

- 报告：`docs/reviews/roadmap-2026-12/{S0-BASELINE-AUDIT.md,S1-ARCHITECTURE-AUDIT.md,S0-S1-FINDINGS.md,ROADMAP-BACKLOG.md}`
- 任务包：本目录 + 两个子任务目录 + 对应 `docs/harness/tasks/*.task.md`
- 证据：`.harness/evidence/{2026-12-26-ops-s0-baseline-audit,2026-12-26-ops-s1-architecture-audit,2026-12-26-ops-roadmap-program}/`
- STATUS/TASK_INDEX 更新。

## 约束

- 禁止修改产品代码以外的边界：本阶段只读，不改 API/DB/权限/菜单/i18n/Base。
- 禁止重写 GraphStage、Deploy DAG；禁止 Mock 冒充真实联动；禁止降低 CI/Sonar 门禁。
- 后续每个实现任务单独建包；共享契约/数据模型改动串行；真实证据不足必须登记 gap。

## 风险

- 路线图体量大，不能一次性全部实现；必须按依赖顺序逐项建包，避免并行修改共享模型。
- WinRM 真机/受限角色浏览器路径/多副本运行时等外部或环境限制，需在对应阶段显式验收或登记风险接受。
