---
title: Ops 模块化治理 P0-8 配置能力与设置入口边界
doc_type: Assessment
layer: business/*
status: Active
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
  - backend/pkg/contracts/business_runtime_settings.go
---

# P0-8 配置能力与设置入口边界

任务书：§3 P0-8。只读审查，基线 `HEAD 0e10578806b85f44d4d976fb4868be2af2b5b68f`。

## 1. 现有能力核查

### 1.1 Base 业务运行时设置契约（`backend/pkg/contracts/business_runtime_settings.go`）

| 能力                                                 | 现状                                                                                                                                                                                                                                                                                                                          | 证据                                                                                                |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `RegisterBusinessSettings(module, seeds)`            | 编译期注册模块默认值；module 必须 `business.<namespace>`，namespace 禁止 `site/platform/system/login/audit/upload/mail/sms/i18n/ui/org/iam/auth/setting/dict/notification/security`；key 必须 `<namespace>.<suffix>`；valueType 限 `string/number/boolean/json`；每模块只能注册一次；启动前 `SealBusinessSettingSeeds()` 封存 | `business_runtime_settings.go:55-106`                                                               |
| `RegisteredBusinessRuntimeSettingsReader(module, c)` | 请求内绑定只读 reader（`BusinessRuntimeSettingsReader.GetByKey`）；provider 由 `system/config` 在默认事务提交后安装；未注册/未封存返回 `ErrBusinessSettings`                                                                                                                                                                  | `business_runtime_settings.go:123-139`、`backend/modules/system/business_runtime_settings.go:10-19` |
| 存储                                                 | `system_setting` 表（`SystemSetting`：`tenant_id`/`setting_key`/`setting_value`/`value_type`/`group_key`/`module`/`is_public`/`is_encrypted`/`remark`；唯一键 `(tenant_id, setting_key)`）                                                                                                                                    | `backend/modules/system/config/setting/setting_model.go:9-22`                                       |
| Bootstrap/Migrate                                    | `BootstrapBusinessSettings` 事务插入默认值（`OnConflict DoNothing`）并校验行（`is_public=0`、`is_encrypted=0`、module/group/valueType 一致）；`MigrateBusinessSettings` 仅用于 auto-migrate 启动模式                                                                                                                          | `setting/business_runtime_settings.go:17-70`                                                        |
| Reader 语义                                          | 按租户快照读取（`tenant_id asc` 取最后一行，即租户覆盖优先于全局 0）；严格校验租户模式与 `ResolvedBy`，拒绝 request body/裸 header 伪造；只读、非公开、非加密                                                                                                                                                                 | `setting/business_runtime_settings.go:82-161`                                                       |
| 写能力                                               | **契约层无写入 API**；写操作仍走 Base `system_setting` 的 `/system/setting/group/:groupKey` PUT（`system:setting:update` 权限）                                                                                                                                                                                               | `backend/modules/system/system_modules.go:436-462`、`system/seed.go:358-377`                        |
| Ops 使用情况                                         | **当前无任何 Ops 模块注册 `BusinessRuntimeSettings`**（grep `RegisterBusinessSettings`/`RegisteredBusinessRuntimeSettingsReader` 在 `backend/modules/business` 无命中）                                                                                                                                                       | grep 结果                                                                                           |

### 1.2 Base System Settings（`system/config/setting`）

| 能力 | 现状                                                                                                                                                                                                                      | 证据                                                          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| 路由 | `/system/setting/public`、`/system/setting/overview`、`/system/setting/list`、`/system/setting/group/:groupKey`（GET/PUT）、`/system/setting/audit/list`、`/system/setting/audit/export`、`/system/setting/cache/refresh` | `backend/modules/system/system_modules.go:436-462`            |
| 权限 | `system:setting:list`/`update`/`refresh`/`export`；菜单 `/system/setting`                                                                                                                                                 | `backend/modules/system/seed.go:358-377`                      |
| 能力 | 分组读写、审计变更记录（`setting_audit.go`）、加密设置（`setting_crypto.go`）、公开设置、租户覆盖（`tenant_id` 复合唯一键）、Redis 刷新通知（`settings:refresh`）                                                         | `setting_service.go`、`setting_audit.go`、`setting_crypto.go` |
| 定位 | Base 系统级配置中心；**不得**在 Ops 复制为第二套系统设置                                                                                                                                                                  | 任务书 §1.7                                                   |

### 1.3 Ops 现有配置项与环境变量

| 配置                                                                                                                                                                                                                                                                | 归属                                                                                                                              | 证据                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `cmdb.ssh.collect_timeout`、`cmdb.ssh.default_port`                                                                                                                                                                                                                 | CMDB 通过 `HostService.SetConfigReader(ConfigReader)` 注入读取；`ConfigReader` 为最小 `GetByKey(key)` 接口；nil 时回退默认 10s/22 | `cmdb/host/host_config.go:15-101`、`cmdb/host/host_service.go:65-97` |
| `PANTHEON_DEPLOY_CREDENTIAL_KEY`                                                                                                                                                                                                                                    | Credential 加密密钥（环境变量）                                                                                                   | `credential/crypto.go:16-17`                                         |
| `PANTHEON_BUSINESS_SECRET_KEY`                                                                                                                                                                                                                                      | `secrets` AES-256-GCM 密钥（环境变量）                                                                                            | `secrets/secrets.go:22`                                              |
| `PANTHEON_ARGOCD_ENCRYPTION_KEY` / `PANTHEON_ENCRYPTION_KEY`                                                                                                                                                                                                        | ArgoCD 加密密钥（环境变量）                                                                                                       | `cicd/argocd/argocd_encryption.go:17,115-118`                        |
| `PANTHEON_K8S_KUBECONFIG_KEY`                                                                                                                                                                                                                                       | K8s kubeconfig 加密密钥（环境变量）                                                                                               | `business-overlay.json` 环境变量清单 / K8s 模块                      |
| `PANTHEON_FILEDIST_UPLOAD_DIR`、`PANTHEON_DEPLOY_ASSET_DIR`、`PANTHEON_ALLOWED_ORIGINS`、`PANTHEON_K8S_RELEASE_POLL_INTERVAL`、`PANTHEON_K8S_RELEASE_TIMEOUT`、`PANTHEON_OBSERVABILITY_ALLOWED_PORTS`、`PANTHEON_ARGOCD_ALLOWED_PORTS`、`PANTHEON_S3_ALLOWED_PORTS` | 部署/运行环境配置                                                                                                                 | `backend/modules/business/**` grep `PANTHEON_*`                      |
| `PANTHEON_CICD_WEBHOOK_SIGN_{GITHUB,GITLAB,GITEA,ARGOCD}`                                                                                                                                                                                                           | Webhook 签名密钥（环境变量）                                                                                                      | `cicd/argocd/argocd_webhook.go:37-40`                                |
| `credential.Ref`（加密凭据表）                                                                                                                                                                                                                                      | 凭据/密钥存储                                                                                                                     | `credential/model.go`、`credential/service.go`                       |
| ArgoCD server `AuthToken`/CA                                                                                                                                                                                                                                        | 业务模块配置 + 加密存储（`argocd_encryption.go`）                                                                                 | `cicd/argocd/argocd_deepening.go:243`                                |
| 模块启停期望状态 / 集成开关                                                                                                                                                                                                                                         | **不存在**                                                                                                                        | grep 无 `moduleEnabled`/`featureFlag` 业务实现                       |

### 1.4 作用域与安全机制

- `system_setting` 支持 `tenant_id=0`（全局）与 `tenant_id>0`（租户覆盖）；业务运行时设置 reader 严格按租户快照读取，拒绝伪造上下文。
- 加密：Base `setting_crypto.go` 对 `is_encrypted=1` 的设置加密；`business_runtime_settings` 明确只支持 `is_public=0`、`is_encrypted=0` 的非敏感配置。
- 审计：`setting_audit.go` 记录设置变更；`system:setting:*` 权限控制。
- 版本机制：`system_setting` 无独立版本号列（仅 `updated_at`）；`business_runtime_settings` 无版本/变更记录契约。
- 租户覆盖写入：Base System Settings 有租户覆盖行；`business_runtime_settings` 契约只有读取，没有业务模块专用写入/版本 API。

## 2. 任务书配置类型归属表（结论）

| 配置类型                                                                               | 归属/处理                                   | 说明                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Base 系统级配置                                                                        | Base System Settings（`/system/setting`）   | Ops 不复制、不接管                                                                                                                                                                         |
| 普通 Ops 业务运行参数（非敏感、可声明默认值）                                          | 优先评估复用 Base Business Runtime Settings | 当前 Ops 未注册；`cmdb.ssh.*` 已通过 `ConfigReader` 接缝读取（可对齐到 `business.cmdb` 声明）；注意模块 key 规则（`business.<namespace>`）与 namespace 黑名单                              |
| 模块启停期望状态                                                                       | Ops Module Governance                       | 需 P0/ADR 决定存储：Base Business Runtime Settings 只读且无写入/版本契约，**不适合直接承载管理员写入的启停状态**；候选为 Ops 专用表（如 `biz_ops_module_state`）或 Base-first 扩展写入契约 |
| 模块间集成开关                                                                         | Ops Module Governance                       | 同上；集成配置需独立模型（source/target/capability/enabled/required/validation_status 等），不塞入启停 bool                                                                                |
| 密钥、密码、Token、私钥                                                                | Credential / Secrets / Base 安全能力        | 不进 Catalog 或普通设置字段；继续使用 `business/credential`、`business/secrets`、Base `setting_crypto`                                                                                     |
| 外部系统连接信息（ArgoCD server/token/CA、K8s kubeconfig、SSH 目标）                   | 对应业务模块配置 + 敏感信息安全存储         | 现状：ArgoCD/K8s 自带加密（环境变量密钥），Credential 表存加密凭据；不迁移为普通设置                                                                                                       |
| 仅开发/部署环境变量（`PANTHEON_*_KEY`、`PANTHEON_DSN`、`PANTHEON_ALLOWED_ORIGINS` 等） | 部署配置，不伪装成数据库业务设置            | 保持环境变量                                                                                                                                                                               |

## 3. 契约缺口与 Base-first 建议

1. **写入/版本/审计契约缺失**：`business_runtime_settings.go` 只提供只读 `GetByKey`；若模块治理配置（desired state/集成开关）希望复用 Base 设置表，需要 Base 提供写入、租户覆盖、版本/并发控制与审计契约。**建议 Base-first**：在 `pantheon-base` 评估扩展 `contracts`（写入接口/版本/作用域）并发布正式 Foundation Release；Ops 不绕开 Base 自建无边界配置 CRUD。
2. **当前可行方案（待 ADR-004 拍板）**：模块治理状态/集成配置使用 Ops 专用表（`biz_*` 前缀，遵循现有业务迁移编号 `000061+`、双副本、overlay 登记），通过 Ops 治理 API + Base 权限/审计；普通业务运行参数仍走 Base Business Runtime Settings（只读）并声明 `business.<module>` 默认值。
3. **作用域**：模块启停是实例级部署/产品能力配置，不默认按租户开放；若未来支持租户授权，另行定义“模块启用”与“租户可用授权”关系（ADR-004 明确）。
4. **安全默认值**：首次升级默认所有现有模块启用、默认集成状态兼容现有行为；缺少配置不得放宽数据访问；密钥/Token 不进治理表/普通设置。

## 4. 结论（供 ADR-004）

- 不复制 Base `/system/setting`；Ops 设置入口只提供模块治理与 Ops 全局业务配置链接。
- 普通非敏感运行参数优先 Base Business Runtime Settings（当前 `cmdb.ssh.*` 已有 `ConfigReader` 接缝）；缺失写入/版本契约时提出 Base-first 扩展。
- 模块启停/集成状态建议 Ops 专用表（需 ADR-004 确认），敏感信息继续走 Credential/Secrets/Base 安全能力。
- 所有配置项明确作用域（实例/租户/部门/用户）；模块启停默认实例级。
