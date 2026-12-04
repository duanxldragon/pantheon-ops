# Review — K8s 常用资源页面与授权

- 任务：`2026-11-27-ops-k8s-common-resources`
- 评审方式：自审（无独立评审人）
- 日期：2026-11-28

## 对照验收标准

1. **页面入口对应真实权限键**：前端 48 个声明键与 48 个种子键完全一致；43 个绑定路由，5 个无路由键未被页面判断使用。通过。
2. **只读角色可列不可改**：隔离后端上 11 个读接口 0 个 403，7 个写接口全部 403。通过（授权层）。
3. **未实现页面记录为未验证**：无真实 K8s 集群，读结果多为 cluster-not-found；扩缩容/重启按钮可见性无浏览器证据。已显式记录。

## 变更风险评估

- 备份读 GET 同时绑定 `list` 与 `view`：与既有 ingress/storage 模式一致；仅扩大“已分配读权限角色”的详情读取，不新增写能力。授予 `backup:list` 的角色仍不能创建/删除。
- 新增三个 F 权限种子：幂等 seed，重复启动不会重复插入；标题键已在 zh-CN/en-US 补齐，菜单契约绿。
- WorkloadList 由 `workload:update` 改为 `workload:scale`/`workload:restart`：与后端路由绑定一致；原先持 `workload:update` 的角色本就没有可执行路由，因此不构成能力回退。持 scale/restart 但未持 update 的角色现在能看到对应按钮，符合授权语义。
- 无数据库结构变更，无租户过滤路径变更。

## 遗留

- 无独立评审人，按 L2 登记 review gap；最终视觉/功能验收留维护者。
- 临时矩阵角色/用户留在一次性隔离库，未清理。
- 5 个无路由种子键未删除，属既有声明面，留待后续权限收敛任务。

## Machine Readable

```json
{
  "taskId": "2026-11-27-ops-k8s-common-resources",
  "verdict": "approved with documented P2 follow-up",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-27-ops-k8s-common-resources/manifest.json",
    "evidence": ".harness/evidence/2026-11-27-ops-k8s-common-resources/commands.json",
    "reviewFile": ".harness/evidence/2026-11-27-ops-k8s-common-resources/review.md",
    "changeRef": "none",
    "planRefs": []
  }
}
```
