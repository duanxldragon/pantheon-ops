# K8s 与 ArgoCD 覆盖

## 页面和视口

本包覆盖[页面清单](../../../docs/audits/OPS-UX-PAGE-INVENTORY.md)的 9 条 Kubernetes/ArgoCD 路径。保留 route-sweep 每条路径有五模式截图；路由注册来源于 `frontend/src/modules/business/k8s/index.ts`。入口包括集群、节点、工作负载、命名空间、发布及 ArgoCD 详情/事件等子视图。

已有 K8s smoke 的 18 项全绿结果来自先前候选验收材料，见 UX-06 历史回归摘要；本轮只验证了已保存 route-sweep 记录，没有启动集群或重新跑 Playwright。

## 运行态边界

- 静态路径及初次管理员视口样本不证明集群可达、对象状态、权限作用域或实时事件。
- 历史 ISSUE-002 修复及候选回归需要与当前 provider 集群验收分开。
- ArgoCD provider 任务 activation 要求获批访问；本包没有可用授权环境，因此不执行集群读写、发布或凭据操作。
