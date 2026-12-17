# L0 基线确认报告：Pantheon Ops Security Gates

- 阶段：L0（只读基线确认）
- 日期：2026-12-17
- 仓库：`D:\workspace\go\pantheon-platform\pantheon-ops`（`https://github.com/duanxldragon/pantheon-ops.git`）
- 任务书基线：`50316f8caaf31e5fcc1c9fc487e4f67ad92ad44e`
- 执行方式：仅只读本地命令与 GitHub 只读 API；未修改仓库文件、未提交、未推送、未调整仓库设置

## 1. 仓库与工作区基线

| 项目                                                      | 结果                                                                              |
| --------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Git 根目录                                                | `D:/workspace/go/pantheon-platform/pantheon-ops`                                  |
| remote                                                    | `origin https://github.com/duanxldragon/pantheon-ops.git`（fetch/push 同源）      |
| 当前分支                                                  | `main`                                                                            |
| 当前 HEAD                                                 | `50316f8caaf31e5fcc1c9fc487e4f67ad92ad44e`                                        |
| 远端最新 `origin/main`（执行 `git fetch origin main` 后） | `50316f8caaf31e5fcc1c9fc487e4f67ad92ad44e`                                        |
| 远端 main 最新提交                                        | `50316f8c test(ops): add reusable live K8s and Prometheus smoke specs (#281)`     |
| 与审查基线对比                                            | 一致（HEAD = origin/main = 审查基线；`git log 50316f8c..origin/main` 无额外提交） |
| 工作区状态                                                | `git status --short` 为空，无未提交修改；无需要保护的文件                         |
| 破坏性操作                                                | 无（未执行 reset/clean/checkout 丢弃等）                                          |

GitHub 仓库设置（只读 API）：

- `default_branch=main`
- `allow_squash_merge=true`，`allow_merge_commit=false`，`allow_rebase_merge=false`，`allow_auto_merge=true`，`delete_branch_on_merge=true`
- `branches/main/protection`：`enforce_admins=true`；required status checks contexts 为 **`Quality Gates`、`Security Gates`**；`required_pull_request_reviews.required_approving_review_count=0`（PR 流程必需，非直接 push）
- rulesets：`Copilot review for default branch`（copilot_code_review）、`release branch governance`（deletion/non_fast_forward/pull_request/required_status_checks：Docs Governance、Frontend Contract、Backend Tests）
- Merge Queue：GraphQL `repository.mergeQueue(branch:"main")` 返回 `null`；rulesets 中无 `merge_queue` rule；REST `/merge-queue` 探测 404。当前无证据表明已启用 Merge Queue（如仓库 UI 实际启用，需管理员确认，见 §7）

## 2. 安全相关 Workflow 清单

### 2.1 `.github/workflows/security.yml`（本专项主对象）

- `name: Security Gates`
- 触发：
  - `pull_request:`（无 paths 过滤）
  - `push:` branches `main`、`release/**`
  - `merge_group:`
  - `schedule:` cron `23 2 * * 1`
  - `workflow_dispatch:`
- 顶层权限：`actions: read`、`contents: read`
- Job 结构：

| Job key / name                                              | needs                                                                                               | `if`                                                                                                                         | `continue-on-error`                                                                                                         | Artifact                                                                                              | 作用                                                                                                                   |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `dependency-vulnerabilities` / `Dependency Vulnerabilities` | 无                                                                                                  | `github.event_name == 'schedule' \|\| github.event_name == 'workflow_dispatch' \|\| github.event_name == 'push'`（第 21 行） | 仅 4 个 Report 扫描 step（govulncheck、npm audit root、npm audit frontend、osv-scanner）为 `true`；Enforce 步骤为默认 false | `security-dependency-reports`（`if: always()`，`path: security-reports/`，`if-no-files-found: warn`） | Go/root npm/frontend npm/OSV 扫描并执行门禁                                                                            |
| `secret-scan` / `Secret Scan`                               | 无                                                                                                  | 无（所有触发事件执行）                                                                                                       | `Report leaked secrets`（gitleaks）为 `true`                                                                                | `security-secret-reports`（`if: always()`）                                                           | gitleaks 扫描 + `Enforce secret scan gate`                                                                             |
| `workflow-posture` / `Workflow Posture`                     | 无                                                                                                  | 无                                                                                                                           | `Report workflow risks with zizmor` 为 `true`                                                                               | `security-workflow-posture-reports`（`if: always()`）                                                 | zizmor workflow 审计 + `Enforce workflow posture gate`                                                                 |
| `codeql-security` / `CodeQL Security Scan`                  | 无                                                                                                  | 无                                                                                                                           | 无                                                                                                                          | 无                                                                                                    | CodeQL 初始化/分析（`go, typescript`，`security-extended`）                                                            |
| `codeql-alerts` / `CodeQL Alert Gate`                       | `codeql-security`                                                                                   | `always()`                                                                                                                   | 无                                                                                                                          | `security-codeql-alert-report`（`if: always()`）                                                      | 查询 open CodeQL alerts；PR/merge_group 为 report-only 退出 0；push/schedule/dispatch 对 high/critical 计数非 0 退出 1 |
| `security-gates` / `Security Gates`                         | `dependency-vulnerabilities`, `secret-scan`, `workflow-posture`, `codeql-security`, `codeql-alerts` | `always()`                                                                                                                   | 无                                                                                                                          | 无                                                                                                    | 汇总所需 Job 的 `needs.<job>.result`                                                                                   |

`dependency-vulnerabilities` 当前扫描命令与关键配置：

- `Report Go vulnerabilities`（id `govulncheck`，working-directory `backend`，continue-on-error true）：
  `go run golang.org/x/vuln/cmd/govulncheck@v1.3.0 -json ./... > ../security-reports/govulncheck.json`
- `Report root npm vulnerabilities`（id `npm-audit-root`，continue-on-error true）：
  `npm ci --ignore-scripts` + `npm audit --registry=https://registry.npmjs.org --json --audit-level=high > security-reports/npm-audit-root.json`
- `Report frontend npm vulnerabilities`（id `npm-audit-frontend`，working-directory `frontend`，continue-on-error true）：
  `npm ci --ignore-scripts` + `npm audit --registry=https://registry.npmjs.org --json --audit-level=high > ../security-reports/npm-audit-frontend.json`
- `Report OSV vulnerabilities`（id `osv-scanner`，continue-on-error true）：
  `go run github.com/google/osv-scanner/v2/cmd/osv-scanner@v2.3.3 scan --recursive --call-analysis=go --format json --output security-reports/osv-scanner.json .`
- `Enforce OSV call analysis`（`if: always()`）：
  `jq -e '[.results[]?.packages[]?.groups[]?.experimental_analysis? // {} | to_entries[]? | select(.value.called != false)] | length == 0' security-reports/osv-scanner.json`
- `Enforce dependency vulnerability gate`（`if: always()`）：
  读取步骤 outcome `GOVULNCHECK_RESULT`、`NPM_AUDIT_ROOT_RESULT`、`NPM_AUDIT_FRONTEND_RESULT`、`OSV_CALL_ANALYSIS_RESULT`；任一步骤不为 `success` 即 `exit 1`。

### 2.2 其他 `.github/workflows/`（非本安全汇总主体）

| Workflow                                                          | 触发                                                                          | 主要 Jobs                                                                                                               | 与 Security Gates 的关系                                                                                                                                                              |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `quality.yml`（`Code Quality Gates`）                             | `workflow_dispatch`, `pull_request`, `push`（main/release/**）, `merge_group` | Change Scope, Docs Governance, Frontend Contract, Backend Tests, Go Lint, Duplication Gate, Smoke Sanity, Quality Gates | 独立的质量门禁；提供 required check `Quality Gates`；Docs Governance 的 `test:scripts` 会运行 `tests/scripts/security-workflow.test.mjs` 等脚本测试，但 `Security Gates` 汇总不依赖它 |
| `pr-automation.yml`（`Pull Request Automation`）                  | `pull_request`                                                                | PR Governance Prereq, GitHub Feedback Prereq, Automate Solo PR                                                          | 非安全扫描门禁；Automate Solo PR 请求 Copilot 并尝试用 `RELEASE_GATE_TOKEN` 启用 auto-merge（当前仓库缺该 secret 时该非 required job 会失败）                                         |
| `sonarcloud.yml`（`SonarCloud Scan`）                             | `workflow_dispatch`, `push`, `pull_request`                                   | SonarCloud Scan                                                                                                         | 独立 SonarCloud 质量扫描；不属于 Security Gates 汇总的 required check                                                                                                                 |
| `branch-hygiene.yml`（`Branch Hygiene`）                          | `push`, `schedule`, `workflow_dispatch`                                       | Cleanup Stale Branches                                                                                                  | 分支清理，不是安全扫描                                                                                                                                                                |
| `inheritance-drift-detection.yml`（`Base Compatibility Rebuild`） | `schedule`, `workflow_dispatch`                                               | rebuild                                                                                                                 | Base 兼容重建，不是安全扫描                                                                                                                                                           |

安全汇总相关检查集中在 `.github/workflows/security.yml`；未发现其他重复定义 OSV/govulncheck/npm audit/gitleaks/zizmor/CodeQL security 汇总的 Workflow。

## 3. 当前事件与 Job 触发矩阵

| 事件                      | dependency-vulnerabilities | secret-scan | workflow-posture | codeql-security | codeql-alerts                   | security-gates（汇总）                 |
| ------------------------- | -------------------------- | ----------- | ---------------- | --------------- | ------------------------------- | -------------------------------------- |
| `pull_request`            | **skipped（不安全缺口）**  | 运行        | 运行             | 运行            | 运行（内部 report-only 退出 0） | 运行（当前允许 dependency 为 skipped） |
| `merge_group`             | **skipped（不安全缺口）**  | 运行        | 运行             | 运行            | 运行（内部 report-only 退出 0） | 运行（当前允许 dependency 为 skipped） |
| `push`（main/release/**） | 运行                       | 运行        | 运行             | 运行            | 运行（high/critical 阻断）      | 运行                                   |
| `schedule`                | 运行                       | 运行        | 运行             | 运行            | 运行（high/critical 阻断）      | 运行                                   |
| `workflow_dispatch`       | 运行                       | 运行        | 运行             | 运行            | 运行（high/critical 阻断）      | 运行                                   |

补充：`dependency-vulnerabilities` 没有路径过滤；其 `if` 直接按 `github.event_name` 排除 `pull_request` 与 `merge_group`。

## 4. 当前门禁汇总逻辑

`security-gates` Job（`if: always()`）读取 5 个 `needs.*.result`：

- `DEPENDENCY_VULNERABILITIES_RESULT`：当值为 `success` **或 `skipped`** 时不失败；其他值（`failure`、`cancelled`、其他未知）导致失败。
- `SECRET_SCAN_RESULT`、`WORKFLOW_POSTURE_RESULT`、`CODEQL_SECURITY_SCAN_RESULT`、`CODEQL_ALERT_RESULT`：必须全部等于 `success`，否则失败。
- 问题：
  1. 在 `pull_request` / `merge_group` 上，`dependency-vulnerabilities` 被 Job `if` 明确跳过，而汇总逻辑允许 `skipped`，因此这两个事件下依赖漏洞门禁不改可绕过（但 `Security Gates` 仍显示通过）。
  2. 依赖扫描 Job 内部 `Enforce dependency vulnerability gate` 只看步骤 outcome；步骤使用 `continue-on-error: true` 的 Report 步骤在成功时 outcome 可能为 `success`，但报告内容中的发现需要后续解析步骤/Fallback 保证。当前 OSV 依赖内联 `jq` 表达式；govulncheck 报告只在 outcome 失败时阻断。
  3. `security-gates` 自身是分支保护要求的 `Security Gates` status check；由于 `if: always()`，上游失败/跳过时汇总会运行并显式判断。若汇总 Job 被取消或未调度，GitHub 不会产生成功状态，PR 仍会被保护规则阻断（但需 L5 远端验证实际名称）。

## 5. 最近失败运行记录

目标运行：`https://github.com/duanxldragon/pantheon-ops/actions/runs/49973369648`

| 项目                | 值                                                                      |
| ------------------- | ----------------------------------------------------------------------- |
| Run ID              | `49973369648`                                                           |
| Workflow / Event    | `Security Gates` / `push`                                               |
| Branch / SHA        | `main` / `50316f8caaf31e5fcc1c9fc487e4f67ad92ad44e`                     |
| Conclusion / Status | `failure` / `completed`                                                 |
| 创建/更新时间       | 2026-12-17T04:09:14Z / 2026-12-17T04:14:57Z                             |
| URL                 | `https://github.com/duanxldragon/pantheon-ops/actions/runs/49973369648` |

Job 结论：

| Job                        | Job ID       | 结论        | 时间（UTC）       | 关键情况                                                                                               |
| -------------------------- | ------------ | ----------- | ----------------- | ------------------------------------------------------------------------------------------------------ |
| Dependency Vulnerabilities | 154036784887 | **failure** | 04:09:17–04:12:02 | OSV step exit 1 后，`Enforce OSV call analysis` exit 1，`Enforce dependency vulnerability gate` exit 1 |
| Security Gates             | 154039306594 | **failure** | 04:14:53–04:14:56 | 收到 `DEPENDENCY_VULNERABILITIES_RESULT: failure`，退出 1                                              |
| Secret Scan                | 154036784888 | success     | 04:09:16–04:10:04 | gitleaks 成功                                                                                          |
| Workflow Posture           | 154036784830 | success     | 04:09:17–04:09:29 | zizmor 成功                                                                                            |
| CodeQL Security Scan       | 154036784487 | success     | 04:09:16–04:14:44 | CodeQL 成功                                                                                            |
| CodeQL Alert Gate          | 154039255648 | success     | 04:14:46–04:14:51 | 查询与上传成功                                                                                         |

Artifacts（`run 49973369648`，`expired=false`）：

| Artifact                            | Artifact ID | 大小          | 创建时间（UTC）      | 可获取 |
| ----------------------------------- | ----------- | ------------- | -------------------- | ------ |
| `security-dependency-reports`       | 17080290527 | 125,014 bytes | 2026-12-17T04:11:59Z | 是     |
| `security-codeql-alert-report`      | 17080310296 | 154 bytes     | 2026-12-17T04:14:49Z | 是     |
| `security-secret-reports`           | 17079805970 | 145 bytes     | 2026-12-17T04:10:01Z | 是     |
| `security-workflow-posture-reports` | 17079782074 | 140 bytes     | 2026-12-17T04:09:27Z | 是     |

失败 Job 首个失败步骤与后续阻断：

1. `Report OSV vulnerabilities`（step 9）：OSV 扫描完成文件清单发现后返回 `exit status 1`（finding-triggered），日志标记 `Process completed with exit code 1`；因为 `continue-on-error: true`，Job 继续。
2. `Enforce OSV call analysis`（step 11）：`jq -e` 输出 `false` 并 `exit 1`（`Process completed with exit code 1`）。
3. `Enforce dependency vulnerability gate`（step 12）：step outcome 为 `GOVULNCHECK_RESULT=success`、`NPM_AUDIT_ROOT_RESULT=success`、`NPM_AUDIT_FRONTEND_RESULT=success`、`OSV_CALL_ANALYSIS_RESULT=failure`，因 OSV 失败而 `exit 1`。
4. `Security Gates`（汇总 Job）：环境变量 `DEPENDENCY_VULNERABILITIES_RESULT=failure`，其余 4 项为 `success`，汇总脚本 `exit 1`。

## 6. 与上次审查基线的差异

- 当前 `HEAD`、`origin/main` 与任务书基线 `50316f8caaf31e5fcc1c9fc487e4f67ad92ad44e` 完全一致。
- `.github/workflows/security.yml` 未发生相对基线的本地修改；无工作区未提交变更。
- 最近一次 `pull_request` 运行 `49971074399`（`chore/ops-live-smoke-115`，`e36bc5064bc555bbaec2e14b24bf374653f666cf`）结论为 `success`，其中 `Dependency Vulnerabilities` 为 `skipped`、`Security Gates` 为 `success`，直接印证 PR 事件跳过依赖扫描后汇总仍通过的问题（`gh api .../actions/runs/49971074399/jobs` 只读查询结果）。

## 7. 无法确认/限制事项

1. **Merge Queue**：GraphQL `repository.mergeQueue(branch:"main")` 返回 `null`，rulesets 中无 merge_queue rule，REST `/merge-queue` 返回 404；基于 API 观察判断未启用。如果 GitHub UI 实际启用了 Merge Queue 而 API 不可见，需要管理员确认；L5 不能伪造远端 `merge_group` 验证。
2. **仓库保护规则修改权限**：本次仅只读查询；未修改分支保护、rulesets 或仓库设置。`Security Gates` 与 `Quality Gates` 是 main 的 required status checks，后续如需改 required check 名称需要管理员调整（本设计应保持名称 `Security Gates` 不变）。
3. **CodeQL Alert Gate 的既有 PR report-only 策略**：代码明确在 PR/merge_group 上仅报告不阻断既有 alerts；它属于现有基线策略，不是本次升级引入；L2 需在设计中明确分类为 Conditional Required/已有基线 gap，不擅自放宽或扩大范围。
4. **运行日志/Artifact 的凭据**：本次仅访问 GitHub 只读日志与 Artifact，未打印 Token、私钥或 kubeconfig；日志中环境变量名不包含敏感值（`GOTOOLCHAIN=local` 等）。
5. **本地环境**：本地 `actionlint`、`jq`、`yamllint` 当前未安装；`node` v24.14.0、`go` go1.26.11、`python` 3.12 可用。L4 需按实际工具可用性记录替代验证。

## 8. L1 必须继续调查的问题

1. `security-dependency-reports` 中 `osv-scanner.json` 的具体漏洞、受影响依赖/版本、`experimental_analysis.called` 分布，以及为何 `Enforce OSV call analysis` 输出 `false`。
2. 失败是否来自工具执行/下载/网络/依赖发现/报告格式/解析器缺陷，还是真实漏洞导致；需核对完整日志与 Artifact。
3. `govulncheck.json` 在步骤 outcome=success 的情况下是否包含 findings，是否存在“步骤成功但报告有发现”的门禁漏洞。
4. `npm audit` root/frontend 报告内容与 `--audit-level=high` 行为，是否存在 moderate 发现未被汇总。
5. 依赖发现是否覆盖 backend/go.mod、frontend/package-lock.json、root/package-lock.json；确认无漏扫目录/文件。
6. 本地使用同版本 OSV/govulncheck 与工作目录复现的结果（L1 已另行记录）。
