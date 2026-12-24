# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/system/**; foundation-release.lock.json; docs/reviews/pantheon-ops-module-governance-taskbook.md（只读输入）; 已发布迁移文件; 历史归档 evidence; 未跟踪用户任务书 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 在已完成的 `modulegovernance` 治理模型与 API 之上交付 Ops 业务设置入口：前端 `ModuleGovernancePage`（模块管理/模块集成/模块诊断/平台业务配置四分区，desired/runtime 区分、停用二次确认、必需依赖与必需集成锁定、403 权限隐藏）、五语言 locale/fallback、菜单/权限 seed 与组件注册。
- Out of Scope: 复制 Base `/system/setting` 为第二套系统设置中心；在设置页堆积模块业务参数；仅隐藏前端菜单而不保护 API；运行时热卸载；修改 Base 或复制 Base IAM/审计/菜单实现。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: Base `Design System` 组件（`PageContainer`/`AppTable`/`PageEmpty`/`PageError`/`PageLoading`/`Status`/`Alert`/`Tabs`/`Popconfirm`/`Message`）、`usePermission`、`formatDateTime`、`requestErrorKey`、`ModuleConfig` 与 overlay registry、五语言模块 locale + fallback 生成机制、`modulegovernance` 治理 API 与权限 key。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 页面/列表 `business:module-governance:view`；修改启停 `business:module-governance:module:update`；修改集成 `business:module-governance:integration:update`；诊断 `business:module-governance:diagnose:view`。API 独立动作授权，缺权限返回 403 `permission.denied`。
- Negative / Boundary Cases: 无 `view` 权限显示 forbidden 提示且不发起业务请求；无 `module:update` 时启停按钮隐藏；无 `integration:update` 时集成开关隐藏；必需集成（`deploy.service.state`）显示锁定文案且不可切换；依赖缺失状态展示 missing 依赖模块；未认证/越权 API 返回 403（handler_test 覆盖）。

## 5. UI 六态与交互锚点

- UI States & Prototype: 页面覆盖 loading（`PageLoading`）、empty（`PageEmpty`）、error（`PageError` + retry）、forbidden（`Alert` warning）、submitting（按钮 loading + 互斥 pending id）、success（`Message.success` + 重载）；desired/runtime 以 `Status` 区分并展示“需要重启后生效”；1440/390 由 `AppTable` 横向滚动承载，待 Playwright 渲染证据补齐。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: `frontend/src/modules/business/modulegovernance/locales/{zh-CN,en-US,ja-JP,ko-KR,fr-FR}.json` + `frontend/src/i18n/resources/business/*.ts` fallback + 后端 `modulegovernance/module.go` zh-CN/en-US seed；菜单/组件键已进入 `business-overlay.json` 与两端 registry。
- Verification Command: `cd frontend && npm run type-check && npm run check:menu-contract && npm run check:i18n-hardcode && npm run build`；`npx eslint src/modules/business/modulegovernance tests/unit/business/modulegovernance`；`npx vitest run tests/unit/business/modulegovernance`；后续补 Playwright smoke 与 1440/390 截图。
- Open Questions: none
