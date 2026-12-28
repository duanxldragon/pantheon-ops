# Plan：2026-12-27-ops-s3-flow-acceptance-env

## 范围

路线图 S3 FLOW-001：定义黄金路径与业务验收环境，只读探测当前环境，不修改产品代码、不写生产数据。

## 步骤

1. 运行只读环境探测（MySQL/Redis/Docker/SSH 靶机/Exporter/外部数据源/K8s/Playwright），只输出状态，不输出凭据。
2. 编写 `docs/reviews/roadmap-2026-12/S3-FLOW-001-ENVIRONMENT.md`：四条黄金路径的环境、租户/角色、样例数据、隔离与清理规则、缺失项与后续 FLOW 输入。
3. 归档 `env-probe.json`、任务包、证据/评审，更新 STATUS/TASK_INDEX 并做聚焦校验。

## 验收

- 环境矩阵覆盖 FLOW-001 要求且无凭据泄露。
- 可用/缺失项明确，后续 FLOW-002～022 可直接引用。
