---
title: 运维域业务错误语义附录
doc_type: Design
layer: business/*
status: Active
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
updated_at: 2026-12-21
---

# 运维域业务错误语义附录

English version: [BUSINESS_ERROR_SEMANTICS_APPENDIX.en.md](./BUSINESS_ERROR_SEMANTICS_APPENDIX.en.md)

本文是 `pantheon-ops` 业务模块在真实实现阶段的**错误 key canonical 附录**。

目标只有一个：

- 让后端返回的业务错误 key 在编码前就收口
- 让前端 i18n、接口联调、验收、审计详情查看同一套语义
- 避免每个 handler / service 在实现时各自发明一套错误命名

适用范围：

- `business/cmdb`
- `business/deploy`
- 后续新增的 `business/*` 模块

---

## 1. 规则

### 1.1 canonical 命名

`pantheon-ops` 业务错误 key 统一使用：

```text
business.<module>.<resource>.<reason>
```

示例：

- `business.cmdb.host.notFound`
- `business.cmdb.collect.sshAuthFailed`
- `business.deploy.task.invalidStartState`
- `business.deploy.taskHost.markFailed.reasonRequired`
- `business.deploy.taskHost.remoteStateUnknown`

约束：

- `module` 取业务模块名，如 `cmdb`、`deploy`
- `resource` 取资源名或明确交互域，如 `host`、`group`、`label`、`collect`、`package`、`task`、`taskHost`
- `reason` 使用 lowerCamelCase
- 禁止继续新增历史短 key，如 `cmdbhost.*`、`cmdbgroup.*`、`cmdblabel.*`

### 1.2 返回责任

- 后端负责返回**稳定错误 key**
- 前端负责把错误 key 翻译为本地化文案
- 审计详情、导入导出结果、页面内 banner / toast 统一优先按错误 key 翻译，而不是硬编码自然语言

### 1.3 HTTP 语义建议

| 场景                    | 建议 HTTP      | 错误 key 语义                                                |
| :---------------------- | :------------- | :----------------------------------------------------------- |
| 参数缺失 / 格式错误     | `400`          | `*.nameRequired`、`*.invalidValue`                           |
| 权限不足                | `403`          | `permission.denied` 或业务明确 `*.forbidden`                 |
| 资源不存在              | `404`          | `*.notFound`                                                 |
| 唯一键冲突 / 状态冲突   | `409`          | `*.ipExists`、`*.nameVersionConflict`、`*.invalidStartState` |
| 外部依赖失败 / 执行失败 | `422` 或 `500` | `*.sshAuthFailed`、`*.executionFailed`                       |

说明：

- 平台通用错误继续复用 base 的 `param.invalid`、`permission.denied`、`request.failed` 等
- 只有进入明确业务语义时，才返回 `business.*`

---

## 2. CMDB canonical 清单

来源设计文档：

- `BUSINESS_CMDB_MODULE_DESIGN.md`

### 2.1 Host

| Key                           | 说明       |
| :---------------------------- | :--------- |
| `business.cmdb.host.notFound` | 主机不存在 |
| `business.cmdb.host.ipExists` | IP 已存在  |

### 2.2 Collect

| Key                                      | 说明             |
| :--------------------------------------- | :--------------- |
| `business.cmdb.collect.sshConnectFailed` | SSH 连接失败     |
| `business.cmdb.collect.sshAuthFailed`    | SSH 认证失败     |
| `business.cmdb.collect.executionFailed`  | 配置采集执行失败 |

### 2.3 Group

| Key                                     | 说明               |
| :-------------------------------------- | :----------------- |
| `business.cmdb.group.notFound`          | 分组不存在         |
| `business.cmdb.group.invalidConditions` | 过滤条件表达式无效 |

### 2.4 Label

| Key                             | 说明                   |
| :------------------------------ | :--------------------- |
| `business.cmdb.label.keyExists` | 标签键已存在           |
| `business.cmdb.label.invalid`   | 标签规范配置无效       |
| `business.cmdb.label.inUse`     | 标签已被主机或分组引用 |
| `business.cmdb.label.notFound`  | 标签规范不存在         |

### 2.5 CMDB Phase 2 补充 canonical 清单（D-13 收口）

| Key                                                     | 说明                                  |
| :------------------------------------------------------ | :------------------------------------ |
| `business.cmdb.host.hostnameRequired`                   | 主机名必填                            |
| `business.cmdb.host.ipRequired`                         | IP 地址必填                           |
| `business.cmdb.host.osRequired`                         | 操作系统必填                          |
| `business.cmdb.host.statusInvalid`                      | 主机状态值无效                        |
| `business.cmdb.host.stateInvalid`                       | 生命周期状态或动作不允许              |
| `business.cmdb.host.stateStale`                         | 乐观锁版本过期                        |
| `business.cmdb.host.activeServiceReference`             | 主机仍被有效服务实例引用              |
| `business.cmdb.host.ownershipCommandRequired`           | 业务域归属必须经 BizScope command     |
| `business.cmdb.host.ownershipConflict`                  | 业务域归属冲突                        |
| `business.cmdb.host.ownershipLockTimeout`               | 业务域归属锁超时                      |
| `business.cmdb.collect.sshHostKeyRequired`              | 缺少 SSH 主机指纹                     |
| `business.cmdb.collect.sshHostKeyMismatch`              | SSH 主机指纹不匹配                    |
| `business.cmdb.collect.sshConnectFailed`                | SSH 连接失败                          |
| `business.cmdb.collect.sshAuthFailed`                   | SSH 认证失败                          |
| `business.cmdb.collect.executionFailed`                 | 采集执行失败                          |
| `business.cmdb.collect.credentialResolverNotConfigured` | 凭据解析器未配置                      |
| `business.cmdb.collect.trustHostKeyPermissionRequired`  | 刷新主机密钥需要独立 `trust-key` 权限 |
| `business.cmdb.group.parentNotFound`                    | 上级分组不存在                        |
| `business.cmdb.group.nameRequired`                      | 分组名称必填                          |
| `business.cmdb.label.keyRequired`                       | 标签键必填                            |
| `business.cmdb.label.nameRequired`                      | 标签名称必填                          |
| `business.cmdb.label.categoryRequired`                  | 标签分类必填                          |
| `business.cmdb.label.categoryInvalid`                   | 标签分类无效                          |
| `business.cmdb.label.valueModeRequired`                 | 标签值模式必填                        |
| `business.cmdb.label.valueModeInvalid`                  | 标签值模式无效                        |
| `business.cmdb.label.dictCodeRequiredForDict`           | dict 模式必须填写 dict code           |
| `business.cmdb.label.optionsRequiredForEnum`            | enum 模式必须配置 options             |
| `business.cmdb.label.statusInvalid`                     | 标签状态无效                          |

CMDB handler 通用流程失败回落 `request.failed`；后端 `FailWithError` 对 camelCase canonical key 不识别的边界由 CMDB handler 显式透传 canonical key（`failHostError` / `failGroupError` / `failLabelError`），旧 `cmdbhost.*` / `cmdbgroup.*` / `cmdblabel.*` 不再作为后端返回 key；前端五语言 locale 与静态 fallback 资源同步。

---

## 3. Deploy canonical 清单

来源设计文档：

- `BUSINESS_DEPLOY_MODULE_DESIGN.md`

### 3.1 Package

| Key                                           | 说明                 |
| :-------------------------------------------- | :------------------- |
| `business.deploy.package.nameRequired`        | 组件名称必填         |
| `business.deploy.package.versionRequired`     | 组件版本必填         |
| `business.deploy.package.nameVersionConflict` | 组件名与版本组合冲突 |
| `business.deploy.package.commandTooLong`      | 命令模板超长         |

### 3.2 Task

| Key                                             | 说明                                                                                                               |
| :---------------------------------------------- | :----------------------------------------------------------------------------------------------------------------- |
| `business.deploy.task.notFound`                 | 部署任务不存在                                                                                                     |
| `business.deploy.task.forbidden`                | 当前用户无权查看或操作该任务                                                                                       |
| `business.deploy.task.nameRequired`             | 任务名称必填                                                                                                       |
| `business.deploy.task.packageRequired`          | 组件必选                                                                                                           |
| `business.deploy.task.packageDisabled`          | 组件已禁用，不能用于新任务                                                                                         |
| `business.deploy.task.scopeRequired`            | 主机部署必须选择业务域                                                                                             |
| `business.deploy.task.scopeInvalid`             | 所选业务域不存在或不可用                                                                                           |
| `business.deploy.task.targetRequired`           | 目标主机或分组必填                                                                                                 |
| `business.deploy.task.invalidTargetType`        | 目标类型无效                                                                                                       |
| `business.deploy.task.targetOutOfScope`         | 目标不在当前数据范围内                                                                                             |
| `business.deploy.task.serviceLinkInvalid`       | 关联部署必须指定同一业务域中有效的服务与实例，且与唯一实际主机匹配；缺失 owner、单字段关联或 Kubernetes 错配均拒绝 |
| `business.deploy.task.invalidExecutorType`      | 执行方式无效                                                                                                       |
| `business.deploy.task.invalidAction`            | 任务动作无效                                                                                                       |
| `business.deploy.task.targetStatusMismatch`     | 目标当前状态不支持所选动作                                                                                         |
| `business.deploy.task.templateNotFound`         | 任务引用的模板不存在                                                                                               |
| `business.deploy.task.templateDisabled`         | 任务引用的模板已停用                                                                                               |
| `business.deploy.task.packageNotFound`          | 任务引用的组件不存在                                                                                               |
| `business.deploy.task.invalidStartState`        | 当前状态不允许启动                                                                                                 |
| `business.deploy.task.invalidUpdateState`       | 当前状态不允许编辑                                                                                                 |
| `business.deploy.task.invalidDeleteState`       | 当前状态不允许删除                                                                                                 |
| `business.deploy.task.emptyResolvedTargets`     | 解析后无可执行目标                                                                                                 |
| `business.deploy.task.invalidCancelState`       | 当前状态不允许取消                                                                                                 |
| `business.deploy.task.templateParamsInvalid`    | 启动或保存时模板参数不完整或模板变量无法解析                                                                       |
| `business.deploy.task.templateInvalid`          | 启动时固定模板定义无效                                                                                             |
| `business.deploy.task.installCommandRequired`   | 启动安装类任务时组件缺少安装命令                                                                                   |
| `business.deploy.task.uninstallCommandRequired` | 启动卸载类任务时组件缺少卸载命令                                                                                   |
| `business.deploy.task.packageSourceMissing`     | 启动固定模板任务时缺少可下载的软件包来源                                                                           |
| `business.deploy.task.sshHostKeyRequired`       | SSH 启动缺少主机指纹                                                                                               |
| `business.deploy.task.sshHostKeyMismatch`       | SSH 主机指纹校验失败                                                                                               |
| `business.deploy.task.sshUserRequired`          | SSH 启动缺少用户名                                                                                                 |
| `business.deploy.task.sshPasswordRequired`      | SSH 密码认证模式缺少密码                                                                                           |
| `business.deploy.task.sshPrivateKeyRequired`    | SSH 私钥认证模式缺少私钥                                                                                           |
| `business.deploy.task.sshAuthFailed`            | SSH 认证失败                                                                                                       |
| `business.deploy.task.sshConnectFailed`         | SSH 连接失败                                                                                                       |

### 3.3 TaskHost

| Key                                                  | 说明                                                                                             |
| :--------------------------------------------------- | :----------------------------------------------------------------------------------------------- |
| `business.deploy.taskHost.notFound`                  | 主机执行明细不存在                                                                               |
| `business.deploy.taskHost.invalidResultState`        | 当前状态不允许标记结果                                                                           |
| `business.deploy.taskHost.markFailed.reasonRequired` | 标记失败时必须填写错误原因                                                                       |
| `business.deploy.taskHost.remoteStateUnknown`        | 远端命令结果未知，在持有结果标记权限的操作者核实远端命令及其子进程已停止前，阻止在该主机继续部署 |

### 3.4 Template

Deploy Template CRUD 已上线，但当前尚未定义 Template 资源的 canonical 错误 key 清单。本段仅记录待补事实，本任务不发明新 key；后续应在新增或收口模板业务错误时先补本文，再同步模块设计与 i18n。

---

## 4. BizScope 已迁移状态

来源设计文档：

- `BUSINESS_BIZSCOPE_MODULE_DESIGN.md`

### 4.1 canonical 清单

| Key                            | 说明                                 | 来源                                             |
| :----------------------------- | :----------------------------------- | :----------------------------------------------- |
| `business.bizscope.codeExists` | 业务域编码重复                       | Create / Update 业务唯一性校验                   |
| `business.bizscope.inUse`      | 业务域仍绑定主机，不能删除           | Delete 引用保护                                  |
| `business.bizscope.notFound`   | 业务域、绑定目标或作用域内主机不存在 | Detail / Hosts / Bind / Unbind / Update / Delete |
| `param.invalid`                | 请求参数无效                         | base 通用参数错误 key                            |
| `request.failed`               | 非业务语义的查询、数据库或框架失败   | base 通用请求失败 key                            |

`backend/modules/business/bizscope` 已不再返回 `bizscope.code_exists`、`bizscope.in_use`、`bizscope.not_found`。

### 4.2 handler 流水 key 迁移结果

| 旧 handler Key                  | 已迁移处理                                                                                                                   |
| :------------------------------ | :--------------------------------------------------------------------------------------------------------------------------- |
| `bizscope.list.error`           | 无独立业务语义；回落 `request.failed`                                                                                        |
| `bizscope.options.error`        | 无独立业务语义；回落 `request.failed`                                                                                        |
| `bizscope.detail.error`         | 资源不存在时返回 `business.bizscope.notFound`；其他失败回落 `request.failed`                                                 |
| `bizscope.hosts.error`          | 业务域不存在时返回 `business.bizscope.notFound`；其他失败回落 `request.failed`                                               |
| `bizscope.availableHosts.error` | 业务域不存在时返回 `business.bizscope.notFound`；其他失败回落 `request.failed`                                               |
| `bizscope.bindHosts.error`      | 业务域/作用域内主机不存在时返回 `business.bizscope.notFound`，空 hostIds 返回 `param.invalid`；其他失败回落 `request.failed` |
| `bizscope.unbindHost.error`     | 业务域、主机或绑定关系不存在时返回 `business.bizscope.notFound`；其他失败回落 `request.failed`                               |
| `bizscope.create.error`         | 编码冲突返回 `business.bizscope.codeExists`；其他失败回落 `request.failed`                                                   |
| `bizscope.update.error`         | 资源不存在返回 `business.bizscope.notFound`，编码冲突返回 `business.bizscope.codeExists`；其他失败回落 `request.failed`      |
| `bizscope.delete.error`         | 仍被主机引用返回 `business.bizscope.inUse`，资源不存在返回 `business.bizscope.notFound`；其他失败回落 `request.failed`       |

### 4.3 旧 key fallback 决策

决策：**直接移除，不保留一个版本的旧 key fallback 映射**。

依据：前端请求层只对后端 `message` 做 i18n key 形态识别和精确翻译，不存在对旧 BizScope 短 key 的业务分支；翻译未命中时开发环境显示 `request.failed` 加原 key，生产环境只显示 `request.failed`。因此保留旧映射只会延长双 key 生命周期，不能提供必要兼容。zh-CN / en-US 模块 locale 和后端 seed 已改为 canonical key，seed 同时删除 `business.bizscope` 下三个 legacy 运行时记录。

---

## 5. 新模块接入要求

C04 Kubernetes Service 结构化修改与命名空间准入的 canonical 错误：

| Key                                     | 说明                                                                                                    |
| :-------------------------------------- | :------------------------------------------------------------------------------------------------------ |
| `k8s.service.resource_version_conflict` | 读取后的 Service 已改变或同名对象被重建；修改/删除返回实际 HTTP 409，保留对象和用户输入，刷新后重新核对 |
| `k8s.service.resource_version_required` | 修改缺少资源版本，或删除缺少 UID/资源版本；不得通过获取最新标识替代调用方预期版本                       |
| `k8s.service.update_failed`             | 无更具体业务 key 的 Kubernetes Service 更新失败                                                         |
| `k8s.namespace.binding_invalid`         | 命名空间绑定与集群业务域或环境不匹配；拒绝调用 provider                                                 |

`k8s.service.audit.update` 是更新操作的审计描述 key。前端完整提交类型、选择器和端口（保留数字/命名目标端口），沿用读取到的 UID/资源版本。合法无选择器 Service 使用 `{}`；格式错误或重复选择器键不能静默丢弃。以上 key 同步五语言业务 locale 和中文/英文运行态 seed；生成 fallback 由正式 overlay 重建刷新。

C01 Service 引用保护的 canonical 错误：

| Key                                                 | 说明                                                                                                          |
| :-------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ |
| `business.service.instance_in_use`                  | 实例仍被执行中、暂停中或取消中的部署引用，不能删除或退役；删除和实际 Retire 状态变更均在同一 owner 事务中检查 |
| `business.service.deployment_reader_not_configured` | 部署引用校验未配置或无法绑定到 owner 事务；拒绝删除或退役                                                     |

Service 删除仍保留 `business.service.service_in_use` 的实例引用保护及执行引用保护；终态部署保留关联 ID 和目标快照，不静默级联。

后续新增 `business/*` 模块时，设计文档至少要补：

1. 模块自己的错误 key 前缀
2. 资源级 canonical 清单
3. 参数校验类错误
4. 状态流转类错误
5. 权限 / 数据范围类错误
6. 外部依赖失败类错误

若新增模块没有补这份清单，不应进入实现阶段。

---

C03 实例 owner 编辑及状态冲突的既有 canonical 错误（补齐清单与五语言资源）：

| Key                                 | 说明                                               |
| :---------------------------------- | :------------------------------------------------- |
| `business.service.state_stale`      | 期望生命周期版本已过期；刷新实例后再编辑，返回冲突 |
| `business.service.state_invalid`    | 当前状态或请求不允许该生命周期变更                 |
| `business.service.target_invalid`   | 目标字段、类型或定位信息无效；拒绝部分变更         |
| `business.service.target_not_found` | 目标不存在、已失效或在当前范围不可见               |
| `business.service.target_conflict`  | 目标绑定冲突或当前实例/执行引用不允许安全修改      |

HTTP 实例编辑不得写入运行态 currentVersion；观测版本由 owner 状态/运行命令发布。

### 5.1 E01/E02 生命周期与同步观察 canonical 错误

| Key                                                | 说明                                               |
| :------------------------------------------------- | :------------------------------------------------- |
| `business.filedist.task.executionInterrupted`      | 执行已中断；任务进入失败状态，请核对结果后重试     |
| `business.filedist.task.transferFailed`            | 传输失败；请核对目标结果后重试                     |
| `business.filedist.task.executionBusy`             | 另一执行进程正在管理文件分发，请稍后重试           |
| `business.filedist.task.notDue`                    | 任务尚未到计划执行时间                             |
| `business.filedist.task.notCancellable`            | 当前任务状态不允许取消                             |
| `business.filedist.task.invalidContext`            | 执行上下文无效，任务未开始                         |
| `business.cicd.application.syncInProgress`         | 应用正在同步，请等待当前操作完成                   |
| `business.cicd.application.syncObservationTimeout` | 同步结果观察超时；结果未知，请核对 ArgoCD 实际状态 |
| `business.cicd.application.sourceChanged`          | 应用来源已改变，请刷新后重新提交同步               |

六个临时 FileDist 短 key 不保留 alias。锁定底座的通用解析器只接受小写 key 段，业务 handler 对这些已声明 key 做显式映射。取消不回滚已写入远端的字节；观察超时表示 Unknown，不能显示同步成功。生产任务/源文件授权 provider 及进程级停机 join 仍是独立验收缺口。

### 5.2 CMDB Phase 3 Remote Access, WebShell and File Manager Keys

| Key                                            | 说明                                             |
| :--------------------------------------------- | :----------------------------------------------- |
| `business.cmdb.remote.credentialRequired`      | 主机未配置默认远程访问凭据                       |
| `business.cmdb.remote.credentialNotFound`      | 凭据不存在、已删除或超出当前租户/DataScope       |
| `business.cmdb.remote.credentialInactive`      | 凭据已停用                                       |
| `business.cmdb.remote.credentialUnsupported`   | 凭据认证方式或私钥格式不受支持（如加密私钥）     |
| `business.cmdb.remote.credentialInvalid`       | 凭据材料为空或无法解析                           |
| `business.cmdb.remote.credentialResolveFailed` | 凭据解析失败（fail-closed）                      |
| `business.cmdb.remote.hostKeyRequired`         | 主机尚未信任 SSH 主机密钥指纹                    |
| `business.cmdb.remote.hostKeyMismatch`         | 主机密钥指纹与信任值不一致，连接拒绝             |
| `business.cmdb.remote.authFailed`              | SSH 认证被拒绝                                   |
| `business.cmdb.remote.networkFailed`           | 目标网络不可达                                   |
| `business.cmdb.remote.timeout`                 | 连接、握手、操作或空闲超时                       |
| `business.cmdb.remote.cancelled`               | 请求取消或客户端断开                             |
| `business.cmdb.remote.connectionFailed`        | SSH 握手、通道或 PTY 建立失败                    |
| `business.cmdb.webshell.sessionNotFound`       | 会话不存在或绑定不匹配                           |
| `business.cmdb.webshell.sessionExpired`        | 会话已关闭、过期或等待附加超时                   |
| `business.cmdb.webshell.sessionUsed`           | 一次性 WebSocket 附加已被使用                    |
| `business.cmdb.webshell.originDenied`          | WebSocket Origin 不在同源/允许列表               |
| `business.cmdb.webshell.protocolInvalid`       | 未定义、超限或字段不合法的 WebShell 控制消息     |
| `business.cmdb.webshell.tooManySessions`       | 单用户/单主机/全局并发会话达到上限               |
| `business.cmdb.file.invalidPath`               | 虚拟路径不合法（相对路径、编码序列、控制字符等） |
| `business.cmdb.file.pathEscape`                | 路径经规范化/符号链接解析后超出允许根目录        |
| `business.cmdb.file.symlinkNotAllowed`         | 对符号链接执行修改或删除操作被拒绝               |
| `business.cmdb.file.notFound`                  | 远程文件或目录不存在                             |
| `business.cmdb.file.alreadyExists`             | 目标已存在且未允许覆盖，或创建/重命名冲突        |
| `business.cmdb.file.directoryNotEmpty`         | 非空目录不允许删除                               |
| `business.cmdb.file.notDirectory`              | 目标不是目录                                     |
| `business.cmdb.file.isDirectory`               | 文件操作目标为目录                               |
| `business.cmdb.file.tooLarge`                  | 超过上传或下载大小上限                           |
| `business.cmdb.file.busy`                      | 文件操作并发达到上限                             |
| `business.cmdb.file.permissionDenied`          | 远端 SFTP 权限拒绝                               |
| `business.cmdb.file.operationFailed`           | 远端文件操作失败                                 |
| `business.cmdb.file.unsupported`               | 不支持的文件类型或操作                           |

这些 key 只包含稳定分类，不回传底层 SSH/SFTP 错误、凭据、主机密钥指纹、终端或文件内容；前端 5 locale 与后端 seed 同步维护。

### 5.3 CMDB Phase 3 Second Batch Command, Inspection and History Keys

| Key                                        | 说明                                                    |
| :----------------------------------------- | :------------------------------------------------------ |
| `business.cmdb.command.required`           | 命令内容为空                                            |
| `business.cmdb.command.invalid`            | 命令参数或超时范围无效                                  |
| `business.cmdb.command.tooLong`            | 命令文本超过 8 KiB 上限                                 |
| `business.cmdb.command.tooMany`            | 命令执行并发达到全局/用户/主机上限                      |
| `business.cmdb.command.nonZeroExit`        | 远程命令以非零状态退出（历史失败结果分类）              |
| `business.cmdb.command.historyFailed`      | 执行前元数据保存失败，命令未执行                        |
| `business.cmdb.batch.hostsRequired`        | 批量请求未选择任何主机                                  |
| `business.cmdb.batch.tooManyHosts`         | 批量请求主机数超过 20 台上限                            |
| `business.cmdb.batch.invalidHost`          | 批量主机列表包含 0 或重复主机 ID                        |
| `business.cmdb.script.notFound`            | 脚本不存在或不在当前租户/可见范围                       |
| `business.cmdb.script.keyRequired`         | 脚本标识为空                                            |
| `business.cmdb.script.keyInvalid`          | 脚本标识格式非法                                        |
| `business.cmdb.script.keyImmutable`        | 更新时尝试修改已创建脚本的标识                          |
| `business.cmdb.script.kindImmutable`       | 更新时尝试修改已创建脚本的类型                          |
| `business.cmdb.script.definitionTooLong`   | 规范化脚本定义超过 48 KiB 上限（保证 ≤64 KiB 请求预算） |
| `business.cmdb.script.keyExists`           | 脚本标识在当前租户/内置范围内已存在                     |
| `business.cmdb.script.nameRequired`        | 脚本名称为空                                            |
| `business.cmdb.script.nameTooLong`         | 脚本名称超长或含控制字符                                |
| `business.cmdb.script.descriptionTooLong`  | 脚本描述超长或含控制字符                                |
| `business.cmdb.script.kindInvalid`         | 脚本类型不是 command/inspection                         |
| `business.cmdb.script.bodyRequired`        | 命令脚本模板为空                                        |
| `business.cmdb.script.bodyTooLong`         | 命令脚本模板超过 8 KiB                                  |
| `business.cmdb.script.bodyInvalid`         | 命令模板含未声明/非法占位符或禁止内容                   |
| `business.cmdb.script.parametersInvalid`   | 参数定义数量/键/类型/正则/范围非法                      |
| `business.cmdb.script.checksInvalid`       | 巡检检查项数量/ID/命令/占位符非法                       |
| `business.cmdb.script.timeoutInvalid`      | 脚本超时超出命令 1–60 / 巡检 1–30 秒范围                |
| `business.cmdb.script.statusInvalid`       | 脚本状态不是 active/disabled                            |
| `business.cmdb.script.builtinReadonly`     | 尝试修改或删除只读内置脚本                              |
| `business.cmdb.script.disabled`            | 脚本已停用，不能执行                                    |
| `business.cmdb.script.kindMismatch`        | 脚本类型与执行入口不匹配                                |
| `business.cmdb.script.paramRequired`       | 运行缺少必填脚本参数                                    |
| `business.cmdb.script.paramInvalid`        | 运行参数未声明或值非法                                  |
| `business.cmdb.script.paramType`           | 运行参数类型不匹配                                      |
| `business.cmdb.script.paramRange`          | 运行参数超出长度/枚举/数值范围                          |
| `business.cmdb.script.renderedTooLong`     | 渲染后命令超过 8 KiB 上限                               |
| `business.cmdb.inspection.invalidCustom`   | 巡检 DSL 请求无效或超过检查/超时上限                    |
| `business.cmdb.inspection.unsupportedOS`   | 非 Linux 主机不支持固定基线巡检                         |
| `business.cmdb.inspection.notFound`        | 巡检记录不存在或不在主机/租户范围内                     |
| `business.cmdb.inspection.executionFailed` | 固定巡检命令非零退出或执行失败                          |
| `business.cmdb.inspection.outputTruncated` | 巡检输出超过命令输出上限                                |
| `business.cmdb.inspection.historyFailed`   | 巡检前元数据保存失败，巡检未执行                        |
| `business.cmdb.history.invalidCategory`    | 运维历史分类不在 command/inspection/collection/remote   |
| `business.cmdb.history.unavailable`        | 运维历史服务未初始化或不可用                            |

### 5.4 CMDB Phase 4 Batch 3 Schedule Center Keys

| Key                                         | 说明                                                       |
| :------------------------------------------ | :--------------------------------------------------------- |
| `business.cmdb.schedule.notFound`           | 定时任务不存在或不在当前租户范围内                         |
| `business.cmdb.schedule.nameRequired`       | 定时任务名称为空                                           |
| `business.cmdb.schedule.nameInvalid`        | 定时任务名称包含非法控制字符                               |
| `business.cmdb.schedule.nameTooLong`        | 定时任务名称超过 100 字符                                  |
| `business.cmdb.schedule.nameExists`         | 当前租户已存在同名定时任务                                 |
| `business.cmdb.schedule.descriptionTooLong` | 定时任务描述超过 500 字符或含控制字符                      |
| `business.cmdb.schedule.scriptRequired`     | 未选择执行脚本                                             |
| `business.cmdb.schedule.hostsRequired`      | 未选择目标主机                                             |
| `business.cmdb.schedule.tooManyHosts`       | 目标主机超过 20 台上限                                     |
| `business.cmdb.schedule.invalidHost`        | 主机列表包含 0 或重复主机 ID                               |
| `business.cmdb.schedule.cronInvalid`        | cron 表达式无效（仅支持 5 段最小语法且需存在有效触发时间） |
| `business.cmdb.schedule.timezoneInvalid`    | IANA 时区无效                                              |
| `business.cmdb.schedule.paramsTooLong`      | 脚本参数配置超过 16 KiB 上限                               |
| `business.cmdb.schedule.busy`               | 任务租约被占用，立即执行被拒绝                             |
| `business.cmdb.schedule.leaseLost`          | 执行期间租约丢失或遗留运行收敛的失败分类                   |

这些 key 只包含稳定分类，不回传底层 SSH 错误、命令文本、输出、参数运行值、凭据或目标地址；运行历史只保存状态/计数/耗时/固定摘要，前端 5 locale/fallback 与后端 zh-CN/en-US seed 同步维护。

这些 key 只包含稳定分类，不回传底层 SSH 错误、命令文本、命令/巡检输出、凭据、主机密钥指纹或目标地址；脚本参数运行值、渲染后命令与巡检 DSL 原始输出同样不进入持久化/日志/Audit，前端 5 locale/fallback 与后端 zh-CN/en-US seed 同步维护。

### 5.5 CMDB Phase 4 Batch 4 Agent Management Keys

| Key                                 | 说明                                             |
| :---------------------------------- | :----------------------------------------------- |
| `business.cmdb.agent.notFound`      | Agent 不存在或不在当前租户范围内                 |
| `business.cmdb.agent.nameRequired`  | Agent 名称为空                                   |
| `business.cmdb.agent.nameInvalid`   | Agent 名称包含非法控制字符                       |
| `business.cmdb.agent.nameTooLong`   | Agent 名称超过 100 字符                          |
| `business.cmdb.agent.nameExists`    | 当前租户已存在同名 Agent                         |
| `business.cmdb.agent.hostRequired`  | 未选择绑定主机                                   |
| `business.cmdb.agent.hostNotFound`  | 绑定主机不存在、已删除或不在当前租户/数据范围内  |
| `business.cmdb.agent.hostRetired`   | 已退役主机不能绑定或接收 Agent 上报              |
| `business.cmdb.agent.hostBound`     | 该主机已绑定其他 Agent                           |
| `business.cmdb.agent.statusInvalid` | Agent 状态不是 active/disabled                   |
| `business.cmdb.agent.unauthorized`  | Agent 令牌缺失、格式错误、未知或已轮换/删除失效  |
| `business.cmdb.agent.disabled`      | Agent 已被禁用，禁止上报                         |
| `business.cmdb.agent.reportInvalid` | 上报负载无效（字段、长度、组件或资源值超出边界） |

这些 key 只包含稳定分类，不回传明文令牌、令牌哈希、凭据、主机地址或底层错误；上报请求体与令牌不进入 Audit/日志，前端 5 locale/fallback 与后端 zh-CN/en-US seed 同步维护。

### 5.6 CMDB Phase 4 Batch 5/6 Recording Replay and WinRM Keys

| Key                                          | 说明                                        |
| :------------------------------------------- | :------------------------------------------ |
| `business.cmdb.recording.notFound`           | 会话录屏不存在或不在当前租户/主机范围内     |
| `business.cmdb.recording.replayFailed`       | 会话录屏内容解密失败                        |
| `business.cmdb.recording.disabled`           | 会话录屏功能未启用（保留错误分类）          |
| `business.cmdb.collect.winrmTimeout`         | Windows 主机 WinRM 配置采集超时             |
| `business.cmdb.collect.winrmAuthUnsupported` | Windows 主机 WinRM 采集仅支持用户名密码认证 |

录屏错误 key 只包含稳定分类，不回传密文、明文终端内容、凭据或底层错误；终端内容仅在关闭时加密落库，列表/详情/回放/Audit/日志不暴露未授权内容。WinRM 采集错误 key 不回传口令、凭据、主机地址或底层传输错误；凭据即采即弃。前端 5 locale/fallback 同步维护。

## 6. 变更规则

- 新增、重命名、废弃业务错误 key 时，优先修改本文，再同步回业务模块设计文档
- 业务模块设计文档中的错误章节是模块局部说明，**本文是 ops 仓库级 canonical 附录**
- 若与 `pantheon-base/docs/designs/ERROR_CODE_AND_I18N.md` 冲突，以 base 的通用规则为上位约束，以本文的业务清单为 ops 层具体落点
