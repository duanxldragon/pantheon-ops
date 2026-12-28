# Plan：2026-12-26-ops-s0-baseline-audit

## 范围

路线图 S0：PLAN-001～008 只读审查；不改产品代码/API/DB/权限/菜单/i18n/Base。

## 步骤

1. 固定 `pantheon-base` / `pantheon-ops` main SHA、tag、VERSION、分支保护、工作区状态与 Foundation 锁定。
2. 查询两仓库 main/PR CI runs、PR #311/#312 合并状态与检查、SonarCloud main 分析 revision/Quality Gate/issues、开放 PR/Issue。
3. 运行并归档 overlay、shared drift、inheritance contract、boundary 检查；比对 overlay 业务迁移副本。
4. 审计 Harness manifests/STATUS/TASK_INDEX 及 `check-task-packet` / `check-evidence` / `check-review` / `check-method-consumption` 结果。
5. 真实浏览器验收：隔离临时库 + 当前 HEAD 后端 + Vite + Chrome 14 项流程（19 checks）；保存截图与 result.json。
6. 盘点近期交付（CMDB Phase 1–4、模块治理、GraphStage、Deploy DAG 等）并区分已实测/未实测。
7. 编写 S0 报告与问题清单，更新 STATUS/TASK_INDEX，创建任务包/证据/评审并做聚焦校验。

## 验收

- S0 报告覆盖 PLAN-001～008 全部子任务。
- 浏览器验收 19/19 PASS 并有截图。
- P0/P1/P2 清单有真实证据。
- 任务包/证据/评审通过聚焦校验。
