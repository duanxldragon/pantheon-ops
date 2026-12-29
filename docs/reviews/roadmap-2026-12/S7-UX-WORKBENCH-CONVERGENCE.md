---
title: S7 统一工作台与交互收敛报告（UX-001～008）
doc_type: Acceptance
layer: business/*
status: Active
updated_at: 2026-12-29
linked_contracts:
  - frontend/AGENTS.md
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - .harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence/intake-card.md
---

# S7 统一工作台与交互收敛报告（UX-001～008）

- 作者：Ops main `07d54fdb21672386c6244dd24d250cd514eddc7f` + 未提交工作树
- 任务包：`2026-12-28-ops-s7-ux-workbench-convergence`（`docs/harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence.task.md`）
- 验收矩阵：[acceptance-matrix.md](../../../.harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/acceptance-matrix.md)
- 证据目录：`.harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/`
- 边界：只改 `business/opsinit`、`business/deploy/task`、相关 i18n/单测/smoke/状态文档；未新增菜单、路由、权限码、后端接口或数据库迁移；未修改 Base、系统域、锁文件、已发布迁移、历史归档 evidence 或 `.pr-body-sonar2.md`。
- 结论：`approved with documented P2 follow-up`；S7 整体 `completed with documented gaps`。不宣称全角色逐页 403 矩阵、全画布重写或真实生产/外部环境验收已完成。

## 结果摘要

- 实现：既有 `/ops/workbench` 内新增只读“服务总览”聚合面板（`ServiceOverviewPanel.tsx` + 纯函数 `serviceOverviewModel.ts` + `api.ts` 复用既有服务/实例/监控目标/告警事件端点），逐字段标注来源与更新时间，按风险排序并显示样本截断；统一服务到实例、部署任务、指标、日志、链路、告警、CMDB 主机、K8s 工作负载的稳定 ID 权限门控深链。
- 部署任务列表 `DeployTaskList.tsx` 支持 `linkedServiceId` URL 参数映射为 `serviceId` 过滤（不复用 `createId` 创建意图参数）；服务总览“部署任务”链接为 `/business/deploy/task?linkedServiceId=<id>`。
- 状态与权限：加载、空、错误+重试、部分数据源失败、字段级无权限（不请求）、页面无权限（不渲染/不请求）；受限角色隐藏监控/告警且不请求；长列表显示“显示 8 / 共 10”截断提示；5 语言 44 个 `business.opsinit.overview.*` key 并重生成 i18n 资源。
- 最终验证：`verify-slice --scope service --infra local` → **`verify:slice PASS (17 step(s) green)` / `VERIFY_SLICE_EXIT=0`**。单测 97 文件 / 613 tests PASS（opsinit 11 tests：workbench 8 + 模型 3）；Go `-race ./modules/business/service/...` PASS（83.04s）；service smoke 25/25 PASS（231.859s）。
- 截图：6 张 S7 截图归档（空态 1440 zh 浅色、空态 390 en 暗色、受限长列表、部分失败、错误态、真实数据态）；**代理未在对话中逐张人工查看，需维护者最终视觉/功能验收**。

## 逐项结果

| 任务 ID | 主题               | 结论                 | 实现/实测要点                                                                                                                                                              | 显式 gap/边界                                                                      |
| ------- | ------------------ | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| UX-001  | 工作台信息架构审查 | 通过（范围收敛）     | 复用既有 `/ops/workbench` 与入口/深链；只读服务总览接入；无新菜单/路由/权限码；无 deploy 权限且无入口/服务权限时才显示空入口卡片                                           | 未做全站信息架构大改；全角色逐页 403 矩阵未做                                      |
| UX-002  | 服务总览聚合       | 通过                 | 健康（x/y 健康）、部署版本、资源、监控、告警状态聚合；来源+更新时间逐字段标注；风险排序取前 8；不可用标注；样本上限 50/100/100/100                                         | 监控按 hostId、告警按规则名/标签/注解文本匹配服务 code/name（UI 标注）；非全量统计 |
| UX-003  | 统一上下文跳转     | 通过                 | 实例、部署、指标、日志、链路、告警、主机、K8s 深链使用稳定 ID/编码+URL 编码并按既有权限码门控；`linkedServiceId` → `serviceId` 查询过滤；smoke 验证请求含 `serviceId=<id>` | 深链目标页行为依赖各模块既有实现；浏览器实测覆盖服务切片与部署过滤                 |
| UX-004  | 状态模型统一       | 通过（服务总览范围） | 区分健康/版本/资源/监控/告警与未匹配/不可用/无权限/加载/空/错误；文本标签与 Status 语义，不靠颜色单一表达                                                                  | 不改造其他模块既有状态规范                                                         |
| UX-005  | 空态/异常态/权限态 | 通过                 | 加载/空/错误+重试/部分失败警告+不可用字段/字段无权限不请求/页面无权限不渲染；受限角色隐藏且不请求；长列表截断；单测与 smoke 覆盖                                           | 其他页面权限态未逐步覆盖                                                           |
| UX-006  | 工作流交互一致性   | 通过                 | 复用既有组件/页面/tokens/权限门控；未改 GraphStage/Deploy DAG 画布；静态 UI 契约/design tokens/i18n/import path/important budget 检查通过                                  | 不重写既有画布；视觉偏好未重构；截图人工验收待维护者                               |
| UX-007  | 真实数据浏览器验收 | 通过（service 切片） | 真实 Go 后端 + 本地 MySQL/Redis Playwright：真数据生命周期断言字段/全部深链/主机链接/部署跳转请求；加载/空/390 暗色 en-US/受限长列表/部分失败/错误重试；6 张截图           | 仅本地隔离栈 service 切片；非生产/非全部角色/页面；截图未人工逐个查看              |
| UX-008  | 交互债务清理       | 通过（最小修复）     | 修复旧测试等待超时、生命周期 smoke 定位器非唯一（目标服务行）、空入口条件、部署列表链接过滤；eslint 0 error/0 warning                                                      | 仅修本切片发现问题，无大重构                                                       |

## 关键证据要点

- 最终日志：`.harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/s7-verify-slice.log`：`Test Files 97 passed (97)`、`Tests 613 passed (613)`、`25 passed (3.7m)`、`[verify:slice] PASS (17 step(s) green)`、`VERIFY_SLICE_EXIT=0`。
- 最终报告：`s7-verify-slice-report.json`：`ok=true`，17 步 exitCode 均为 0（静态 9 步、frontend 5 步、go race、backend build、service smoke）。
- 历史失败与修正（可追溯）：`s7-verify-slice-attempt1*.log/json`（单测 `waitFor` 超时）、`attempt2*`（smoke 25 中 24 通过，生命周期“实例”定位器在本地 dev 库已有服务时非唯一）、`attempt3*`（缺 `--infra local` 误走 Docker，isolated-infra 失败）；最终 attempt4 通过。
- 截图：`s7-workbench-{empty-1440-zh-light,empty-390-en-dark,restricted-longlist-1440-zh-light,partial-1440-zh-light,error-1440-zh-light,real-data-1440-zh-light}.png`。
- 关键文件：`frontend/src/modules/business/opsinit/{ServiceOverviewPanel.tsx,serviceOverviewModel.ts,api.ts,OpsWorkbench.tsx,ops-workbench.css}`、`frontend/src/modules/business/deploy/task/DeployTaskList.tsx`、5 个 locale JSON 与 `frontend/src/i18n/resources/business/*.ts`、`frontend/tests/unit/business/opsinit/{ops-workbench.test.tsx,service-overview-model.test.ts}`、`frontend/tests/smoke/business/service/{ops-workbench-overview.spec.ts,service-pages.spec.ts}`。

## 显式 gap / 开放 finding

- **G1（P2）**：全角色逐页/逐端点 403 浏览器矩阵未完成；仅服务总览受限角色反例 + 权限合同检查（与 S5 R-05 一致）。
- **G2（P2）**：6 张截图已归档但代理未在对话中逐张查看；颜色/对比度与溢出断言通过，仍需维护者最终视觉/功能验收。
- **G3（P3）**：S7 仅命中既有工作台；未新增菜单/路由/权限码/后端接口，未重写 GraphStage/Deploy DAG 画布或其他模块画布/状态规范。
- **G4（P3）**：仅本地隔离栈 service 切片；真实生产/预发与 K8s/OBS/ArgoCD/SSH 未在当前候选重跑；S3 FLOW-005～022 保持搁置。
- **G5（P3）**：无独立只读 Reviewer 子代理，采用实现代理验收清单并记录；维护者最终验收待完成。
- **G6（P3）**：服务总览为有限样本/截断的总览（50/100/100/100 样本、显示前 8），监控与告警匹配口径有边界，UI 已标注。

## 下一步

1. 维护者查看 6 张截图并做最终视觉/功能验收，确认交互/文案/响应式可接受。
2. 在 RC1/隔离环境补齐全角色逐页 403 浏览器矩阵与真实外部系统回归（与 S5 R-05、S8 RC1 计划对齐）。
3. 其余模块画布/工作台一致性收敛如需要，另立最小切片任务，不在本任务扩大 diff。

## 2026-12-29 全角色浏览器 403 矩阵收口更新

- `node .tmp/role-matrix-browser.mjs .tmp/role-matrix-rerun4` **PASS**（`role-matrix-browser-result.json`、`role-matrix-browser.log`，本地隔离后端 + Playwright Chromium）：
  - 发现 54 个页面、50 个带 pagePerm、280 个权限键；5 个角色（admin / r09-viewer / r09-operator / r09-system-viewer / r09-guest）× 54 页面 = **270 个页面单元 0 mismatch、0 page error**。
  - 角色汇总：admin 54/54 允许；r09-viewer 50 允许/4 拒绝；r09-operator 35/19；r09-system-viewer 16/38；r09-guest 1/53。
  - **32 个代表性 API 403 单元 0 failed**（受限角色实际调用 API 返回 403 且无越权副作用）。
- 说明：矩阵覆盖页面深链与代表 API 反例，受限角色页面拒绝态按既有权限门控判定；未替代维护者最终视觉验收，也不覆盖真实生产/外部环境。
- 本轮不新增页面路由/菜单/权限码，不修改 S7 既有工作台视觉与交互。
