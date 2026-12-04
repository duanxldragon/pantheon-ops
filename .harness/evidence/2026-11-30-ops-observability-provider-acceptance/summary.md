# OBS runtime 四类 provider 真实验收（2026-12-03）

## 结果

在 115 真实 k3s 集群上部署并验证了四类 OBS provider，全部接入 Pantheon：

| Provider        | 地址                                | 产品验证                                                                                  |
| --------------- | ----------------------------------- | ----------------------------------------------------------------------------------------- |
| Prometheus      | `http://115.190.251.143/prometheus` | datasource `healthy:true`；`up`、`prometheus_build_info` 可查                             |
| VictoriaMetrics | `http://115.190.251.143/vm`         | datasource `healthy:true`；`pantheon_accept_metric` 可查                                  |
| Loki            | `http://115.190.251.143/loki`       | datasource `healthy:true`；`{job="pantheon-accept"}` 返回真实日志                         |
| Tempo           | `http://115.190.251.143/tempo`      | datasource `healthy:true`；`service.name=pantheon-accept` trace 可搜索、可按 traceID 读取 |

- 通知渠道：webhook `http://115.190.251.143/webhook`，测试投递成功。
- 告警规则：`vector(1)`，interval 60s、for 60s；真实触发 firing 并投递到 webhook receiver。
- 监控对象：`Acceptance Prometheus` 创建成功。

## 边界

- Provider 通过 Traefik `PathPrefix` + `StripPrefix` 暴露在 80 端口，满足产品 SSRF allowlist；未修改产品代码。
- 115 集群上的 Prometheus/VictoriaMetrics/Loki/Tempo 为验收部署，使用 emptyDir，不作为生产持久化方案。
- 真实生产告警通道、长期保留与高可用不在本包范围。

完整环境、命令与截图见 [2026-12-03 全量真机验收](../2026-12-03-ops-live-acceptance/summary.md)。
