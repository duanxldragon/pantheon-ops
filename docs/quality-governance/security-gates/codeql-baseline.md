# Ops CodeQL Baseline Registry

## 初始基线

- 仓库：`pantheon-ops`
- 分支：`main`
- 基线目标 commit：`c97b53e42a876f8e5489854a9038417e08f73b83`
- 生成/种子日期：`2026-12-18T00:00:00Z`
- 工具：CodeQL `2.27.7`
- Query suite：`security-extended`
- 语言：`go`、`typescript`
- SARIF category：`/language:go,typescript`
- 规则数：138；最近一次 main 分析 results：11；open alerts：0；dismissed high/critical：8（1 条 mitigated、7 条 false positive，无 open High/Critical）；fixed alerts：32
- 历史身份列表：初始种子为空；存量告警由精确 base SHA 的 SARIF 动态匹配；重新引入身份只能通过批准后的基线刷新流程补充。

基线文件：`.github/codeql/baseline.json`；例外文件：`.github/codeql/exceptions.json`（当前为空）。

## 更新规则

1. 普通 PR 不允许修改基线或例外；delta gate 比较 base/head 策略文件并拒绝未授权修改。
2. 仅可通过独立 `workflow_dispatch` 的 `CodeQL Baseline Refresh` 流程更新，需 `codeql-baseline-approval` 保护环境有保护规则、`approved_by` 与触发者一致且具备仓库 admin 权限，并记录原因与 Issue/风险接受记录。
3. 保留 git 历史与 workflow 运行日志；不记录 Token、原始 API 响应或源码片段。
4. 工具版本/查询配置变化导致前后不一致时 Fail Closed，需先审查并对齐配置再刷新基线。
