# 2026-12-27-ops-s3-flow-acceptance-env 总结

## 范围

路线图 S3 FLOW-001：定义四条黄金路径的业务验收环境、测试租户/角色、样例数据与隔离清理规则，并只读探测当前环境。未修改产品代码、API/DB/权限/i18n/Base。

## 环境探测结论

- 可用：本地 MySQL 3306、Redis 6379、Docker daemon（存在 `pantheon-cmdb-isolated-ssh:latest`、`golang:1.26` 等镜像）、SSH 验收靶机与 Exporter 端口可达、Node v24.14.0、Playwright Headless Shell 1260。
- 缺失：`ACCEPT_PROMETHEUS_URL`、`ACCEPT_LOKI_URL`、`ACCEPT_TEMPO_URL`、`ACCEPT_ARGOCD_URL` 未设置；`ACCEPT_K8S_KUBECONFIG_PATH` 缺失、`ACCEPT_K8S_API_SERVER` 值不可解析。
- 结论：主机→SSH/CMDB→Service→Deploy 本地链路可执行；Observability 真实数据源与 K8s/ArgoCD 的 FLOW E2E 需维护者提供环境或登记 RC1 限制，禁止 Mock/假数据替代。

## 交付物

- `docs/reviews/roadmap-2026-12/S3-FLOW-001-ENVIRONMENT.md`：四条黄金路径环境、租户/角色/清理规则与后续 FLOW 约束。
- `.harness/evidence/2026-12-27-ops-s3-flow-acceptance-env/env-probe.json`：无凭据探测结果。
- 任务包、`commands.json`、`review.md` 及 STATUS/TASK_INDEX 更新。

## 残留

- 外部数据源/K8s 配置缺失（需维护者确认是否提供）。
- 无独立只读评审（已记录 gap）。

## 2026-12-27 补充：115 测试机环境准备

- 按维护者授权，使用 115 测试机准备外部数据源/K8s 环境；`.env.local`（被忽略）补充 `ACCEPT_PROMETHEUS_URL`、`ACCEPT_LOKI_URL`、`ACCEPT_TEMPO_URL`、`ACCEPT_ARGOCD_URL`、`ACCEPT_K8S_API_SERVER`、`ACCEPT_K8S_KUBECONFIG_PATH`。
- 只读探测证据：`env-probe-115.json`（Prometheus 2 条 `up=1`、Loki/Tempo `/ready` 200、Argo CD API 200、k3s 1/1 Ready）。
- 显式限制：115 `:9100` 从本机不可达（Prometheus 在 115 内部抓取为 `up=1`）；后续探活使用 `115:9090/metrics`。详见 `docs/reviews/roadmap-2026-12/S3-FLOW-001-ENVIRONMENT.md` 第 6 节。
