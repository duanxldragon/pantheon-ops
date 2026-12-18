# Ops CodeQL Merge Queue Validation

## 范围

本记录覆盖 `pantheon-ops` 的 Merge Queue 兼容性适配以及当前 GitHub 环境资格结论。L4 工作流改动已通过 PR #288 合并到 `main`（`4002dcbf3c3d33b1d147c4c1fc3eda2069e02858`）。由于当前仓库为个人账号所有，L5 真实 Merge Queue 验证无法执行；该缺口明确记录为环境不适用，不虚报为通过。

## Required Checks 矩阵

| Required Check    | Workflow / Job                                        | `pull_request` | `merge_group`           | 结论 |
| ----------------- | ----------------------------------------------------- | -------------- | ----------------------- | ---- |
| Security Gates    | `.github/workflows/security.yml` / `security-gates`   | 支持           | 显式 `checks_requested` | 兼容 |
| Quality Gates     | `.github/workflows/quality.yml` / `quality-gates`     | 支持           | 显式 `checks_requested` | 兼容 |
| Docs Governance   | `.github/workflows/quality.yml` / `docs-governance`   | 支持           | 非 PR 事件正常执行      | 兼容 |
| Frontend Contract | `.github/workflows/quality.yml` / `frontend-contract` | 支持           | 非 PR 事件正常执行      | 兼容 |
| Backend Tests     | `.github/workflows/quality.yml` / `backend-tests`     | 支持           | 正常执行                | 兼容 |

Required Checks 来自 Ops 经典 Branch Protection（`Quality Gates`、`Security Gates`）与 active ruleset `17011516`（`Docs Governance`、`Frontend Contract`、`Backend Tests`）；SonarCloud、Branch Hygiene 等不是当前必需检查。

## L4 兼容性改动

- 在 `quality.yml`、`security.yml` 显式声明 `merge_group: types: [checks_requested]`。
- `quality.yml` 的 concurrency 按 `workflow + event_name + (pull_request.number || github.sha)` 分组，并在 `merge_group` 事件关闭取消，避免队列候选互相取消。
- `security.yml` 保持无 concurrency 配置，避免取消队列检查。
- 新增 `tests/scripts/merge-queue-workflow.test.mjs` 校验必需检查名称、触发和取消行为。
- 兼容性 PR 的所有 Required Checks 通过后合并为 `4002dcbf3c3d33b1d147c4c1fc3eda2069e02858`。

## `merge_group` 上的 CodeQL Delta 语义

`merge_group` 使用 `github.event.merge_group.base_sha` / `head_sha`，并校验 head 与当前 checkout SHA 一致。base/head 均使用同版本 pin 的 CodeQL 工具和查询配置输出完整 SARIF；base SARIF 优先使用精确 base commit 的成功 main Security Gates 运行产物，否则由隔离的 `CodeQL Base Snapshot` 在 base commit 上扫描并 `upload: never`。候选在临时合并提交上重新执行 Required Checks，Delta Gate 使用 `base-policy/scripts/check-codeql-pr-delta.mjs` 受信任 checker；仅初始 rollout base commit 保留窄范围 bootstrap 回退。扫描、SARIF、工具配置、SHA 或匹配异常均 Fail Closed。

## L5 资格结果与维护者决定

- 仓库所有者为个人账号 `duanxldragon`（`type: User`），不属于任何组织；`pantheon-ops` 为个人账号 public 仓库。
- GitHub Merge Queue 仅支持组织所有的 public 仓库或 Enterprise Cloud 组织下的 private 仓库。
- 使用 GitHub REST API `2026-03-10` 创建含 `merge_queue` 的 ruleset 返回 HTTP 422：`Validation Failed: ["Invalid rule 'merge_queue': "]`。
- 被拒绝的请求未修改任何 ruleset、branch protection 或 Merge Queue 设置。
- 2026-12-18 维护者决定暂不创建组织或迁移仓库，因此 L5 真实队列验证记录为“环境不适用（未验证）”，不宣称通过。

## 就绪与回滚

兼容性改动保留在 `main`。若未来仓库迁入符合资格的组织，可直接添加指向 `~DEFAULT_BRANCH` 的 `merge_queue` ruleset 规则，然后创建低风险 PR 验证真实 `merge_group` 所有 Required Checks、失败阻断和修复恢复。回滚时只移除/禁用队列规则，不得删除或降低安全 Required Checks。
