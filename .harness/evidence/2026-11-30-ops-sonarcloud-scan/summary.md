# SonarCloud 扫描与门禁诊断 — Summary

## Candidate

- Repository: `pantheon-ops`, candidate `26b5f098`（`main` ref 上的 workflow_dispatch；工作树另有未提交改动，不在本扫描内）
- Foundation lock: `pantheon-base-v0.19.1` (`7f5cc804`)
- 首次诊断 2026-11-30 13:20 (UTC+8)；token 轮换后复测 2026-11-30T06:10Z 起

## 结论（11/30 复测：扫描已恢复，质量门禁未通过）

- `SONAR_TOKEN` 轮换并验证有效后，`workflow_dispatch` 运行
  [46364520486](https://github.com/duanxldragon/pantheon-ops/actions/runs/46364520486)
  在 `26b5f098` 上 **completed success**（Set up job / Checkout / SonarCloud Scan / 清理全部 success）。
  同阶段此前的 [46258885466](https://github.com/duanxldragon/pantheon-ops/actions/runs/46258885466) 在 2.4s 因 JRE metadata HTTP 403 失败，本次已越过该引导。
- SonarCloud 新分析：`b081747a-2713-412a-9f5e-cf25baaa8946`，时间 `2026-11-30T06:11:08Z`，revision `26b5f098`。旧门禁周期（停在 2026-08-10 `previous_version`）被刷新。
- **质量门禁 `ERROR`**：唯一红灯 `new_security_rating` 实际 5.0（阈值 >1）；其余条件 OK——`new_reliability_rating` 1、`new_maintainability_rating` 1、`new_duplicated_lines_density` 1.3%、`new_security_hotspots_reviewed` 100%。
  当前读数：bugs 0、vulnerabilities 16、code_smells 338。
- 区分结论：**扫描恢复通过**；**质量门禁未通过**。门禁红是本次新分析的真实结果，整改由维护者另派任务处理，不在本诊断任务内改阈值或豁免。
- 合并规则查证：`pantheon-ops` 现有两个生效 ruleset——默认分支 Copilot review、release 分支治理（要求 Docs Governance / Frontend Contract / Backend Tests）。**SonarCloud 结果不是必需检查**，门禁红不阻塞普通合并，但仍是维护者验收/Release 的依据。
- `.github/workflows/sonarcloud.yml` 与 `sonar-project.properties` 无需语义修改；失败原因是凭据，不是配置。

## Base 项目触发方式变更（维护者操作）

- 维护者已把 `duanxldragon_pantheon-base` 的 SonarCloud 分析方式改为**手动（CI/按需）**：
  `sonar.autoscan.enabled` 由 `true` 改为 `false`（`api/settings/values` 复读确认）。
- Base 的 `SONAR_TOKEN` 已更新为新 token，并用 `api/authentication/validate` 验证 `valid:true`；`SONAR_HOST_URL` 未改。
- **显式 gap**：Base 仓库当前没有 `.github/workflows/sonarcloud.yml`（`gh workflow list --all`），手动模式下尚无 CI 入口；Base 最近分析仍是 `2026-11-27T05:07Z` / `c0cd6a25`（自动分析时期的 gate OK）。按需扫描需先补 workflow 或使用本地 scanner，不在本 Ops 任务范围。

## Verification

| 检查                                            | 结果                                                            |
| ----------------------------------------------- | --------------------------------------------------------------- |
| `gh run view 46364520486`                       | completed success；扫描步骤 success                             |
| `gh run view 46258885466 --log-failed`          | 旧失败：HTTP 403 于 JRE metadata，扫描器退出 1                  |
| `api/project_analyses/search`（ops, main）      | 新分析 `b081747a…` @ 2026-11-30T06:11:08Z / `26b5f098`          |
| `api/qualitygates/project_status`（analysisId） | `ERROR`；`new_security_rating` 5.0 > 1                          |
| `api/project_branches/list`（ops）              | main：0 bugs / 16 vulnerabilities / 338 code smells，gate ERROR |
| `api/settings/values`（base/ops autoscan）      | base `false`（维护者改手动）、ops `false`（CI-based）           |
| `gh workflow list`（base）                      | 无 sonar workflow                                               |
| `api/authentication/validate`                   | token `valid:true`                                              |
| `gh api .../rulesets`（ops）                    | 无 SonarCloud 必需检查                                          |

## Gap

1. **质量门禁红**：`new_security_rating` 5.0、16 vulnerabilities——需独立整改任务（维护者另派），本任务只记录结果。
2. **Base 手动模式无 CI 入口**：Automatic Analysis 已关闭但仓库无 sonar workflow，需补 workflow（参照 `pantheon-ops`）或约定本地 scanner 流程。
3. 凭据值不入库；轮换与授权按维护者门禁处理。

扫描恢复已达成；质量门禁结果已记录且为 `ERROR`，任务按诊断范围关闭，整改显式转出。
