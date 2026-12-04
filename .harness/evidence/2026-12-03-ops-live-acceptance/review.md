# 2026-12-03 Ops 全量真机验收自审

本记录由执行者在 Claude 不可用的前提下完成 findings-first 自审，不构成独立人工评审；最终产品能力确认由用户在运行栈上完成。

## 已核对

- `npm run test:smoke:all` exit 0，396 passed / 0 failed（Platform 195、System 119、Business 82）。
- 四类 OBS datasource 在 Pantheon 中 `test` 返回 healthy；指标、日志、链路均通过产品 API 查询。
- 告警规则真实触发并投递到 webhook；通知渠道测试投递成功。
- Velero 产品同步返回 1 backup / 1 schedule / 1 restore / 1 location；工作台 smoke 1/1。
- Deploy SSH task 5 成功；FileDist task 7 completed 100%，远端文件内容一致。
- 角色矩阵：viewer/operator/restricted 的菜单数、权限数、K8s 读写与业务域数据范围均符合预期。
- 关键截图无原始 i18n key（K8s cluster detail 的 9 个缺失键已补齐）。

## 本轮发现并修复

| ID      | 级别 | 发现                                                                                                                          | 处置                                                      |
| ------- | ---- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| LIVE-01 | P1   | FileDist `executeTask` 复用 claim 后的 GORM statement，targets 查询落到 `biz_filedist_task` 并报 `Unknown column 'task_id'`。 | 独立 session + 显式 target model；补回归测试。            |
| LIVE-02 | P1   | FileDist 进度监控复用 target 查询 statement 更新 task，报 `Unknown column 'failed_count'`。                                   | 每次查询/更新使用独立 session。                           |
| LIVE-03 | P2   | 手动 start 与 due dispatcher 竞争返回 409。                                                                                   | running 状态 start 幂等。                                 |
| LIVE-04 | P1   | K8s cluster detail 缺 CPU/内存/API Server/节点表头/状态的 i18n 键，页面出现原始 key。                                         | 补齐 zh-CN/en-US 运行时资源。                             |
| LIVE-05 | P2   | K8s cluster detail 复用 CMDB hero class 但未引入 `cmdb.css`，指标无卡片样式。                                                 | 引入既有 `cmdb.css`，复用共享样式。                       |
| LIVE-06 | P2   | CMDB smoke 硬编码 `/business/cmdb/host/1`，在验收库与真实 host 冲突。                                                         | 改为缺失 ID `987654321`。                                 |
| LIVE-07 | P1   | 最终路由巡检发现 compat 模式下 `/system/tenant-ops/overview` 将 `plans/items: null` 当数组渲染，整页崩溃。                    | 新增 `normalizeOverview` 与单元测试；56/56 路由复验通过。 |

## 已关闭的 provider / 角色项

- Argo CD：connection、app create/refresh/sync/rollback、reconciliation、viewer/operator 最小角色矩阵全部通过；临时角色已删除。产品本地 `Progressing/Unknown` 状态机问题已修复（resolved branch、OutOfSync-after-success、UpdatedAt 守卫、action menu 权限）。
- Velero：真实 MinIO S3 备份 `accept-real-backup-nosvc` Completed 0/0；恢复 `accept-real-restore-nosvc` Completed 0 errors/1 warning；计划 `accept-real-schedule` 已产生 Completed 备份；产品同步与工作台 smoke 1/1 通过。
- Kubernetes events：新增只读接口与工作负载事件抽屉，真实 `metrics-server` 返回 9 条事件；一次性 viewer 角色 events 200 / scale 403，验收后删除；`k8s-pages.spec.ts` 19/19。

## 未关闭

无。

## 结论

本轮证据支持 12 个 in-progress 任务、OBS provider、Argo CD provider（含 rollback/对账/最小角色）、Velero 真实 S3 备份/恢复、Kubernetes events 只读子视图与租户总览空集合修复的产品/运行态收口。修复后最终代码 `test:smoke:all` **397/397**，最终菜单路由巡检 **56/56**，全仓 Harness 门禁 exit 0。用户已明确将最终人工验收委托给执行代理，本轮以自动化巡检、截图与 smoke 回执完成验收。

## Machine Readable

```json
{
  "taskId": "2026-12-03-ops-live-acceptance",
  "reviewer": "execution agent (findings-first self-review; Claude unavailable)",
  "verdict": "approved",
  "scope": "live 115 providers, role matrix, full smoke, i18n and filedist fixes",
  "findings": [
    {
      "id": "LIVE-01",
      "severity": "P1",
      "status": "closed",
      "summary": "FileDist target query reused task model; fixed with an independent session and model."
    },
    {
      "id": "LIVE-02",
      "severity": "P1",
      "status": "closed",
      "summary": "FileDist progress update reused target model; fixed with independent sessions."
    },
    {
      "id": "LIVE-03",
      "severity": "P2",
      "status": "closed",
      "summary": "Manual start racing the due dispatcher now returns idempotent success."
    },
    {
      "id": "LIVE-04",
      "severity": "P1",
      "status": "closed",
      "summary": "K8s cluster detail missing runtime i18n keys; zh-CN/en-US completed."
    },
    {
      "id": "LIVE-05",
      "severity": "P2",
      "status": "closed",
      "summary": "K8s cluster hero reused CMDB classes without cmdb.css; imported the existing stylesheet."
    },
    {
      "id": "LIVE-06",
      "severity": "P2",
      "status": "closed",
      "summary": "CMDB smoke hard-coded host id 1; switched to a guaranteed missing id."
    },
    {
      "id": "LIVE-07",
      "severity": "P1",
      "status": "closed",
      "summary": "Compat tenant overview crashed on null plans/items; normalized the response and verified 56/56 routes."
    },
    {
      "id": "LIVE-R1",
      "severity": "P2",
      "status": "closed",
      "summary": "Argo CD connection, app create/refresh/sync/rollback, reconciliation and viewer/operator matrix passed; temporary roles deleted."
    },
    {
      "id": "LIVE-R2",
      "severity": "P2",
      "status": "closed",
      "summary": "Read-only workload events endpoint and drawer implemented; real metrics-server events and viewer/operator matrix verified; k8s-pages 19/19."
    },
    {
      "id": "LIVE-R3",
      "severity": "P2",
      "status": "closed",
      "summary": "Real MinIO S3 backup and restore completed (0 errors); product sync and backup workbench passed."
    },
    {
      "id": "LIVE-R4",
      "severity": "P2",
      "status": "closed",
      "summary": "Final acceptance was explicitly delegated by the user and completed by the agent with a 56/56 route sweep and 34 screenshots."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-03-ops-live-acceptance/manifest.json",
    "evidence": ".harness/evidence/2026-12-03-ops-live-acceptance/commands.json",
    "reviewFile": ".harness/evidence/2026-12-03-ops-live-acceptance/review.md",
    "changeRef": "none",
    "planRefs": [".harness/tasks/2026-12-02-ops-ux-overhaul/plan.md"]
  }
}
```
