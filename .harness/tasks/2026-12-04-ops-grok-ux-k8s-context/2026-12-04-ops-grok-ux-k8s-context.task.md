# Task Packet: 2026-12-04-ops-grok-ux-k8s-context

Kubernetes 上下文与工作负载详情

## Goal

在 Kubernetes 资源页间携带可访问的集群和命名空间，从列表进入可分享的工作负载详情。

## Primary Layer

business/*

## Dependency Layers

`business/k8s`。平台层与系统域的共享行为按正式 Base release 消费。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `DESIGN.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_K8S_MODULE_DESIGN.md`

## Scope

### In

- 在业务域建立粘性 Cluster + Namespace 共享上下文切换条（Namespace 改为下拉而非手填），以 URL 表达可分享上下文并校验可见范围，覆盖工作负载、服务、应用发布、Ingress、存储和备份；工作负载列表恢复按名称搜索并接收深链 `name`/`keyword` 参数。
- 工作负载按集群、命名空间、kind 与名称定位一体化详情页：复用 Base 方案 B 增强版 `TaskLogViewer`（补多容器选择、`--previous` 崩溃前日志、暂停追尾、搜索下载）与 CodeMirror YAML 查看/编辑，补 Pods/Events/就绪原因与年龄；集群详情统一容量单位与名称查看，补齐 ConfigMap/Secret 更新接口及全部 K8s Handler 400/403/404/409 错误码分类、Velero BSL DataScope 与多集群唯一索引、以及备份分页与手动立即备份按钮。

### Out

- 新增独立的命名空间或大量资源一级菜单、重做 Velero 四页签、Helm/Install/Ingress&PVC 真实集群执行器（归属 `2026-12-04-ops-real-executors-k8s-and-obs`）。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-grok-ux-k8s-context/summary.md`
- `.harness/evidence/2026-12-04-ops-grok-ux-k8s-context/commands.json`
- `.harness/evidence/2026-12-04-ops-grok-ux-k8s-context/review.md`

### Modify

- `frontend/src/modules/business/k8s/index.ts`
- `frontend/src/modules/business/k8s/workload/WorkloadList.tsx`
- `frontend/src/modules/business/k8s/cluster/ClusterDetail.tsx`
- `backend/modules/business/k8s/k8s_seed.go`
- 按任务范围同步该业务模块的 seed、权限、locale、测试与验收文档。

### Do Not Touch

- Base 锁定快照的共享产品源码（变更由 Base 承接）
- 已发布迁移、历史验收凭证及生产配置

## Implementation Notes

- 覆盖 Grok 报告 UX-05、UX-11。以 [开发计划](../2026-12-04-ops-grok-ux-remediation/plan.md)的基线和共同验收为准，开工先核对现有能力与候选差异。
- 先按 `impeccable` 与 Ops DESIGN 核过操作路径、状态和页面结构，收口用浏览器渲染复验。

### Source References

- `docs/reviews/pantheon-ops-grok审查文档.md`
- `frontend/src/modules/business/k8s/index.ts`
- `frontend/src/modules/business/k8s/workload/WorkloadList.tsx`
- `frontend/src/modules/business/k8s/cluster/ClusterDetail.tsx`
- `backend/modules/business/k8s/k8s_seed.go`
- `.harness/evidence/2026-12-03-ops-live-acceptance/summary.md`

## Verification Plan

- 前端运行 `npm run test:smoke:business:k8s`、`npm run test:smoke:business:k8s:backup`；后端运行 `go test ./modules/business/k8s/...`；在隔离集群补跨页上下文、详情和最小角色只读矩阵。

### Acceptance Criteria

- 集群详情进入工作负载后，切换相关资源页、返回和刷新保持同一已验证的集群及适用命名空间；切换租户、集群或授权变化后清除失效范围与旧数据，集群级资源不套用错误的命名空间。
- 详情直达及返回保留上下文；Pod、日志、事件与工作负载匹配，过期对象、安全拒绝和 provider 异常有各自结果。原写操作的权限、确认、审计与冲突处理通过回归。
- 内存及容量处理常见 Kubernetes Quantity 与未知值；节点名、镜像名、业务域名可用键盘和触摸查看完整内容，390px 下主要状态和返回可见。

## Linkage

- Task ID: 2026-12-04-ops-grok-ux-k8s-context
- Task Manifest: .harness/tasks/2026-12-04-ops-grok-ux-k8s-context/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-grok-ux-remediation/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-grok-ux-k8s-context/
- Review File: .harness/evidence/2026-12-04-ops-grok-ux-k8s-context/review.md

## Evidence Required

- 在任务证据目录保存候选 SHA、命令与退出码、受权角色与状态检查、截图和适用 provider 回执。
- 检查 1440×900、390px、受影响暗色状态和键盘焦点；独立评审按 L2 留回执或显式缺口。

## Human Gates

- 随父计划完成维护者最终视觉与功能验收；质量门禁异常按仓库契约处理。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
