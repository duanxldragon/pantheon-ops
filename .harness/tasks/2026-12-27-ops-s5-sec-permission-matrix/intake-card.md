# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、.pr-body-sonar2.md、共享契约语义改动（需 Base-first）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S5 SEC-002 角色与业务权限矩阵：汇总 CMDB、Service、Deploy、K8s、Observability、FileDist 等业务域权限键与读/写/执行/审批/下载/管理类别，运行权限路由/种子/隔离测试与权限合同静态门禁，形成矩阵与显式 gap。
- Out of Scope: 新增角色/权限码或改变现有权限语义；跨模块 DataScope 资源级负向矩阵（SEC-003）；远程执行安全（SEC-004）；秘密治理（SEC-005）；文件/录屏访问（SEC-006）；输入安全（SEC-007）；审计完整性（SEC-008）；负向无副作用矩阵（SEC-009）；风险接受（SEC-010）；Base 改动。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `backend/pkg/permissionroutes`、`frontend/src/core/permission/checkPermission`、各业务模块 `permission_routes.go`/seed 权限定义、`scripts/harness/check-permission-contract.mjs`、既有权限路由/种子/处理器测试与 `.tmp/run-with-env.mjs`。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 复用既有 admin/受限角色权限模型；本切片不新增权限码。
- Negative / Boundary Cases: 权限键绑定必须与实际路由一致、不额外授权未登记端点；CMDB 44 个 active key 不扩张到其他端点；K8s Service 权限不扩张到 nodes；下载需同时具备两个实时权限；受限角色 403 已由各 handler/module smoke 覆盖，完整跨角色矩阵列入显式 gap。

## 5. UI 六态与交互锚点

- UI States & Prototype: 本切片为权限矩阵与后端/契约验收，不改前端组件/视觉；前端仅验证 `checkPermission` 工具测试，不新增截图证据（UI 拒绝路径沿用既有 smoke）。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 本切片不新增/修改 i18n key；权限标题 key 与 seed 一致性由既有种子测试和权限合同检查覆盖。
- Verification Command: `npm run check:harness-permission-contract`；Go 定向权限路由/种子测试（12 包 22 项）；`npx vitest run tests/unit/core/permission/checkPermission.test.ts`。
- Open Questions: none
