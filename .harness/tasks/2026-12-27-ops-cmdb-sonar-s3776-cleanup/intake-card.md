# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、未跟踪用户任务书（.pr-body-sonar2.md、.harness/CMDB_Phase3_First_Batch_Task_Pack.md、docs/reviews/pantheon-ops-*.md）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 修复 S0-F-01 指出的 3 条 Ops main 未解决 SonarCloud `go:S3776`（`cmdb/schedule/service_test.go`、`cmdb/history/service.go`、`cmdb/webshell/ws_bridge.go`）：仅拆分函数/提取辅助降低认知复杂度，保持行为、断言、错误键、API/权限/路由/数据不变，不使用 NOSONAR 或规则排除。
- Out of Scope: 其他 Sonar 历史异味、行为修改、API/DB/权限/i18n/菜单变更、Base 改动、质量门禁阈值或规则调整。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 既有 CMDB 测试与辅助函数（`newScheduleTestService`、`mustCreateSchedule`、`visible...`/history/ws bridge 既有测试）、`go test` / `go vet` / `gofmt`、既有 `.env.local` 环境（只按变量名注入）。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: N/A（纯内部重构，不新增/修改路由或权限码；既有权限/租户断言保持不变）
- Negative / Boundary Cases: schedule 测试保留跨租户主机/脚本拒绝与 DataScope 透传断言；history List 保留非法 category、limit 边界与租户/主机解析行为；webshell 保留协议违规处理、关闭与录制结束语义。

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A（后端函数内部重构，不修改前端或交互）

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增/修改 i18n/权限/菜单/迁移；保持错误键与返回语义不变。
- Verification Command: `node .tmp/run-with-env.mjs backend go test -count=1 ./modules/business/cmdb/schedule/... ./modules/business/cmdb/history/... ./modules/business/cmdb/webshell/...`；`go vet` 同三包；`gofmt -l` 三文件；harness 聚焦校验。
- Open Questions: none
