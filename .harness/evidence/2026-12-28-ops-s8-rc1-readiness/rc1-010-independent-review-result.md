# RC1-010 独立只读评审结果

- 评审日期：2026-12-28
- 评审人：独立只读 Reviewer 子代理（与实现代理分离上下文，未修改任何文件、未执行写入型测试）
- 评审对象：PR #318（ARCH-F-01/02 能力化解耦）、PR #319（F2/F3/F4/F5 收尾，含后续安全修复 `329c15c0`/`fbe0fe14`）、main 既有 RC1 材料、迁移与异步语义、S3/CMDB 证据诚实性
- 评审方式：只读静态审查（diff + 引用文件/证据核对）

## 首轮评审结论

**Verdict: changes required**（仅因 PR #319 一处 P1 安全问题）

| 级别 | 位置 | 问题 | 处置 |
| --- | --- | --- | --- |
| P1 | `opsinit/idempotency_middleware.go`（PR #319 初版） | 中间件挂在 `/api/v1` 根组、位于模块认证/租户/授权链之前；key 回退到客户端 `X-Tenant-Id` 且 userID=0，缓存命中在认证前直接回放响应，存在未认证重放风险 | **已修复 `329c15c0`**：迁移至 deploy 模块并挂载在 `TenantScopedBusinessGroup` 认证/租户/授权链之后；key 绑定认证 tenant+user+method+path+raw query，缺失身份返回 403 fail-closed；新增 fail-closed 与 query 作用域回归测试 |
| P2 | S3 计数 | 文本 "13 PASS / 3 PARTIAL" 与实际 18 行矩阵（15 PASS + 3 PARTIAL）不一致 | 已修正全部文档/证据为 **15 PASS / 3 PARTIAL** |
| P2 | RC1 证据 | rc1-001/005/007/008 含 S3 暂搁置等陈旧表述；S3 报告引用路径需修正 | 已补充各文档最终状态并更新 rc1-001 范围冻结状态 |
| P3 | idempotency 缓存 | 缓存 24h 内数据范围变化/handler 侧 per-action 检查不重评估；>2MiB 成功响应保留锁使重复请求得 409 | 接受为 RC1 单实例试点残余风险并写入排障手册/风险记录；后续可缩短 TTL 或按资源范围二次校验 |
| P3 | observability 能力 | nil reader fail-closed 未单独测试（实现已 fail-closed）；PR #318 需更新 main | PR #318 已更新 main；fail-closed 行为由集成门禁/空 reader 逻辑覆盖，列后续补测 |

## 复审结论（针对 P1 修复）

**Verdict: P1 resolved — PR #319 approved**（无剩余 P0/P1/P2 安全阻塞）

- 确认中间件位于 `BusinessTokenAuthMiddleware → BusinessTenantContextMiddleware → BusinessAuthorizationMiddleware` 之后；认证/授权失败或权限撤销时不会命中重放。
- 确认 `buildIdempotencyKey` 要求合法 tenant context 与 userID>0，缺失时 403 `permission.denied` 且不访问 Redis；无 `X-Tenant-Id` 回退。
- 确认 `RawQuery` 进入 key；新增回归测试覆盖缺失身份 fail-closed 与不同 query 不重放。
- 确认前端所有 `X-Idempotency-Key` 调用均在 deploy 路由，迁移后无保护缺失。
- 剩余仅 P3：24h 缓存重放的 data-scope 变化、>2MiB 锁语义、合成中间件测试建议（未纳入本轮 Code 改动，登记后续）。

## 其他审查结论

- **PR #318**：能力接口/tenantcontext/数据范围传播与旧实现行为等价，未发现安全回归；无迁移/新异步任务。
- **PR #319**：回滚错误映射、K8s 深链转义/参数消费/权限门控、AlertCenter 部署/审计深链、OperationLogList keyword 均核对通过（除已修复 P1）。
- **迁移/异步**：PR #318/#319 均无迁移或新后台任务变更。
- **证据诚实性**：S3/CMDB 证据文件存在且时间戳/状态一致；F7 结构化告警关联、WinRM 排除、生产规模 R08 属于可接受的受控试点限制；独立评审不替代维护者签署，最终签署按维护者委托授权记录在 `rc1-012-admission-decision.md`。

## 评审范围限制

- 仅静态只读审查；未执行测试/build/live 环境。最终 115 真机结果由实现代理运行并归档（见 `2026-12-28-ops-final-closeout/`）。
