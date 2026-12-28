# Plan：2026-12-28-ops-s8-rc1-readiness

## 目标

按路线图 S8（RC1-001～012）产出 RC1 试点准备与发布准入材料：范围冻结草案、环境矩阵、文档核对索引、自动化测试总报告、真实环境验收汇总、风险登记、独立评审材料包、候选构建清单与校验值、准入结论；如实记录开放阻断项，不代替维护者签署或独立评审。

## 步骤

1. 只读收集 S0～S7 报告/证据、live acceptance、S5 风险登记、现有安装/运维/安全/升级恢复文档与候选事实（git/Base lock/迁移清单/构建产物）。
2. 运行文档静态核对（`.tmp/s6-rel001-docs-check.mjs`、`.tmp/s8-docs-audit.mjs`），归档日志与 JSON。
3. 编写 RC1-001～012 证据文件与 `docs/reviews/roadmap-2026-12/S8-RC1-READINESS.md`；生成 `rc1-011-candidate-build.json` 记录 Base/HEAD/迁移版本/本地构建产物校验值。
4. 核对开放 P1/P2、独立评审与维护者签署缺口，RC1-012 明确判定 blocked/pending；更新父任务队列/总结、`ROADMAP-BACKLOG.md`、`STATUS.md`、`TASK_INDEX.md`。
5. 运行 `check-task-packet`、`check-evidence --strict`、`check-review --strict`、`render-task-index --write/--check` 与 frontmatter 检查。

## 验收

- RC1-001～012 每项有产出且与证据一致；文档核对日志、候选构建 JSON、风险登记与准入决策可追溯。
- 不修改产品代码/Base/系统域/锁文件/已发布迁移/历史证据；不打印或落盘凭据。
- RC1-012 保持 blocked/pending，明确列出解除阻断所需动作与维护者签署位；不伪造通过。
