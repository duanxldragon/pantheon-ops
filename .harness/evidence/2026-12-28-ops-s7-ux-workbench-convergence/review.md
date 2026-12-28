# 评审记录：2026-12-28-ops-s7-ux-workbench-convergence

## 评审状态

- 评审方式：实现代理验收清单 + 代码/证据/边界复核；无独立 Reviewer 子代理可用，独立评审 gap 已记录（L2 交付任务，需维护者最终验收）。
- 评审对象：UX-001～008 对应实现、单测、Playwright smoke、6 张截图、最终 `verify-slice` 日志/报告、历史 attempt 日志、任务包/报告。

## 核查结论

1. **功能范围**：在既有 `/ops/workbench` 内新增只读服务总览（`ServiceOverviewPanel.tsx` + `serviceOverviewModel.ts` + `api.ts`），仅聚合/展示既有服务、实例、监控目标、告警事件数据；未新增菜单/路由/权限码/后端接口/DB 变更；未重写 GraphStage/Deploy DAG 画布。
2. **权限与负向反例**：页面继续要求 `business:opsinit:workbench:view`；服务总览数据需 `business:service:list|view`；监控/告警数据按 `metric_source:view`/`alert_record:view` 门控，深链按各自既有权限码门控。受限角色 smoke 验证无监控/告警请求、无入口、长列表 8/10 截断；单测覆盖无服务权限不请求/不渲染、部分失败、错误重试。
3. **状态与一致性**：加载、空、错误+重试、部分数据源失败、字段级无权限、未匹配/不可用/无权限、长列表截断均有实现与测试；使用既有 Status/PageLoading/PageEmpty/PageRequestError/design tokens；i18n 5 语言 key 同步并重生成资源。
4. **深链稳定性**：实例/部署/指标/日志/链路/告警/主机/K8s 使用稳定 ID/编码并 URL 编码；`DeployTaskList.tsx` 只将 `linkedServiceId` 映射为 `serviceId` 查询过滤（不冲突 `createId`）；smoke 验证实际请求含 `serviceId=<id>` 且 URL 为 `linkedServiceId=<id>`。
5. **真实验证**：最终 `verify-slice --scope service --infra local` 17 步全绿：静态 9 步、type-check、lint、audit:i18n-locales、单测 97 文件/613 tests、build、Go service `-race`（83.04s）、backend build、smoke 25/25（231.859s）；失败尝试 attempt1～3 保留可追溯。
6. **边界与未完成项**：全角色逐页 403 浏览器矩阵未做（仅服务总览受限角色反例）；代理未在对话中人工查看截图；真实生产/外部系统（K8s/OBS/ArgoCD/SSH）未重跑；未修改 Base/系统域/锁文件/已发布迁移/历史证据；无凭据输出。

## Findings

| 编号 | 级别 | 说明                                                                                                                               | 处置                                           |
| ---- | ---- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| F1   | P2   | 全角色逐页/逐端点 403 浏览器矩阵未完成；仅服务总览受限角色反例与权限合同检查                                                       | open — 后续 UX/RC1 环境补全（与 S5 R-05 一致） |
| F2   | P2   | 6 张截图已归档但代理未在对话中逐张人工查看；颜色/对比度硬门禁通过                                                                  | open — 维护者执行最终视觉/功能验收             |
| F3   | P3   | 服务总览仅样本上限（50/100/100/100）并截断显示 8，监控按 hostId、告警按文本规则名/标签/注解匹配，非全量统计；UI 已标注口径         | accepted — 在报告/总结中显式说明               |
| F4   | P3   | 未新增菜单/重写画布/改造其他模块状态规范；其他页面 UX 逐页审计归入后续                                                             | accepted — 范围边界                            |
| F5   | P3   | 验证仅在本地隔离栈 service 切片；真实生产/外部系统验收未做                                                                         | open — RC1/维护者环境 Gate                     |
| F6   | P3   | 无独立只读 Reviewer 子代理；采用实现代理验收清单                                                                                   | open — 独立评审 gap 已记录，维护者最终验收     |
| F7   | P3   | 本地 shell `npm` shim 报 WSL relay 错误，使用直接 node/verify-slice 等价命令；attempt3 因缺 `--infra local` 走 Docker 失败后已修正 | closed/accepted — 环境问题，最终 attempt4 通过 |

无未解决 P0/P1；S7 验收结论为 `approved with documented P2 follow-up`；任务整体 `completed with documented gaps`。

## Machine Readable

```json
{
  "taskId": "2026-12-28-ops-s7-ux-workbench-convergence",
  "reviewer": "implementer verification checklist with independent review gap recorded",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "ui-workbench-convergence-verification-checklist",
  "reviewedAt": "2026-12-28",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence.task.md",
    "evidence": ".harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/commands.json",
    "reviewFile": ".harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence/plan.md",
      ".harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence/EXECUTION_QUEUE.md"
    ]
  },
  "findings": [
    {
      "id": "F1",
      "severity": "P2",
      "status": "open",
      "area": "authorization/browser-negative-matrix",
      "issue": "Full role-by-page browser 403 matrix is not completed; only the service overview restricted-role negative case (workbench:view + service:list) plus permission-contract checks were executed. Aligns with S5 R-05.",
      "files": [
        "frontend/tests/smoke/business/service/ops-workbench-overview.spec.ts",
        "frontend/src/modules/business/opsinit/ServiceOverviewPanel.tsx"
      ]
    },
    {
      "id": "F2",
      "severity": "P2",
      "status": "open",
      "area": "visual-review",
      "issue": "Six S7 screenshots are archived (empty 1440 zh light, empty 390 en dark, restricted long-list, partial failure, error, real data) and contrast/responsive assertions pass, but the implementing agent did not visually inspect them in the conversation; maintainer final visual/functional acceptance is required.",
      "files": [
        ".harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/s7-workbench-real-data-1440-zh-light.png",
        ".harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/s7-workbench-empty-390-en-dark.png"
      ]
    },
    {
      "id": "F3",
      "severity": "P3",
      "status": "accepted",
      "area": "data-scope/sample-limits",
      "issue": "Service overview is a bounded read-only overview: sample limits 50 services / 100 instances / 100 monitoring targets / 100 alert events, shows at most 8 rows by risk, matches monitoring by hostId and alerts by rule name/label/annotation text against service code/name. UI labels the matching basis explicitly; it is not a full statistics view.",
      "files": [
        "frontend/src/modules/business/opsinit/serviceOverviewModel.ts",
        "frontend/src/modules/business/opsinit/api.ts"
      ]
    },
    {
      "id": "F4",
      "severity": "P3",
      "status": "accepted",
      "area": "scope/minimal-slice",
      "issue": "No new menu/route/permission code/backend endpoint; GraphStage/Deploy DAG canvas and other modules' status conventions were not rewritten. Other pages' UX audit remains follow-up.",
      "files": [
        ".harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/acceptance-matrix.md"
      ]
    },
    {
      "id": "F5",
      "severity": "P3",
      "status": "open",
      "area": "runtime/real-environment",
      "issue": "Verification ran on the local isolated stack (local MySQL/Redis + real Go backend + Playwright) for the service slice; production/pre-production and external K8s/OBS/ArgoCD/SSH systems were not re-run for this candidate; S3 FLOW-005-022 stays on hold.",
      "files": [
        ".harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/s7-verify-slice.log",
        ".harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/s7-verify-slice-report.json"
      ]
    },
    {
      "id": "F6",
      "severity": "P3",
      "status": "open",
      "area": "review/independence",
      "issue": "No independent read-only reviewer subagent was available; implementer verification checklist used and gap recorded. Maintainer final acceptance is required.",
      "files": [
        ".harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/review.md"
      ]
    },
    {
      "id": "F7",
      "severity": "P3",
      "status": "accepted",
      "area": "environment/tooling",
      "issue": "Local shell npm shim hits a WSL relay error, so direct node/vitest/verify-slice invocations were used. Attempt3 lacked --infra local and went to Docker (unavailable); attempt4 with --infra local passed all 17 steps. Historical attempt logs are retained.",
      "files": [
        ".harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/s7-verify-slice-attempt3.log",
        ".harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/s7-verify-slice.log"
      ]
    }
  ]
}
```
