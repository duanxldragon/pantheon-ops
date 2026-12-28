# 总结：2026-12-28-ops-s7-ux-workbench-convergence

## 交付

- 按路线图 S7 完成 UX-001～008 范围收敛：在既有 `/ops/workbench` 内新增只读“服务总览”聚合面板与权限门控深链，统一状态/空态/异常态/权限态，补齐 5 语言 i18n、单测与真实后端+浏览器烟测；未新增菜单/路由/权限码/后端接口。
- 任务文件：`.harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`、`docs/harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence.task.md`。
- 产品改动：
  - 新增 `frontend/src/modules/business/opsinit/serviceOverviewModel.ts`（纯聚合）与 `ServiceOverviewPanel.tsx`（权限门控/状态/深链/渲染）。
  - 修改 `opsinit/api.ts`（复用既有端点，`skipErrorMessage: true`，样本上限 50/100/100/100）、`OpsWorkbench.tsx`（接入服务总览与刷新/空入口条件）、`ops-workbench.css`（design tokens 响应式 1100/768/480）。
  - 修改 `frontend/src/modules/business/deploy/task/DeployTaskList.tsx`（`linkedServiceId` URL 参数映射为 `serviceId` 查询过滤）。
  - 修改 `opsinit/locales/{zh-CN,en-US,ja-JP,ko-KR,fr-FR}.json` 新增 44 个 `business.opsinit.overview.*` key，并同步重生成 `frontend/src/i18n/resources/business/*.ts`。
  - 测试：新增 `frontend/tests/unit/business/opsinit/service-overview-model.test.ts`；更新 `ops-workbench.test.tsx`；新增 `frontend/tests/smoke/business/service/ops-workbench-overview.spec.ts`；更新 `service-pages.spec.ts`（真数据生命周期+工作台断言+部署跳转请求）、`frontend/package.json`、`frontend/tests/smoke/README.md`。
- 证据目录：`.harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/`（最终日志/报告、attempt1～3 历史日志/报告、6 张截图、`commands.json`/`summary.md`/`review.md`/`acceptance-matrix.md`）。
- 报告：`docs/reviews/roadmap-2026-12/S7-UX-WORKBENCH-CONVERGENCE.md`。
- 同步更新：`.harness/STATUS.md`、`.harness/TASK_INDEX.md`、父任务 `EXECUTION_QUEUE.md`/`summary.md`、`docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`。
- 边界：只改 `business/opsinit`、`business/deploy/task`、相关 i18n/测试与文档；未触碰 Base、系统域、锁文件、已发布迁移、历史归档 evidence 或 `.pr-body-sonar2.md`。

## 最终验证结果（2026-12-28，本地隔离栈）

- **`PANTHEON_S7_EVIDENCE_DIR=<abs> node scripts/verify-slice.mjs --root . --scope service --infra local --report .harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/s7-verify-slice-report.json`** → **`verify:slice PASS (17 step(s) green)` / `VERIFY_SLICE_EXIT=0`**（`s7-verify-slice.log`、`s7-verify-slice-report.json`）。
- 静态 9 步 PASS：encoding、structure、boundaries、harness-permission-contract、ui-quality-gate、business-boundaries、business-overlay（60 declared paths）、business-ui-contract、gorm-sql-literal。
- Frontend：type-check PASS；lint 0 error/0 warning；audit:i18n-locales PASS；单测 **97 文件 / 613 tests PASS**（`ops-workbench.test.tsx` 8 + `service-overview-model.test.ts` 3）；build PASS（58.365s，vite 二次输出 `✓ built in 1.58s`）。
- Backend：`go test -race -count=1 ./modules/business/service/...` PASS（83.04s）；backend build-server PASS（24.327s）。
- Smoke：`test:smoke:business:service` **25/25 PASS**（231.859s），含 S7 工作台新 3 用例（空/移动暗色/en-US、受限角色隐藏监控/告警与长列表 8/10 截断、部分失败警告/错误/重试）及 `service-pages.spec.ts` 生命周期真数据断言（服务总览字段、全部深链 href、主机链接、点击部署任务后请求含 `serviceId=<id>` 且 URL 为 `/business/deploy/task?linkedServiceId=<id>`）。
- 历史尝试：
  - attempt1：旧测试 `renders authorized entries and opens a failed deployment task` 在负载下 `waitFor` 默认 1000ms 超时；已改为 `findByRole(..., { timeout: 3000 })`。
  - attempt2：前端/单测/build/go race 通过，smoke 25 中 24 通过；生命周期真数据断言因本地 dev 库已有服务导致“实例”链接非唯一（strict mode），已收窄到目标服务行；测试修正后无需改产品代码。
  - attempt3：缺少 `--infra local`，verify-slice 默认走 Docker → `isolated-infra` 失败（Docker daemon 不可用，非产品问题）；补 `--infra local` 重跑。
  - attempt4：17 步全绿，通过。
- 截图归档（6 张，代理未在对话中人工逐张查看，需维护者视觉验收）：`s7-workbench-empty-1440-zh-light.png`、`s7-workbench-empty-390-en-dark.png`、`s7-workbench-restricted-longlist-1440-zh-light.png`、`s7-workbench-partial-1440-zh-light.png`、`s7-workbench-error-1440-zh-light.png`、`s7-workbench-real-data-1440-zh-light.png`。

## 显式 gap 与边界

- **G1（P2）全角色逐页 403 矩阵未完成**：仅做服务总览受限角色（`workbench:view + service:list`）反例与权限合同/既有权限门控检查；未做全角色×全页面/全端点浏览器矩阵。
- **G2（P2）截图人工视觉验收未完成**：6 张截图已归档，但代理未在对话中逐张查看；颜色/对比度硬门禁（4 主题×浅/深）与响应式溢出断言通过，仍需维护者做最终视觉/功能验收。
- **G3（P3）不新增菜单/路由/权限码/后端接口**：S7 仅在既有工作台内聚合服务上下文并复用既有深链；未重写 GraphStage/Deploy DAG 画布或其他模块画布，其他模块状态规范不在本切片改造。
- **G4（P3）验证范围仅 service 切片 + 本地隔离栈**：真实生产/预发与外部 K8s/OBS/ArgoCD/SSH 未在当前候选重跑；S3 FLOW-005～022 保持搁置。
- **G5（P3）独立评审 gap**：无独立只读 Reviewer 子代理，采用实现代理验收清单并记录；L2 任务需维护者最终验收。
- **G6（P3）数据口径/样本上限**：服务总览仅加载前 50 服务/100 实例/100 监控目标/100 告警样本并按风险排序取前 8，不是全量统计；监控按 hostId 匹配、告警按规则名/标签/注解文本匹配服务 code/name，UI 已显式标注口径。

## 结论

- 已测范围无未解决 P0/P1；S7 验收结论 `approved with documented P2 follow-up`，任务整体为 `completed with documented gaps`。
- 不宣称 S7 全部 UX 目标（全角色逐页 403、全画布重写、生产环境验收）已完成；未完成项已列入 gap/Human Gates。
