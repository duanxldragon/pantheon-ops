# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L1
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、产品代码/API/DB/权限/菜单/i18n、历史归档 evidence、未跟踪用户任务书（.pr-body-sonar2.md、.harness/CMDB_Phase3_First_Batch_Task_Pack.md、docs/reviews/pantheon-ops-*.md）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: S0 只读审查（PLAN-001～008）：固定 Base/Ops 基线、复核 CI/Sonar/PR/Foundation/Overlay、审计 Harness manifest/STATUS、真实浏览器验收品牌/登录/关键页面、盘点近期成果并输出 P0/P1/P2 清单与 Gate 输入。
- Out of Scope: 任何产品代码/API/数据库/权限/菜单/i18n 改动；PR #311/#312 重开；Base 文件修改；S1 之后的实现任务；WinRM 真机验收。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 既有 `.harness` 证据/评审格式、`scripts/frontend-check.mjs` 与 Vite/Playwright/Chrome 真实浏览器链路、本地 `.env.local` 环境（只按变量名读取，不打印）、`npm run check:business-overlay` / `check:shared-drift` / `check:inheritance-contract` / `check:boundaries`、现有登录页与工作台页面（不改认证/API 契约）。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: N/A（只读验收，不新增/修改权限码；浏览器脚本使用本地测试管理员与隔离临时库）
- Negative / Boundary Cases: 无效登录显示错误且不进入工作台；过期会话重定向登录；登出清会话；发现受限角色 403 浏览器路径本轮未在聚焦脚本覆盖并显式记录 gap；临时数据库隔离并在结束后清理。

## 5. UI 六态与交互锚点

- UI States & Prototype: 验收登录页与工作台在 1440×900、390×844 下的品牌 Logo/文案、主题与语言控件、键盘焦点、表单错误、加载后工作台；深色主题对比与受限角色无权限页面未在本聚焦脚本覆盖，登记为 gap。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 只读验证 Ops 品牌中英文文案（远端 i18n pack）与 Base fallback 行为；不修改任何 locale/fallback 文件；记录自动浏览器 webdriver 抑制远端 i18n pack 的风险。
- Verification Command: `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-26-ops-s0-baseline-audit.task.md`；`node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-26-ops-s0-baseline-audit/commands.json`；`node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-26-ops-s0-baseline-audit/review.md`；浏览器审计脚本结果见证据目录 `browser/result.json`。
- Open Questions: none
