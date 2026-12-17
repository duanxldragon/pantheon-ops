# L1 调查报告：OSV Call Analysis 失败根因

- 阶段：L1（只读根因调查）
- 日期：2026-12-17
- 目标运行：`https://github.com/duanxldragon/pantheon-ops/actions/runs/49973369648`
- 仓库 HEAD：`50316f8caaf31e5fcc1c9fc487e4f67ad92ad44e`（`main`，与审查基线一致，工作区干净）
- 原则：只读取证与本地复现；未修改仓库文件、未新增忽略规则、未降低扫描标准、未调整退出码
- 证据文件（本地只读下载，位于仓库外 workspace `.tmp`）：
  - 失败 Job 日志：`D:\workspace\go\pantheon-platform\.tmp\security-gates\run-49973369648-depjob.log`
  - 汇总 Job 日志：`D:\workspace\go\pantheon-platform\.tmp\security-gates\run-49973369648-gatejob.log`
  - CI Artifact 解压目录：`D:\workspace\go\pantheon-platform\.tmp\security-gates\artifacts\dependency\`（`osv-scanner.json` / `govulncheck.json` / `npm-audit-root.json` / `npm-audit-frontend.json`）
  - 本地复现输出：`D:\workspace\go\pantheon-platform\.tmp\security-gates\local-osv-scanner.json`、`local-osv-scanner.log`、`local-govulncheck.json`、`local-govulncheck.err`

## 1. 结论摘要

**首要结论（当前失败的直接根因）：`CONFIRMED_VULNERABILITY`**

- OSV Scanner `v2.3.3` 正常完成依赖清单发现（root `package-lock.json`、`frontend/package-lock.json`、`backend/go.mod`；分别发现 9/496/129 个包）与 JSON 报告生成；其退出码 `1` 是发现漏洞后的 finding-triggered 退出，并非下载、网络、参数、依赖发现或报告解析故障。
- `osv-scanner.json` 是合法 JSON（79,316 bytes，2 个 `results`，13 个 `packages[].groups[]`），包含真实漏洞 advisories：
  - 4 个 group 的 Go call analysis 明确为 `called:false`；
  - **7 个 group 的 Go call analysis 为 `called:true`**（`golang.org/x/net` 的 `GO-2026-7051`/`GO-2026-7052`，以及 Go `stdlib 1.26.11` 的 `GO-2026-7037`/`7039`/`7049`/`7051`/`7052`）；
  - **2 个 frontend npm `semver` group（6.3.1、7.8.2）没有任何 `experimental_analysis`（无 `called:false` 证明）**，对应 `GHSA-rfgr-cjwv-66j6` / `CVE-2026-137201`（CVSS 6.2，fixed `6.3.2` / `7.8.6`）。
- `Enforce OSV call analysis` 的 `jq -e` 输出 `false` 并退出 `1`，与报告存在 `called:true` 条目一致；随后 `Enforce dependency vulnerability gate` 因 `OSV_CALL_ANALYSIS_RESULT=failure` 退出 `1`；`Security Gates` 汇总因 `DEPENDENCY_VULNERABILITIES_RESULT=failure` 退出 `1`。
- 结论不是“工具报错但被误判为漏洞”，也不是“扫描成功所以安全”；而是**扫描成功并发现了需要处置的真实依赖漏洞（至少达到当前阻断条件）**。`called:true` 表示 call analysis 发现潜在调用路径，不等同于已证明生产可利用性；但不得作为工具故障忽略。修复应优先通过升级依赖/Go toolchain 解决（见 §10）。

**同时确认的独立门禁缺陷（不是本次 push 运行失败的充分原因，但会形成绕过/漏报）：`GATE_LOGIC_FAILURE`**

1. `dependency-vulnerabilities` 在 `pull_request`/`merge_group` 被 Job `if` 跳过，`Security Gates` 允许 `skipped`；最近 PR 运行 `49971074399`（`Security Gates`）中 `Dependency Vulnerabilities=skipped`、`Security Gates=success`，证明 PR 事件依赖扫描可被绕过。
2. `Enforce OSV call analysis` 的 `jq` 只遍历 `experimental_analysis` 的 entries：没有任何 `experimental_analysis` 的 group（如本报告中的 frontend `semver`）不会产生 `select(.value.called != false)` 结果，因此如果只有这类 finding，`length == 0` 会错误返回 true；当前失败是因为同时存在 `called:true` Go findings，而不是因为 semver 被阻断。
3. `Report Go vulnerabilities`（govulncheck `v1.3.0`）CI 步骤 outcome 为 `success`，但 Artifact 中存在 53 个顶层 `finding` 对象（9 个 OSV ID：`GO-2026-7037/7039/7049/7051/7052/6860/6866/5932/7077`）。本地同版本复现同样退出码 0 且输出 53 个 findings；当前 `Enforce dependency vulnerability gate` 只看 step outcome，因此仅依赖 govulncheck 的 findings 时不会被该步骤阻断（OSV 目前另行阻断了一部分）。这属于门禁逻辑漏洞，不是扫描成功无漏洞。

**阶段分类（按任务书可多项并存）：**

- `CONFIRMED_VULNERABILITY`
- `GATE_LOGIC_FAILURE`（PR/merge_group 跳过 + summary 容忍 skipped；jq 忽略无 analysis 的 findings；govulncheck 仅看 outcome 不解析 findings）

未归类为 `TOOL_EXECUTION_FAILURE`、`DEPENDENCY_DISCOVERY_FAILURE`、`CALL_GRAPH_ANALYSIS_FAILURE`、`REPORT_GENERATION_OR_PARSING_FAILURE` 或 `INCONCLUSIVE`（证据见下文）。

## 2. 失败链路定位

```text
push main 50316f8c
  -> workflow "Security Gates" 触发
  -> job dependency-vulnerabilities 被调度（push 命中 job if）
  -> setup Go 1.26.11 (go.mod go 1.26.11)，setup Node 24
  -> Report Go vulnerabilities: govulncheck v1.3.0 (working-directory backend)
       exit 0（但 govulncheck.json 含 53 个 findings）
  -> Report root npm vulnerabilities: npm ci + npm audit --audit-level=high
       exit 0，0 vulnerabilities
  -> Report frontend npm vulnerabilities: npm ci + npm audit --audit-level=high
       exit 0，报告含 1 moderate semver vulnerability
  -> Report OSV vulnerabilities: osv-scanner v2.3.3 扫描 "." 递归
       发现 backend/go.mod、frontend/package-lock.json、package-lock.json
       生成合法 osv-scanner.json（79,316 bytes），因 findings 返回 exit 1
       步骤失败但因 continue-on-error=true 继续
  -> Upload dependency reports: if: always()，成功上传 4 文件（125,014 bytes）
  -> Enforce OSV call analysis: jq -e ... 输出 false，exit 1
  -> Enforce dependency vulnerability gate: 检查 4 个 step outcome
       govulncheck=success / npm-audit-root=success / npm-audit-frontend=success / OSV_CALL_ANALYSIS=failure
       因 OSV_CALL_ANALYSIS=failure exit 1
  -> job dependency-vulnerabilities failure
  -> job security-gates (if: always(), needs 包含 dependency-vulnerabilities):
       DEPENDENCY_VULNERABILITIES_RESULT=failure，其余 4 项 success
       exit 1
  -> Security Gates 整体 failure
```

首个非零退出步骤：`Report OSV vulnerabilities`（step 9，日志时间 `2026-12-17T04:11:58Z` 附近，`exit status 1`；因 finding 导致，不是工具启动失败）。随后真正导致 Job 失败的门禁步骤是 `Enforce OSV call analysis`（step 11）与 `Enforce dependency vulnerability gate`（step 12）。

## 3. 原始日志关键证据

日志路径：`D:\workspace\go\pantheon-platform\.tmp\security-gates\run-49973369648-depjob.log`（560 行，完整下载自 run job `154036784887`）。

| 日志位置 | 关键内容（略去 runner 时间前缀与 ANSI）                                                                                                                                                                                                                                       |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 235–245  | `Run go run golang.org/x/vuln/cmd/govulncheck@v1.3.0 -json ./... > ../security-reports/govulncheck.json`；随后进入 npm audit 步骤，无 error 行；步骤 outcome `success`                                                                                                        |
| 246–259  | root `npm ci --ignore-scripts` + `npm audit ... --audit-level=high`；日志 `found 0 vulnerabilities`；无 error                                                                                                                                                                 |
| 260–279  | frontend `npm ci --ignore-scripts` + `npm audit ... --audit-level=high`；日志 `1 moderate severity vulnerability`；命令退出成功（high 阈值下 moderate 不触发非零）                                                                                                            |
| 280–281  | `Run go run github.com/google/osv-scanner/v2/cmd/osv-scanner@v2.3.3 scan --recursive --call-analysis=go --format json --output security-reports/osv-scanner.json .`；bash `-e {0}`；`GOTOOLCHAIN: local`                                                                      |
| 475–480  | `Scanning dir .`；`Starting filesystem walk for root: /`；扫描 `package-lock.json`（9 packages）、`frontend/package-lock.json`（496 packages）、`backend/go.mod`（129 packages）；`End status: 1142 dirs visited, 8443 inodes visited, 3 Extract calls, 338.889601ms elapsed` |
| 481–482  | `exit status 1`；`##[error]Process completed with exit code 1.`（OSV step；continue-on-error 使后续继续）                                                                                                                                                                     |
| 495–506  | `With the provided path, there will be 4 files uploaded`；`Uploading artifact: security-dependency-reports.zip`；`Uploaded bytes 125014`；`Artifact security-dependency-reports has been successfully uploaded! Final size is 125014 bytes. Artifact ID is 17080290527`       |
| 507–520  | `Enforce OSV call analysis` 使用 `always()` 与注释中的 jq 表达式；`jq -e '[.results[]?.packages[]?.groups[]?.experimental_analysis? // {}                                                                                                                                     | to_entries[]? | select(.value.called != false)] | length == 0' security-reports/osv-scanner.json`；输出 `false`；`##[error]Process completed with exit code 1.` |
| 521–544  | `Enforce dependency vulnerability gate` 环境变量与检查；日志 `govulncheck: success`、`npm audit (root): success`、`npm audit (frontend): success`、`osv call analysis: failure`；`##[error]Process completed with exit code 1.`                                               |

汇总 Job 日志 `run-49973369648-gatejob.log` 关键证据：

- 环境：`DEPENDENCY_VULNERABILITIES_RESULT: failure`、`SECRET_SCAN_RESULT: success`、`WORKFLOW_POSTURE_RESULT: success`、`CODEQL_SECURITY_SCAN_RESULT: success`、`CODEQL_ALERT_RESULT: success`、`EXPECTED_RESULT: success`。
- 脚本输出 `Dependency Vulnerabilities: failure` 等 5 行后 `##[error]Process completed with exit code 1.`。

## 4. Artifact 检查结果

CI 运行 `49973369648` Artifact 列表（只读 `gh api repos/.../actions/runs/49973369648/artifacts`）：

| Artifact                            | ID            | 大小          | 创建时间（UTC）      | 是否过期          |
| ----------------------------------- | ------------- | ------------- | -------------------- | ----------------- |
| `security-dependency-reports`       | `17080290527` | 125,014 bytes | 2026-12-17T04:11:59Z | `false`（可下载） |
| `security-codeql-alert-report`      | `17080310296` | 154 bytes     | 2026-12-17T04:14:49Z | `false`           |
| `security-secret-reports`           | `17079805970` | 145 bytes     | 2026-12-17T04:10:01Z | `false`           |
| `security-workflow-posture-reports` | `17079782074` | 140 bytes     | 2026-12-17T04:09:27Z | `false`           |

`security-dependency-reports` 下载解压后包含 4 个文件（`gh run download 49973369648 -n security-dependency-reports` 成功）：

| 文件                      | 大小（bytes） | 当前检查结果                                                                                                                                         |
| ------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `osv-scanner.json`        | 79,316        | 合法 JSON；顶层 key `results`、`experimental_config`；`results.length=2`；sources 为 `backend/go.mod`、`frontend/package-lock.json`                  |
| `govulncheck.json`        | 1,137,025     | 合法 JSON 流（384 个顶层对象：`config`×1、`SBOM`×1、`progress`×2、`osv`×327、`finding`×53）；53 个 finding 对应 9 个 OSV ID                          |
| `npm-audit-frontend.json` | 1,903         | 合法 JSON；`metadata.vulnerabilities`: moderate=1、high=0、critical=0；唯一 `semver` advisory `GHSA-rfgr-cjwv-66j6`（transitive，fixAvailable=true） |
| `npm-audit-root.json`     | 358           | 合法 JSON；`metadata.vulnerabilities.total=0`（9 dependencies）                                                                                      |

Artifact 格式与生成时间正常；不存在空 JSON、截断或 SARIF/JSON 格式错配问题。下载目录位于仓库外临时工作区，不包含凭据输出。

## 5. `osv-scanner.json` 发现的完整对照

字段来源：`.tmp/security-gates/artifacts/dependency/osv-scanner.json`。`called` 来自 `groups[].experimental_analysis[advisoryId].called`；`fixed` 来自对应 `vulnerabilities[].affected[].ranges[].events[].fixed`。OSV Scanner `results` 中只有 `backend/go.mod` 与 `frontend/package-lock.json`；root `package-lock.json` 扫描成功但无漏洞结果。

| 生态/来源                          | 包                    | 版本      | Advisory ID（aliases）                   | 修复版本                               | call analysis `called`         | 严重度/说明                                                                |
| ---------------------------------- | --------------------- | --------- | ---------------------------------------- | -------------------------------------- | ------------------------------ | -------------------------------------------------------------------------- |
| Go / `backend/go.mod`              | `github.com/pkg/sftp` | `1.13.11` | `GO-2026-7077`（GHSA-2cq8-f6vp-3rjq）    | `1.13.13`                              | `false`                        | data race / server crash                                                   |
| Go / `backend/go.mod`              | `golang.org/x/crypto` | `0.57.0`  | `GO-2026-5932`                           | `0.58.1-0.20261009181718-2f1f834330b2` | `false`                        | openpgp package risk                                                       |
| Go / `backend/go.mod`              | `golang.org/x/net`    | `0.60.0`  | `GO-2026-6860`                           | `0.62.0`                               | `false`                        | html quadratic complexity                                                  |
| Go / `backend/go.mod`              | `golang.org/x/net`    | `0.60.0`  | `GO-2026-6866`                           | `0.62.0`                               | `false`                        | html raw-text namespace handling                                           |
| Go / `backend/go.mod`              | `golang.org/x/net`    | `0.60.0`  | `GO-2026-7051`（CVE-2026-97044）         | `1.26.12` / `1.27.5` / `0.64.0`        | **`true`**                     | IDNA CPU consumption                                                       |
| Go / `backend/go.mod`              | `golang.org/x/net`    | `0.60.0`  | `GO-2026-7052`（CVE-2026-97047）         | `1.26.12` / `1.27.5` / `0.64.0`        | **`true`**                     | ReverseProxy trailer CPU usage                                             |
| Go / `backend/go.mod`              | `stdlib`              | `1.26.11` | `GO-2026-7037`（CVE-2026-97048）         | `1.26.12` / `1.27.5`                   | **`true`**                     | media type parsing allocations                                             |
| Go / `backend/go.mod`              | `stdlib`              | `1.26.11` | `GO-2026-7039`（CVE-2026-97049）         | `1.26.12` / `1.27.5`                   | **`true`**                     | Content-Disposition memory pinning                                         |
| Go / `backend/go.mod`              | `stdlib`              | `1.26.11` | `GO-2026-7049`（CVE-2026-97053）         | `1.26.12` / `1.27.5`                   | **`true`**                     | HTTPS proxy HTTP/2 connection pooling                                      |
| Go / `backend/go.mod`              | `stdlib`              | `1.26.11` | `GO-2026-7051`（CVE-2026-97044）         | `1.26.12` / `1.27.5`                   | **`true`**                     | IDNA CPU consumption                                                       |
| Go / `backend/go.mod`              | `stdlib`              | `1.26.11` | `GO-2026-7052`（CVE-2026-97047）         | `1.26.12` / `1.27.5`                   | **`true`**                     | ReverseProxy trailer CPU usage                                             |
| npm / `frontend/package-lock.json` | `semver`              | `6.3.1`   | `GHSA-rfgr-cjwv-66j6`（CVE-2026-137201） | `5.7.3` / `6.3.2` / `7.8.6`            | **无 `experimental_analysis`** | `max_severity=6.2`（ReDoS，transitive dev，npm audit `fixAvailable=true`） |
| npm / `frontend/package-lock.json` | `semver`              | `7.8.2`   | `GHSA-rfgr-cjwv-66j6`（CVE-2026-137201） | `5.7.3` / `6.3.2` / `7.8.6`            | **无 `experimental_analysis`** | 同上                                                                       |

统计：13 个 group 中 `called:false` 4 个、`called:true` 7 个、无 `experimental_analysis` 2 个。

### 目标文件 `go` 版本观测

- Repo `backend/go.mod`：`go 1.26.11`；CI `setup-go` 使用 `go-version-file: backend/go.mod`，本地复现 `go version go1.26.11 windows/amd64`。
- 因此 stdlib 1.26.11 的 5 个 advisory 直接命中当前 toolchain；修复版本包含 `1.26.12` / `1.27.5`（`go.mod` 与 Base 依赖版本变更需协调，见 L2 设计）。

## 6. 依赖清单发现情况

- 工作目录：CI 在仓库根目录执行 OSV，`--recursive` 递归扫描 `.`。
- 日志 `475–480` 确认实际扫描并找到：
  - `/home/runner/work/pantheon-ops/pantheon-ops/package-lock.json`：9 packages
  - `/home/runner/work/pantheon-ops/pantheon-ops/frontend/package-lock.json`：496 packages
  - `/home/runner/work/pantheon-ops/pantheon-ops/backend/go.mod`：129 packages
- 本地 `osv-scanner.json` 的 `results[].source.path` 与上述后两项一致，root lock 无漏洞结果（与 `npm-audit-root.json` 0 vulns 一致）。
- 没有发现 Go module 根目录错误、npm 工作目录错误、漏掉 frontend 子目录或读错 lockfile 的证据。CI `setup-node` 为 Node 24；本地 Node v24.14.0。

## 7. 工具版本、参数、工作目录与退出码

| 工具/步骤                               | CI 版本/镜像/参数                                                                                                                                                  | 工作目录    | 环境变量名（不输出值）                                                                                 | 观测退出码 / step outcome                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| OSV Scanner                             | `github.com/google/osv-scanner/v2 v2.3.3`（`go run ...@v2.3.3`），`scan --recursive --call-analysis=go --format json --output security-reports/osv-scanner.json .` | 仓库根      | `GOTOOLCHAIN=local` 等；未输出敏感值                                                                   | 命令 `exit status 1`（findings）；step outcome=failure，继续因 `continue-on-error: true` |
| govulncheck                             | `golang.org/x/vuln/cmd/govulncheck@v1.3.0`，`-json ./... > ../security-reports/govulncheck.json`                                                                   | `backend/`  | `GOTOOLCHAIN=local`                                                                                    | **0** / step outcome=success；但 artifact 含 53 findings（本地复现同样 exit 0）          |
| npm audit root                          | `npm ci --ignore-scripts`；`npm audit --registry=https://registry.npmjs.org --json --audit-level=high > security-reports/npm-audit-root.json`                      | 仓库根      | —                                                                                                      | 0 / outcome=success；0 vulnerabilities                                                   |
| npm audit frontend                      | 同参数（`--audit-level=high`）                                                                                                                                     | `frontend/` | —                                                                                                      | 0 / outcome=success；报告 1 moderate（不满足 high 阈值所以退出 0）                       |
| `Enforce OSV call analysis`             | bash + `jq -e`（内联表达式）                                                                                                                                       | 仓库根      | —                                                                                                      | `false` 输出后 exit 1 / failure                                                          |
| `Enforce dependency vulnerability gate` | bash 检查 4 个 step outcome                                                                                                                                        | 仓库根      | `GOVULNCHECK_RESULT`、`NPM_AUDIT_ROOT_RESULT`、`NPM_AUDIT_FRONTEND_RESULT`、`OSV_CALL_ANALYSIS_RESULT` | exit 1 / failure（因为 `OSV_CALL_ANALYSIS_RESULT=failure`）                              |
| 汇总 `Security Gates`                   | bash 检查 `needs.*.result`                                                                                                                                         | 仓库根      | `DEPENDENCY_VULNERABILITIES_RESULT` 等 5 个                                                            | exit 1（dependency failure）                                                             |
| CI Runner / Go / Node                   | GitHub `ubuntu-latest`；Go 1.26.11；Node 24                                                                                                                        | —           | setup-go 读取 `backend/go.mod`                                                                         | —                                                                                        |

## 8. 本地复现结果（只读仓库状态）

本地工作区在复现前后 `git status --short` 为空；工具运行把输出写到仓库外 `D:\workspace\go\pantheon-platform\.tmp\security-gates\`，没有写入仓库文件。

### 8.1 OSV Scanner 同版本复现

命令（仓库根目录）：

```text
go run github.com/google/osv-scanner/v2/cmd/osv-scanner@v2.3.3 scan --recursive --call-analysis=go --format json --output D:\workspace\go\pantheon-platform\.tmp\security-gates\local-osv-scanner.json .
```

- 环境：`GOTOOLCHAIN=local`；`go version go1.26.11 windows/amd64`；本地 `osv-scanner` 报告 79,322 bytes（与 CI 79,316 bytes 的差异为路径/换行等序列化差异）。
- 退出码：`1`（与 CI 相同）。
- 本地报告结构与 CI 一致：顶层 `results`/`experimental_config`，2 个 results（sources `D:/workspace/go/pantheon-platform/pantheon-ops/backend/go.mod`、`.../frontend/package-lock.json`），13 个 groups，4 个 `called:false`，7 个 `called:true`，2 个无 analysis（semver）。
- 结论：**可复现**；相同工具版本、参数、工作目录与 Go/Node 版本得到相同 findings 集合与退出码。

### 8.2 govulncheck 同版本复现

命令（`backend/` 目录）：

```text
go run golang.org/x/vuln/cmd/govulncheck@v1.3.0 -json ./... > D:\workspace\go\pantheon-platform\.tmp\security-gates\local-govulncheck.json
```

- 本地退出码：**0**；输出文件 1,136,931 bytes，stderr 空；JSON 流同样包含 `finding` 对象与 53 findings / 9 个 OSV ID（与 CI 一致）。
- 这证实 CI 的步骤 outcome=success 并非偶然：**当前 workflow 只检查 govulncheck 步骤 outcome 会漏掉报告中的 findings**；需要在门禁中解析 govulncheck 报告，而不是只看退出码。

## 9. 根因与非根因列表

### 根因（按证据）

1. **真实依赖漏洞 findings（当前阻断直接根因）**：OSV 报告中的 7 个 `called:true` Go 条目（`golang.org/x/net 0.60.0` 与 `stdlib 1.26.11`）以及 2 个无 analysis 的 `semver` 条目使 `Enforce OSV call analysis` 表达式返回 false，进而阻断依赖扫描 Job 与 Security Gates。
2. **门禁逻辑缺陷（独立、明确、需修复）**：
   - `dependency-vulnerabilities` 的 Job `if` 排除 `pull_request` / `merge_group`，且 `security-gates` 汇总允许 `dependency-vulnerabilities.result == skipped`；与“PR 阶段必需依赖扫描”目标冲突，并已被 PR 运行 `49971074399` 实际绕过。
   - OSV 内联 `jq` 对无 `experimental_analysis` 的 findings（如 frontend semver）产生空流，无法履行“没有 `called:false` 即阻断”的意图；当前数据同时有 `called:true` 才失败，存在漏报盲区。
   - `govulncheck` 步骤在 `-json` 输出 findings 时仍可能退出 0；当前 enforcement 只看 step outcome，不解析报告中的 `finding` 对象，govulncheck findings 单独时会被漏判。
   - `npm audit --audit-level=high` 对 moderate finding 退出 0；moderate semver 当前只由 OSV 报告覆盖，且 OSV jq 又漏掉无 analysis 条目，组合会造成 moderate 未被门禁稳定覆盖。

### 非根因（已排除或有证据不支持）

- **非 `TOOL_EXECUTION_FAILURE`**：OSV 下载 v2.3.3 成功（日志 286–410 行附近下载与运行）、执行完成并写出合法报告；没有工具崩溃、网络超时、API 限流或参数错误。`exit status 1` 是发现漏洞后的预期退出。
- **非 `DEPENDENCY_DISCOVERY_FAILURE`**：三个依赖清单（root/frontend package-lock、backend/go.mod）均被扫描并发现，数量明确。
- **非 `CALL_GRAPH_ANALYSIS_FAILURE`**：Go call analysis 实际输出了每个 advisory 的 `called` 布尔值；JS/npm 的 `semver` 无 call analysis 是工具支持的覆盖差异（但门禁必须把它当作未证明不可达处理，而不是放行）。
- **非 `REPORT_GENERATION_OR_PARSING_FAILURE`**：OSV JSON 合法且字段形状符合 v2.3.3；`govulncheck.json` 包含合法 JSON 对象流；npm audit JSON 合法；`jq` 对当前 `called:true` 数据返回 false 是符合当前表达式的判断，不是 JSON 解析错误（但它存在无 analysis 漏判逻辑缺陷）。
- **非 `npm ci`/依赖安装失败**：root/frontend `npm ci --ignore-scripts` 均日志成功完成（root 9 包、frontend 486 包，audited 487）。

## 10. 推荐修复方案（仅建议，L1 未实施）

1. **真实漏洞修复（优先升级依赖，不添加永久忽略）**：
   - Go toolchain/stdlib：将 `backend/go.mod` 的 `go` 指令升级到 `1.26.12`（或含修复的 1.27.5+；当前为 1.26.11），并同步 `setup-go`（读取 `go-version-file`）与 CGO/CI 运行环境；修复 `GO-2026-7037/7039/7049/7051/7052`。
   - `golang.org/x/net`：升级到 `>=0.64.0`（当前 `0.60.0`，修复 6860/6866/7051/7052）；如由间接依赖引入，使用 `go get`/`go mod tidy` 同步 `backend/go.mod`、`go.sum`。
   - `golang.org/x/crypto`：升级到修复版本 `>=0.58.1-0.20261009181718-2f1f834330b2`（当前 `0.57.0`；采用当前可解析的最高修复版本）。
   - `github.com/pkg/sftp`：升级到 `>=1.13.13`（当前 `1.13.11`；Ops `business-overlay.json` 的 `goDependencies` 也固定为 `v1.13.11`，需同步 overlay/base 依赖声明）。
   - frontend `semver`：通过 `frontend/package-lock.json`（`npm audit fix` 或最小版本定位）升级 transitive 依赖到 `>=6.3.2` / `>=7.8.6`（`GHSA-rfgr-cjwv-66j6` 修复版本 `5.7.3`/`6.3.2`/`7.8.6`）；若由已安装上游包约束锁定，采用兼容的 overrides 并在变更说明记录来源，不得添加永久 ignore。
   - Base-first 影响：`backend/go.mod`、`backend/go.sum`、`frontend/package-lock.json`（及 Ops `business-overlay.json` goDependencies）与 Base 快照/重建流程相关；升级前应确认是否需先在 `pantheon-base` 修复并按 foundation release 同步，避免 clean rebuild 回退（见 L2 风险与修改范围）。
2. **门禁脚本化与测试**：
   - 用 Node 脚本（仓库 `scripts/` 风格，可在本地 Node 24 环境单测）解析并校验 `osv-scanner.json`、`govulncheck.json`、`npm-audit-root.json`、`npm-audit-frontend.json`：校验文件存在/非空/有效 JSON、结构字段、`govulncheck` findings 数量、npm high/critical 计数、OSV 每个 advisory 的 `called:false` 证明；任何缺失 analysis、called true、解析失败、findings 或异常都返回非零并打印具体工具/报告/advisor 信息。
   - 在 Workflow 的 `Enforce dependency vulnerability gate` 调用该脚本（或替换内联 jq），保留失败时阻断；上传 Artifact `if: always()` 不改变失败结果；不要用空报告/忽略规则冒充成功。
3. **PR / merge_group 事件覆盖**：
   - 让 `dependency-vulnerabilities` 在 `pull_request`、`merge_group`、`push`、`schedule`、`workflow_dispatch` 均执行（直接移除当前排除 PR/merge_group 的 Job `if` 或改为覆盖所有触发器的事件条件；不引入路径过滤以免漏扫）。
   - 汇总 `security-gates` 对 `dependency-vulnerabilities` 只允许 `success`，禁止 `skipped` 放行；对全部 required job 显式校验。
4. **验证**：按 L2 设计 T01–T14 补正/负向测试，L4 本地脚本测试 + YAML/Actionlint（若可用）验证，L5 推送专项分支并检查真实 PR `pull_request` 运行、OSV artifact、Security Gates 状态；Merge Queue 若仓库未启用则记录 `NOT_APPLICABLE`（当前 API 无 mergeQueue 配置，但保持 `merge_group` 触发器兼容）。

## 11. 风险与未验证事项

1. **可利用性边界**：OSV `called:true` 证明 call analysis 检测到相关符号调用路径，但本次未做运行时流量、输入可控性、部署暴露面分析，不能宣称已确认生产可利用；同样不能把 findings 当作“无漏洞”。修复决策按漏洞存在与修复版本执行。
2. **数据库时间漂移**：OSV/govulncheck 使用 vuln.go.dev 网络数据库（CI 运行时与本地复现时间相近）；后续运行可能出现新 advisory，属正常门禁行为。
3. **本地环境差异**：本地为 Windows + Go 1.26.11、Node v24.14.0，CI 为 Ubuntu；文件路径和报告字节数略有差异，但 findings 集合、结构、退出码一致；未验证 GitHub 云端 runner 上的下一轮实际执行（留待 L5）。
4. **Base-first 依赖归属**：`backend/go.mod`、`backend/go.sum`、`frontend/package-lock.json` 与 Base release 重建流程存在继承关系；需要 L2 明确哪些修改应落 `pantheon-base` 后同步，避免 Ops 单方面 drift。
5. **本地缺少 `jq`/`actionlint`/`yamllint`**：本次 L1 通过 Node/Python 解析 artifacts 复现，未运行 actionlint；L4 需按可用工具记录替代验证并不得声称等同 GitHub 远端执行。
6. **未知/未获得内容**：未读取 GitHub 之外任何生产环境；未修改忽略规则；未对 `npm audit` 报告之外的第三方 SBOM 做独立扫描。
