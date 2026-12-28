# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、.pr-body-sonar2.md、共享契约语义改动（需 Base-first）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S5 SEC-001 身份与租户上下文传播验收：覆盖同步调用、异步任务、事件消费与后台任务中的操作者/租户/请求上下文传播，形成验收矩阵、实跑证据与显式 gap。
- Out of Scope: 新增鉴权/租户框架；修改共享契约；修复其他 S5 条目（权限矩阵、DataScope 资源矩阵、远程执行、秘密治理、文件/录屏、输入安全、审计完整性、负向无副作用矩阵、风险接受）；Base 仓库改动。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 既有 `backend/pkg/tenant`、`backend/pkg/common` 审计元数据与 DataScope、`backend/pkg/auditpolicy`、各业务模块的 `WithTenantContext` 克隆与既有上下文/租户/审计测试；`scripts/verify-slice.mjs` 与既有 `.tmp/run-with-env.mjs` 凭据按变量名注入方式。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 验收既有路由权限中间件、`WithTenantContext`、`DataScope` 与审计身份；本切片不新增角色或权限码。
- Negative / Boundary Cases: 跨租户猜测 ID 读写、取消的请求上下文、异步任务无请求上下文时从持久化行恢复归属租户、事件消费者拒绝跨租户/未归属对象、K8s RBAC 与 impersonation 失败关闭、审计元数据仅记录安全字段且不落请求体/秘密。

## 5. UI 六态与交互锚点

- UI States & Prototype: 本切片为后端身份与租户上下文传播验收，不改前端组件/视觉；不新增截图证据，UI 侧权限拒绝浏览器路径沿用既有 smoke 与后续 SEC-003/009。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 本切片不新增或修改 i18n key；错误语义沿用既有 canonical key。
- Verification Command: `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 15m ./modules/business/bizscope/... ./modules/business/service/... ./modules/business/cmdb/agent/... ./modules/business/cmdb/batch/... ./modules/business/cmdb/command/... ./modules/business/cmdb/filemanager/... ./modules/business/cmdb/remote/... ./modules/business/cmdb/schedule/... ./modules/business/cmdb/webshell/... ./modules/business/cicd/argocd/... ./modules/business/filedist/... ./modules/business/k8s/rbac/... ./modules/business/k8s/pkg/... ./modules/business/k8s/release/... ./modules/business/observability/...`；补充包测试、部署定向上下文/租户测试与 6 个上下文相关包的 CGO `-race` 测试。
- Open Questions: none
