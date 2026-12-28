# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、未跟踪用户任务书（.pr-body-sonar2.md、.harness/CMDB_Phase3_First_Batch_Task_Pack.md、docs/reviews/pantheon-ops-*.md）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 按路线图 S2 执行 CMDB Phase 4 验收准备与自动化实跑：建立 CMDB-001～016/018 验收矩阵，运行当前 HEAD 的 CMDB Go 测试、前端/真实后端 smoke（本地 MySQL/Redis 可用范围内），验证资产/采集/归属/凭据/SSH/SFTP/WebShell/单机与批量命令/巡检 DSL/脚本市场/定时任务/Agent/录屏/WinRM 配置采集/多租户安全，记录真实结果、缺陷与未验证 gap。
- Out of Scope: Windows WinRM 真机验收（维护者搁置，先登记未验证限制）、非 CMDB 模块功能修改、重写 CMDB、降低质量门禁、修改 Base、API/DB/权限/i18n 合同变更（真实缺陷修复需单独立项）。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 现有 CMDB 后端包（`backend/modules/business/cmdb/*`）与 45 个测试文件、`frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts`、`scripts/verify-slice.mjs --infra local --scope cmdb`、本地 `.env.local` 环境变量（只按变量名读取，不打印）、既有任务/证据格式与 2026-12-22/24 验收矩阵。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 沿用现有 CMDB 权限码（host/group/label/script/command/inspection/schedule/agent/recording 等）；验收覆盖只读受限角色写操作隐藏/403、跨租户与 DataScope 越权拒绝、拒绝请求无副作用。
- Negative / Boundary Cases: 跨租户列表/详情/更新/删除导出导入拒绝；DataScope 部门树范围外主机不可读/改；Agent 令牌禁用/轮换/删除后立即失效；无权限受限角色写操作被拒且不产生审计副作用；集成关闭/主机退役时关联拒绝

## 5. UI 六态与交互锚点

- UI States & Prototype: 复用现有 CMDB 页面（主机列表/详情/工作台/分组/标签/业务域/脚本市场/定时任务/Agent/录屏）并覆盖加载、空态、错误、部分失败、无权限只读态与 1440×900/390×844 响应式；使用既有真实后端 Playwright smoke，不新建 UI。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增/修改 i18n、菜单、权限或迁移；仅验证现有五语言文案无 raw key；如验收发现真实缺陷，另建 CMDB-017 任务包与对应同步改动。
- Verification Command: `node .tmp/run-with-env.mjs backend go test -count=1 ./modules/business/cmdb/...`；`node scripts/verify-slice.mjs --infra local --scope cmdb --report .harness/evidence/2026-12-27-ops-s2-cmdb-acceptance/verify-slice-cmdb-report.json`；harness 聚焦校验。
- Open Questions: none
