# Plan：2026-12-28-ops-s3-flow-live-acceptance

## 范围

路线图 S3 FLOW-005～022 真实环境验收补齐 + 验收缺陷最小修复。

## 步骤

1. 复用既有 live harness（隔离临时库 + 随机端口 + `.env.local` 凭据），复跑/归档 observability、k8s、argocd、deploy（API/页面/acceptance）真实环境结果。
2. 运行扩展 live 检查：Deploy 预览/漂移冲突/幂等/重复启动/取消/部分失败重试/回滚/回写；告警规则→事件→去重→ack/silence/resolve→无数据查询；主机监控 golden path + 探活失败 + 主机替换；K8s 非法/不可达 kubeconfig + 服务实例归属 + 未绑定 namespace 拒绝。
3. 发现真实缺陷：rollback（uninstall）任务自 stopped 状态启动返回 `business.service.state_invalid` → `validateStopTransition` 允许 stopped 源状态并补回归测试，重建后端复跑通过。
4. 归档证据（deploy-live、extra-runs、go-targeted-tests、115 环境既有结果）、验收矩阵、报告、review/commands；更新 STATUS/TASK_INDEX/ROADMAP/RC1 风险登记。

## 验收

- 每个 FLOW 有 PASS/Partial + 真实证据或显式 gap；发现的 P1 缺陷修复并有回归；115 临时资源清理；聚焦 harness 校验通过。
