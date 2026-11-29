# 本地交付对账（T05/T10/T12/T13/T14）

- 基线：`origin/main` `875331ba`（含 #231/#232/#233），Foundation `pantheon-base-v0.19.1`。
- 本地：`feature/ops-t20-service-instance-deploy-entry` `855969f3`，领先 `origin/main` 24 个提交，远端无同名分支。
- 结论口径：三态 = 已合入 / 部分合入 / 未合入；本地 `completed` 只代表工作树证据，不等于已交付。

## 逐包对账

| 包           | 已合入 origin/main                                                                                      | 本地独有（未合入）                                                  | 结论                        |
| ------------ | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------- |
| T05 部署凭据 | #222 `1d3444b4`（按业务域作用域）、#226 `5a1166c5`（BizScopeReader）、#232 `960f83c4`（归属与选择一致） | `deploy_credential.go` 6 行租户作用域，属 T14 第 3 组范围           | 已合入；无重复补丁          |
| T10 文件分发 | #188 `b51559c5`、#195 `2578eac9`、#205 `5e4dac4f`（队列/恢复/取消基线）                                 | `filedist` 租户隔离 428 行（T14 第 5 组范围，尚未完成）             | 已合入基线；本地为 T14 增量 |
| T12 ArgoCD   | #233 `875331ba`（运行态租户隔离）                                                                       | `91a52571` webhook replay-safe + receipt，1007 行（含测试），无 PR  | 部分合入                    |
| T13 编排     | 无                                                                                                      | `5b41af30`（模板排序/回滚谱系）、`820f01b1`（浏览器 smoke），无 PR  | 未合入                      |
| T14 租户     | #225 `81b8089e`（phase 1 schema）                                                                       | `297dc566`/`663ec005`/`2c02da3d`/`63231be5`/`bcc242dd`（第 1–4 组） | 部分合入                    |

## 重复补丁识别

- 本地 24 个提交与 `origin/main` 的 patch-id 比对：**0 个重复**（squash 合并后 SHA 不同，但内容差异已按目录核对）。
- T20/T21/T22 存在第二条候选线：开放 PR #235（`a0361334`）与 #234（`f2afa74c`），均基于 `875331ba` 各 1 个提交。与本地 `831892d8`/`04c230dc`/`18d7f08a`/`ce8e114f` **无 patch 重叠**，属同一任务的平行实现，不是重复提交；两者只能取其一。

## 仍需补的部分

- T12 的 webhook 收敛/回执（本地 `91a52571`）未提交 PR。
- T13 两项实现未提交 PR。
- T14 第 1–4 组未提交 PR；第 5–7 组未实现。
- T20/T21/T22 的最终交付线未定（本地 vs Codex PR）。

## 证据路径

- 本目录 `commands.json`、`review.md`
- 相关任务证据：`.harness/evidence/2026-11-20-ops-deploy-credential-ownership-and-ui/`、`2026-11-20-ops-filedist-durable-lifecycle/`、`2026-11-20-ops-argocd-ownership-and-webhook/`、`2026-11-20-ops-deploy-template-and-task-experience/`、`2026-11-25-ops-tenant-runtime-enforcement/`
