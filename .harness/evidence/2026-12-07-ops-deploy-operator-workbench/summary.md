# Verification Summary: 2026-12-07-ops-deploy-operator-workbench

- **Task**: 从 CMDB 主机发起部署并跟踪结果（`business/*` 业务域，逻辑分层严格留在 Ops `business/cmdb` 与 `business/deploy`）
- **Baseline / Candidate**: Ops `main` `3aaecad778a8d390972fecb489b691f50dfd7126` + 未提交工作树（零后端 Go 修改，候选后端二进制 SHA256 `EE4208203D93E2283BFF9051F305A4E189F1E8CA0566199E91A99B3066780B32`）；锁定底座 `pantheon-base-v0.20.0` (`f33b38d67e5aedb1784c292441579bbd1b62543d`，0 意外漂移)
- **Status**: 代码实现、原型走查、独立评审、全量前端单测/构建、GitHub 发行漂移与兼容性重建、**54/54 真后端隔离 Playwright 烟测**均已通过；Windows MinGW64 CGO `-race` 已验证 0 DATA RACE（30/31 业务包通过，仅未改动的 `business/deploy` 超重包本地 1800s 超时）；保留真实隔离 SSH 主机实测、托管 CI 完整 `business/deploy` `-race` 与维护者终验作为显式 gap（manifest 维持 `in-progress`）

## 1. 改造前后同任务脚本对比

| 指标                       |        基线 (`3aaecad7`) |                 候选实现 | 证据                                                                                                         |
| -------------------------- | -----------------------: | -----------------------: | ------------------------------------------------------------------------------------------------------------ |
| 主机与业务域重复输入       |                     2 次 |                 **0 次** | [02-workbench-step1-target-1440-light.png](./browser/02-workbench-step1-target-1440-light.png)               |
| 保存草稿后强制返回任务列表 |                     1 次 |                 **0 次** | [04-workbench-step2-preview-ready-1440-light.png](./browser/04-workbench-step2-preview-ready-1440-light.png) |
| 主路径页面跳转             |                     4 次 |                 **3 次** | CMDB 主机 → 部署工作台 → 任务执行结果 → 回原主机                                                             |
| 主路径最少点击（不含键入） |                    13 次 |                 **5 次** | 发起部署 → 保存并进入执行前确认 → 确认部署 → 回到原主机                                                      |
| 失败定位路径               | 滚表或手选主机/尝试/步骤 | **顶部失败摘要一键跳转** | [09-detail-partial-failure-1440-light.png](./browser/09-detail-partial-failure-1440-light.png)               |

## 2. 交付清单（T1–T5）与真后端闭环修复

- **T1（原型与基线）**：交付可点击三态原型与异常分支 [prototype/index.html](./prototype/index.html)、走查对比 [prototype/walkthrough.md](./prototype/walkthrough.md) 及 9 张桌面/暗色/窄屏原型截图（0px 溢出、0 报错）。
- **T2（CMDB 入口与只读校验）**：`CmdbHostDetail.tsx` 新增按 `business:deploy:task:create && business:deploy:task:view` 门控的「发起部署」入口及已装组件任务链接；`DeployTaskList.tsx` + `deployWorkbenchState.ts` 通过真实读接口校验主机、业务域与可选性，环境仅从可验证关联带入，无归属/状态不符/跨范围/无权限时明示反馈且阻止启动。
- **T3（三步工作台与预览/启动恢复）**：新增 `DeployTaskWorkbenchModal.tsx` 并升级 `DeployTaskPreview.tsx`，串起「目标与版本 → 执行前确认 → 执行与结果」连续流，支持 `workbenchTaskId` 刷新恢复、保存未知去重找回、变更废弃旧预览及 `X-Idempotency-Key` 幂等重放。
- **T4（执行结果、失败定位与回原主机）**：`DeployTaskDetail.tsx` 新增 `TaskExecutionOutcomeCard`，区分提交已受理/执行中/终态/远端未知，提供「回到原主机」、条件服务实例链接及部分失败「定位失败日志」一键跳转。
- **T5（多语言、测试、文档、评审与真后端烟测捕获修复）**：
  - 同步 5 语言（`zh-CN`/`en-US`/`fr-FR`/`ja-JP`/`ko-KR`）locale（5584/5584 零缺失），更新 `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md` 第 3.1 节。
  - **真后端隔离烟测捕获并修复 2 项真实产品缺陷**：
    1. `DeployTaskList.tsx`（`buildTaskPayloadFromForm`）：CMDB 主机入口默认折叠目标编辑器时，Arco `form.validate()` 省略未挂载的 `targetType/businessScopeId/targetIds`，导致真实后端 `POST /api/v1/business/deploy/tasks` 返回 `400 business.deploy.task.targetRequired`。已改为回退读取已核验的工作台目标状态并补全强校验，真后端烟测 `deploy-pages.spec.ts` #17 复验通过。
    2. `DeployTaskList.tsx`（`closeTaskModal`）：同帧先后调用 `clearTaskEditIntent()` 与 `syncWorkbenchParams()` 在 React Router v7 下发生 `searchParams` 覆盖，导致关闭编辑弹窗后 `?editId=` 残留在 URL。已合并为单次原子 `setSearchParams` 清理，真后端烟测 `deploy-pages.spec.ts` #14 复验通过。
  - 同步更新 2 条旧烟测断言（`deploy-pages.spec.ts:695`、`service-pages.spec.ts:846`）以适配新单屏工作台。

## 3. 验收标准映射（A1–A5）

| 编号 | 结果                                                                        | 证据定位                                                                                                                                                                                               |
| ---- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A1   | 已验证（真后端烟测 + 浏览器矩阵 + 原型）                                    | 重复输入 0、强制回列表 0；真后端 `deploy-pages.spec.ts` #17 PASS，`01`/`02`/`04` 截图与 `prototype/walkthrough.md`                                                                                     |
| A2   | 已验证（真后端烟测 + 单测 + 浏览器矩阵）                                    | 服务端 `ChangeDiff` + `FrozenPlan` + 风险告警；无权限 (`14`)、过期、409 冲突 (`05`) 启动次数为 0                                                                                                       |
| A3   | 已验证（真后端烟测 + 单测 + 浏览器矩阵）                                    | 刷新恢复同草稿 (`deploy-pages.spec.ts` #17 真后端 PASS)、预览重试 (`03`)、504 未知启动读回与 `X-Idempotency-Key` 安全重放 (`06`)                                                                       |
| A4   | 部分验证（真后端模拟执行 + UI/单测/浏览器矩阵 PASS；**真实隔离 SSH 待补**） | 真后端成功回原主机 (`deploy-pages.spec.ts` #17 PASS)；部分失败定位 `host=502&attempt=2&step=902&stream=stderr` (`09`–`11`)；真实隔离 SSH 与审计回执记录在 [live/runtime-gap.md](./live/runtime-gap.md) |
| A5   | 已验证（真后端 54/54 烟测 + 全量构建/单测 + 视觉无障碍）                    | `cmdb` 10/10、`deploy:api` 5/5、`deploy` 18/18、`service` 21/21 全绿；Vitest 72/72 文件 (505/505 用例)；14 张明暗/窄屏截图 0px 溢出、0 原始 i18n key、6 项无障碍通过                                   |

## 4. 独立评审、继承门禁与剩余缺口

- **独立评审**：见 [review.md](./review.md)（首轮 4 P1 + 4 P2 全部修复复审 `approved`；本轮真后端烟测额外捕获的 2 项前端缺陷已修复并经全量构建/单测/54 条真后端烟测复验）。
- **继承与治理门禁**：`check:shared-drift`（900 文件 0 漂移）、`test:business-overlay`（59/59）、`rebuild:from-base -- --target .tmp/clean-base-overlay` 及暂存树 overlay/drift 校验、`check-method-consumption`、`check:business-ui-contract`、`check:ui-quality-gate`、`check:encoding`、`check:harness-evidence`、`check:task-packet`、`check:docs-frontmatter`、`check:task-packet-template` 全部 PASS。
- **显式缺口**（见 [live/runtime-gap.md](./live/runtime-gap.md)）：
  1. 真实隔离 SSH 主机的实机成功/部分失败重试与审计回执（需授权隔离 SSH 目标）；
  2. Windows 本地 `modules/business/deploy` CGO `-race` 单包 1800s 超时（已验证 0 DATA RACE，30/31 业务包通过，本任务 0 Go 文件变更，PR 合并门禁由托管 CI `Backend Tests` 跑完完整 Linux MySQL `-race`）；
  3. 维护者最终视觉/功能主路径与失败恢复验收。
