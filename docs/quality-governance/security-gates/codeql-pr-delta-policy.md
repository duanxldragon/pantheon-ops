# Ops CodeQL PR Delta Gate Policy

## 目标

在 `pantheon-ops` 安全门禁中阻断 PR / Merge Queue 临时合并提交新增或重新引入的 **Critical / High** CodeQL 告警，同时允许与 base 匹配的历史存量告警继续存在；任何 API、SARIF、schema、SHA、工具/配置或匹配异常均 Fail Closed。

## 数据源与算法

- `pull_request`：base = `github.event.pull_request.base.sha`，head = 当前 `codeql-security` 分析提交（PR merge commit，`github.sha`），并报告 PR head SHA。
- `merge_group`：base = `github.event.merge_group.base_sha`，head = `github.event.merge_group.head_sha`；若 head 与当前 checkout SHA 不一致则失败。
- 现有 `codeql-security` 继续使用仓库 pin 的 `github/codeql-action/init` / `analyze`（`go, typescript`、`security-extended`、category `/language:go,typescript`），额外保存 SARIF 目录为 `codeql-sarif` artifact；两个扫描 job 均设置 `CODEQL_ACTION_DIFF_INFORMED_QUERIES=false`，确保 base/head 都是全仓分析而非 PR diff 过滤结果。
- base SARIF 优先从 `main` 上精确 base commit 的成功 Security Gates 运行下载 `codeql-sarif` artifact；不存在/不可用时，`CodeQL Base Snapshot` job checkout 精确 base commit，以同一 CodeQL action pin/查询配置运行并设置 `upload: never`（不污染 Code Scanning 状态），上传 `codeql-base-sarif`；失败则 Fail Closed，不回退到更新的 main。
- 身份匹配：首选 `ruleId +` SARIF `fingerprints`/`partialFingerprints` 规范化 SHA-256 摘要；路径、行号变化不会误判为新告警。无 fingerprint 时仅在精确规范化路径 + location + message 唯一匹配 base 时允许为弱匹配；无法唯一匹配则 Fail Closed。分类为 `existing`、`new`、`fixed`、`reintroduced`（命中基线 `historicalIdentities`）、`unknown`；`new`/`reintroduced` 的 Critical/High 阻断。base/head 均通过 action `tools` 固定 CodeQL bundle `v2.27.7`，并比较非空且一致的 tool/query pack/规则元数据摘要/category 配置；任一缺失或不一致 Fail Closed。
- 等级：以 SARIF rule `properties["security-severity"]`（缺失时回退 result 同名字段）**严格数值**映射：`>=9.0` Critical、`>=7.0` High、`>=4.0` Medium、`>0` Low；SARIF 中任意非数值标签均按 `unknown` 拒绝（main API 模式仅接受 GitHub 规范化 `security_severity_level` 标签 `critical`/`high`/`medium`/`low`）；`defaultConfiguration.level` 仅报告，不降低安全等级；缺失/非法等未知等级 Fail Closed。Critical/High 阻断，Medium/Low 仅报告。

## 基线与例外

- 仓库独立维护 `.github/codeql/baseline.json` 与 `.github/codeql/exceptions.json`；Ops 与 Base 不共用基线。
- 例外条目必须精确包含 `id`、`ruleId`、64 位小写 SHA-256 `fingerprint`、规范化 `path`、`reason`、`owner`、`approver`、`issueUrl`、`createdAt`、`expiresAt`；禁止通配、重复 id、无效时间和过期例外；例外不能掩盖 API/SARIF/SHA/配置/匹配异常。PR Delta Gate 与 Main Alert Gate 调用同一个精确例外匹配入口：main/schedule/workflow_dispatch 从同一次运行的 `codeql-sarif` artifact 解析 open alert 的 SARIF 指纹，并按相同的 `ruleId + fingerprint + path` 语义匹配；配置了例外但无法取得/解析 SARIF 时必须 Fail Closed。
- `pr-delta` 比较 base commit 与 head 的基线/例外文件；普通 PR 改动/删除基线或例外会失败。首次上线允许创建有效 baseline 和空 exceptions 的 bootstrap；之后基线元数据仅通过独立 `workflow_dispatch` 的 `CodeQL Baseline Refresh` 流程（`codeql-baseline-approval` 保护环境需具备 `required_reviewers` + `prevent_self_review=true`，触发者须为 admin，且只从 main 触发并核对当前 commit）更新。该流程不新增 exceptions 或 historicalIdentities；精确例外与历史身份变更需单独由维护者经受保护分支/CODEOWNERS 审查流程提交，普通 PR 仍被 base/head 策略差异门禁阻断。

## Workflow 与权限

- `CodeQL Delta Gate` 覆盖 `pull_request`、`merge_group`、`push`、`schedule`、`workflow_dispatch`：PR/merge_group 运行 `pr-delta`，且从 `base-policy/scripts/check-codeql-pr-delta.mjs` 执行受信任 base checker；仅首个已批准上线的 base commit 允许窄范围 bootstrap 回退到候选 checker，后续缺失 base checker 必须失败。其余事件运行 `main` 模式，分页读取 GitHub Code Scanning open alerts（Link header 完整分页、超时/重试、HTTP/schema 异常 Fail Closed）。管理员分支保护必须对 `.github/**` 与 `scripts/**` 启用 CODEOWNERS/非作者审查，避免候选分支改写工作流或 checker。
- `Security Gates` 汇总要求 `Dependency Vulnerabilities`、`Secret Scan`、`Workflow Posture`、`CodeQL Security Scan`、`CodeQL Delta Gate` 全部 `success`，skipped/cancelled/neutral/pending 均失败。
- 最小权限：delta job 仅需 `contents: read`、`actions: read`、`security-events: read`；无 secrets；fork PR 走只读 token 边界，不使用 `pull_request_target`。
- 返回 JSON 报告 artifact `security-codeql-delta-report`，不输出原始 API 响应、Token 或源码片段。

## 回滚

不得删除检查或改成永远成功；保留失败证据；优先修复匹配算法/API 兼容/基线配置。临时恢复需明确批准、期限与补救计划；不得掩盖 API 错误或真实新增 Critical/High 告警。
