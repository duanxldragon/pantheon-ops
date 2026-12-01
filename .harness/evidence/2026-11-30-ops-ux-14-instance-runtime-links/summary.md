# UX-14 服务实例运行态入口与稳定深链 — Summary

## Candidate

- Repository: `pantheon-ops`, baseline `26b5f098` (working tree, uncommitted)
- Foundation lock: `pantheon-base-v0.19.1` (`7f5cc804`); no Base shared source was edited.
- Frontend-only change; no runtime service was started in this session.

## Behaviour

- **K8s 实例**：实例详情的目标行从纯文本变为深链 `/business/k8s/workload?clusterId=&namespace=&kind=&name=`。`WorkloadList` 读取同一组参数初始化集群、命名空间和资源类型；`kind` 小写并限制在 deployment/statefulset/daemonset，未知值不传入。`name` 保留在 URL 中作为稳定对象标识。
- **VM 实例**：目标行在具备 `business:cmdb:host:detail` 时链接到 `/business/cmdb/host/:id`；否则显示纯文本。最近部署任务链接（`business:deploy:task:detail`）保持不变。
- **权限不足**：K8s 链接要求 `business:k8s:workload:list`（页面准入），VM 链接要求 `business:cmdb:host:detail`；缺权限或缺少 cluster/namespace/workload 标识时回退为纯文本，不渲染无效入口。
- **上下文保持**：深链直接携带业务域下实例所属集群、namespace、kind 与 workload 名；`WorkloadList` 用“链接签名”标记本地选择，新链接或用户改动都会立即生效，不需要 effect 内 setState。

## Changes

- `frontend/src/modules/business/service/ServiceInstanceDetails.tsx`：`renderTarget` 负责 VM/K8s 受权深链与纯文本回退。
- `frontend/src/modules/business/k8s/workload/WorkloadList.tsx`：`useSearchParams` 深链初始化 + 签名驱动的选择更新；原有 cursor 重置逻辑不变。
- 后端 `capability.go` 已返回 `ClusterID/Namespace/WorkloadKind/WorkloadName`，本任务无需修改。

## Verification

| Check                   | Result                                                                             |
| ----------------------- | ---------------------------------------------------------------------------------- |
| `tsc -b`                | pass                                                                               |
| eslint on changed files | 0 findings                                                                         |
| 代码核对                | 深链参数与 `K8sWorkloadListQuery` 字段一一对应；权限键均已在模块清单与后端路由注册 |

## Gaps

- 未运行服务目录深链 smoke/浏览器证据；无最小角色实测。验收计划要求的前端 smoke 未在本会话执行。
- 未接入 Release/GitOps/监控/备份的实例入口：按范围“按稳定关联和已上线的目标页面逐项接入”，本轮先接 Workload 与既有部署任务。
- 无独立 L2 评审；维护者视觉/功能验收开放。
