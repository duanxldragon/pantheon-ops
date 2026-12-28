# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、.pr-body-sonar2.md、产品代码/API/DB/权限码/菜单/i18n（本轮为 RC1 准备度汇总与材料产出，不做产品改动）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S8 RC1-001～012 试点准备与发布材料：产出 RC1 功能范围冻结、环境矩阵、安装初始化/运维/权限安全/升级恢复文档核对与索引入口、自动化测试总报告、真实环境验收汇总、已知问题与风险登记（含级别/影响/规避/负责人/计划版本）、独立评审材料包与触发记录、候选构建清单与本地构建校验值、RC1 准入结论（blocked/pending，不伪造通过或维护者签署）。
- Out of Scope: 修改产品代码/API/DB/权限/菜单/i18n/Base；执行真实生产部署、生产库操作、生产备份恢复或对外发布；替代维护者签署或独立评审人出具评审结论；将未做的 S3 FLOW-005～022、生产规模基线或真实环境验收宣称为通过。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: S0～S7 报告与证据、S5 `risk-register.md`、2026-12-03 live acceptance 汇总、既有文档 `docs/DEPLOYMENT_GUIDE.md`、`docs/operations/RUNBOOK.md`、`docs/USER_MANUAL.md`、`docs/TENANT_INITIALIZATION_GUIDE.md`、`docs/VERSION_MANAGEMENT_GUIDE.md`、`docs/runbooks/{PRODUCTION_BACKUP_RESTORE_DRILL_G2,TENANT_MIGRATION_RUNBOOK,MIGRATION_000031_PRODUCTION_DROP}.md`、`docs/operations/DATABASE_TUNING.md`、`docs/reviews/roadmap-2026-12/*`、`docs/audits/*`、`foundation-release.lock.json`、现有 `verify-slice`/测试证据与构建产物。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 不新增或放宽权限；RC1-005 复核既有角色权限矩阵（S5 SEC-002 188 权限键、live acceptance 三角色）与受限角色 403/菜单裁剪证据，并把全角色浏览器逐页矩阵缺口登记为风险。
- Negative / Boundary Cases: RC1-012 准入结论不得在存在开放 P1（S3 搁置项、S0/S1 治理项、安全模式 29 fresh findings、独立评审缺失、维护者未签署）时标为通过；候选构建需标注当前工作树未提交/非发布 tag；不把本地演练或局部 smoke 当作生产验证。

## 5. UI 六态与交互锚点

- UI States & Prototype: 本轮不新增 UI 页面或组件；UI 证据引用 S7 工作台与既有服务目录/监控/告警/日志链路验收结果及未覆盖的行业场景 gap（全角色逐页 403、WinRM、ArgoCD/对象存储等真实环境限制）。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增或修改 i18n、菜单、权限或共享契约；RC1 文档核对记录 5 语言资源生成范围与已存在缺口。
- Verification Command: `node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-28-ops-s8-rc1-readiness/intake-card.md --profile pantheon`；本地只读汇总命令（git rev-parse/status、foundation-release.lock.json、VERSION、迁移清单统计、hash 计算、文档 frontmatter 检查）；`node ../pantheon-harness/scripts/harness/check-task-packet.mjs`、`check-evidence --strict`、`check-review --strict`、`render-task-index --write/--check`。
- Open Questions: none
