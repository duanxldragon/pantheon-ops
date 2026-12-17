# L2 设计报告：Security Gates 门禁与 OSV 修复设计

- 阶段：L2（只读设计）
- 日期：2026-12-17
- 仓库：`D:\workspace\go\pantheon-platform\pantheon-ops`
- 当前基线：`main` / `50316f8caaf31e5fcc1c9fc487e4f67ad92ad44e`（工作区干净；设计阶段未修改任何仓库文件）
- 输入证据：L0 `security-gates-baseline.md`、L1 `osv-call-analysis-investigation.md`、Run `49973369648` 日志与 `security-dependency-reports` Artifact、PR Run `49971074399` jobs、分支保护/rulesets 只读 API、本地 OSV/govulncheck 复现结果
- 进入 L3 条件：本报告审查通过并由用户明确确认后进入 L3；本阶段不创建分支、不提交、不推送、不创建 PR、不修改仓库设置

## 1. 当前与目标流程

### 1.1 当前流程（基线）

```text
pull_request / merge_group / push / schedule / workflow_dispatch
  -> workflow "Security Gates" (.github/workflows/security.yml)
  -> dependency-vulnerabilities:
       if: schedule || workflow_dispatch || push
       [pull_request / merge_group 上整个 Job skipped]
       govulncheck(v1.3.0, continue-on-error) -> artifact
       npm audit root/frontend (--audit-level=high, continue-on-error) -> artifact
       osv-scanner(v2.3.3 --recursive --call-analysis=go, continue-on-error) -> artifact
       upload security-dependency-reports (if: always())
       Enforce OSV call analysis (if: always()) : 内联 jq 只遍历 experimental_analysis
       Enforce dependency vulnerability gate (if: always()) : 只检查 4 个 step outcome
  -> secret-scan / workflow-posture / codeql-security / codeql-alerts
  -> security-gates (name: Security Gates, if: always()):
       dependency result 允许 success 或 skipped
       其余 4 项必须 success
```

当前问题（L0/L1 已证实）：

1. PR 与 merge_group 跳过整个依赖扫描；汇总允许 skipped -> PR 依赖安全可绕过（PR run `49971074399` 实证）。
2. OSV 内联 jq 忽略没有 `experimental_analysis` 的 findings（如 frontend `semver`）；当前只因同时存在 Go `called:true` 才失败。
3. 依赖扫描步骤都有 `continue-on-error: true`；govulncheck `v1.3.0 -json` 在存在 53 个 findings 时仍退出 0，当前只检查 step outcome 会漏判。
4. 实际存在真实漏洞 findings（7 个 `called:true` Go 条目 + 2 个无 analysis 的 `semver` + 4 个 `called:false` Go 条目）；仅修 Workflow 而不升级依赖会继续被正确阻断。

### 1.2 目标流程

```text
pull_request / merge_group / push / schedule / workflow_dispatch
  -> workflow "Security Gates" (保持 workflow 名与 required job 名 "Security Gates" 不变)
  -> dependency-vulnerabilities (Required; 所有触发事件均执行，无路径过滤):
       govulncheck(v1.3.0, continue-on-error 仅为保留 Artifact) -> security-reports/govulncheck.json
       npm audit root/frontend (--audit-level=high, continue-on-error 仅为保留 Artifact) -> reports
       osv-scanner(v2.3.3 --recursive --call-analysis=go, continue-on-error 仅为保留 Artifact) -> report
       upload security-dependency-reports (if: always(); 不改写扫描结论)
       Enforce dependency vulnerability gate (if: always()):
          node scripts/check-security-reports.mjs --reports-dir security-reports
          校验报告存在/JSON 有效/结构合法；
          govulncheck 有任何 finding -> 失败；
          OSV 对每个 finding 必须有 called:false 的明确分析，否则失败
            （called:true、无 analysis、空/缺失 analysis、解析失败均失败）；
          npm audit high/critical 计数与报告有效 -> 高/严重阻断；
          任一文件缺失/损坏/空报告/工具异常 -> 失败并输出具体工具/报告/advisor 信息
  -> secret-scan / workflow-posture / codeql-security / codeql-alerts (现有逻辑保留)
  -> security-gates (name: Security Gates, if: always(), needs 不变):
       显式逐项检查 5 个 needs.<job>.result：
         仅 result == "success" 通过；
         failure / cancelled / skipped / neutral / 空值/其他 -> exit 1 并列出具体 Job
```

## 2. Job 分类

| Job key / display name                                      | 当前分类（事实）                                                                              | 目标分类                                                                                               | 分类依据                                                                                                                     |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `dependency-vulnerabilities` / `Dependency Vulnerabilities` | 仅 push/schedule/dispatch 运行；PR/merge_group 跳过                                           | **Required**（全部 5 类事件）                                                                          | 依赖漏洞扫描是 PR 必需安全门禁；不能因事件或路径跳过；保留 push/schedule/dispatch                                            |
| `secret-scan` / `Secret Scan`                               | 全部事件运行                                                                                  | **Required**（全部事件）                                                                               | gitleaks 必需安全扫描；失败/取消/skip 阻断                                                                                   |
| `workflow-posture` / `Workflow Posture`                     | 全部事件运行                                                                                  | **Required**（全部事件）                                                                               | zizmor 必需安全扫描；失败/取消/skip 阻断                                                                                     |
| `codeql-security` / `CodeQL Security Scan`                  | 全部事件运行                                                                                  | **Required**（全部事件）                                                                               | CodeQL SAST 必需安全扫描；失败/取消/skip 阻断                                                                                |
| `codeql-alerts` / `CodeQL Alert Gate`                       | 全部事件运行；PR/merge_group 报告不阻断既有 alerts，push/schedule/dispatch 阻断 high/critical | **Conditional Required**（全部事件执行；PR/merge_group 既有 baseline 为 report-only 策略，结果需成功） | 代码显式保留既有 PR/merge_group report-only 行为（非跳过）；不擅自在本次修改既有 baseline 策略；需在验收中记录为显式基线风险 |
| `security-gates` / `Security Gates`                         | 汇总 Job，`if: always()`；分支保护 required context `Security Gates`                          | **Required 汇总门禁**                                                                                  | 名称不得修改；必须显式检查全部上游 required 结果，禁止跳过放行                                                               |

**Optional 分类：无。** 当前 workflow 的 6 个 job 均参与汇总门禁；没有可因 skipped 合法放行的 Optional Job。`codeql-alerts` 的 PR/merge_group report-only 是其内部策略而非 Job skipped，仍按 `success` 参与汇总并单独记录残留风险。

## 3. 事件覆盖矩阵（目标）

| Job                          | `pull_request`                               | `merge_group`                                  | `push`（main/release/**）       | `schedule`                      | `workflow_dispatch`             |
| ---------------------------- | -------------------------------------------- | ---------------------------------------------- | ------------------------------- | ------------------------------- | ------------------------------- |
| `dependency-vulnerabilities` | **运行（Required）**                         | **运行（Required，兼容未来启用 Merge Queue）** | 运行（Required）                | 运行（Required）                | 运行（Required）                |
| `secret-scan`                | 运行（Required）                             | 运行（Required）                               | 运行（Required）                | 运行（Required）                | 运行（Required）                |
| `workflow-posture`           | 运行（Required）                             | 运行（Required）                               | 运行（Required）                | 运行（Required）                | 运行（Required）                |
| `codeql-security`            | 运行（Required）                             | 运行（Required）                               | 运行（Required）                | 运行（Required）                | 运行（Required）                |
| `codeql-alerts`              | 运行（report-only 既有策略；结果须 success） | 运行（report-only 既有策略；结果须 success）   | 运行（high/critical 阻断）      | 运行（high/critical 阻断）      | 运行（high/critical 阻断）      |
| `security-gates`             | 运行（仅全部上游 success 通过）              | 运行（仅全部上游 success 通过）                | 运行（仅全部上游 success 通过） | 运行（仅全部上游 success 通过） | 运行（仅全部上游 success 通过） |

事件与过滤策略：

- 保持 `security.yml` 当前 5 个触发事件不变（`pull_request`、`push` branches `main`/`release/**`、`merge_group`、`schedule` cron `23 2 * * 1`、`workflow_dispatch`）。
- **不引入 paths/路径过滤/增量跳过策略**：所有 PR 与 `merge_group` 执行必需依赖扫描，避免通过修改路径绕过；首次运行、依赖新增/删除/重命名场景天然覆盖。
- 移除 `dependency-vulnerabilities` 的 Job `if`（或改为无条件），这样三个 `push`/`schedule`/`workflow_dispatch` 与 `pull_request`/`merge_group` 均执行。
- **Merge Queue 真实状态**：L0 只读 API 显示 `mergeQueue(branch:"main") = null`，两条 rulesets 无 `merge_queue` rule，REST `/merge-queue` 404；判断当前仓库 **未启用 Merge Queue**。目标仍保留 `merge_group` 触发器并让 dependency job 在 `merge_group` 执行（工作流已声明该事件，无需账号界面即可静态验证；T05 远端在 L5 标记 `NOT_APPLICABLE`，若后续管理员启用则可直接生效）。不修改仓库设置。
- 分支保护当前 required contexts 为 `Quality Gates`、`Security Gates`；不修改分支保护。`Security Gates` 汇总 Job 的 name 保持 `Security Gates`，确保 required check 名称不变。

## 4. Required Job 结果语义与汇总规则

### 4.1 结果语义

| 上游 Job 结果        | 汇总门禁行为       | 说明                                                                                                                                |
| -------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `success`            | 通过该项           | 仅此结果允许通过                                                                                                                    |
| `failure`            | **阻断（exit 1）** | 显式打印失败 Job 名与结果                                                                                                           |
| `cancelled`          | **阻断（exit 1）** | 不允许把取消当通过                                                                                                                  |
| `skipped`            | **阻断（exit 1）** | 当前 workflow 无 Optional Job；尤其 dependency job 在 PR/merge_group 不允许 skipped                                                 |
| `neutral`            | **阻断（exit 1）** | 不默认通过                                                                                                                          |
| 空值 / 未知 / 未调度 | **阻断（exit 1）** | 汇总脚本按非 `success` 处理并输出错误；若汇总 Job 本身未运行/被取消，GitHub Required Check 不会为 success，PR 仍被阻断（L5 需验证） |

### 4.2 GitHub Actions 语义分析

- `security-gates` 当前 `needs` 5 个 job、`if: always()` 保持不变：
  - `if: always()` 让汇总 Job 在上游 failure/skipped/cancelled 情况下仍会尝试运行并收集 `needs.<job>.result`，因此上游失败不会被汇总 Job 默认跳过掩盖；单纯依赖默认 `success()` 会导致汇总 Job 在上游失败时被跳过，必须避免。
  - 汇总 Job 自身被取消时，GitHub 不会给出 success 状态；不额外用 `continue-on-error` 掩盖。
  - 汇总脚本显式读取 `needs.dependency-vulnerabilities.result`、`needs.secret-scan.result`、`needs.workflow-posture.result`、`needs.codeql-security.result`、`needs.codeql-alerts.result`；统一循环判断 `!= "success"` 即失败，不再有 `skipped` 特例。
  - 保留 `${{ needs... }}` 表达式，不改为其他事件条件；不改变 workflow 触发配置，确保 `merge_group` 兼容。
- 上游 Job 内部：
  - `dependency-vulnerabilities` 的扫描步骤保留 `continue-on-error: true` 仅用于“即使 findings 也继续生成并上传诊断 Artifact”，**不是放宽门禁**；紧接的 `Enforce dependency vulnerability gate` 是最终决定，必须对报告内容与步骤结果执行严格校验，缺少报告或 findings 不是 success 时 `exit 1`。
  - 其余 job 的 enforce 步骤保持 `always()` 与显式 outcome 检查；不添加 `continue-on-error: true` 到 Job 级或 enforce 步骤；不增加 `|| true` / `exit 0`。

## 5. 依赖漏洞与 OSV 修复设计

### 5.1 依赖升级方案（按 L1 证据，禁止永久忽略）

当前所有 13 个 OSV group 均可由明确 fixed version 覆盖；优先升级使报告清空，不以添加 ignore 或降低扫描标准解决：

| 依赖/位置                                                                                           | 当前             | 目标修复版本                                                       | 对应 findings                                                           | 落地考虑                                                                                              |
| --------------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Go toolchain/stdlib（`backend/go.mod` `go 1.26.11`）                                                | `go 1.26.11`     | `go 1.26.12`（或 `1.27.5+`；按 Base/运维可用稳定版本）             | `GO-2026-7037/7039/7049/7051/7052`（stdlib 5 条）                       | `setup-go` 用 `go-version-file: backend/go.mod`，升级后自动使用；需同步 `go.sum`/Base 依赖治理        |
| `golang.org/x/net`（`backend/go.mod`）                                                              | `0.60.0`（间接） | `>=0.64.0`（至少修复 7051/7052；同时覆盖 6860/6866 的 `0.62.0`）   | `GO-2026-6860/6866/7051/7052`                                           | Base 共享 Go 依赖；需 `go get`/`go mod tidy` 并确认未引入不兼容                                       |
| `golang.org/x/crypto`（`backend/go.mod`）                                                           | `0.57.0`         | `>=0.58.1-0.20261009181718-2f1f834330b2`（采用可解析最高修复版本） | `GO-2026-5932`                                                          | Base 共享 Go 依赖                                                                                     |
| `github.com/pkg/sftp`（`business-overlay.json` `goDependencies` 固定 `v1.13.11`；`backend/go.mod`） | `1.13.11`        | `>=1.13.13`                                                        | `GO-2026-7077`                                                          | Ops overlay `goDependencies` 与 Base 声明需同步/重建确认                                              |
| `semver`（frontend `package-lock.json` 传递依赖）                                                   | `6.3.1`、`7.8.2` | `>=6.3.2` / `>=7.8.6`（对应修复 `5.7.3`/`6.3.2`/`7.8.6`）          | `GHSA-rfgr-cjwv-66j6` / `CVE-2026-137201`（CVSS 6.2，2 个 semver 实例） | `npm audit fix` 或精确 lockfile/兼容 overrides；不得加永久 ignore；属 Base/ops 前端依赖重建流程需确认 |

**Base-first/继承风险（进入 L3 前需确认的落地侧）**：

- `pantheon-ops` 由锁定 Base 快照 + business overlay 重建；`backend/go.mod`、`backend/go.sum`、`frontend/package-lock.json` 与 Base 快照相关（Base 当前同为 `go 1.26.11` / `x/net 0.60.0` / `x/crypto 0.57.0`；`business-overlay.json` 的 `goDependencies` 中 `github.com/pkg/sftp v1.13.11` 为 Ops 显式固定）。
- 推荐：先在 `pantheon-base` 更新共享 Go toolchain/依赖与必要前端 lockfile，按 foundation release 流程发布并由 Ops 消费；Ops 仅更新自有 overlay 的 `github.com/pkg/sftp` 声明与重建锁。若维护者授权只在 Ops 直接改依赖文件，也必须同步 overlay 声明并在变更说明中记录与 Base 的漂移/后续回收（不能把 clean rebuild 后回退漏洞版本当成通过）。**该决策未确认前，L3 不擅自修改依赖文件或发布 Base。**
- 无论依赖升级何时落地，门禁修复（触发器、报告校验脚本、汇总逻辑、测试）必须先完成；若依赖尚未升级，PR 的 Security Gates 会如实失败（这是正确阻断，不通过忽略规则绕过）。

### 5.2 新增强校验脚本设计

建议文件：`scripts/check-security-reports.mjs`（Node 24 内置模块；与仓库现有 `scripts/check-*.mjs` 风格一致；可被本地单测 import，也可 CLI 执行）。

CLI 契约：

```text
node scripts/check-security-reports.mjs --reports-dir security-reports
```

- 参数默认 `security-reports`；仅读取该目录下固定文件名，拒绝路径外读取。
- 环境变量（步骤 outcome 仅用于区分工具执行成功/失败，不输出值）：`GOVULNCHECK_RESULT`、`NPM_AUDIT_ROOT_RESULT`、`NPM_AUDIT_FRONTEND_RESULT`、`OSV_SCANNER_RESULT`（或由 Workflow 传入对应 step id 的 outcome）。
- 任何异常（文件不存在、0 字节、JSON 无效、结构不符、读取失败）必须非零退出并在 stderr 打印明确信息：`[security-gates] <tool>: <stage> <report-path>: <reason>`；不能静默 `exit 0`。

报告校验规则：

1. **`govulncheck.json`**
   - 文件必须存在且非空；解析为 JSON 对象流（顶层对象：`config`、`SBOM`、`progress`、`osv`、`finding`）；解析器须正确处理字符串/嵌套花括号/多对象流，不能只靠脆弱文本正则。至少存在 `config` 与 `SBOM` 对象，否则视为解析/报告失败。
   - 任何顶层 `finding` 对象 -> 失败，打印 finding 数量与 OSV ID 列表（不输出凭据）。即使步骤 outcome=success 也必须失败（覆盖本地复现的 govulncheck 退出码 0 但 53 findings 的情况）。
   - 若报告合法且无 findings，但步骤 outcome != success -> 失败（工具异常，不得伪装无漏洞）。
2. **`npm-audit-root.json` / `npm-audit-frontend.json`**
   - 文件必须存在、非空、合法 JSON 对象，包含 `metadata.vulnerabilities` 数字计数（info/low/moderate/high/critical/total）及 `vulnerabilities` 对象；否则解析失败。
   - 任一报告 `high > 0` 或 `critical > 0` -> 失败（保持现有 `--audit-level=high` 门禁标准，并防止报告/退出码不一致漏判）；`metadata.vulnerabilities.total` 与计数不一致或缺失 -> 报告结构失败。
   - 步骤 outcome != success -> 失败（工具/npm ci/审计异常不当作通过）。
   - moderate 由 OSV 规则统一决定是否阻断（当前 OSV 语义：无 `called:false` 证明即阻断；semver 升级后消失），不在此处悄悄忽略。
3. **`osv-scanner.json`**
   - 文件必须存在、非空、合法 JSON 对象；顶层必须有 `results` 数组（若缺失/类型错误 -> 解析失败）；`experimental_config` 若存在需为对象（缺失不单独判失败但记录告警？为严格 schema 可在 v2.3.3 固定版本下要求存在 `results`，见测试 fixture）。
   - 遍历每个 `results[].packages[].groups[]`：
     - `groups[].ids` 必须为非空字符串数组；否则报告结构失败。
     - 对每个 `id`，必须存在 `experimental_analysis` 对象且 `experimental_analysis[id].called === false` 才可豁免；`called:true`、缺少该 id、`called` 非布尔值、整个 `experimental_analysis` 缺失（如 frontend `semver`）均视为**阻断 finding**（记录包名、版本、advisory id、原因）。
     - 如果存在 findings 且扫描步骤 outcome != success：只要没有阻断项可记录信息（允许 unreachable）；但若 `results` 为空/无 findings 且步骤 outcome != success -> 失败（工具失败不能当无漏洞）。
     - 允许 `called:false` 的语义与现有注释一致（不可达调用路径不阻断），但不得因 analysis 缺失而放行；不新增任何永久 ignore 列表。
   - 任何阻断项、结构错误、解析错误 -> 非零退出并输出具体 advisor 与位置。
4. 输出成功摘要：如 `[security-gates] PASS govulncheck findings=0; npm-audit-root high=0 critical=0; npm-audit-frontend high=0 critical=0; osv blocked=0 allowed_unreachable=0`。
5. 测试用 fixture 覆盖：无 findings 全成功；`called:false` 仅豁免；`called:true` 阻断；缺失 `experimental_analysis` 阻断（semver fixture）；govulncheck 有 findings 即使 outcome success 阻断；报告缺失/空/截断/非法 JSON 阻断；步骤 outcome failure 且无 findings 阻断；多对象流含字符串花括号解析正确；npm high/critical 阻断；成功摘要不含敏感信息。

### 5.3 Workflow 接入设计

`.github/workflows/security.yml` 的 `dependency-vulnerabilities`：

- 删除 Job 级 `if:` 条件（由 workflow 触发器决定事件；`pull_request`、`merge_group`、`push`、`schedule`、`workflow_dispatch` 全部执行）。
- 保留 4 个 Report 步骤的命令与 `continue-on-error: true`（用于保留失败时 Artifact 与继续到统一 enforcement）；不新增 `|| true`/`exit 0` 到扫描命令，不修改 OSV visit 范围/参数。
- 保留 `Upload dependency reports`：`if: always()`、`name: security-dependency-reports`、`path: security-reports/`、`if-no-files-found: warn`（报告缺失时由 enforcement 脚本明确失败；上传失败不会覆盖扫描结论；artifact 名称不变便于追踪；不包含凭据）。
- 将现有 `Enforce OSV call analysis` 与 `Enforce dependency vulnerability gate` 的内联检查替换为单一严格 enforcement（建议步骤名保持 `Enforce dependency vulnerability gate`，或分别保留清晰步骤但必须由同一脚本/逻辑校验）：
  ```yaml
  - name: Enforce dependency vulnerability gate
    if: always()
    shell: bash
    env:
      GOVULNCHECK_RESULT: ${{ steps.govulncheck.outcome }}
      NPM_AUDIT_ROOT_RESULT: ${{ steps.npm-audit-root.outcome }}
      NPM_AUDIT_FRONTEND_RESULT: ${{ steps.npm-audit-frontend.outcome }}
      OSV_SCANNER_RESULT: ${{ steps.osv-scanner.outcome }}
    run: node scripts/check-security-reports.mjs --reports-dir security-reports
  ```
  （`Report OSV vulnerabilities` 步骤 outcome 为 findings 触发的 failure 时仍由脚本按报告内容判定；tool error/空报告失败；不再使用内联 jq 作为放行依据。）
- 其它 job 的 Artifact/扫描命令保持不变；不新增低标准 PR 专用流程，不复制第二套扫描命令。

### 5.4 Security Gates 汇总接入设计

`security-gates` 保持 `needs` 5 项、`if: always()`、名称 `Security Gates` 不变；将 `Enforce security results` shell 调整为显式逐项检查：

```bash
set -euo pipefail
failed=0
check_required() {
  name="$1"
  result="$2"
  echo "${name}: ${result}"
  if [ "${result}" != "success" ]; then
    echo "::error::Required security job '${name}' result '${result}' is not success"
    failed=1
  fi
}
check_required "Dependency Vulnerabilities" "${DEPENDENCY_VULNERABILITIES_RESULT}"
check_required "Secret Scan" "${SECRET_SCAN_RESULT}"
check_required "Workflow Posture" "${WORKFLOW_POSTURE_RESULT}"
check_required "CodeQL Security Scan" "${CODEQL_SECURITY_SCAN_RESULT}"
check_required "CodeQL Alert Gate" "${CODEQL_ALERT_RESULT}"
exit "${failed}"
```

关键点：移除 dependency 的 `skipped` 放行；`failure`/`cancelled`/`skipped`/`neutral`/空值/未知全部非零；`success` 之外无例外；输出具体 Job 名与结果；避免 `set -e` 下函数提前退出导致未打印全部项（用 `failed` 聚合后 `exit`）。环境变量仅名称/状态值，不输出敏感数据。

## 6. 测试矩阵与验证方法

| 编号 | 事件/场景                                                                          | 期望                                                           | 验证方法（本地 vs 远端）                                                                                                                                                                                                                                                             |
| ---- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T01  | `pull_request` 普通代码 PR                                                         | Required 依赖安全扫描执行；`Security Gates` 汇总实际运行       | L4 静态测试：断言 `security.yml` 含 `pull_request` 触发器、dependency job 无排除 `pull_request` 的 `if`、未添加 paths 过滤；L5 远端 PR run 确认 `Dependency Vulnerabilities` 与 `Security Gates` 实际执行                                                                            |
| T02  | PR 修改 Go 依赖                                                                    | Go 相关扫描执行（govulncheck + OSV 扫描 backend/go.mod）       | L4 静态测试/脚本测试覆盖报告路径 `backend/go.mod`；L5 在隔离分支或真实 PR 更改依赖文件观察 artifact 包含该 source（不得在生产分支引入漏洞）                                                                                                                                          |
| T03  | PR 修改 npm 依赖                                                                   | OSV 扫描 frontend/root lockfile + npm audit root/frontend 执行 | L4 静态测试断言命令与工作目录；L5 文档/隔离分支验证 root/frontend 报告均生成                                                                                                                                                                                                         |
| T04  | PR 未修改依赖                                                                      | 仍执行必需扫描（简单可靠策略，不做路径跳过）                   | L4 静态测试：无 paths/path filter，dependency job 无条件；L5 PR run 确认 artifact 包含 4 个报告                                                                                                                                                                                      |
| T05  | `merge_group`                                                                      | Required 扫描执行；汇总仅 success 通过                         | L4 静态测试：workflow 保留 `merge_group:`、dependency job 不排除 `merge_group`；仓库 API 实测 Merge Queue 未启用 -> L5 标记 `NOT_APPLICABLE`（不伪造远端 merge_group 运行），若管理员启用后用真实 merge_group 验证                                                                   |
| T06  | `push`（main/release/**）                                                          | 保留 push 触发且 Required 扫描执行                             | L4 静态测试触发器；L5 push/分支运行（可复用基线 push 事件或后续 main 运行）确认 artifact/汇总                                                                                                                                                                                        |
| T07  | `schedule`                                                                         | 保留 cron 定时扫描                                             | L4 静态断言 cron 配置与 dependency job 无排除；L5 可在 workflow_dispatch/运行时检查配置；cron 等待到点不作本地假验证                                                                                                                                                                 |
| T08  | `workflow_dispatch`                                                                | 手工触发结果明确（扫描执行、汇总失败/成功符合结果）            | L4 静态断言触发器；L5 可用 `gh workflow run` 或检查 dispatch run（若权限/时间允许），否则记录未运行仅静态验证                                                                                                                                                                        |
| T09  | OSV 工具失败（非 findings 的工具/网络/启动失败，或报告缺失/为空）                  | 门禁失败（不得映射无漏洞）                                     | L4 脚本单测 + shell fixture：`OSV_SCANNER_RESULT=failure` 且无有效 findings/报告 -> exit 1；缺失报告 -> exit 1；静态检查无 ignore 退出码分支                                                                                                                                         |
| T10  | 报告解析失败（空文件、非法 JSON、缺必要字段、govulncheck 流截断、npm 缺 metadata） | 门禁失败并输出明确工具/路径/原因                               | L4 新脚本单测覆盖每类损坏 fixture 均 exit 1；断言 stderr 包含工具名与报告路径，不包含伪造成功 JSON                                                                                                                                                                                   |
| T11  | Required Job skipped                                                               | Security Gates 汇总失败                                        | L4 提取汇总 shell 注入 `DEPENDENCY_VULNERABILITIES_RESULT=skipped`（及秘密扫描等）断言 exit 1；替换现有“允许 skipped”旧测试；L5 可观察 PR 上 dependency 不再 skipped 且不是通过条件                                                                                                  |
| T12  | Required Job cancelled                                                             | 汇总失败                                                       | L4 汇总 shell 注入 `cancelled` 场景 exit 1（对每个 required Job 参数化）；输出具体 Job 名                                                                                                                                                                                            |
| T13  | 全部 Required 检查 success                                                         | 汇总成功                                                       | L4 汇总 shell 注入全部 `success` 断言 exit 0；新报告校验脚本全合法无 findings fixture exit 0（以及所有 unreachable `called:false` fixture 按策略通过）                                                                                                                               |
| T14  | Artifact 上传失败                                                                  | 按明确策略处理，不得掩盖扫描结论                               | L4 静态测试：upload step 仅 `if: always()` 且无 `continue-on-error`；enforcement 在 upload 之后独立执行、不读取 upload outcome；报告缺失/解析失败仍由校验脚本 exit 1；artifact 名称/路径不含凭据。L5 检查实际 Artifact 名称与可获取性（GitHub 无法轻易注入上传失败，记录未实测边界） |

额外 L4 负向场景对应用户任务书 §5.2：OSV 非零 findings、报告解析失败、Required skipped/cancelled/failure、all success、upload failure、Optional skipped（当前无 Optional；测试保留“无 Optional Job 可被放行”的显式断言/设计说明）。

本地与远端边界：

- **本地可验证（L4）**：YAML 语法解析、`actions` 静态条件/触发器检查、新报告校验脚本正负向单测、汇总 shell 正负状态 fixture、`git diff --check`、安全边界 diff 检查（无删除扫描/无 ignore/无新增 Job 级 continue-on-error）。
- **必须由 GitHub 远端验证（L5）**：真实 `pull_request` 事件调度、Required Job 是否实际执行及未 skipped、Artifact 上传与下载、Security Gates required check 名称与分支保护匹配、OSV 报告对应真实 run、Merge Queue 若启用后的真实 `merge_group` 行为。本地测试不得声称替代 L5。
- 本地工具当前 `actionlint`/`jq`/`yamllint` 缺失；L4 若无法安装不修改仓库依赖，需记录不可用及替代验证（Python/Node YAML/JSON/脚本测试；不以未执行的 tool 声称通过）。

## 7. 修改文件清单、影响范围与风险

| 文件（计划）                                                                     | 修改目的                                                | 修改内容                                                                                                                                               | 风险/边界                                                                                                                                         |
| -------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.github/workflows/security.yml`                                                 | 修复 PR/merge_group 触发、OSV/依赖门禁、汇总语义        | 删除 dependency job `if`；替换内联 OSV jq/enforcement 为严格脚本调用；汇总移除 skipped 放行并显式检查 5 项；保留触发器/required check name/artifact 名 | 仅安全 Workflow；不改业务/权限/业务构建部署；L5 需验证真实事件与 required check                                                                   |
| `scripts/check-security-reports.mjs`（新增）                                     | 可测试、可审计的依赖报告校验器                          | 解析 govulncheck 流/OSV/npm audit；缺失/解析失败/工具失败/findings/called:true/无 analysis 均阻断；called:false 按现有策略豁免；明确错误信息           | 新增脚本不引入第三方依赖；需充分单测；不能把空 JSON 当成功                                                                                        |
| `tests/scripts/security-gates-reports.test.mjs`（新增）                          | 报告校验器正负向测试                                    | fixture：success、called:false、called:true、semver 无 analysis、govulncheck findings、损坏/空/缺失报告、npm high/critical、流解析边界、敏感信息不输出 | 仅测试；需纳入 `test:scripts`/`test:security-workflow`                                                                                            |
| `tests/scripts/security-workflow.test.mjs`（修改）                               | 替换旧“允许 PR skip”断言                                | 断言 dependency job 全事件运行、汇总 strict success、保留 merge_group/push/schedule/dispatch、上传 always；与旧行为断言相反                            | **该文件当前与 Base 快照一致且未在 `repositoryOverlayPaths` 显式列出**；L3 需确认 Base-first/overlay 处理，避免 clean rebuild 覆盖或 shared drift |
| `tests/scripts/security-audit-exit.test.mjs`（修改）                             | 更新旧事件策略测试并补汇总负向测试                      | 移除“仅 schedule/dispatch/push”旧断言；增加 skipped/cancelled/failure/all success 汇总 shell 测试；保留 npm audit shell 测试                           | 文件在 `repositoryOverlayPaths` 中，属 Ops overlay 可维护；仍执行 `test:scripts`                                                                  |
| `package.json`（可能修改）                                                       | 将新测试纳入可发现脚本                                  | `test:security-workflow` 或新增 `test:security-gates` 指向新测试；不引入新依赖                                                                         | 检查是否 Base-shared；仅追加测试脚本，不影响产品依赖/构建                                                                                         |
| `backend/go.mod`、`backend/go.sum`（条件修改）                                   | 升级 Go toolchain/stdlib、x/net、x/crypto 修复真实漏洞  | go 1.26.12+；x/net >=0.64.0；x/crypto 修复版本；`go mod tidy`                                                                                          | **Base-first 风险**：Base 同步文件；需先决定在 Base 修复并基金会发布消费，或授权 Ops 直接改动并记录漂移；不可忽略漏洞                             |
| `frontend/package-lock.json`（条件修改；`frontend/package.json` 若需 overrides） | 修复 semver 6.3.1/7.8.2 ReDoS                           | 升级 transitive semver 至 >=6.3.2/>=7.8.6；保持 lockfile 一致                                                                                          | 同上 Base/前端锁重建边界；不允许 ignore 规则                                                                                                      |
| `business-overlay.json`（条件修改）                                              | Ops 自有 `goDependencies` 中 `github.com/pkg/sftp` 升级 | `v1.13.11` -> `>=v1.13.13`；按 overlay/Base rebuild 流程验证                                                                                           | 修改 Ops 依赖声明需重建/共享漂移校验；不涉及业务 Go 逻辑                                                                                          |
| `docs/quality-governance/security-gates/*.md`（L3/L5 归档）                      | 归档任务书产出的五份报告与最终验收                      | 新增建议目录（仓库当前无 `docs/quality-governance`，按任务书 §7 沿用建议结构）；含 L0/L1/L2/L4/L5 报告与 PR 链接                                       | 文档需符合 repo frontmatter/encoding 规则；不修改既有其他文档目录结构                                                                             |

非目标（禁止）：不删除/停用任何现有扫描；不添加永久忽略规则；不把 required Job 设为 `continue-on-error: true`；不给扫描失败加 `|| true`/`exit 0`；不修改业务 Go/React/API/IAM/RBAC/租户/Design System/Theme/Token/无关部署；不改仓库保护规则；不直接向 `main` 提交；不擅自合并 PR；不在 Artifact/日志/PR 中输出 Token/密码/私钥/kubeconfig。

## 8. 回滚方案

1. 在专项分支 `fix/security-gates-pr-enforcement` 使用独立提交拆分（推荐顺序：报告校验器及测试 → workflow 事件/校验/汇总修复及测试 → 依赖升级/Base 同步（若有）→ 文档/证据）。
2. 出现回滚条件（PR 扫描阻断正常构建且原因非真实安全风险、OSV 升级导致大范围不可解释误报/报告格式异常、汇总逻辑所有事件误失败、权限意外扩大、Artifact 泄露、required check 名称变化导致 merge 阻塞）时：
   - 优先 revert 本专项独立提交（保留报告与失败证据），不关闭安全检查；
   - 不回滚原有 OSV/govulncheck/npm audit/gitleaks/zizmor/CodeQL 能力；
   - 不通过临时关闭 required check、不把 job 改为 `continue-on-error`、不添加 ignore；
   - 保留 L0/L1/L4/L5 报告与真实失败证据，重新做最小修复并重新走 L4/L5。
3. 依赖升级与 Workflow 修复分开提交，必要时可只回滚依赖版本提交，同时保留严格门禁（此时 Security Gates 会如实阻断，需后续正确升级而非放行）。

## 9. L3 实施前待用户确认事项

1. **是否进入 L3 实施**（任务书要求 L0-L2 审查确认后才进入 L3；当前未创建分支、未修改仓库）。
2. **依赖升级落地侧**：`backend/go.mod`/`go.sum`/`frontend/package-lock.json` 涉及 Base 共享快照与重建；是否授权按 Base-first 先在 `pantheon-base` 修复并发布/消费，或在授权范围内直接在 `pantheon-ops` 升级（并接受/处理 Base 漂移与 overlay 校验）？不升级依赖则真实 OSV findings 仍会阻断 PR 的 Security Gates（这属于正确门禁，不是故障）。
3. **测试文件归属**：`tests/scripts/security-workflow.test.mjs` 当前与 Base 一致且未在 `repositoryOverlayPaths`；是否同意在 Base-first 同步该测试或将其显式纳入 Ops overlay 治理清单（避免 clean rebuild 回退）？
4. **Merge Queue**：当前 API 未启用；L5 将 T05 标为 `NOT_APPLICABLE`（保留 merge_group 兼容），若管理员计划启用请告知，以便 L5 按实际设置验证。
5. **CodeQL Alert Gate 既有 baseline**：PR/merge_group report-only 策略保持不变并记录为显式风险，是否同意本次不扩大修改范围？若希望 PR 也阻断既有 high/critical open alerts，需要单独授权并处理历史告警。
