---
title: ADR-004 设置与作用域（Settings and Scope）
doc_type: Design
layer: business/*
status: Active
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/architecture/module-governance/settings-boundary.md
  - backend/pkg/contracts/business_runtime_settings.go
---

# ADR-004 设置与作用域（Settings and Scope）

## 状态

Proposed（P0 决策；待维护者审查通过后生效）

## 背景与依据

- 任务书 §1.7 / §P1-5 / §P1-6 / §P1-7 / §10.3 / §10.4。
- P0-8 结论：
  - Base `business_runtime_settings.go` 只读、非公开、非加密，无写入/版本契约；Ops 当前未注册任何业务运行时设置。
  - Base `system/config/setting` 有完整分组读写、租户覆盖、审计、加密、缓存刷新；Ops 不得复制为第二套系统设置。
  - CMDB 已有 `HostService.SetConfigReader(ConfigReader)` 接缝读取 `cmdb.ssh.collect_timeout`/`cmdb.ssh.default_port`（nil 时回退默认）。
  - 敏感信息当前通过 `credential`、`secrets`、环境变量（`PANTHEON_*_KEY` 等）与各模块自带加密存储。

## 决策

### 1. 配置类型归属

| 配置类型                                      | 归属/处理                                                                                                                                                                                                   |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base 系统级配置                               | Base System Settings（`/system/setting`），Ops 不复制不接管                                                                                                                                                 |
| 普通 Ops 业务运行参数（非敏感、可声明默认值） | 优先复用 Base Business Runtime Settings（`contracts.RegisterBusinessSettings` + `RegisteredBusinessRuntimeSettingsReader`）；Ops 通过模块 `business.<namespace>` 声明默认值；当前 `cmdb.ssh.*` 对齐到该契约 |
| 模块启停期望状态                              | Ops Module Governance 专用表（见下）                                                                                                                                                                        |
| 模块间集成开关                                | Ops Module Governance 专用表（见下）                                                                                                                                                                        |
| 密钥、密码、Token、私钥                       | Credential / Secrets / Base 安全能力；不进入 Catalog 或普通设置字段                                                                                                                                         |
| 外部系统连接信息                              | 对应业务模块配置 + 敏感信息安全存储（ArgoCD/K8s 现有加密；不迁移为普通设置）                                                                                                                                |
| 仅开发/部署环境变量                           | 部署配置，不伪装成数据库业务设置                                                                                                                                                                            |

### 2. 模块治理状态存储选择

- **不复用 Base Business Runtime Settings 存储模块启停/集成开关**：该契约只有只读 `GetByKey`，没有管理员写入、版本/并发控制、集成模型字段（source/target/capability/validation_status 等），且 `RegisterBusinessSettings` 只允许 `business.<namespace>` 编译期默认值；强行复用会造成无边界配置 CRUD 或绕开契约直接写 `system_setting`。
- **采用 Ops 专用表**（在 Ops-owned 治理模块 `migrations/` 下，编号从 `000061` 起，双副本 + `business-overlay.json businessMigrations` 登记，`.up.sql`/`.down.sql` 成对，不修改/不重编号已发布迁移）：
  - 模块期望状态表（候选 `biz_ops_module_state`）：`module_id` 唯一、`desired_state`、`config_version`、`updated_by`、`updated_at`（可复用审计记录操作历史）。
  - 模块集成配置表（候选 `biz_ops_module_integration`）：`integration_id` 唯一、`source_module`、`target_module`、`capability`、`enabled`、`required`、`config_schema_version`、`config_scope`、`validation_status`、`last_validation_error`、`changed_by`、`changed_at`。
  - 配置版本/变更记录：优先复用 Base 审计体系（操作日志），不另建重复审计表；仅当审计无法满足时再评估。
- 初始默认值：所有现有模块 `enabled`、所有现有集成 `enabled`（兼容现有生产行为）；首次升级不默认停用任何模块。
- 不写入 Base `system/dynamicmodule` 或动态模块状态。

### 3. 作用域

| 配置                  | 作用域                                      | 说明                                                                                                  |
| --------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 模块启停期望状态      | **实例级**                                  | 部署/产品能力配置，不默认按租户开放；若未来支持租户级功能授权，另行定义“模块启用”与“租户可用授权”关系 |
| 模块集成开关          | 实例级（首期）                              | 与模块启停同作用域                                                                                    |
| 普通 Ops 业务运行参数 | 复用 Base 设置作用域（全局默认 + 租户覆盖） | 通过 Business Runtime Settings reader 读取                                                            |
| 密钥/凭据             | 租户级/资源级                               | 继续走 Credential/Secrets/Base 安全能力                                                               |
| 部署环境变量          | 部署级                                      | 不进入数据库                                                                                          |

- 多租户/全局作用域在实现前明确：不把实例级模块启停错误设计成普通租户配置（任务书 §P1-7 / §10.3）。

### 4. 权限、菜单与审计

- 复用 Base IAM/RBAC/Casbin/菜单/审计；新增治理权限（按现有命名规范，候选 `business:module_governance:view`、`business:module_governance:module:update`、`business:module_governance:integration:update`、`business:module_governance:diagnose:view`；最终 key 在 P1-7 与现有命名/冲突检查确认）。
- 菜单仅授权管理员可见；API 独立动作授权（非仅前端隐藏）。
- 审计记录：变更前后状态、操作人、时间、结果、失败原因；不写密码/Token/私钥等敏感值。
- 设置入口页面权限与动作权限分开。

### 5. 重启生效与配置版本

- 首期按重启生效：保存 desired state → 增加 `config_version` → 标记 `restart_required` → 当前 runtime state 不伪装成新状态 → 重启后校验实际装配结果 → 失败保留诊断信息（`last_error_code`/脱敏 `last_error_message`）。
- 运行参数（Base Business Runtime Settings）按 Base 既有缓存/刷新机制生效，不受模块启停重启语义影响。

### 6. 设置入口边界

- Ops 业务设置入口归属 Ops Business Overlay，页面分区：模块管理、模块集成、模块诊断、平台业务配置（仅展示 Ops 全局业务配置入口/链接）。
- 不复制 Base `/system/setting` 为第二套系统设置中心；模块特有配置仍归各模块页面；密钥和凭据继续走安全配置页面。
- 不在设置页堆积所有模块业务参数（任务书 §13.3）。

## 备选方案及不采用原因

| 备选                                                | 不采用原因                                                                                    |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 复用 Base Business Runtime Settings 存模块启停/集成 | 契约只读、无写入/版本/集成模型；直接写 `system_setting` 绕开契约，且违反“不建无边界配置 CRUD” |
| 在 Ops 复制 Base System Settings CRUD               | 任务书 §1.7 明确禁止                                                                          |
| 使用 Base `system/dynamicmodule`                    | 对象/生命周期/所有权完全不同，任务书 §1.6 严禁                                                |
| 把敏感信息放普通设置/治理表                         | 违反安全默认值与凭据卫生                                                                      |
| 模块启停按租户配置                                  | 实例级部署/产品能力配置，任务书 §10.3 不建议默认租户开放                                      |

## 对现有代码的影响

- 新增 Ops 治理模块的迁移/模型/API；新表前缀 `biz_` 与现有业务表一致。
- CMDB `ConfigReader` 对齐到 Base Business Runtime Settings 声明（`business.cmdb` 默认 `cmdb.ssh.collect_timeout`/`cmdb.ssh.default_port`），需在 P1/P2 确认 namespace 规则与现有 key 一致（Base 要求 `<namespace>.<suffix>`，namespace 黑名单不含 `cmdb`）。
- 权限/菜单/审计/seed/i18n 同步（P1-6/P1-7）。
- 前端新增 Ops 设置入口页面（复用 Design System 与 `ModuleConfig`）。

## 兼容策略与数据迁移

- 迁移编号 `000061+`，双副本 + overlay 登记，up/down 成对；默认行（所有模块/集成 enabled）在迁移中插入或由代码默认补齐，确保升级后行为不变。
- 不修改 Base migration、不重编号已发布业务迁移；down 不删除业务数据。
- 升级前备份/测试库验证迁移。

## 风险

1. Base Business Runtime Settings 缺写入/版本/租户覆盖写入契约；若后续希望把普通运行参数也纳入统一管理，需 Base-first 扩展并发布 Foundation Release。
2. 新表与现有 `system_setting`/审计/租户表避免重复；命名与索引需遵循现有迁移规范。
3. 权限 key 命名与现有 190+ 业务权限键冲突检查。
4. 模块启停实例级作用域与多租户部署形态需维护者确认（当前任务书建议实例级）。

## 验收方式

- 迁移 up/down 在测试库验证（默认行、幂等、down 不删业务数据）；overlay 登记与生成副本一致。
- 权限 403 反例、审计字段、敏感信息不落库/日志/响应。
- 设置入口四分区、desired/runtime 区分、重启提示、依赖错误提示；1440/390 渲染证据。
- Base Business Runtime Settings 声明与 reader 读取测试（如对齐 `cmdb.ssh.*`）。

## 未解决问题

1. 治理表最终表名/字段名（`biz_ops_module_state` / `biz_ops_module_integration` 候选）。
2. 权限 key 最终命名与菜单路径。
3. 是否在 P1 同步将 `cmdb.ssh.*` 注册为 Base Business Runtime Settings（需确认现有读取接缝与默认值来源）。
4. 配置版本变更历史是否完全复用 Base 操作审计，还是需要独立版本记录表。
5. 租户级模块授权是否纳入后续路线（首期不做）。
