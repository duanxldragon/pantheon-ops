# Pantheon Ops 空环境安装与失败恢复清单

- 适用基线：`pantheon-base-v0.26.10`（Foundation Release 锁定快照）+ `pantheon-ops` 当前 `main`。
- 目标：在空环境完成安装/初始化，并在任一步失败时给出可核对的恢复动作；配套权威入口：[DEPLOYMENT_GUIDE.md](../DEPLOYMENT_GUIDE.md)、[VERSION_MANAGEMENT_GUIDE.md](../VERSION_MANAGEMENT_GUIDE.md)、[PRODUCTION_BACKUP_RESTORE_DRILL_G2.md](./PRODUCTION_BACKUP_RESTORE_DRILL_G2.md)、[RC1_TROUBLESHOOTING_RUNBOOK.md](../operations/RC1_TROUBLESHOOTING_RUNBOOK.md)。
- 凭据红线：命令示例中的 `CHANGE_ME*`/`<...>` 必须由密钥系统或本地被忽略 `.env.local` 注入；禁止把真实值写入 shell 历史、日志、证据或提交。

## 1. 安装前检查（Pre-flight）

- [ ] 主机/容器满足：MySQL 8.0+、Redis 7.0+（生产强制）、Node 24 仅用于构建前端、Go 1.26.12（与 `backend/go.mod` 一致）、可用磁盘与时钟同步。
- [ ] 数据库：创建空数据库 `pantheon_base`（utf8mb4）与应用账号（DDL/DML 权限）；不要复用其他环境库名。
- [ ] 环境变量齐全（`DEPLOYMENT_GUIDE.md` §4）：

```text
PANTHEON_ENV=production
PANTHEON_DSN=pantheon_user:CHANGE_ME_PASSWORD@tcp(mysql-host:3306)/pantheon_base?charset=utf8mb4&parseTime=True&loc=Local
PANTHEON_REDIS_ADDR=redis-host:6379
PANTHEON_REDIS_PASSWORD=CHANGE_ME_REDIS_PASSWORD
PANTHEON_INITIAL_ADMIN_PASSWORD=CHANGE_ME_ADMIN_PASSWORD_12PLUS
PANTHEON_ACCESS_TOKEN_SECRET=<32+ bytes>
PANTHEON_REFRESH_TOKEN_SECRET=<32+ bytes>
PANTHEON_OP_TOKEN_SECRET=<32+ bytes>
PANTHEON_SETTING_SECRET=<32+ bytes>
PANTHEON_MFA_SECRET=<32+ bytes>
PANTHEON_ALLOWED_ORIGINS=https://<your-frontend-origin>
PANTHEON_ENABLE_DYNAMIC_MODULES=false
```

- [ ] 业务模块额外密钥（按启用模块配置，缺省时相关功能应拒绝而非降级明文）：`PANTHEON_DEPLOY_CREDENTIAL_KEY`、`PANTHEON_BUSINESS_SECRET_KEY`、`PANTHEON_K8S_KUBECONFIG_KEY`、`PANTHEON_ARGOCD_ENCRYPTION_KEY`。
- [ ] 镜像/产物：使用与 `VERSION` 一致的 `pantheon-base` 后端镜像 tag（当前 `v0.26.10`）；K8s 清单 `k8s/secret.yaml.example` 的 7 个 active 必需键、`configmap.yaml` 的 `PANTHEON_ENABLE_DYNAMIC_MODULES=false` 与 `pantheon_base` 库名已在 Base v0.26.9/v0.26.10 同步。
- [ ] 先用非生产/隔离库演练安装并记录证据；禁止把演练凭据用于生产。

## 2. 空环境安装步骤（逐项可核对）

1. **启动依赖**：拉起 MySQL（空库 `pantheon_base`）与 Redis；确认网络/账号可达。
2. **构建/获取产物**：来自已通过 Release Gate 的 tag 构建镜像，或本地 `go build -o server ./cmd/server`（`backend/`）并构建前端静态资源（`frontend/` `npm ci && npm run build`）。
3. **启动后端**：注入 §1 环境变量后启动 `server`（容器或二进制）；进程应执行版本化迁移、system/i18n seed 与 Ops 业务模块 bootstrap。
4. **健康检查**：`GET /healthz`、`GET /readyz` 返回 200；确认日志无 panic、迁移无 `dirty`。
5. **首次登录**：使用 `admin` + `PANTHEON_INITIAL_ADMIN_PASSWORD` 登录 `/api/v1/auth/login`；确认返回令牌且会话已建立。
6. **安全基线**：在系统设置开启 `login.mfa_enabled=true`；更换管理员密码；配置 `PANTHEON_ALLOWED_ORIGINS` 仅包含实际前端 origin。
7. **迁移状态核对**：`SELECT version,dirty FROM schema_migrations;` 单行且 `dirty=false`，版本与发布迁移链一致（当前 58 个业务/平台迁移按候选构建事实核对）。
8. **前端/网关**：前端静态资源由网关/Ingress 提供并代理 `/api`；确认登录页、工作台与模块菜单加载无 console error。
9. **业务 smoke（可选但推荐）**：使用隔离测试数据运行登录/工作台/模块健康检查；不写入生产业务数据。
10. **记录**：保存脱敏后的启动日志摘要、健康响应、登录成功标志（不记录 token/密码）、迁移版本与耗时。

## 3. 失败模式与恢复清单

| 阶段/症状                                                | 常见原因                                                                          | 定位方式（脱敏）                            | 恢复动作                                                                                                              | 验证                                |
| -------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| 启动即退出：缺少环境变量                                 | §4 必需键缺失（如令牌 secret、`PANTHEON_REDIS_*`、`PANTHEON_DSN`）                | 启动日志错误 key/变量名                     | 补齐环境变量后重启；不得用默认值/弱密钥绕过                                                                           | `/healthz` 200                      |
| 启动即退出：Redis fail-fast                              | 生产模式缺 `PANTHEON_REDIS_ADDR` 或连接失败（认证链/会话依赖 Redis）              | 日志 Redis 地址/连接错误                    | 修复 Redis 地址/密码/网络；确认 `PANTHEON_REDIS_ADDR` 有效后重启                                                      | 启动成功，登录可用                  |
| 数据库连接/权限失败                                      | DSN 错误、库不存在、账号缺 DDL/DML 权限、库名非 `pantheon_base`                   | 启动日志 MySQL 错误码（表/库名）            | 创建空库与授权账号；修正 DSN；不手工改 `schema_migrations`                                                            | `SELECT 1` 成功，迁移启动           |
| 迁移失败 / dirty=true                                    | 迁移中断、前置检查失败、重复启动                                                  | `schema_migrations` version/dirty、迁移日志 | **不要手工清 dirty 掩盖**；按 preflight/dirty 守卫与升级恢复手册处理：修复数据/权限后重跑迁移；必要时从备份恢复后重试 | 迁移单行 `dirty=false`，版本匹配    |
| Seed/首次管理员失败                                      | `PANTHEON_INITIAL_ADMIN_PASSWORD` <12 位或已存在冲突数据                          | 启动日志 seed 错误                          | 提供合规密码/清理冲突测试数据后重启；生产库不可随意清空                                                               | 登录成功                            |
| 端口占用 / 健康检查失败                                  | 端口冲突、启动未完成                                                              | 端口监听与日志                              | 更换端口或等待启动完成；确认依赖可达                                                                                  | `/healthz` `/readyz` 200            |
| 登录成功但页面空白/样式异常                              | 前端 dist 未构建/网关未代理 `/api`/CORS origin 不匹配                             | 浏览器 console/network、网关日志            | 重新构建前端；修正代理与 `PANTHEON_ALLOWED_ORIGINS`；清缓存硬刷新                                                     | 登录页/工作台渲染，无 console error |
| K8s 部署镜像拉取/启动失败                                | 清单镜像 tag 旧（历史 `v0.12.0` 已修）或缺 Secret 键（历史缺 7 个 active 键已修） | Pod events / `k8s/secret.yaml.example` diff | 使用 `VERSION` 对应 tag；按 `DEPLOYMENT_GUIDE.md` §4 补齐 secret keys；同步下一次 foundation release 后复核           | Pod Ready，`/healthz` 200           |
| 模块启动 panic（如 `audit.policy.invalid_registration`） | 历史缺陷：停用 observability 后重启仍 bootstrap                                   | 启动日志 panic key                          | 2026-12-27 起已按持久化 module desired state 跳过 bootstrap；确认使用修复后候选并核查模块状态                         | 重启稳定；模块诊断正常              |
| MFA/登录策略阻断                                         | 生产开启 MFA 但未绑定 TOTP；`login.mfa_enabled` 配置错误                          | 登录响应错误 key、系统设置                  | 由管理员通过受控流程完成 TOTP 绑定/救援；修正系统设置；不得关闭 MFA 绕过生产基线                                      | 登录 + MFA 全流程通过               |
| 外部集成不可用（Prometheus/K8s/ArgoCD/S3 等）            | 网络/白名单/凭据错误、功能未接入                                                  | 模块诊断与集成测试响应的稳定错误 key        | 按 RC1 排障手册逐层修复；不可用时登记受控 gap（`EXTERNAL_PROVIDER_UNAVAILABLE`），不得伪造通过                        | 集成测试 200/健康                   |

## 4. 回滚与恢复原则

1. 应用升级前必须备份数据库（并验证可恢复），记录当前版本与迁移版本；回滚优先使用与旧迁移版本兼容的二进制或备份恢复，不依赖“手工反向 SQL”。
2. 不可逆/数据影响迁移及回滚限制见 S6 REL-006/008 清单与 `MIGRATION_000031_PRODUCTION_DROP.md`；执行前按 runbook preflight，失败时停止推进并保留证据。
3. 生产规模备份恢复/binlog 重放/真实密钥恢复未在本地验证，需在预发/生产规模环境按 G2 runbook 演练（RC1-R08 显式 gap）。
4. 每次安装/恢复演练把脱敏日志、命令与结果写入 `.harness/evidence/<task-id>/` 并更新任务 summary。

## 5. 本地隔离空库演练记录（2026-12-28）

- 任务：`2026-12-28-ops-rc1-docs-and-empty-env-install`；证据目录 `.harness/evidence/2026-12-28-ops-rc1-docs-and-empty-env-install/`。
- 演练内容：在隔离临时空库 `pantheon_rc1_empty_*` 上以 `PANTHEON_ENV=production` 启动当前候选后端，验证缺失 Redis/配置失败路径与正确配置下的迁移/seed/健康检查/管理员登录；结束后销毁临时库。
- 结果摘要：见该证据目录 `empty-env-install.log` 与 `summary.md`（记录实际退出码与脱敏输出，不写凭据明文）。
