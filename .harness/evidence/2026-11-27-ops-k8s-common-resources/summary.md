# K8s 常用资源页面与授权 — Evidence

- 任务：`2026-11-27-ops-k8s-common-resources`
- 仓库：pantheon-ops，candidate `855969f3`，foundation `pantheon-base-v0.19.1`（工作树未提交）
- 日期：2026-11-28

## 复核结论

- 前端 k8s 模块声明 48 个权限键，后端 `k8s_seed.go` 的 `Perms`/`PagePerm` 种子覆盖全部 48 个，无“前端判断了但 seed 里没有”的键。
- 48 个种子键中 43 个已在 `permission_routes.go` 绑定路由；其余 5 个（workload/configmap/secret `:update`、ingress/storage `:create`）在后端没有对应路由，前端也只出现在模块权限声明清单里，未被任何页面判断使用。
- 备份（Velero）页面此前只有 `backup:list` 页面权限，`backup:view/create/delete` 既无菜单动作种子也无路由绑定；本次补齐。

## 改动

- `backend/modules/business/k8s/k8s_seed.go`：在 `k8s-backup` 下新增 `backup:view/create/delete` 三个 F 权限种子。
- `backend/modules/business/k8s/permission_routes.go`：新增备份列表/详情读取、创建、删除路由绑定。读 GET 同时绑定 `backup:list` 与 `backup:view`，与 ingress/storage 既有模式一致，避免仅持 list 的角色丢失详情读取。
- `frontend/src/modules/business/k8s/workload/WorkloadList.tsx`：扩缩容/重启按钮改用后端实际执行的 `workload:scale` / `workload:restart`，不再用 `workload:update`（该键无后端路由）。
- `frontend/src/i18n/resources/business/{zh-CN,en-US}.ts`：补 3 个备份动作权限标题，恢复菜单契约检查。

## 验证

- `go vet ./modules/business/k8s/`、`go test ./modules/business/k8s/`：通过（含 `permission_routes_test.go` 方法后缀校验与重复绑定校验）。
- `tsc -b`、目标文件 `eslint`、`npm run build`：通过；build 内含 `check:menu-contract`。
- 隔离后端 8090 重启后种子生效（`system_menu` id 348-350 为三个 backup F 权限）。
- 只读角色矩阵：新建仅含 19 个 k8s 读权限键的角色 + 用户，11 个读接口无一返回 403；7 个写接口（cluster sync/delete、scale、restart、backup create/delete、storage sync）全部返回 `code 403 permission.denied`。原始记录见 `auth-matrix.json`，摘要见 `auth-matrix-summary.json`。

## 未验证 / gap

- 隔离环境无真实 K8s 集群：读接口多数返回 cluster-not-found（404/500）而非真实数据；本包验证的是授权层放行/拒绝，不是集群读取结果。
- 扩缩容/重启按钮的可见性只经类型检查、构建与代码复核确认；无集群数据，未产出浏览器渲染证据，最终视觉验收留维护者。
- 矩阵使用的临时角色/用户留在一次性隔离库 `pantheon_deploy_t13b_20261128`，未清理。
- 5 个无路由的已种子键保留原状（历史声明面），未在本包删除，避免扩大权限语义变更。
- 无独立评审人；L2 review gap 见 `review.md`；改动未提交、未推送（会话统一收口）。
