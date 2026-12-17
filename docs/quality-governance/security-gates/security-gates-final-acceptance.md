# L5 最终验收报告：Security Gates PR 强制门禁与 OSV 修复

- 阶段：L5（GitHub 远端验证与 PR 验收）
- 日期：2026-12-17
- 仓库：`https://github.com/duanxldragon/pantheon-ops`
- 分支：`fix/security-gates-pr-enforcement`
- 代码提交（验证基线）：`2dab95bdf0d21dd6b370040f3be9cc208e5cff46`
  - `34668b3a` `fix(security): enforce dependency scans and strict security gate`
  - `cda8ae1d` `fix(security): upgrade vulnerable Go and frontend dependencies`
  - `2dab95bd` `docs(security): document security gates investigation and validation`
- PR：[pantheon-ops#282](https://github.com/duanxldragon/pantheon-ops/pull/282)（标题：`fix(security): enforce dependency scans on PR and merge queue`）
- 状态：**OPEN / MERGEABLE / 未合并**（按任务书未经用户明确授权不得合并 PR）
- 本报告提交为代码验证提交之后的文档增量，不改变已验证的代码内容。

## 1. GitHub 实际运行

### Security Gates Workflow

| 项目     | 值                                                                      |
| -------- | ----------------------------------------------------------------------- |
| Workflow | `Security Gates`（`.github/workflows/security.yml`）                    |
| Run ID   | `50043075953`                                                           |
| URL      | `https://github.com/duanxldragon/pantheon-ops/actions/runs/50043075953` |
| 事件     | `pull_request`（PR #282，真实 PR 事件触发）                             |
| Head SHA | `2dab95bdf0d21dd6b370040f3be9cc208e5cff46`                              |
| 结论     | **success**                                                             |

Job 状态：

| Job                        | 结论        | Job ID       | 耗时  | URL                                                                                      |
| -------------------------- | ----------- | ------------ | ----- | ---------------------------------------------------------------------------------------- |
| Dependency Vulnerabilities | **success** | 154269997499 | 2m26s | `https://github.com/duanxldragon/pantheon-ops/actions/runs/50043075953/job/154269997499` |
| Secret Scan                | success     | 154269997038 | 42s   | `https://github.com/duanxldragon/pantheon-ops/actions/runs/50043075953/job/154269997038` |
| Workflow Posture           | success     | 154269997596 | 14s   | `https://github.com/duanxldragon/pantheon-ops/actions/runs/50043075953/job/154269997596` |
| CodeQL Security Scan       | success     | 154269997661 | 3m57s | `https://github.com/duanxldragon/pantheon-ops/actions/runs/50043075953/job/154269997661` |
| CodeQL Alert Gate          | success     | 154272531100 | 7s    | `https://github.com/duanxldragon/pantheon-ops/actions/runs/50043075953/job/154272531100` |
| Security Gates（汇总）     | **success** | 154272619868 | 2s    | `https://github.com/duanxldragon/pantheon-ops/actions/runs/50043075953/job/154272619868` |

关键验证结果：

- `Dependency Vulnerabilities` 不再在 `pull_request` 上 skipped，实际执行全部 4 个依赖扫描并上传报告。
- `Security Gates`（`Enforce security results`）日志输出：
  - `Dependency Vulnerabilities: success`
  - `Secret Scan: success`
  - `Workflow Posture: success`
  - `CodeQL Security Scan: success`
  - `CodeQL Alert Gate: success`
- `Dependency Vulnerabilities` 的 `Enforce dependency vulnerability gate` 步骤实际调用 `node scripts/check-security-reports.mjs --reports-dir security-reports`，日志：
  - `[security-gates] govulncheck findings=0 outcome=success`
  - `[security-gates] npm-audit-root high=0 critical=0 moderate=0 outcome=success`
  - `[security-gates] npm-audit-frontend high=0 critical=0 moderate=0 outcome=success`
  - `[security-gates] osv-scanner findings=0 blocked=0 allowed_unreachable=0 outcome=success`
  - `[security-gates] PASS dependency security reports`

### 其他 PR 运行

| Workflow                | Run ID        | 事件           | 结论                                                                                                                                                                                 | URL                                                                     |
| ----------------------- | ------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| Code Quality Gates      | `50043075839` | `pull_request` | **success**（Change Scope、Docs Governance、Frontend Contract、Backend Tests、Go Lint、Duplication Gate、Smoke Sanity、Quality Gates 全部 success）                                  | `https://github.com/duanxldragon/pantheon-ops/actions/runs/50043075839` |
| SonarCloud Scan         | `50043075750` | `pull_request` | success                                                                                                                                                                              | `https://github.com/duanxldragon/pantheon-ops/actions/runs/50043075750` |
| Pull Request Automation | `50043076183` | `pull_request` | `PR Governance Prereq`/`GitHub Feedback Prereq` success；非 required `Automate Solo PR` fail（仓库缺少 `RELEASE_GATE_TOKEN` secret，与上一 PR 相同既有配置，不阻断 required checks） | `https://github.com/duanxldragon/pantheon-ops/actions/runs/50043076183` |

## 2. OSV / 依赖扫描结果与 Artifact

### 扫描结果

- OSV Scanner v2.3.3 在 PR 运行中实际扫描 `backend/go.mod`（129 packages）、`frontend/package-lock.json`（495 packages）、root `package-lock.json`（9 packages），退出码 `0`。
- `osv-scanner.json`：`{"results":[],"experimental_config":{"licenses":{"summary":false,"allowlist":null}}}`（0 findings）。
- `govulncheck.json`：1,050,076 bytes，合法 JSON 流且 findings=0（报告校验脚本通过）。
- `npm-audit-root.json`：high/critical/moderate=0；`npm-audit-frontend.json`：0 vulnerabilities。
- 本地下载的 PR Artifact 再次用 `node scripts/check-security-reports.mjs --reports-dir <artifact>` 校验：**exit 0 / PASS**（4 个工具全部 0 findings/blocked）。

### Artifact 列表（Run `50043075953`）

| Artifact                            | ID            | 大小          | 创建时间（UTC）      | 过期  | 可获取             |
| ----------------------------------- | ------------- | ------------- | -------------------- | ----- | ------------------ |
| `security-dependency-reports`       | `17110532502` | 112,516 bytes | 2026-12-17T11:35:18Z | false | 是（已下载并校验） |
| `security-secret-reports`           | `17110800436` | 145 bytes     | 2026-12-17T11:33:32Z | false | 是                 |
| `security-codeql-alert-report`      | `17109942395` | 154 bytes     | 2026-12-17T11:37:15Z | false | 是                 |
| `security-workflow-posture-reports` | `17109482629` | 140 bytes     | 2026-12-17T11:33:06Z | false | 是                 |

`security-dependency-reports` 下载内容：`govulncheck.json`、`npm-audit-root.json`、`npm-audit-frontend.json`、`osv-scanner.json`；未包含凭据或完整工作区。

## 3. Required Status Check 与分支保护

- `main` 分支保护 required status checks contexts：**`Quality Gates`、`Security Gates`**（只读 API 核对）。
- PR #282 检查结果：
  - `Quality Gates`：**pass**（Run `50043075839`）
  - `Security Gates`：**pass**（Run `50043075953`）
  - 其他检查（Backend Tests、Frontend Contract、Go Lint、Smoke Sanity、Docs Governance、Duplication Gate、Secret Scan、Workflow Posture、CodeQL、CodeQL Alert Gate、SonarCloud）全部 pass。
- PR #282 `mergeable=MERGEABLE`、`mergeStateStatus=UNSTABLE`：仅因非 required 的 `Automate Solo PR` 因缺失 `RELEASE_GATE_TOKEN` 失败；两个 required checks 均为 success。
- 未修改 GitHub 分支保护、rulesets 或仓库设置；Workflow 文件变更未改变 required check 名称 `Security Gates`。

## 4. Merge Queue 验证

- 只读查询：GraphQL `repository.mergeQueue(branch:"main")` 返回 `null`；仓库 rulesets 无 `merge_queue` rule；REST `/merge-queue` 返回 404。
- 结论：**当前仓库未启用 Merge Queue，T05 远端验证标记为 `NOT_APPLICABLE`**（未伪造 merge_group 运行）。
- Workflow 已保留 `merge_group:` 触发器，且 `dependency-vulnerabilities` 无排除 `merge_group` 的条件；L4 静态测试验证；若管理员后续在 UI 启用 Merge Queue，可直接按 `merge_group` 事件再次验收。

## 5. 事件覆盖与验收对照

| 验收项                               | 结果                     | 证据/说明                                                                       |
| ------------------------------------ | ------------------------ | ------------------------------------------------------------------------------- |
| PR 事件真实触发                      | PASS                     | Run `50043075953`，`event=pull_request`                                         |
| PR 必需依赖扫描实际执行              | PASS                     | `Dependency Vulnerabilities` success 2m26s，非 skipped                          |
| OSV Scanner 执行且有明确结果         | PASS                     | exit 0；`results=[]`；Artifact `osv-scanner.json` 124 bytes                     |
| OSV Call Analysis 根因修复           | PASS                     | 真实漏洞升级后 0 findings；govulncheck 0 findings；无 ignore                    |
| Required Job 无意外 skipped          | PASS                     | 5 个 required Job 全部 success 且汇总逐项确认                                   |
| Security Gates 汇总正确              | PASS                     | `Security Gates` success；汇总日志 5 项 success                                 |
| Artifact 可获取                      | PASS                     | `security-dependency-reports` ID `17110532502`，已下载校验 PASS                 |
| Required Status Check 核对           | PASS                     | main protection contexts `Quality Gates`/`Security Gates`，两者均 pass          |
| Merge Queue 验证或明确不适用         | PASS（`NOT_APPLICABLE`） | API `mergeQueue=null`，无 merge_queue rule                                      |
| PR 未擅自合并                        | PASS                     | PR #282 保持 OPEN，未执行 merge                                                 |
| push/schedule/workflow_dispatch 保留 | PASS（静态+基线）        | workflow 触发器保留；L4 静态测试通过；本次 L5 未额外触发 schedule/dispatch 实跑 |
| 最终报告完整                         | PASS                     | 本文件；L0–L4 报告同目录；PR 链接与 Run/Artifact 已记录                         |

## 6. 未完成事项、残留风险与管理员待办

1. **PR 合并授权**：按任务书未合并 PR #282；需要维护者明确授权后才能合并（建议 squash merge，并删除分支）。
2. **Base-first 回收**：`backend/go.mod`、`backend/go.sum`、`frontend/package-lock.json` 与 `tests/scripts/security-workflow.test.mjs` 属于共享/继承相关文件；本 PR 在 Ops 侧完成安全升级，后续需同步回 `pantheon-base` 并通过 foundation release 消费，避免 clean rebuild 覆盖或 `check:shared-drift` 漂移。
3. **Automate Solo PR 非 required 失败**：仓库缺少 `RELEASE_GATE_TOKEN` secret（既有配置问题，非本 PR 引入）；不影响 `Quality Gates` / `Security Gates` required checks，但自动合并任务无法运行。
4. **Merge Queue**：当前未启用；如未来启用，需要管理员/维护者按本报告 L4 T05 方案复验 `merge_group` 真实 run。
5. **CodeQL Alert Gate 既有基线**：PR/merge_group 仍为 report-only（既有策略），未在本次扩大范围修改；如要求 PR 也阻断既有 high/critical alerts，需单独授权处理历史告警。
6. **工作流 PR Body 治理 advisory**：本 PR 无 Harness task packet，PR body 的 Task ID/Task Manifest 等字段为 `none`；`PR Governance Prereq` Job 为 success（校验步骤 continue-on-error/advisory），`Validate PR governance body` 步骤可能显示 advisory warning，不阻断合并门禁。

## 7. 回滚方式

- 优先 revert 本 PR 的独立提交（或对已合并 PR 执行 revert）：`34668b3a` → `cda8ae1d` → `2dab95bd`（及本报告提交）。
- 若门禁导致正常构建误阻断，先 revert 对应 Workflow/脚本/依赖提交并保留本报告、L1 调查与 L4 验证证据；不得通过删除扫描、添加永久 ignore、Job 级 `continue-on-error` 或关闭 required checks 绕过。
- 依赖升级可单独回滚，但回滚后真实漏洞会再次被严格门禁阻断，需按正确升级方案处理，不得恢复忽略逻辑。

## 8. L5 结论

**PASS（远端 PR 验证通过，PR 保持 OPEN 待用户授权合并）**。真实 `pull_request` 下 `Dependency Vulnerabilities` 已执行并成功，OSV Call Analysis/依赖门禁实际使用严格报告校验，0 findings，Artifact 可获取并校验通过；`Security Gates` 与 `Quality Gates` required checks 全部通过；Merge Queue 当前 `NOT_APPLICABLE`，未擅自合并 PR。

## 9. 2026-12-17 合并与 Base-first 回收补充（v0.26.2 消费）

- PR #282 已合并至 `pantheon-ops` `main`：`287d4aa27d07b6f1a04f67bbf68341264f54b686`；原第 6 节第 1 项关闭。
- Base-first 回收：Base PR #580 已合并至 `pantheon-base` `main`：`be15c0750a9b67f95ffe5a4588104abbfd7c285b`；严格 Security Gates（所有事件执行依赖扫描、共享 `scripts/check-security-reports.mjs`、`security-workflow.test.mjs`/`security-gates-reports.test.mjs`/`security-audit-exit.test.mjs` 与汇总仅接受 success）及共享依赖安全升级（Go 1.26.12、`golang.org/x/net v0.64.0`、`golang.org/x/crypto v0.60.0`、frontend `semver 6.3.2/7.8.6`）已落入 Base。
- 正式 Foundation 发布：`pantheon-base-v0.26.2`（Release Gate run `50059958174` success；Foundation Release Cut run `50063109792` success；annotated tag object `72d263845657ff9016547bf7d87b181daf865a74`；bundle SHA-256 `668307048d6a4a8c86ff40c07c31b6622862ccab3e1b08554c24f5d32af1776c`；repo.tar SHA-256 `08f4f5493eb59688e4deb0a267aeb096e34c9683223320cf526b1135e8283fb6`）。
- Ops 消费：分支 `feat/ops-v0262-security-gates-consume` 通过官方 `fetch:base-release --release pantheon-base-v0.26.2` 锁定，保留 Ops `.github/workflows/security.yml` overlay 与 `github.com/pkg/sftp v1.13.13`，并将 Ops-only `live-env.ts` 归入 `businessPaths` 的 `frontend/tests/smoke/business/helpers` 以消除 shared drift；clean rebuild 55 declared paths / 5629 owned / 62 generated，live/clean shared drift PASS；原第 6 节第 2 项关闭。
- 任务证据：`.harness/evidence/2026-12-17-ops-v0262-foundation-consume/`（`summary.md`、`commands.json`、`review.md`、`pr-body.md`）。
