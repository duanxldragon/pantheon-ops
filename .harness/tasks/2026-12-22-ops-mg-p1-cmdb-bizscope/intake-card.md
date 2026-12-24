# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/system/**; foundation-release.lock.json; 已发布迁移文件; docs/reviews/pantheon-ops-module-governance-taskbook.md（只读输入）; 历史归档 evidence; 未跟踪用户任务书 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: CMDB 核心 Host 资产在 BizScope 关闭时仍可创建/查询/更新/导入/同步；业务域归属写入与目标选择在集成关闭或 reader 缺失时返回稳定 `business.module_governance.integration_disabled`；历史 `business_scope_id` 保留只读；前端隐藏业务域筛选/绑定并提示集成状态；保持租户/DataScope/部门隔离。
- Out of Scope: 删除数据权限过滤或扩大可见范围；清理/回填历史业务域关联；未启用 BizScope 解释为所有数据可见；修改 Base 或 foundation-release.lock.json。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `capability.BizScopeReader`/`CMDBHostReader`/`CMDBOwnershipCommand`、`HostService` 既有 DataScope/tenant 路径、`credential.visibleQueryFrom` fail-closed 语义、`modulegovernance` 集成开关 API、Base Design System 组件与 `usePermission`。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: CMDB 页面与 API 沿用 `business:cmdb:host:*` 权限；集成状态读取仅在具备 `business:module-governance:view` 时调用治理 API，否则回退默认启用；API 独立校验集成关闭。
- Negative / Boundary Cases: 无 BizScope reader 创建带 `businessScopeId` 主机返回 integration_disabled；导入带业务域列返回 integration_disabled；无业务域列导入成功；`Update` 修改业务域仍返回 `business.cmdb.host.ownershipCommandRequired`；跨租户列表隔离测试通过；历史主机业务域字段保留。

## 5. UI 六态与交互锚点

- UI States & Prototype: 集成关闭时主机列表/详情/编辑可用，业务域筛选与表单业务域选择隐藏，历史业务域值只读展示，页面显示集成关闭提示；不显示错误“未关联”。loading/empty/error/forbidden/submitting/success 沿用现有页面组件。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 新增 `business.cmdb.host.bizscopeIntegrationDisabled` 到五语言 locale JSON 与 `frontend/src/i18n/resources/business/*.ts` fallback；后端 seed 同步 integration_disabled 文案。
- Verification Command: `cd backend && go test -count=1 ./modules/business/cmdb/... ./modules/business/modulegovernance/... ./modules/business/opsinit/...`；`cd frontend && npm run type-check && npx vitest run tests/unit/business/cmdb/host/integration.test.ts`。
- Open Questions: none
