# Ingress 快照采集入口与同步权限 — 执行结果

Task: 2026-11-27-ops-ingress-snapshot-collection · Status: completed（三个显式 gap 已关闭）
Candidate: `820f01b1`（工作区未提交修复）· Backend sha256: `793b2f95…` · Run: `accept-ing-2303` + `gap-closeout-route-contract`
来源 finding: `T19-INGRESS-SNAPSHOT`

## 问题

T19 主机侧 k21 证明：集群里真实 traefik Ingress 存在、provider 变更生效，但产品 `GET /business/k8s/ingresses` 恒为 0 条。根因是 `biz_k8s_ingress` 只被 ingress 包自身引用，**没有任何采集/创建写入路径**，而 `:id/sync` 的前提是行已存在——能力死循环。

附带缺陷：前端 `hasPerm('business:k8s:ingress:sync')` 引用的权限键在 seed 中不存在（seed 只有 view/create/update/delete），单行同步按钮永远不会显示。

## 修复

| 文件                                                          | 改动                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/modules/business/k8s/ingress/ingress.go`             | 新增 `SyncIngresses`：按 cluster + 可选 namespace 从真实集群采集，替换范围内快照；`syncNamespaces` 把范围钉在可读命名空间（显式 namespace 走 `RequireReadForClusterWithContext`）；`replaceScopedRows` 在单事务内只删/插本次采集的命名空间，并保留 `created_at`/`created_by`；新增 handler `SyncCluster` 与路由 `POST /ingresses/sync`。另新增 `ingressErrorCode`，把命名空间归属类拒绝分类为 403 |
| `backend/modules/business/k8s/permission_routes.go`           | 批量同步路由并入既有 `business:k8s:ingress:update`（同仓 storage sync 即 `storage:update` 先例）                                                                                                                                                                                                                                                                                                  |
| `backend/modules/business/k8s/k8s_seed.go`                    | 新增文案 `business.k8s.ingress.syncAll`（中/英）                                                                                                                                                                                                                                                                                                                                                  |
| `frontend/src/modules/business/k8s/api.ts`                    | 新增 `syncK8sIngresses(clusterId, namespace?)`                                                                                                                                                                                                                                                                                                                                                    |
| `frontend/src/modules/business/k8s/ingress/IngressList.tsx`   | 工具栏新增"采集同步"按钮；`canSync` 从虚空的 `:sync` 键改为既有 `:update` 键，单行同步按钮随之恢复可见                                                                                                                                                                                                                                                                                            |
| `frontend/src/i18n/resources/business/{zh-CN,en-US}.ts`       | 补 `business.k8s.ingress.syncAll`（运行时语言资源，缺它按钮会显示原始 key）                                                                                                                                                                                                                                                                                                                       |
| `frontend/src/modules/business/v12locales/{zh-CN,en-US}.json` | 同上，保持声明式 locale 与运行时资源一致                                                                                                                                                                                                                                                                                                                                                          |
| `backend/.../ingress_sync_test.go`                            | 新增 3 个单测（快照替换语义）                                                                                                                                                                                                                                                                                                                                                                     |
| `backend/.../ingress_error_test.go`                           | 新增 2 个单测（错误码分类）                                                                                                                                                                                                                                                                                                                                                                       |
| `frontend/tests/smoke/business/k8s/k8s-pages.spec.ts`         | 新增 Ingress 页面用例（此前该页零覆盖），明暗 × 1440/390，含控制台零错误断言                                                                                                                                                                                                                                                                                                                      |

关键安全属性：**批量同步不会删除调用者不可读命名空间的历史行**——删除与插入都钉在同一 namespace 集合上。

## 验证

| 项                                                           | 结果                             |
| ------------------------------------------------------------ | -------------------------------- |
| `go build ./...`                                             | PASS                             |
| `go vet ./modules/business/k8s/ingress/...`                  | PASS，无发现                     |
| `go test ./modules/business/k8s/ingress/...`                 | **5/5 PASS**                     |
| `npm run type-check`（`tsc -b`）                             | PASS                             |
| `npx eslint`（改动文件）                                     | PASS                             |
| `npx vite build`                                             | PASS（2.40s）                    |
| `npm run check:i18n-hardcode`                                | PASS（329 文件）                 |
| `npm run audit:i18n-locales`                                 | exit 0，未标记 `ingress.syncAll` |
| 主机实机（`115.190.251.143:6443`）                           | **12 PASS / 0 FAIL / 0 BLOCKED** |
| 隔离运行时路由契约探针                                       | **9/9 PASS**                     |
| Playwright Ingress 用例（明/暗）                             | **2/2 PASS**，控制台零错误       |
| Playwright 同文件全量（含既有 cluster/release/service 用例） | **17/17 PASS**                   |

> `npm run build` 的 prebuild 步骤在本机被宿主的 safe-delete 守卫拦下（`patch-arco-react19` 清理 `node_modules/.vite` 触发 `SAFE_DELETE_BULK_CONFIRM_REQUIRED`），不是代码问题；改为直接执行 `tsc -b` 与 `vite build`，编译与打包两步都是真实结果。

实机链路（`accept-ing-2303`，未使用本地 docker-desktop kube-context）：

1. `i01` 在远端集群创建 Service + Ingress（`traefik` class，host `accept-ing.accept-ing-2303.local`）
2. `i02` `POST /ingresses/sync` → `synced=1`，`namespaces=[accept-ing-2303]`
3. `i03` `GET /ingresses` → `total=1`，`ingressClass=traefik`，hosts 与集群一致
4. `i04` 集群侧 JSON patch 移除显式 class（provider 变更）
5. `i05` 再次 sync → `total=1`（不重复）、`ingressClass=""`（跟随变更）
6. `i06` 未绑定命名空间 sync → 403 `k8s.namespace.binding_required`
7. `k15` 清理后主机复核 `NO_RESIDUAL_NS` / `NO_RESIDUAL_INGRESS`

## 三个显式 gap 的关闭方式

### 1. 未绑定命名空间返回 500 → 现为 403

`syncNamespaces` / `List` 的归属校验由 namespace 服务返回裸字符串错误 `k8s.namespace.binding_required`，此前 handler 一律用 `common.CodeError` 回包，于是权限答案变成了"内部故障"。新增 `ingressErrorCode`：先走 `common.CodeForError`（认 typed sentinel），再对三个命名空间归属键做精确字符串分类，其余保持 `CodeError`——与 `service/handler.go` 的 `failServiceError` 同一契约，不改变任何上游错误类型。四个 handler（sync 批量 / sync 单行 / list / delete）统一使用。

探针结果（`gap-closeout-probe.json`）：

- 显式未绑定 namespace：sync → 403，list → 403（原 500）
- 无绑定集群：sync → 200 `synced=0 namespaces=[]`，list → 200 `total=0`（fail-closed 成立，未放宽）
- 提供方故障（`k8s.ingress.sync_failed`）仍归 `CodeError`，没有被误分类成 4xx

### 2. 非管理员角色授权矩阵已完成

在隔离运行时建两个角色并登录为普通用户：

| 角色持有                      | `GET /ingresses` | `POST /ingresses/sync` |
| ----------------------------- | ---------------- | ---------------------- |
| `business:k8s:ingress:list`   | 200              | 403                    |
| `business:k8s:ingress:update` | 403              | 200                    |

另有两条边界：持有 update 的用户去同步"未绑定命名空间"仍是 403（授权不等于归属），说明拒绝是选择性的而非一刀切。所有角色/用户/临时集群行在探针 finally 里删除，清理回执都在 JSON 里。

### 3. 前端视觉与浏览器证据已产出

`manifest.verificationPlan.visualEvidence` 声明 `/business/k8s/ingress` × `1440x900`/`390x844` × `empty`/`rows`，实际产出 6 张截图（`screenshots/`），`check-visual-evidence --strict` 报 **0 warning**。顺带补上该页此前完全缺失的冒烟覆盖——**这条用例立刻抓到一个真实缺陷**：按钮虽然渲染出来，但文案是原始 key `business.k8s.ingress.syncAll`，因为后端 seed 与前端运行时语言资源是两套，只加 seed 不足以让界面显示中文。两个语言资源文件补齐后按钮才真正可读。这正是"没有视觉证据就算不上完成"的实例。

## 仍开放的 gap（如实记录，未在本轮处理）

1. **`GAP-PERM-UPDATE-IMPLIES-LIST`**：只持有 `business:k8s:ingress:update` 的角色能同步但读不了列表（403）。属既有权限模型形状，不是本包引入；update 是否应隐含 read 由维护者定。
2. **`k8s.ingress.not_found`**：未知快照 id 的单行 sync 仍回内部码而非 404。本轮刻意不动——它不在声明的 gap 内，改动需要自己的验收。

## 未做（本包边界）

- 不提供"从产品侧创建/编辑/删除 Ingress"，集群写仍由 kubectl 或后续包承担。
- 不改 traefik/IngressClass 配置，不改共享平台代码。

## 复现

```bash
cd backend && go build -o ../.local/acceptance-20261121/gap-fix-backend.exe ./cmd/server
cd .local/acceptance-20261121 && PANTHEON_ACCEPTANCE_BINARY="$PWD/gap-fix-backend.exe" py -3 t19-start-runtime.py
/d/Python/Python312/python.exe gap-closeout-probe.py     # 9/9：403 分类 + 授权矩阵
/d/Python/Python312/python.exe ingress-sync-live.py      # 12/12：主机实机闭环

cd frontend
PANTHEON_API_BASE_URL=http://127.0.0.1:8081/api/v1 PANTHEON_API_PROXY_TARGET=http://127.0.0.1:8081 \
  PANTHEON_SMOKE_ADMIN_PASSWORD=... npx playwright test \
  tests/smoke/business/k8s/k8s-pages.spec.ts --config playwright.config.ts
```

逐用例证据：`accept-ing-2303/i0*.json`；路由契约：`gap-closeout-probe.json`；视觉：`screenshots/`。
