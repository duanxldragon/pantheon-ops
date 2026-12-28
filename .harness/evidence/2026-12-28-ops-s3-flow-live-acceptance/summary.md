# 2026-12-28-ops-s3-flow-live-acceptance 总结

## 范围

路线图 S3 FLOW-005～022 真实环境验收补齐（隔离临时库后端 + 115 k3s/ArgoCD/Prometheus/Loki/Tempo），并修复验收发现的真实缺陷。维护者 intake 确认：S3 全部补齐；WinRM 继续搁置列入 RC1 排除；CMDB-018 冻结评审接受；RC1-010 无评审人保持未执行；RC1-012 保持 pending。

## 实跑结果

- **Deploy 既有真实后端 smoke（fresh DB + 真实后端 + Vite）**：deploy-api **5/5**、deploy-pages **19/19**、deploy-acceptance **2/2**（cleanup + service-link acceptance）全部通过（`deploy-live/`）。
- **Deploy 扩展 live checks**（`extra-runs/deploy-run2-after-fix.json`）：预览快照、目标漂移 409、幂等/重复启动、取消、部分失败、仅失败主机重试、回滚创建/执行/不支持拒绝、实例与主机回写全部符合预期；`deploy.start.idempotentReplay` 记录 HTTP 中间件 409 语义（F2）。
- **主机监控**（`extra-runs/hostflow-k8sneg-final.json` + `observability-live-result.json`）：CMDB→BizScope→Service→Deploy→Observability target probe active/up 全链路、探活失败 unhealthy/down、无数据查询空结果、主机替换稳定 target 关联通过。
- **K8s / ArgoCD**（`k8s-live-result.json`、`k8s-live-summary.json`、`argocd-live-result.json`、`extra-runs/hostflow-k8sneg-final.json`）：真实 k3s 注册/同步/namespace 绑定/workload/configmap/service 读取与 UI smoke 通过；`targetType=k8s` 服务实例归属真实 Deployment 成功、未绑定 namespace 拒绝；非法/不可达 kubeconfig 错误可定位；Argo CD 会话/连接/应用 create/sync/status/diff/resource-tree 与非法 source 失败路径通过（一次合并运行 register 403，隔离复跑通过）。
- **告警/日志/链路**（`extra-runs/deploy-alert-run1.json`）：真实 Prometheus 规则触发 firing 事件（host/service/namespace labels）、15s 去重无重复、ack/silence/resolve 生命周期通过；真实 Loki/Tempo 查询通过。
- **定向 Go 回归**（`go-targeted-tests.log`）：service 状态机（含新增 uninstall-from-stopped 回归）、K8s 集成门禁/VM 适配器门禁、service K8s target 校验、deploy 幂等/重试/超时/取消传播全部 PASS。

## 发现与修复

- **F1（P1，fixed `ef16f3cf`）**：首次 live 验收发现回滚派生 uninstall 任务启动返回 `business.service.state_invalid`（installed 实例 observed=stopped，`validateStopTransition` 拒绝 stopped 源状态）。最小修复：允许 stopped→stopping/stopped；新增 `TestServiceInstanceUninstallAllowedFromStoppedState`；重建后端复跑 rollback 全链路成功（实例 `observedState/desiredState=retired`）。
- **P2/P3 open**：F2 HTTP 幂等重放语义、F3 回滚不支持错误映射、F4 FLOW-014 K8s 可观测上下文、F5 FLOW-022 告警到变更/审计与状态呈现、F6 FLOW-013 异常场景矩阵、F7 FLOW-021 结构化资源关联/分组/close、F8 独立评审 gap（见 `acceptance-matrix.md`）。

## 清理

- 每个 live run 结束 `DROP DATABASE` 临时 `pantheon_flow_*` 库并删除测试前缀实体（结果 JSON `cleanupError: null`）。
- 115 上 `kubectl get ns` 复核无 `flow-extra-*` 残留（仅历史保留 `pantheon-acceptance`）；Argo CD 测试应用/服务器与临时 namespace 已清理。
- 凭据仅从被忽略 `.env.local` 读取，未落盘明文。

## 结论

FLOW-005～022 全部形成验收结论：**15 项 PASS、3 项 PARTIAL（013/014/022，产品能力/场景矩阵缺口显式登记）**；发现并修复 1 个 P1 缺陷；剩余为显式 P2/P3 跟进项与独立评审 gap。无产品代码改动除 `ef16f3cf` 最小修复与回归测试。

## 最终收尾（2026-12-28）

F2/F3/F4/F5 已由 PR #319 关闭；F6 负向补证；F7 结构化关联/分组/close 作为受控限制登记。最终报告：docs/reviews/roadmap-2026-12/S9-FINAL-CLOSEOUT.md。
