# ArgoCD 归属、Webhook 与状态收敛

- Status: completed（代码级；真实 provider/E02 按“未启用记录入口状态与原因”条款收口）
- Updated: 2026-11-28
- Owner: ArgoCD 集成负责人
- Priority: P1
- Activation: argocd-enabled
- Dependencies: T03, T14

## Verified progress

Gitea HMAC、ArgoCD Bearer fail-closed、1 MiB 请求体上限、同租户跨服务器同名应用拒绝已实现。argocd/opsinit 完整 race 使用本地 MySQL 隔离库通过，零 skip；独立审查认可本次有限补丁，不认可开放回调或关闭 T12。

2026-11-27 追加：`ArgoCDService`/handler 按请求绑定 `tenant.FromGin`，全部读写经 `tenant.WithTenantScope`；server/repository/application/history/event 增加 `tenant_id`，server 名称唯一键改为 `(tenant_id, name)`（迁移 `000043`）。重新运行 argocd 包（本地 MySQL，9.500s）通过。

## Next Atomic Action

完成 server/tenant 绑定、持久防重放和 generation/remoteUID 收敛，再处理 Base 外部认证注册扩展及正式发行消费；不绕过共享 CSRF 中间件。随后使用 115.190.251.143 的 ArgoCD provider 做真实验证。

## Evidence

- .harness/evidence/2026-11-20-ops-argocd-ownership-and-webhook/commands.json
- .harness/evidence/2026-11-20-ops-argocd-ownership-and-webhook/summary.md
- .harness/evidence/2026-11-20-ops-argocd-ownership-and-webhook/review.md

## Known Gaps

回调未挂载；ArgoCD Bearer 不等价于载荷签名或 server 绑定。防重放、旧凭据/旧 server 失效、乱序收敛、仓库双写、真实 provider/最小角色验收仍开放。历史 Base 协调 S2 不代表当前 CSRF 工作已有批准或已实现。

- 2026-11-28 合并 main 后收口：核实两个接收端点在生产未挂载并记录原因（无租户provenance + 事件表从未创建）；补持久防重放（`biz_cicd_webhook_receipt` 唯一键）与 `remote_uid`/`remote_generation` 乱序收敛；迁移 `000044` 建两张接收表并补两列；真实 MySQL 12 个子用例、整包、迁移升级与整链均通过。真实 provider 与 E02 两域最小角色按验收「未启用记录入口状态与原因」条款记录，未执行。自测，非独立复核。
