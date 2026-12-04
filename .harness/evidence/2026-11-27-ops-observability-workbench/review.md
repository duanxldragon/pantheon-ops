# Review — 可观测与告警工作台

- 任务：`2026-11-27-ops-observability-workbench`
- 评审方式：自审（无独立评审人）
- 日期：2026-11-28

## 对照验收标准

1. **三张表在真实 MySQL 上有可复现的写入与读取证据**：`alert_evaluator_chain_test.go` 在 `testmysql.Open` 创建的隔离 schema 上建 `AlertRule`/`AlertEvent`/`NotificationLog` 等表，经真实 provider HTTP 路径评估后读回 1 条 firing、1 条 resolved 事件与 2 条 success 通知日志；规则状态与最后值同步更新。通过。
2. **租户隔离成立**：事件与通知日志均带 tenant 11；compat tenant 0 的 `ListEvents` 返回 0 条。通过。
3. **未验证的 provider 单独记录**：只验证 prometheus 类型的 provider 代码路径（stub HTTP 端点）；victoriametrics/loki/tempo 未接真实实例，已在 summary 的 gap 中单列，未并入通过项。通过。

## 变更风险评估

- `MetricSourceList` 权限键修正：`business:observability:list` 既无种子也无路由绑定，前后端都不会授予该能力；改为 `metric_source:delete` 与后端 DELETE 绑定一致。原先该按钮对所有角色都不可见（hasPerm 恒 false）或对持有未种子键的角色产生误导，修正后按真实授权显示。无能力回退。
- 新增测试：仅测试文件，使用 loopback stub 并在测试内放宽 SSRF 校验器；生产校验器默认值未改。
- smoke 夹具 URL 改为文档地址：数据源创建受 SSRF 校验保护（私网 + 端口白名单），原 `127.0.0.1:1` 必然被拒；测试意图是页面渲染而非 endpoint 连通，文档地址不触发外网依赖之外的副作用，且测试结束删除数据源。
- smoke 会话修正：后端在第二次登录后使旧会话的业务授权失效（已用 curl A/B 验证）。测试第二次登录后把新会话装回浏览器，仅修复测试自身竞态，不改产品行为。
- 无数据库结构变更，无共享合同或 foundation 快照变更。

## 遗留

- 无独立评审人，按 L2 登记 review gap；最终视觉/功能验收留维护者。
- 孤儿组件 `AlertRecordList.tsx`、`AlertManagement.tsx` 未挂路由，本包未删除（避免扩大改动面），留待 UI 收敛任务。
- 实验主机跨模块 smoke 因夹具缺失失败，未验证。

## Machine Readable

```json
{
  "taskId": "2026-11-27-ops-observability-workbench",
  "verdict": "approved with documented P2 follow-up",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-27-ops-observability-workbench/manifest.json",
    "evidence": ".harness/evidence/2026-11-27-ops-observability-workbench/commands.json",
    "reviewFile": ".harness/evidence/2026-11-27-ops-observability-workbench/review.md",
    "changeRef": "none",
    "planRefs": []
  }
}
```
