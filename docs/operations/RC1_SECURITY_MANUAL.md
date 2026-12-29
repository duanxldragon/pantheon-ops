# Pantheon Ops RC1 权限与安全手册

- 适用版本：Pantheon Ops（基线 `pantheon-base-v0.26.10`，`VERSION 0.26.10`）。
- 用途：把分散在 S5 报告、权限矩阵、契约与运行证据中的权限与安全说明集中成单一用户向入口；与 [TENANT_CONTRACT_V1.md](../contracts/TENANT_CONTRACT_V1.md)、`DEPLOYMENT_GUIDE.md` §4 保持同源。
- 本手册不替代维护者风险接受签署；RC1 准入签署状态见 `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-012-admission-decision.md`。

## 1. 身份、会话与认证

- 认证：`/api/v1/auth/login` 获取 access/refresh token；前端使用 HttpOnly/Cookie + `X-CSRF-Token` 双提交（不要用 localStorage 存 token）。
- 管理员会话：同一管理员只允许一个活跃会话；自动化/浏览器并行登录可能互踢，排障与验收脚本应按会话顺序执行。
- 生产必需变量（`DEPLOYMENT_GUIDE.md` §4）：`PANTHEON_ENV=production`、`PANTHEON_DSN`（独占 `pantheon_base`）、`PANTHEON_REDIS_ADDR/PASSWORD`、`PANTHEON_INITIAL_ADMIN_PASSWORD`（首次 seed，≥12 位）、`PANTHEON_ACCESS_TOKEN_SECRET`、`PANTHEON_REFRESH_TOKEN_SECRET`、`PANTHEON_OP_TOKEN_SECRET`、`PANTHEON_SETTING_SECRET`、`PANTHEON_MFA_SECRET`（各 ≥32 字节）、`PANTHEON_ALLOWED_ORIGINS`、`PANTHEON_ENABLE_DYNAMIC_MODULES=false`。
- MFA：生产基线要求系统设置 `login.mfa_enabled=true`；种子默认值 `false` 仅供开发，部署后须在「系统设置 → 平台」显式开启并纳入发布验证。
- 密码/令牌：不接受生产默认密码；`PANTHEON_INITIAL_ADMIN_PASSWORD` 仅用于首次 seed，首次登录后更换；Token 轮换/吊销由 session 管理处理。

## 2. 角色、权限与数据范围模型

- 权限来源：Base IAM（角色、菜单、权限键、`casbin_rule`）+ Ops 业务权限码；服务端路由经认证 → Casbin → DataScope/租户中间件。
- 业务权限矩阵：10 个业务域/子域共 188 个显式业务权限键（CMDB 44、Service 5、Deploy 29、K8s 65、Observability 20、FileDist 4、BizScope 12、CICD/ArgoCD 4、Module Governance 4、Ops Workbench 1），覆盖读/写/执行/审批/下载/管理六类动作；明细见 `docs/reviews/roadmap-2026-12/S5-SEC-002-PERMISSION-MATRIX.md` 与 `.harness/evidence/2026-12-27-ops-s5-sec-permission-matrix/permission-matrix.md`。
- DataScope：`all`/部门/含子部门/仅本人等模式在查询与写操作前生效；写操作在锁内重检范围，范围撤销后 fail-closed；跨租户/跨范围读写导出一律拒绝并返回稳定错误 key。
- 前端只负责隐藏/导航，不作为安全边界；受限角色（仅查看）隐藏写操作，直连 API 仍须 403/拒绝且无副作用（S5 SEC-003/009 定向测试 + 模块 smoke 覆盖）。
- 权限合同检查：`check:harness-permission-contract` 0 finding / 22 warning（list 权限仅读/导航、系统域项 Base-first），保持 advisory 记录。

## 3. 凭据与秘密管理

- 业务加密密钥通过环境变量注入：`PANTHEON_DEPLOY_CREDENTIAL_KEY`、`PANTHEON_BUSINESS_SECRET_KEY`、`PANTHEON_K8S_KUBECONFIG_KEY`、`PANTHEON_ARGOCD_ENCRYPTION_KEY` 等（见 S6 REL-004/011 静态 key 清单）；`pantheon-ops/.env.local` 只存本地开发/验收值且被 `.gitignore` 永久忽略。
- Deploy 凭据：密文落库，API 只返回引用/版本/元数据；轮换/删除后绑定即时失效；任务秘密参数以 `{{secret.*}}` 占位，日志与响应脱敏，损坏密文 fail-closed。
- K8s kubeconfig / ArgoCD token：加密存储，API 响应不回显证书/私钥字段；连接测试与同步日志不得泄露凭据。
- CMDB Agent 令牌：`pantheon_ca_` 前缀 + 32 字节随机值，仅存 SHA-256 哈希；创建/轮换只显示一次明文；禁用/轮换/删除后 Bearer 立即失效（401）。
- FileDist / 本地文件：上传下载走权限与路径规范化校验；对象存储/S3 在当前 RC1 范围未接入验证，保持受控 gap。
- 禁止事项：不得在证据、日志、截图、PR、Issue、对话中写入明文密码/Token/私钥/完整 DSN。

## 4. 远程执行、文件与录屏访问控制

- 远程命令/脚本/批量/巡检：高危动作有独立权限（如 `business:cmdb:host:command-exec`、`inspect`、`script:*`、`schedule:*`），批量主机上限 20；参数模板做 POSIX 单引号转义；原始输出不落历史摘要。
- SSH 主机密钥：受控信任/指纹钉扎；未钉扎或变更需显式信任，不得静默接受；超时/取消释放会话与租约。
- WebShell：Origin 白名单 + 一次性桥接令牌；断连/撤销/退役及时回收；主机密钥信息不泄露。
- FileDist 与录屏：文件分发租约、目标范围、双权限下载、下载头安全；录屏默认关闭，开启后租户级保留 1–365 天并 AES-256-GCM 加密落库，回放经主机授权（未配置解析器 fail-closed 403）。
- WinRM：能力代码存在但真机未验证，RC1 范围明确排除（CMDB-015 搁置）；不得对外宣称支持。

## 5. 审计与可追溯

- 写路由注册 metadata-only 操作审计（标题/方法/URL/操作者/归属/结果状态/耗时），不落请求体/响应体敏感数据；`check-audit-coverage --root .. --strict` 结果：0 finding / 74 advisory warning / 520 write routes。
- 关键业务审计：部署任务/模板/包/凭据、CMDB 主机/采集/脚本/定时任务/Agent、模块治理状态变更、K8s 集群/资源写操作、ArgoCD、监控数据源/告警处置等均有稳定审计元数据。
- 审计查询：`GET /api/v1/system/logs/operation`（按时间、操作人、URL、动作过滤）；登录日志见 `/system/logs/login`。
- 已知 advisory：部分路由依赖全局操作日志默认语义标题（74 条 warning），真实 OperationLog 端到端与扫描器识别改进为后续项；Base 项 Base-first。

## 6. 租户隔离与数据保护

- `platform.tenant_mode`：`compat`（默认，platform 全局 `tenant_id=0`）与 `multi`（强制 tenant_id 谓词与成员/角色校验，降级回 `compat` 在存在租户数据时被拒绝）。
- 所有业务表按租户隔离；跨租户异步任务（租约/worker）原子重绑租户并在写回时重检，跨租户事件（如 ArgoCD Webhook 歧义）fail-closed。
- 数据导出/导入（CMDB/Deploy 包/模板）受 DataScope 与租户约束；凭据作用域绑定并即时失效。
- 备份恢复：见 `docs/runbooks/PRODUCTION_BACKUP_RESTORE_DRILL_G2.md`；生产规模恢复/密钥恢复/升级演练为 RC1 显式 gap（需预发环境补验）。

## 7. 安全门禁与已知风险状态

| 检查                                                    | 状态（2026-12-28）                                                                                                               |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `check:security-patterns`                               | **PASS**（74 accepted；27 条参数化/静态 SQL + 1 条模板占位符经 triage 重录 baseline，本地生成二进制已删除；reviewBy 2027-03-28） |
| `check:harness-permission-contract --strict`            | PASS 0 finding / 22 warning（advisory 接受）                                                                                     |
| `check-audit-coverage --strict`                         | PASS 0 finding / 74 warning / 520 routes                                                                                         |
| `check:boundaries --strict`                             | PASS 0 finding；业务模块边界检查 PASS（observability/k8s 已去直连 peer 模块，见 ARCH-F-01/02 修复）                              |
| `check:business-boundaries` / `check:module-governance` | PASS                                                                                                                             |
| 全角色逐页/逐端点浏览器 403 矩阵                        | 部分（S7 受限角色 overview + 各模块 smoke 403 反例）；完整矩阵为后续项                                                           |
| 统一 trace/request ID 异步传播、双实例并发/租约         | 未实跑（单实例语义）；后续双实例环境补验                                                                                         |
| 独立安全评审与正式风险签署                              | RC1-010 保持未执行；S5 R-08 正式签署待维护者；RC1-R02/R08/R10 见 `rc1-009-known-risks.md`                                        |

## 8. 生产上线前安全检查清单

- [ ] `PANTHEON_ENV=production`，必填变量齐全且密钥长度达标（§1）。
- [ ] MFA（`login.mfa_enabled=true`）开启；默认管理员密码已更换；允许来源 origin 最小化。
- [ ] Redis/MySQL 独立高可用实例；数据库独占 `pantheon_base`，迁移 `dirty=false`。
- [ ] 业务加密密钥（deploy/secret/kubeconfig/argocd）从密钥系统注入并完成备份/恢复演练。
- [ ] 角色按最小权限分配；核查 188 权限键与受限角色写操作 403 无副作用。
- [ ] 入口/出口仅开放必要端口；外部监控/日志/链路/ArgoCD 使用受控网络并配置 allowlist。
- [ ] 审计查询可用、日志保留策略明确；确认无明文凭据落盘/入日志。
- [ ] 完成 RC1 准入签署（独立评审 + 维护者签署 + 冻结 tag 候选重建）。
