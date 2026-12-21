# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/system/**; foundation-release.lock.json; 历史归档 evidence; 未跟踪的 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: CMDB Phase 4 第一批——批量命令与批量巡检：后端批量服务/API（复用单机命令与固定 Linux 巡检服务、既有权限/租户/DataScope、metadata-only Audit、requestlimits 与错误语义），前端主机列表批量动作、命令/巡检弹窗、逐主机结果与输出查看、巡检检查项查看，五语言与 fallback 同步，自动化测试、真实隔离 Linux 批量验收、文档与独立评审。
- Out of Scope: 脚本市场、命令/巡检 DSL、定时任务中心、Agent 管理、堡垒机录屏回放、Windows WinRM（后续独立阶段）；不修改 pantheon-base；不新增独立权限键/菜单（复用 host:command-exec / host:inspect）；不提交未跟踪用户任务书。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `cmdb/command.Service.Execute`、`cmdb/inspection.Service.Run`、`cmdb/remote.RequestIdentity/SetSafeAuditIdentity`；Base tenant/DataScope/RBAC/auditpolicy/requestlimits/permissionroutes/i18n；前端 `AppModal`/`AppTable`/`Status`/`Alert`/`Input`/`InputNumber`/`Space`/`Typography`、`usePermission`、`hostWorkbench` 状态 tone 与五语言 locale + fallback。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 复用 `business:cmdb:host:view` + `business:cmdb:host:detail` 基础权限；批量命令追加 `business:cmdb:host:command-exec`，批量巡检追加 `business:cmdb:host:inspect`；admin seed 已具备。
- Negative / Boundary Cases: 未登录/缺权限 403 且不调用执行器；空 hostIds、>20、重复/0 ID 400；命令空/超长/超时非法 400；跨租户/DataScope 外主机逐台返回 notFound 且不建立 SSH；每台命令文本/输出只本次返回不落库、不进日志/Audit/历史；批量命令路由 metadata-only Audit 不读取/落盘请求体；最多 20 台、worker=2、单命令 timeout 1–60 秒；批量巡检非 Linux 主机逐台拒绝。

## 5. UI 六态与交互锚点

- UI States & Prototype: 主机列表勾选后出现“批量命令/批量巡检”（按权限显示）与已选主机数；弹窗覆盖 idle/submitting/success/partial failure/request error/empty selection 状态；命令结果表按主机显示结果/退出码/耗时/输出字节/截断/错误并可切换查看临时 stdout/stderr；巡检结果表按主机显示整体状态/计数/耗时/错误并可查看检查项快照；1440 与 390 视口无横向溢出、无原始 i18n key。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 新增批量 UI 与 batch 错误 key 五语言模块 locale JSON + `src/i18n/resources/business/*.ts` fallback + 后端 zh-CN/en-US seed；错误语义附录中英文与 `BUSINESS_CMDB_MODULE_DESIGN.md/.en.md` 新增 Phase 4 批量章节并移除“批量命令/巡检延期”表述；无迁移、无新权限/菜单。
- Verification Command: `npm run check:intake -- --card pantheon-ops/.harness/tasks/2026-12-21-ops-cmdb-phase4-batch/intake-card.md --profile pantheon`；`node scripts/verify-slice.mjs --infra local --scope cmdb`；后端 CGO `-race` 定向测试；真实隔离 Docker Linux 批量验收脚本；harness/overlay/drift/boundary/encoding 门禁。
- Open Questions: none
