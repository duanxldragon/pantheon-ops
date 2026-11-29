# T12 Webhook authentication hardening

Status: completed（代码级，2026-11-28 收口）. Recorded 2026-11-27 against the worktree and source hashes in commands.json; this is not route/provider acceptance.

## Verified changes

- GitHub HMAC-SHA256 and GitLab token checks remain fail-closed. Gitea now requires its native X-Gitea-Signature HMAC-SHA256 header and PANTHEON_CICD_WEBHOOK_SIGN_GITEA configuration.
- ArgoCD notifications require Authorization: Bearer authentication using PANTHEON_CICD_WEBHOOK_SIGN_ARGOCD. This is token authentication, not payload signing or per-server credential binding. No real credential was created or changed.
- Both handlers cap request bodies at 1 MiB, including unknown Content-Length; oversize returns 413, read failures return 400, bodies are closed.
- An application name matching multiple servers within the same tenant is rejected before status updates, in addition to cross-tenant ambiguity rejection.
- No webhook routes were mounted; inherited middleware was not modified.
- Tenant ownership on the service/API path: handlers bind `tenant.FromGin`, `ArgoCDService` reads/writes through `tenant.WithTenantScope`, `tenant_id` is persisted on server/repository/application/history/event rows, and the server-name unique key becomes `(tenant_id, name)` via migration `000043`. Webhook deliveries still carry no verified tenant identity; a match spanning tenants fails closed instead of syncing.

## Evidence

- Authentication, missing/wrong/rotated secret, signed-body tampering, malformed JSON, size boundary and read-failure tests passed.
- Required local MySQL, CGO_ENABLED=1, MinGW64: complete argocd and opsinit race suites passed (28.640s / 1.418s package times), zero skipped tests, no DATA RACE output.
- Independent bounded CODE review by 查无漏 approved this patch, explicitly not route exposure or T12 completion; see review.md.
- Testmysql creates and drops per-test databases using the ops_t12_20261127 prefix; cleanup is checked separately before closeout.

## Open acceptance requirements

All three original task acceptance criteria remain unchecked. Public external-auth registration must be solved in Base and consumed through a formal release; no local CSRF override is permitted. Persistent replay rejection, server/tenant-bound authentication, old-token/server invalidation, generation/remoteUID ordering, repository remote/local consistency, real ArgoCD and least-role acceptance remain open. A valid global token plus an unambiguous application name does not establish server ownership.

The archived 2026-11-25 Base coordination packet concerns the already-published 0.19.0 baseline, not proof that a CSRF extension has been implemented or scheduled. Its old pending S2 text must not be used as the current T12 blocker decision.

## 2026-11-28 补充：防重放、乱序收敛与入口状态

本节在合并 `origin/main` 后追加，不改变上面 2026-11-27 的记录；上面「三项验收全未勾选」描述的是当时的状态。

### 入口核实（验收第 3 项）

排除测试文件后，`NewWebhookHandler` / `HandleGitWebhook` / `HandleArgoCDWebhook` 在全仓只有定义本身：没有任何 server 启动、模块注册或路由表构造该处理器，两个接收端点在生产中未挂载。

原因有两层，都是实测所得而不是推断：

- 一次投递不携带可认证的租户身份，multi 模式下 `allowLegacyReceipt` 直接拒绝；
- 同仓库 `biz_cicd_webhook_event` 在新装路径上从未被创建（迁移只在表已存在时补 `tenant_id`，模型也没进 AutoMigrate），即使挂载也写不进去。

按验收第 3 项「未启用记录入口状态和原因」，此即记录。启用前需要 Base 先提供共享认证/CSRF 扩展，并在本仓建立 per-server 租户绑定。

### 防重放（验收第 1 项）

新增 `biz_cicd_webhook_receipt`，唯一键 `(source, delivery_id)`：

- 唯一键在数据库里，因此跨进程重启与多副本并发都成立，内存集合做不到；
- GitHub/Gitea/GitLab 取各自投递标识头；ArgoCD 通知没有投递标识，退化为 body 的 SHA-256，同字节重复投递同样被拒；
- 重复投递返回 200 `{"status":"duplicate"}`，避免至少一次投递语义下发送方无限重试；
- 无法写入回执时拒绝该投递，而不是「记不下来先处理」。

真实 MySQL 下 8 并发同投递只允许 1 份通过。

### 乱序收敛（验收第 2 项）

`biz_argocd_application` 增加 `remote_uid` 与 `remote_generation`，状态写入改为带条件更新：

- 载荷带 `metadata.generation` 时，只有已存 `remote_generation` 为 0 或不大于来件才落库，迟到事件无法把新观测改回旧值；
- 同代事件仍落库（只有严格更旧才算过期）；
- 不同 `metadata.uid` 视为上游对象已被替换，拒绝覆盖——身份修复归 reconciler；
- 载荷完全没有 generation 时保持原有的不加守卫写法，provider 省略该字段不会被冻住。

四点各有独立用例，均对真实 MySQL 运行。

### 迁移

`000044_cicd_webhook_receipt`：建两张接收端表（`CREATE TABLE IF NOT EXISTS`，重跑无副作用）；给 `biz_argocd_application` 补两列，用 `information_schema` 守卫——表不存在跳过、列已存在跳过，空库执行与升级执行都安全；down 只删回执表，投递审计行保留。

### 仍未闭合

- 真实 ArgoCD provider 与两域最小角色（E02）：接收端未启用，未执行；
- ArgoCD 通知认证仍是配置的 bearer token，不是载荷 HMAC，per-server 凭据绑定未做；
- generation 守卫只在载荷带 `metadata.generation`/`metadata.uid` 时生效，字段形状仍需真实 provider 载荷确认；
- 仓库双写未做。

## 2026-11-28 收口更正

- 第 1/2 条已由持久防重放（`biz_cicd_webhook_receipt` 唯一键）与 `remote_uid`/`remote_generation` 收敛覆盖，迁移 `000044` 建表补列。
- 第 3 条按验收“未启用记录入口状态与原因”条款收口：两个接收端点确认未挂载，原因与残余写入 manifest closeout。
- 本文件“Open acceptance requirements”保留为原记录；未完成项已转为 manifest residuals。
