# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/system/**; foundation-release.lock.json; docs/reviews/pantheon-ops-module-governance-taskbook.md（只读输入）; 历史归档 evidence; 未跟踪用户任务书 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 汇总全部模块治理子任务实现与验证证据，产出 §11 测试计划与 §14 验收标准逐项验收矩阵、同候选身份记录、残留 gap 清单、独立只读评审记录（不可用时显式登记 gap），刷新 `.harness/STATUS.md`、`.harness/TASK_INDEX.md` 与父任务 summary。
- Out of Scope: 修改未授权范围或跳过失败门禁；声称未执行测试已通过；在生产环境执行验收或清理。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 既有 harness `check-task-packet`/`check-evidence`/`check-review`/`render-task-index` 脚本、`check:business-foundation`、前端 `type-check/lint/test:unit/build`、Go 测试与 CGO `-race` 门禁、已有 evidence 目录结构。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 验收矩阵覆盖设置入口权限隔离与 403 反例、CMDB 跨租户隔离、K8s 集成关闭错误、后台任务生命周期与诊断只读。
- Negative / Boundary Cases: 失败/未执行项必须显式记录为 gap，不伪造通过；外部环境不可达（Redis 26316、独立 Reviewer 子代理分类器不可用、隔离栈未跑）如实登记。

## 5. UI 六态与交互锚点

- UI States & Prototype: 模块治理设置页覆盖 loading/empty/error/forbidden/submitting/success 与 1440/390 渲染证据；若 Playwright 未执行，在验收矩阵与 `knownGaps` 显式标注。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 复核五语言 locale 与 fallback 一致性、菜单/权限/组件键一致性。
- Verification Command: `npm run test:business-overlay && npm run check:business-overlay && npm run check:module-governance`；`cd backend && go build ./... && go test -count=1 ./modules/business/...`；`cd frontend && npm run type-check && npm run test:unit && npm run build`；Harness `check-evidence --strict`、`render-task-index --check`。
- Open Questions: none
