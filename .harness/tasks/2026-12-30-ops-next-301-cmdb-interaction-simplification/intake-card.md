# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: `../pantheon-base/**`, `backend/modules/system/**`, `foundation-release.lock.json`, `backend/modules/business/k8s/service/**`, CMDB 后端/API/权限/数据库/i18n key 集合

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: NEXT-301 CMDB 交互减法：主机列表行操作列复用 `SystemRowActions`（行内仅“详情”，编辑/采集配置/删除进入“操作”更多菜单）；批量标签/批量删除收进批量“操作”菜单；主机详情页“采集配置”入口统一收进“运维工作台”卡片。同步更新 CMDB 设计文档与证据。
- Out of Scope: 不新增/修改 CMDB 后端接口、权限码、菜单、数据库迁移、i18n key、DataScope 或业务能力；不破坏既有 smoke 选择器与受限角色按钮隐藏逻辑。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `SystemRowActions`（含 overflow 菜单与 confirm 弹窗）、`TableBatchActionBar`、`ListHeaderActions`、`ImportCsvButton`、`showAppModalConfirm`、Arco `Dropdown/Menu/Button`、`usePermission`；不新增组件或依赖。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 主机列表 `business:cmdb:host:view/list`；编辑 `business:cmdb:host:update`；删除 `business:cmdb:host:delete`；采集 `business:cmdb:host:collect`；批量命令 `business:cmdb:host:command-exec`；批量巡检 `business:cmdb:host:inspect`。
- Negative / Boundary Cases: 受限角色缺少 update/delete/collect 时对应行“操作”菜单项不渲染（全部缺失时无更多按钮）；缺少 command/inspect 时批量命令/巡检按钮不渲染；detail-only 角色仍不渲染运维工作台且不请求 command/inspection/history；跨租户/DataScope 语义由既有后端接口保持不变。

## 5. UI 六态与交互锚点

- UI States & Prototype: 保持既有 loading/empty/error/forbidden/submitting/success 六态组件；主机列表行操作更多菜单与批量“操作”菜单在选择为空或提交中禁用；主机详情工作台“采集配置”沿用既有 `HostCollectModal`；需补 1440/390 Light/Dark 截图对比（在最终统一 smoke/E2E 阶段执行）。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增 i18n key；复用既有 `common.actions`、`common.detail`、`common.edit`、`common.delete`、`business.cmdb.host.collect`、`business.cmdb.host.batchLabelsAction`、`common.deleteSelected` 等五语言资源。
- Verification Command: `node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-30-ops-next-301-cmdb-interaction-simplification/intake-card.md --profile pantheon` && `node ../pantheon-harness/scripts/harness/check-task-packet.mjs docs/harness/tasks/2026-12-30-ops-next-301-cmdb-interaction-simplification.task.md` && `node scripts/run-frontend-typecheck.mjs` && `node frontend/scripts/check-ui-contract.mjs` && `node scripts/check-business-ui-contract.mjs`；最终 `verify:slice --infra local --scope cmdb` 与 Playwright smoke/E2E 在全部代码任务完成后统一执行。
- Open Questions: none
