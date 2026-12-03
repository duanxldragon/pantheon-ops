# UX-00-AUDIT-BASELINE 证据核对（非独立审查）

> 2026-12-03 live acceptance supersedes the earlier blocked state: full smoke 396/396, live OBS/Velero/SSH/FileDist and the role matrix passed. Remaining deferrals are recorded in [the live review](../2026-12-03-ops-live-acceptance/review.md).

本记录由执行者核对基线和路由证据，不构成独立审查。结论为 blocked；需要独立复核并补齐运行态缺口后才能关闭。

## 已核对

- [页面清单](../../../docs/audits/OPS-UX-PAGE-INVENTORY.md)记录 37 个规范路径、组件、声明权限和采样模式。
- [浏览器回执](../../../docs/audits/OPS-UX-EVIDENCE/route-sweep.json)实际含 185 个样本、37 个唯一路径和 185 个截图名；本轮只做结构计数，没有重新启动浏览器。
- [路由种子](route-seed.md)将共享入口及业务域、部署、K8s、观测路径各自唯一分派到对应审查包，并将文件分发 `hosts` 标为 API 别名而非路由。
- [基线记录](baseline.md)将 cad21479 初始扫描和 PR #242 实现候选分开，并明确当前服务及原始命令记录缺口。

## 未关闭项

| ID        | 事项                                                                  | 状态 / 处置                                                  |
| --------- | --------------------------------------------------------------------- | ------------------------------------------------------------ |
| UXBASE-R1 | 动态菜单、租户/模块开关和真实普通/只读/审计角色矩阵未在基线栈交叉验证 | **开放**。需要可用隔离身份与数据夹具，按实际可见路径复验。   |
| UXBASE-R2 | 原始启动命令、API 端口、DB/Redis 标识与版本未持久化；当前服务已停止   | **开放**。重建隔离栈并保存脱敏命令回执后才能证明完整可重放。 |
| UXBASE-R3 | 初始扫描短等待可能截取加载态；页面子视图和 provider 终态覆盖不全      | **开放并分流**。交由五个 A1 模块审查和各自真实验收补齐。     |
| UXBASE-R4 | 本包没有独立审查                                                      | **开放**。由非执行者复核路由集合、唯一分包映射和运行态缺口。 |

## 结论

静态 37 路由分母、五模式样本数和问题线索已有可核验证据，但不满足完整运行环境、真实角色矩阵和独立审查条件。维持 `in-progress`。

## Machine Readable

```json
{
  "taskId": "2026-12-02-ops-ux-audit-baseline",
  "reviewer": "execution agent (evidence consistency only; not independent)",
  "verdict": "approved with documented follow-up",
  "scope": "Baseline route inventory and retained browser evidence consistency",
  "findings": [
    {
      "id": "UXBASE-R1",
      "severity": "P1",
      "status": "open",
      "summary": "Dynamic menu, tenant, module and non-admin role visibility is not verified."
    },
    {
      "id": "UXBASE-R2",
      "severity": "P1",
      "status": "open",
      "summary": "Original runtime startup details are incomplete and the isolated stack is stopped."
    },
    {
      "id": "UXBASE-R3",
      "severity": "P2",
      "status": "open",
      "summary": "Initial samples may capture loading states and do not cover all subviews or provider terminal states."
    },
    {
      "id": "UXBASE-R4",
      "severity": "P1",
      "status": "open",
      "summary": "Independent review of the baseline package is pending."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-02-ops-ux-audit-baseline/manifest.json",
    "evidence": ".harness/evidence/2026-12-02-ops-ux-audit-baseline/commands.json",
    "reviewFile": ".harness/evidence/2026-12-02-ops-ux-audit-baseline/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-02-ops-ux-overhaul/plan.md",
      ".harness/tasks/2026-12-02-ops-ux-overhaul/EXECUTION_QUEUE.md"
    ]
  }
}
```
