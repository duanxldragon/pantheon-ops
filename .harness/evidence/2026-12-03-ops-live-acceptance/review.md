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

| ID      | 级别 | 发现                                                                                                                          | 处置                                           |
| ------- | ---- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| LIVE-01 | P1   | FileDist `executeTask` 复用 claim 后的 GORM statement，targets 查询落到 `biz_filedist_task` 并报 `Unknown column 'task_id'`。 | 独立 session + 显式 target model；补回归测试。 |
| LIVE-02 | P1   | FileDist 进度监控复用 target 查询 statement 更新 task，报 `Unknown column 'failed_count'`。                                   | 每次查询/更新使用独立 session。                |
| LIVE-03 | P2   | 手动 start 与 due dispatcher 竞争返回 409。                                                                                   | running 状态 start 幂等。                      |
| LIVE-04 | P1   | K8s cluster detail 缺 CPU/内存/API Server/节点表头/状态的 i18n 键，页面出现原始 key。                                         | 补齐 zh-CN/en-US 运行时资源。                  |
| LIVE-05 | P2   | K8s cluster detail 复用 CMDB hero class 但未引入 `cmdb.css`，指标无卡片样式。                                                 | 引入既有 `cmdb.css`，复用共享样式。            |
| LIVE-06 | P2   | CMDB smoke 硬编码 `/business/cmdb/host/1`，在验收库与真实 host 冲突。                                                         | 改为缺失 ID `987654321`。                      |

## 未关闭

| ID      | 事项                                   | 状态                                                                                                                                                    |
| ------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LIVE-R1 | Argo CD rollback / 后台对账 / 最小角色 | server 连接、应用 create/refresh/首次 sync 已通过；rollback 返回 `syncInProgress`、reconciler 记录 network 错误，按 manifest `rescope` 保留为后续 gap。 |
| LIVE-R2 | Kubernetes events 子视图               | 产品当前无该功能；记录为能力缺口。                                                                                                                      |
| LIVE-R3 | Velero 真实对象存储备份/恢复           | 本轮使用 CRD 级样本验证同步/工作台；未执行真实备份。                                                                                                    |
| LIVE-R4 | 独立人工评审                           | Claude 不可用；执行者自审 + 用户最终查看，显式 gap。                                                                                                    |
| LIVE-R5 | 全仓历史 evidence/task-packet 红灯     | 未改写历史文件。                                                                                                                                        |

## 结论

本轮证据支持 12 个 in-progress 任务、OBS provider 与 Argo CD provider（connection/create/refresh/initial sync）的产品/运行态收口；Argo CD rollback/对账/最小角色按 rescope 保留，人工终验由用户完成。最终代码 `test:smoke:all` 396/396 是本轮最关键的 release 门禁结果。

## Machine Readable

```json
{
  "taskId": "2026-12-03-ops-live-acceptance",
  "reviewer": "execution agent (findings-first self-review; Claude unavailable)",
  "verdict": "approved with documented follow-up",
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
      "id": "LIVE-R1",
      "severity": "P2",
      "status": "open",
      "summary": "Argo CD rollback, background reconciliation and minimal-role matrix remain open; connection, app create, refresh and initial sync passed."
    },
    {
      "id": "LIVE-R2",
      "severity": "P2",
      "status": "open",
      "summary": "Kubernetes events subview is not implemented."
    },
    {
      "id": "LIVE-R3",
      "severity": "P2",
      "status": "open",
      "summary": "Velero object-storage backup/restore was not executed."
    },
    {
      "id": "LIVE-R4",
      "severity": "P2",
      "status": "open",
      "summary": "Independent human review is replaced by user manual review."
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
