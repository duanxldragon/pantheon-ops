# Ingress 快照采集入口与同步权限

- Status: completed（三个显式 gap 已关闭）
- Updated: 2026-11-27
- Owner: K8s 业务能力负责人
- Priority: P1
- Delivery Tier: L2
- Parent: T19（真实环境残余验收）
- Candidate: `820f01b1`（工作区未提交修复）· backend sha256 `793b2f95…` · Run `accept-ing-2303` + `gap-closeout-route-contract`

## 来源 finding

`T19-INGRESS-SNAPSHOT`：主机侧 k21 证明真实 traefik Ingress 存在且 provider 变更生效，但产品 `GET /business/k8s/ingresses?clusterId=…` 返回 0 条、`biz_k8s_ingress` 0 行。全仓检索确认该表只被 ingress 包自身引用，没有任何采集/创建写入路径；`:id/sync` 又要求行已存在。

附带发现：前端 `hasPerm('business:k8s:ingress:sync')` 的权限键在 seed/i18n 中不存在，单行同步按钮永不显示。

## 落地

- 后端 `SyncIngresses` + `POST /business/k8s/ingresses/sync`（body `{clusterId, namespace?}`）：按可读命名空间采集并替换快照，单事务内只删/插本次范围，保留 `created_at`/`created_by`。
- 范围裁剪：显式 namespace 走 `RequireReadForClusterWithContext`；批量时取 `ReadableNamespaces`，不可读命名空间与跨集群行不会被删。
- 错误分类：`ingressErrorCode` 把命名空间归属类拒绝映射到 403，provider 故障仍归内部码；四个 handler 统一使用。
- 权限：批量同步并入既有 `business:k8s:ingress:update`（与 storage sync 归 `storage:update` 一致），前端 `canSync` 从虚空的 `:sync` 键改为 `:update`。
- 前端工具栏新增"采集同步"按钮；文案需在**前端运行时语言资源**（`src/i18n/resources/business/*.ts`）与声明式清单（`v12locales/*.json`）同时登记，只加后端 seed 会让按钮显示原始 key。
- 新增 `ingress_sync_test.go`（范围隔离/审计保留/刷新幂等）与 `ingress_error_test.go`（错误码分类）。
- 新增 Ingress 页面 Playwright 用例（此前该页零覆盖）：明暗 × 1440/390 × empty/rows，含零控制台错误断言。

## 验证

| 项                                                                | 结果                                                  |
| ----------------------------------------------------------------- | ----------------------------------------------------- |
| `go build ./...`                                                  | PASS                                                  |
| `go vet ./modules/business/k8s/ingress/...`                       | PASS                                                  |
| `go test ./modules/business/k8s/ingress/...`                      | **5/5 PASS**                                          |
| `npm run type-check` / `npx eslint`（改动文件）/ `npx vite build` | PASS                                                  |
| `npm run check:i18n-hardcode` / `audit:i18n-locales`              | PASS（exit 0）                                        |
| 主机实机 `115.190.251.143:6443`                                   | **12 PASS / 0 FAIL / 0 BLOCKED**                      |
| 隔离运行时路由契约探针                                            | **9/9 PASS**（403 分类 + 授权矩阵）                   |
| Playwright Ingress 用例                                           | **2/2 PASS**，控制台零错误                            |
| Playwright 同文件全量                                             | **17/17 PASS**（含既有 cluster/release/service 用例） |

实机链路：远端建 Service+Ingress → `POST /ingresses/sync`（`synced=1`）→ 列表 `total=1`、`ingressClass=traefik`、host 一致 → 集群侧移除显式 class → 再 sync `total=1`、`ingressClass=""` → 未绑定命名空间返回 403 → 清理后主机零残留。

`npm run build` 的 prebuild 在本机被宿主 safe-delete 守卫拦下（清 `node_modules/.vite` 触发批量删除确认），不是代码问题；编译与打包改用 `tsc -b` + `vite build` 直接执行，结果真实。

## Evidence

- [summary.md](../../evidence/2026-11-27-ops-ingress-snapshot-collection/summary.md)
- [commands.json](../../evidence/2026-11-27-ops-ingress-snapshot-collection/commands.json)
- [review.md](../../evidence/2026-11-27-ops-ingress-snapshot-collection/review.md)（实现者自审，独立评审待补）
- [gap-closeout-probe.json](../../evidence/2026-11-27-ops-ingress-snapshot-collection/gap-closeout-probe.json)（9/9 路由契约与授权矩阵）
- [screenshots/](../../evidence/2026-11-27-ops-ingress-snapshot-collection/screenshots/)（明暗 × 1440/390）
- 逐用例：`.harness/evidence/2026-11-27-ops-ingress-snapshot-collection/accept-ing-2303/`

## Next Atomic Action

无。维护者可直接进入独立评审；若认为 `GAP-PERM-UPDATE-IMPLIES-LIST` 需要收紧或放开，另开包处理。

## Known Gaps

- **`GAP-PERM-UPDATE-IMPLIES-LIST`**：只持有 `business:k8s:ingress:update` 的角色能同步但读不了列表（403）。既有权限模型形状，非本包引入；是否让 update 隐含 read 由维护者决定。
- **`k8s.ingress.not_found`**：未知快照 id 的单行 sync 仍回内部码而非 404。刻意不动，超出本包声明范围。
- 本包不提供"从产品侧创建/编辑/删除 Ingress"，集群写仍归 kubectl 或后续包。
