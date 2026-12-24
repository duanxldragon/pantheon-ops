# 模块治理总控验收矩阵（2026-12-22-ops-module-governance）

同候选：`feat/ops-cmdb-phase4-agent` 工作树脏，consumer main `0e10578806b85f44d4d976fb4868be2af2b5b68f`，foundation `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`，VERSION `0.26.5`。

详细逐项矩阵见 `.harness/evidence/2026-12-22-ops-mg-acceptance/acceptance-matrix.md` 与 `docs/reviews/module-governance/FINAL-ACCEPTANCE.md`。

| 阶段 | 任务                                                                    | 结论         | 主要 gap                                           |
| ---- | ----------------------------------------------------------------------- | ------------ | -------------------------------------------------- |
| P0   | baseline-inventory / dependency-lifecycle / decoupling-boundaries / adr | 通过         | 无                                                 |
| P1   | catalog-state                                                           | 通过（单测） | CGO -race 待复跑                                   |
| P1   | settings-entry                                                          | 代码落地     | Playwright/1440/390 截图、verify:slice、独立评审   |
| P1   | composition-root                                                        | 通过（单测） | CGO -race、verify:slice、独立评审                  |
| P1   | cmdb-bizscope                                                           | 通过（单测） | Playwright/截图、CGO -race、verify:slice、独立评审 |
| P2   | k8s-decoupling                                                          | 后端通过     | K8s 前端复跑、Playwright/截图、CGO -race、独立评审 |
| P2   | module-dependencies                                                     | 通过（单测） | CGO -race、Redis 环境、独立评审                    |
| P3   | governance-gates                                                        | 代码落地     | checker 实仓运行与测试待执行、独立评审             |
| 验收 | acceptance                                                              | 部分通过     | 上述 gap 汇总，维护者终验                          |

结论：实现与单测层面完成；环境可用后需补跑全量门禁/渲染/独立评审并由维护者终验。
