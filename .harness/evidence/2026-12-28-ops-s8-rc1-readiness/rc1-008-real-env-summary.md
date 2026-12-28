# RC1-008 真实环境验收报告汇总

- 汇总日期：2026-12-28
- 主要真实环境证据：`.harness/evidence/2026-12-03-ops-live-acceptance/`（2026-12-03 记录，Base v0.19.1 / Ops `302fa787`，早于当前 Base v0.26.8 与 `07d54fdb`；不得直接等同当前候选全量复验）
- 当前本地验证：S6 `2026-12-28-ops-s6-rel-delivery-readiness`、S7 `2026-12-28-ops-s7-ux-workbench-convergence`（见 RC1-007 测试总报告）

## 历史真实环境结果（2026-12-03/04）

| 能力          | 真实环境                                            | 结果                                                                                                                                                                                                                                                   | 限制                                                                                  |
| ------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| OBS Provider  | 115 k3s Prometheus / VictoriaMetrics / Loki / Tempo | 四类 datasource 创建并 test `healthy:true`；`up`/`prometheus_build_info`/自定义指标/真实日志/trace 搜索与读取；Webhook 通知渠道测试成功；vector(1) 告警真实 firing 并投递；监控对象创建成功                                                            | 历史基线 Base v0.19.1；未覆盖所有认证模式/TLS/版本                                    |
| Velero        | 115 k3s，Velero v1.19.0 + MinIO S3 BSL Available    | 真实备份 `accept-real-backup-nosvc` Completed 0 error/0 warning；真实恢复 Completed（排除 Services 后 0 error/1 warning）；计划任务产生 Completed 备份；产品 backup sync 返回 backups:2/schedules:1/restores:1/locations:1；backup-workbench smoke 1/1 | 首次含 Services 恢复因 NodePort 冲突失败，排除 Services 后通过；需在 runbook 明确限制 |
| K8s Events    | 115 cluster 1 / kube-system / metrics-server        | 只读接口返回 9 条真实事件（含 Warning）；页面抽屉渲染 9 条；最小角色 `events_viewer` workload list/events 200、scale 403 并清理                                                                                                                        | 历史验证；当前候选未重连该集群                                                        |
| Deploy SSH    | 115 集群 ssh-target OpenSSH 10.3 NodePort 30222     | CMDB host/credential/package 创建；任务 `accept-ssh-install` 真实 SSH 执行成功，stdout 含期望内容，11s，1 成功/0 失败                                                                                                                                  | 单节点/单任务；远端取消不停止远端命令（T19）仍为已知行为限制                          |
| FileDist      | 本地 storage + SFTP 到 ssh-target                   | 上传 `accept-file.txt`；任务通过 SFTP 写入 `/config/upload/accept-file-7.txt`，completed/100%，远端 37 字节一致                                                                                                                                        | 本地 storage 到 SFTP 单链路；对象存储/生产规模未验收                                  |
| ArgoCD        | 真实 Argo CD server                                 | 注册 connected:true；应用 create/refresh/sync/rollback/refresh 通过，history 7/9/10/11 Succeeded，live 与本地状态 Synced/Healthy；viewer/operator 最小角色矩阵通过并清理临时角色                                                                       | 历史环境；外部 ArgoCD 版本/高可用未做全矩阵                                           |
| 角色/数据范围 | admin + 一次性 viewer/operator/restricted           | 权限数 48/128/20；动态菜单裁剪；viewer K8s 写 403、operator namespace 归属拒绝、restricted K8s 403；数据范围按 dept/scope 限制；验收后临时角色/用户/dept 清理                                                                                          | 未执行全角色逐页逐端点浏览器 403 矩阵（S5 R-05）                                      |
| 自动化回归    | 历史候选 `302fa787`                                 | `test:smoke:all` 397/397（Platform 195/System 119/Business 83）；56/56 可见菜单路由巡检无 i18n key/加载失败/console/page error；截图 34 张                                                                                                             | 历史基线；当前候选只实跑 S7 service 切片与 S6/S5 定向测试                             |

## 当前候选限制 / 未在真实环境复验项

- 未在本轮重新连接 115 k3s/ArgoCD/OBS/SSH 靶机；历史结果不等同当前 HEAD 的端到端复验。
- Windows WinRM 真机（CMDB-015）维护者搁置，无真实证据。
- S3 FLOW-005～022（主机监控闭环、K8s、Deploy 工作流、告警定位等）未完成/按维护者指示搁置；不能宣称真实环境全链路闭环通过。
- 生产规模性能/容量与生产备份恢复/binlog/KMS 未在真实生产规模环境验证（S6 F2/F3/F4）。
- 本机 Docker daemon 不可用；无完整生产编排/镜像端到端安装验证。

## 结论

存在有价值的历史真实环境证据（OBS/Velero/K8s Events/Deploy SSH/FileDist/ArgoCD/角色隔离），但**它们基于旧 Base 基线且未在当前候选上全量重跑**；RC1-008 结论为“历史真实环境验收已归档，当前候选真实环境复验未完成”。

## 2026-12-28 最终状态

当前候选已在 115 真实 K8s/Argo CD/Prometheus/Loki/Tempo + SSH/SFTP/WebShell/录屏环境完成 S3 与 CMDB 真机验收（15 PASS / 3 PARTIAL + 真机链路 11/11、16/16）；历史 2026-12-03/04 live acceptance 仅作旧基线参考。