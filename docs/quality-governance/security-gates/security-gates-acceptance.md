# Ops Security Gates Acceptance Report

## 仓库与最终 main

- 仓库：`pantheon-ops`
- 最终 `main`：`4002dcbf3c3d33b1d147c4c1fc3eda2069e02858`（PR #288，Merge Queue 工作流兼容性适配）
- CodeQL PR Delta Gate 实现：PR #284，合并提交 `1ed2330f23323c0d6a6f29876f737fd241233a73`
- 合并后 main push 检查：Security Gates run `50206399609` success；Code Quality Gates run `50206399639` success

## 最终验收矩阵

状态定义：**通过**（有对应证据）、**未通过**（失败）、**环境不适用**（平台资格限制，未执行，不声称为通过）。

| 验收项                                         | pantheon-ops         | 证据                                                                                                                                                                                                                      |
| ---------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PR 新增 Critical 阻断                          | 通过                 | PR #287（head `28c50f5ff5838d987994dadc062ebeda14a065cf`），run `50200883617`：Delta job `154823906730` FAIL（`newCritical=2`）、Security Gates job `154824492219` FAIL。                                                 |
| PR 新增 High 阻断                              | 通过                 | PR #286（失败 head `be5c98b40c755919d1d3d05385fbebd768754182`），run `50202975709`：Delta job `154830575545` FAIL（`newHigh=2`，同时 `existingHighCritical=1`）、Security Gates job `154830778666` FAIL。                 |
| 历史存量不误阻断                               | 通过                 | PR #285（head `6fb3cf78beb9bf02b5ca46d475aae2c721836553`），run `50200746065`：Delta PASS（`baseResults=11`、`existing=11`、`existingHighCritical=1`）、Security Gates PASS。                                             |
| 修复告警识别正确                               | 通过                 | PR #286 修复提交 `ade3fd227d1d685eeaa4aa6871e0bb557bd161c8` 后 run `50204320674` Delta/Security Gates 均 PASS；自动测试覆盖 fixed historical alert。                                                                      |
| 重新引入告警阻断                               | 通过（自动测试）     | `tests/scripts/codeql-pr-delta.test.mjs` 验证 `historicalIdentities` 重新引入失败（`reintroducedHigh=1`）；当前 main 基线未保存历史身份，未通过修改策略制造 live PR。                                                     |
| API 权限不足 / 限流 / 5xx Fail Closed          | 通过（自动测试）     | 双仓同构 15/15 测试覆盖 HTTP 403、429 重试耗尽、5xx 重试耗尽、分页完整性。                                                                                                                                                |
| 报告缺失 / 非法 JSON / schema 异常 Fail Closed | 通过（自动测试）     | 覆盖缺失/空/非法/非 CodeQL SARIF、缺失 SHA、未知 severity、无法匹配 fingerprint。                                                                                                                                         |
| 基线保护                                       | 通过                 | base/head 策略文件差异检查拒绝普通 PR 修改 baseline/exception；仅 bootstrap 允许有效 baseline + 空 exceptions。                                                                                                           |
| 例外审计与过期                                 | 通过                 | 精确 fingerprint/path/rule 例外；过期、通配、重复、缺失字段均失败。                                                                                                                                                       |
| PR Required Check 行为                         | 通过                 | 经典 Branch Protection 要求 `Quality Gates`、`Security Gates`；ruleset `17011516` 要求 `Docs Governance`、`Frontend Contract`、`Backend Tests`；L3 失败时 Security Gates 汇总失败，L4 适配 PR 所有 Required Checks 通过。 |
| 真实 `merge_group` 触发                        | 环境不适用（未验证） | `pantheon-ops` 为个人账号 `duanxldragon` 的 public 仓库，GitHub API 对 `merge_queue` 规则返回 HTTP 422 `Invalid rule 'merge_queue'`。                                                                                     |
| `merge_group` 所有 Required Checks             | 环境不适用（未验证） | 静态兼容与 workflow 测试通过，但没有真实 `merge_group` 运行证据，不声称为通过。                                                                                                                                           |
| Merge Queue 正向合并                           | 环境不适用（未验证） | 个人账号仓库无法启用 Merge Queue。                                                                                                                                                                                        |
| Merge Queue 负向阻断                           | 环境不适用（未验证） | 个人账号仓库无法启用 Merge Queue。                                                                                                                                                                                        |
| 队列修复后恢复                                 | 环境不适用（未验证） | L3 PR 修复恢复已通过；L5 队列恢复无法执行。                                                                                                                                                                               |

## 未完成事项和风险接受记录

1. **L5 平台缺口（已接受/延期）**：2026-12-18 维护者明确决定不创建组织或迁移仓库，以避免管理成本。因此 L5 真实 Merge Queue 验证未执行，专项不应宣称全部关闭条件满足；L6 对队列相关项保留“环境不适用”。
2. **管理员残余风险**：`.github/**` 与 `scripts/**` 的 CODEOWNERS/非作者审查尚未在个人仓库配置，作为管理员侧残余风险保留；如未来增加协作者，应补上 CODEOWNERS/非作者审查，避免候选 PR 修改门禁工作流或 checker。
3. **无安全降级**：未删除门禁、未关闭扫描、未加入 `continue-on-error` 绕过；失败的 Merge Queue API 请求未修改任何 ruleset、branch protection 或队列设置。

## 证据位置

- 本地 L3 报告与结构化测试日志：workspace `.tmp/l3-evidence/`
- 汇总报告：workspace `.tmp/L3-L5-execution-report.md`
- GitHub PR/Check：PR #284、#288 已合并；PR #285、#286、#287 为关闭且未合并的 L3 测试 PR。
