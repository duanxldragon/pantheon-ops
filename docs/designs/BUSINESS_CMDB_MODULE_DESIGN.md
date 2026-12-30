---
title: CMDB 业务模块设计
doc_type: Design
layer: business/cmdb
status: Active
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
updated_at: 2026-12-21
---

# CMDB 业务模块设计

English version: [BUSINESS_CMDB_MODULE_DESIGN.en.md](./BUSINESS_CMDB_MODULE_DESIGN.en.md)

本文定义运维平台 CMDB（轻量级配置管理数据库）模块设计，替代此前已退役的 `business/cmdb` 低代码验证样本设计。

CMDB 是运维平台的第一个子系统，负责主机资源台账、标签体系与主机分组，为后续部署管理、容器平台、监控告警、链路追踪和日志管理提供统一的基础资源底账。

本文覆盖子模块：

- `business/cmdb/host`：主机资源台账。
- `business/cmdb/group`：主机分组（标签过滤条件的持久化视图）。
- `business/cmdb/label`：标签规范治理。

独立业务模块：

- `business/bizscope`：业务域管理。业务域不属于 CMDB 子模块，但与 CMDB 主机关联，作为主机分配和后续部署的信任来源。

---

## 1. 模块概述

CMDB 是业务模块，属于运维平台能力域。它负责承载基础资源台账、标签体系与主机分组关系。
业务域（bizscope）单独成模块，与 CMDB 平级。

**本模块解决什么问题：**

- 统一管理混合环境（物理机、虚拟机、K8s 节点）的主机元数据。
- 通过标签体系支持环境（env）与业务系统（biz）的二维正交分类。
- 通过分组提供可复用的主机集合视图，作为下游部署、监控等运维子系统的输入。
- 通过 `businessScopeId/businessScopeName` 记录主机所属业务域，支持“新增主机 -> 分配业务域 -> 部署上线”的闭环。
- 支持手动录入与 SSH 一次性探测两种配置采集方式。

**本模块不负责：**

- 登录、MFA、会话、安全策略，属于 `system/auth`。
- 用户、角色、菜单、权限策略，属于 `system/iam`。
- 部门、岗位、组织树，属于 `system/org`。
- 字典、设置、i18n、上传，属于 `system/config`。
- 主机实时健康探测或存活检测，属于后续监控告警子系统。
- 完整的 ITIL 级 CI 依赖拓扑与变更影响分析。
- SSH 凭据的持久化存储，CMDB 仅支持即采即弃的一次性探测。

## 2. 边界与依赖

| 类别          | 允许依赖                                           | 禁止依赖                               |
| :------------ | :------------------------------------------------- | :------------------------------------- |
| platform      | `pkg/common`、统一响应、审计元数据、数据权限上下文 | 直接修改平台壳层或工作台聚合逻辑       |
| system/auth   | `gin.Context` 中的登录主体、会话上下文             | 直接 import `modules/auth` Service     |
| system/iam    | 权限点、页面权限、Casbin 接口鉴权结果              | 在业务模块内直接写角色授权逻辑         |
| system/org    | 用户的组织归属、部门维度数据范围                   | 直接依赖 org 内部 repository           |
| system/config | 字典、配置、i18n key、加密配置能力                 | 在业务模块内重复造字典、配置或上传协议 |

跨模块约束：

- 下游子系统（部署管理、监控告警等）通过 API 读取 CMDB 主机信息，不允许直接访问 CMDB 数据库。
- 主机状态（`status`）和已装组件（`installed_components`）由下游子系统通过 API 更新，CMDB 不主动探测。
- `assigned` 表示主机已绑定业务域，处于部署前置态；`online` 表示部署完成后进入可运维态。

## 3. 核心业务对象

| 对象            | 说明                                      | 关键属性                                                                |
| :-------------- | :---------------------------------------- | :---------------------------------------------------------------------- |
| **Host**        | 主机、虚拟机或物理机资源                  | hostname、IP、OS、SSH 端口、CPU/内存/磁盘、标签、业务域、已装组件、状态 |
| **Group**       | 主机分组，由标签过滤条件动态计算成员      | 名称、条件表达式 (AND/OR + key-op-value 规则)、说明                     |
| **Label**       | 键值对标签，附属于 Host，分组过滤的数据源 | key (如 env/biz)、value (如 production/order)                           |
| **LabelSchema** | 标签规范，治理可用标签 key 和取值来源     | key、name、value_mode、dict_code、options、required、status             |

Label 不设独立数据库表，以 JSON 字段存储在 Host 记录上。Group 的 conditions 同样以 JSON 字段存储，成员列表实时计算得出。

LabelSchema 是标签 key 的业务规范，不保存每台主机的标签实例。主机标签仍保存在 Host JSON 中，LabelSchema 负责避免 `env/ENV/environment`、`prod/production` 这类语义漂移影响分组和后续运维目标选择。

LabelSchema 可以维护 `options` 作为 CMDB 业务域内的常用值清单。主机标签录入和分组条件编辑根据已选 key 联动展示 value 候选值，减少用户回到标签规范页查询标签值的成本。`value_mode=free` 时仍允许自由输入；`value_mode=enum` 时优先使用 `options`；`value_mode=dict` 预留系统字典编码，但 CMDB 前端不直接耦合 `system/config/dict` Service。

**标签预置 Key（可扩展）：**

| Key       | 含义           | 示例值                                |
| :-------- | :------------- | :------------------------------------ |
| `env`     | 环境           | `production`、`test`、`dev`           |
| `biz`     | 业务系统       | `order-system`、`user-system`         |
| `cluster` | 集群归属       | `cluster-shanghai`、`cluster-beijing` |
| `region`  | 区域/机房      | `east-1`、`west-2`                    |
| `db_type` | 部署数据库类型 | `mysql`、`postgresql`                 |
| `os`      | 操作系统大类   | `linux`、`windows`                    |

标签 key 不做硬枚举，用户可以扩展自定义 key。预置 key 仅提供约定俗成的语义。

标签规范可引用 `system/config/dict` 的字典编码，但边界必须清晰：

- `system/config/dict` 只提供通用字典治理能力；
- `business/cmdb` 定义哪些标签 key 有业务意义、是否必填、是否引用某个 `dict_code`；
- `business/cmdb` 不直接 import `system/config` 内部 Service 或 Repository。

## 4. 业务流程

### 4.1 主机录入与配置采集

主机支持三种配置获取模式：

| 模式           | 说明                                                                             | 当前状态    | 安全约束                                               |
| :------------- | :------------------------------------------------------------------------------- | :---------- | :----------------------------------------------------- |
| **手动录入**   | 用户在表单中直接填写主机信息                                                     | 实现        | 无凭据风险                                             |
| **SSH 探测**   | 输入 SSH 凭据 → 连接 → 采集 (`lscpu`/`free`/`df`/`uname`) → 写入 CMDB → 凭据释放 | 实现        | 凭据仅存在于请求内存，不写库不落盘                     |
| **Agent 上报** | 主机侧 Agent 定期推送配置信息                                                    | 实现（#22） | Token 认证、单向只读上报；仅存令牌哈希并复用主机状态机 |

**SSH 采集流程：**

```
用户点击"采集配置"
  → 弹窗输入 SSH 用户 + 密码/私钥（私钥优先）
  → POST /api/v1/business/cmdb/hosts/:id/collect
  → 后端 ssh.Dial 连接目标主机
  → 执行采集命令集 → 解析输出
  → 更新 host 记录的 cpu_cores/memory_gb/disk_gb/os/os_version
  → 凭据在 HTTP 请求结束后释放（不写库、不落盘、不缓存）
```

**Windows 主机预留：**

- `os` 字段预留 `windows` 值。
- 采集协议：WinRM (5985/5986)，Go 侧使用 `masterzen/winrm`。
- 初始版本 Windows 主机仅支持手动录入，WinRM 采集后续补。

### 4.2 主机分组计算

分组不存储物理主机列表，存储标签过滤条件。成员列表通过条件实时计算：

```
用户查看分组详情 / 调用 API
  → 读取 group.conditions（JSON 过滤表达式）
  → 执行过滤：host.label_values 匹配 conditions 规则
  → 返回匹配的主机列表
```

**Expression JSON 结构：**

```json
{
  "operator": "AND",
  "rules": [
    { "key": "env", "op": "eq", "val": "production" },
    { "key": "biz", "op": "eq", "val": "order-system" }
  ]
}
```

支持的 op：`eq`（等于）、`neq`（不等于）、`in`（包含于）、`notIn`。

分组成员计算必须使用当前请求的 `DataScopeReq`。成员数量和成员列表只能基于当前账号可见的 `biz_cmdb_host` 数据集计算，不能绕过部门数据范围直接全表扫描。

分组支持逻辑层级。父子关系既用于导航组织，也参与成员计算语义：子分组成员按“父级条件链 + 当前分组条件”依次过滤，等价于父级与当前级之间做 `AND` 约束。每一层分组内部仍按自身 `conditions.operator` 执行 `AND` / `OR`。

示例：

```json
{
  "parent": {
    "name": "西安开发环境",
    "conditions": {
      "operator": "AND",
      "rules": [{ "key": "region", "op": "eq", "val": "西安开发环境" }]
    }
  },
  "child": {
    "name": "监控服务器",
    "conditions": {
      "operator": "AND",
      "rules": [{ "key": "role", "op": "eq", "val": "monitor" }]
    }
  }
}
```

查看“监控服务器”子分组时，实际成员必须同时满足 `region = 西安开发环境` 与 `role = monitor`。这样主机标签仍保持正交治理，子分组无需重复维护父级标签规则。

分组统计提供两个成员口径：

- `memberCount`：当前分组条件链下的成员数量。
- `aggregateMemberCount`：当前分组及所有子分组成员的去重数量。

分组层级统计提供两个分组口径：

- `childCount`：直接子分组数量。
- `descendantGroupCount`：所有层级下级分组数量。

### 4.3 主机状态流转

```
pending（待上线） → assigned（已分配） → online（可运维）
                                         ↘ offline（已下线）
                                         ↘ maintenance（维护中）
```

- 新录入主机默认 `pending`。
- 绑定业务域后置为 `assigned`。
- 部署完成后由部署模块回写为 `online`，表示该主机已进入可运维目标集合。
- 状态由下游子系统（监控告警、部署管理）通过 API 更新。
- CMDB 自身不做存活检测。

`status` 表示运维状态，不表示实时网络连通性：

| status        | 展示语义 | 运维含义                             |
| :------------ | :------- | :----------------------------------- |
| `pending`     | 待上线   | 已录入但尚未纳入正式运维目标         |
| `assigned`    | 已分配   | 已绑定业务域，等待安装部署           |
| `online`      | 可运维   | 部署完成，可作为常规运维任务目标     |
| `offline`     | 已下线   | 不应作为常规运维任务目标             |
| `maintenance` | 维护中   | 默认排除自动化批量任务，除非显式选择 |

实时连通性应由后续监控、Agent 或连接探测能力维护，建议独立字段为 `connectivity_status`、`last_reachable_at`、`last_check_at`、`last_check_error`。不要把 `online/offline` 当作 SSH 是否可连接的判断。

## 5. 数据模型设计

### 5.1 Host 表

| 表名 | `biz_cmdb_host` |
| :--- | :-------------- |

| 字段                   | 类型          | 说明                 | 约束                                                |
| :--------------------- | :------------ | :------------------- | :-------------------------------------------------- |
| `id`                   | bigint        | 主键                 | PK, AUTO_INCREMENT                                  |
| `hostname`             | varchar(128)  | 主机名               | NOT NULL                                            |
| `ip`                   | varchar(45)   | 管理 IP（v4/v6）     | NOT NULL, INDEX                                     |
| `ssh_port`             | int           | SSH 端口             | DEFAULT 22                                          |
| `os`                   | varchar(32)   | 操作系统大类         | NOT NULL，`linux` / `windows`                       |
| `os_version`           | varchar(128)  | 操作系统版本         | 采集或手动填写                                      |
| `cpu_cores`            | int           | CPU 核数             | 采集或手动填写                                      |
| `memory_gb`            | decimal(8,1)  | 内存 (GB)            | 采集或手动填写                                      |
| `disk_gb`              | decimal(10,1) | 磁盘总容量 (GB)      | 采集或手动填写                                      |
| `label_values`         | json          | 标签键值对           | `[{"key":"env","val":"production"}]`                |
| `installed_components` | json          | 已装组件             | `[{"name":"mysql","version":"8.0.35"}]`             |
| `status`               | varchar(32)   | 主机状态             | DEFAULT `pending`，`online`/`offline`/`maintenance` |
| `business_scope_id`    | bigint        | 绑定的业务域 ID 快照 | INDEX                                               |
| `business_scope_code`  | varchar(64)   | 绑定的业务域编码快照 | 可选                                                |
| `business_scope_name`  | varchar(128)  | 绑定的业务域名称快照 | 可选                                                |
| `dept_id`              | bigint        | 数据范围归属部门     | INDEX，新增时默认取当前登录主体部门                 |
| `owner`                | varchar(64)   | 负责人               | 可选                                                |
| `remark`               | text          | 备注                 | 可选                                                |
| `created_at`           | datetime      | 创建时间             | NOT NULL                                            |
| `updated_at`           | datetime      | 更新时间             | NOT NULL                                            |
| `created_by`           | varchar(64)   | 创建人               |                                                     |
| `updated_by`           | varchar(64)   | 更新人               |                                                     |
| `deleted_at`           | datetime      | 软删时间             | INDEX                                               |

索引：`uk_ip_deleted` UNIQUE (`ip`, `deleted_at`)，`idx_status`，`idx_os`。

### 5.2 Group 表

| 表名 | `biz_cmdb_group` |
| :--- | :--------------- |

| 字段          | 类型         | 说明                        | 约束               |
| :------------ | :----------- | :-------------------------- | :----------------- |
| `id`          | bigint       | 主键                        | PK, AUTO_INCREMENT |
| `parent_id`   | bigint       | 上级分组 ID，`0` 表示根分组 | INDEX, DEFAULT 0   |
| `name`        | varchar(128) | 分组名称                    | NOT NULL           |
| `conditions`  | json         | 过滤条件表达式              | NOT NULL           |
| `description` | varchar(512) | 说明                        | 可选               |
| `created_at`  | datetime     | 创建时间                    | NOT NULL           |
| `updated_at`  | datetime     | 更新时间                    | NOT NULL           |
| `deleted_at`  | datetime     | 软删时间                    | INDEX              |

### 5.3 LabelSchema 表

| 表名 | `biz_cmdb_label_schema` |
| :--- | :---------------------- |

| 字段          | 类型         | 说明                                      | 约束                              |
| :------------ | :----------- | :---------------------------------------- | :-------------------------------- |
| `id`          | bigint       | 主键                                      | PK, AUTO_INCREMENT                |
| `key`         | varchar(64)  | 标签键                                    | UNIQUE, NOT NULL                  |
| `name`        | varchar(128) | 展示名称                                  | NOT NULL                          |
| `value_mode`  | varchar(16)  | 取值模式：`free` / `enum` / `dict`        | NOT NULL                          |
| `dict_code`   | varchar(64)  | 当 `value_mode=dict` 时引用的业务字典编码 | 可选                              |
| `options`     | json         | CMDB 标签常用值清单                       | `["西安开发环境","西安测试环境"]` |
| `required`    | boolean      | 是否建议主机必须填写                      | DEFAULT false                     |
| `status`      | varchar(16)  | `enabled` / `disabled`                    | INDEX                             |
| `description` | varchar(512) | 说明                                      | 可选                              |
| `created_at`  | datetime     | 创建时间                                  | NOT NULL                          |
| `updated_at`  | datetime     | 更新时间                                  | NOT NULL                          |
| `deleted_at`  | datetime     | 软删时间                                  | INDEX                             |

### 5.4 设计约束

- 表前缀 `biz_`。
- 所有查询通过 GORM 构建，不写裸 SQL，确保多数据库兼容（MySQL / PostgreSQL / SQLite）。
- JSON 字段使用数据库原生 JSON 类型（GORM `datatypes.JSON`）。
- 主机列表、详情、编辑、删除、采集、状态更新均接入 `DataScopeReq + WithDataScope` 扩展位。
- 分组列表、详情、成员查询均基于 `DataScopeReq` 计算可见主机集。
- `dept_id` 预留数据范围归属，与系统域部门树联动；新增主机时默认落当前登录主体部门。
- 标签规范删除前必须检查 Host 标签和 Group 条件引用，避免分组条件静默失效。

### 5.5 租户就绪判断

- 当前为单租户运行，`tenant_id` 暂不加入 DDL。
- `ip` 唯一键当前为平台全局唯一。若进入多租户，需调整为 `(tenant_id, ip)` 组合唯一。
- 列表接口已预留 `DataScopeReq`，未来可统一注入 tenant 过滤。

## 6. API 设计

API 前缀：`/api/v1/business/cmdb`

### 6.1 Host API

| 方法     | 路径                 | 说明                         | 权限点                       |
| :------- | :------------------- | :--------------------------- | :--------------------------- |
| `GET`    | `/hosts`             | 主机列表（支持标签筛选）     | `business:cmdb:host:list`    |
| `GET`    | `/hosts/:id`         | 主机详情                     | `business:cmdb:host:detail`  |
| `POST`   | `/hosts`             | 手动录入主机                 | `business:cmdb:host:create`  |
| `PUT`    | `/hosts/:id`         | 编辑主机信息                 | `business:cmdb:host:update`  |
| `DELETE` | `/hosts/:id`         | 删除主机（软删）             | `business:cmdb:host:delete`  |
| `POST`   | `/hosts/:id/collect` | SSH 一次性配置采集           | `business:cmdb:host:collect` |
| `PATCH`  | `/hosts/:id/status`  | 更新主机状态（下游系统调用） | `business:cmdb:host:status`  |

列表查询参数：`?keyword=&status=&os=&label.env=&label.biz=&page=&pageSize=`。

`POST /hosts/:id/collect` 请求体：

```json
{
  "ssh_user": "root",
  "ssh_password": "",
  "ssh_private_key": "-----BEGIN OPENSSH PRIVATE KEY-----\n...",
  "auth_mode": "password"
}
```

- `auth_mode`：`password` 或 `private_key`。
- 密码或私钥不持久化，请求结束后立即从内存释放。

### 6.2 Group API

| 方法     | 路径                  | 说明                       | 权限点                       |
| :------- | :-------------------- | :------------------------- | :--------------------------- |
| `GET`    | `/groups`             | 分组列表                   | `business:cmdb:group:list`   |
| `GET`    | `/groups/:id`         | 分组详情（含成员列表）     | `business:cmdb:group:detail` |
| `GET`    | `/groups/:id/members` | 分组内主机列表（实时计算） | `business:cmdb:group:detail` |
| `POST`   | `/groups`             | 创建分组                   | `business:cmdb:group:create` |
| `PUT`    | `/groups/:id`         | 编辑分组条件               | `business:cmdb:group:update` |
| `DELETE` | `/groups/:id`         | 删除分组                   | `business:cmdb:group:delete` |

### 6.3 Label API

| 方法     | 路径              | 说明             | 权限点                                                                                                                                                               |
| :------- | :---------------- | :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/labels`         | 标签规范列表     | `business:cmdb:label:view`                                                                                                                                           |
| `GET`    | `/labels/options` | 标签规范下拉选项 | 当前由 `business:cmdb:label:view` 显式绑定，与 `GET /labels` 同权；旧 `label:list` 缺口已由现行权限契约替代，见 `backend/modules/business/cmdb/permission_routes.go` |
| `POST`   | `/labels`         | 创建标签规范     | `business:cmdb:label:create`                                                                                                                                         |
| `PUT`    | `/labels/:id`     | 编辑标签规范     | `business:cmdb:label:update`                                                                                                                                         |
| `DELETE` | `/labels/:id`     | 删除标签规范     | `business:cmdb:label:delete`                                                                                                                                         |

### 6.4 错误 Key

仓库级 canonical 清单以 `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md` 为准；本节保留 CMDB 局部摘要。

后端错误 key 统一收口为 `business.cmdb.*` 命名空间，和 Deploy 保持同一层级。

推荐拆分：

- 主机资源：`business.cmdb.host.*`
- 分组资源：`business.cmdb.group.*`
- 标签规范：`business.cmdb.label.*`
- 采集链路：`business.cmdb.collect.*`

| Key                                      | 说明                   |
| :--------------------------------------- | :--------------------- |
| `business.cmdb.host.notFound`            | 主机不存在             |
| `business.cmdb.host.ipExists`            | IP 已存在              |
| `business.cmdb.host.invalidLabel`        | 标签格式无效           |
| `business.cmdb.host.unsupportedOs`       | 不支持的操作系统       |
| `business.cmdb.collect.sshConnectFailed` | SSH 连接失败           |
| `business.cmdb.collect.sshAuthFailed`    | SSH 认证失败           |
| `business.cmdb.collect.executionFailed`  | 配置采集执行失败       |
| `business.cmdb.group.notFound`           | 分组不存在             |
| `business.cmdb.group.invalidConditions`  | 过滤条件表达式无效     |
| `business.cmdb.label.keyExists`          | 标签键已存在           |
| `business.cmdb.label.invalid`            | 标签规范配置无效       |
| `business.cmdb.label.inUse`              | 标签已被主机或分组引用 |
| `business.cmdb.label.notFound`           | 标签规范不存在         |

## 7. 权限模型

页面 / 导航权限：

- `business:cmdb:host:view`
- `business:cmdb:group:view`
- `business:cmdb:label:view`

### 7.1 Host 权限点

| 权限点                       | 控制粒度                        |
| :--------------------------- | :------------------------------ |
| `business:cmdb:host:view`    | 主机列表页进入权限 / 导航可见性 |
| `business:cmdb:host:list`    | 主机列表查询接口                |
| `business:cmdb:host:detail`  | 详情按钮 + 接口                 |
| `business:cmdb:host:create`  | 新增按钮 + 接口                 |
| `business:cmdb:host:update`  | 编辑按钮 + 接口                 |
| `business:cmdb:host:delete`  | 删除按钮 + 接口                 |
| `business:cmdb:host:collect` | 采集配置按钮 + 接口             |
| `business:cmdb:host:status`  | 状态更新接口（供下游系统）      |

### 7.2 Group 权限点

| 权限点                       | 控制粒度                        |
| :--------------------------- | :------------------------------ |
| `business:cmdb:group:view`   | 分组列表页进入权限 / 导航可见性 |
| `business:cmdb:group:list`   | 分组列表查询接口                |
| `business:cmdb:group:detail` | 详情按钮 + 接口                 |
| `business:cmdb:group:create` | 新增按钮 + 接口                 |
| `business:cmdb:group:update` | 编辑按钮 + 接口                 |
| `business:cmdb:group:delete` | 删除按钮 + 接口                 |

### 7.3 Label 权限点

| 权限点                       | 控制粒度                                            |
| :--------------------------- | :-------------------------------------------------- |
| `business:cmdb:label:view`   | 标签规范页进入权限 / 导航可见性，以及列表与选项查询 |
| `business:cmdb:label:create` | 新增标签规范                                        |
| `business:cmdb:label:update` | 编辑标签规范                                        |
| `business:cmdb:label:delete` | 删除标签规范                                        |

约束：

- 页面权限、按钮权限和接口权限分层，互不兜底。
- 不允许用 `list` 权限兜底新增/编辑/删除。
- `view` 只控制页面进入和导航可见；`list` 只控制列表数据查询。
- 详情页权限与列表页权限分离：有 `view` 不代表有 `detail`，有 `detail` 也不等于拥有更新或删除动作。

## 8. 菜单与路由设计

CMDB 归属一级导航"运维平台"（`operations`），作为运维平台第一个子模块。

| 菜单 key                | 路径                   | 标题 key                     | routeName                    | module                | 组件键                                    | pagePermission             | activeMenu | 类型 |
| :---------------------- | :--------------------- | :--------------------------- | :--------------------------- | :-------------------- | :---------------------------------------- | :------------------------- | :--------- | :--- |
| `operations`            | `/operations`          | `operations.menu`            | `operations-root`            | `platform.operations` | —                                         | —                          | —          | `D`  |
| `operations.cmdb`       | `/business/cmdb`       | `operations.cmdb.menu`       | `operations-cmdb-root`       | `business.cmdb`       | —                                         | —                          | —          | `M`  |
| `operations.cmdb.host`  | `/business/cmdb/host`  | `operations.cmdb.host.menu`  | `operations-cmdb-host-list`  | `business.cmdb`       | `business/cmdb/host/CmdbHostList`         | `business:cmdb:host:view`  | —          | `C`  |
| `operations.cmdb.group` | `/business/cmdb/group` | `operations.cmdb.group.menu` | `operations-cmdb-group-list` | `business.cmdb`       | `business/cmdb/group/CmdbGroupList`       | `business:cmdb:group:view` | —          | `C`  |
| `operations.cmdb.label` | `/business/cmdb/label` | `operations.cmdb.label.menu` | `operations-cmdb-label-list` | `business.cmdb`       | `business/cmdb/label/CmdbLabelSchemaList` | `business:cmdb:label:view` | —          | `C`  |

- 一级 `operations` 是目录（`D`），不绑定组件。
- 主机详情页/编辑页不作为侧边栏菜单，从列表页内跳转。
- 菜单标题统一使用 `titleKey`，组件键进入前端注册表和后端白名单。
- `module` 固定为 `business.cmdb`，页面进入权限统一走 `pagePermission`

## 9. 前端页面设计

### 9.1 主机列表页 `CmdbHostList`

- **骨架类型**：系统页模板（hero + 筛选区 + 表格 + 分页）。
- **筛选区**：关键词搜索、状态（online/offline/pending/maintenance）、OS（linux/windows）、标签 key-value 过滤、所属分组下拉。
- **表格列**：主机名、IP、OS、CPU/内存/磁盘、标签（Tag 组件）、状态（Badge）、已装组件（Tooltip）、操作按钮。
- **操作按钮**：行内默认只展示“详情”；编辑、删除、采集配置收进行尾“操作”更多菜单，降低操作列密度。批量命令/批量巡检保持行内可见，批量标签与批量删除收进批量“操作”菜单；权限不足时对应菜单项不渲染。
- **页面状态**：加载中、空数据（引导新建或 SSH 采集）、无权限、服务端错误。

### 9.2 主机详情页 `CmdbHostDetail`

- **骨架类型**：系统页模板（hero + 详情卡片 + 标签/组件面板）。
- **基本信息区**：主机名、IP、SSH 端口、OS、负责人、备注。
- **硬件配置区**：CPU 核数、内存、磁盘。
- **“采集配置”入口**：统一收进“运维工作台”卡片（仅具备采集权限且 Linux 主机可见），避免页头与工作台重复入口。
- **标签区**：标签列表（可增删改），支持自定义 key。
- **已装组件区**：组件名 + 版本列表（由下游系统写入，CMDB 只读展示）。
- **状态**：状态 Badge + 变更操作（`PATCH /status`）。

### 9.3 主机表单 `CmdbHostForm`（新增/编辑）

- **骨架类型**：标准表单（Modal 或独立页）。
- **字段**：主机名、IP、SSH 端口、OS 选择（linux/windows）、OS 版本、CPU 核数、内存 (GB)、磁盘 (GB)、标签编辑、负责人、备注。
- **标签编辑**：key-value 多行编辑器，key 提供预置候选项（env/biz/cluster/region/db_type），value 自由输入。
- **表单校验**：IP 格式、端口范围、必填字段。

### 9.4 分组列表页 `CmdbGroupList`

- **骨架类型**：左树右表的系统页模板。
- **左侧树**：按 `parent_id` 展示真实分组层级，节点展示分组名称 + 成员数量，支持选择当前分组。
- **右侧表格**：展示分组列表，包含上级分组、条件摘要、成员数量。
- **操作按钮**：查看成员、编辑、新增子分组、删除。存在子分组时不允许删除父分组。

### 9.5 分组表单 `CmdbGroupForm`（新增/编辑）

- **骨架类型**：表单（Modal 或独立页）。
- **字段**：分组名称、上级分组、说明、条件编辑器。
- **条件编辑器**：多行 key-op-value 编辑器，AND/OR 切换。每行包含：key 输入（带下拉候选项）、操作符选择（eq/neq/in/notIn）、value 输入。支持增加/删除行。

### 9.6 标签规范页 `CmdbLabelSchemaList`

- **骨架类型**：标准列表 + Modal 表单。
- **字段**：标签键、标签名称、取值模式、字典编码、可选值、是否必填、状态、说明。
- **删除保护**：当标签键已出现在 Host 标签或 Group 条件中时，删除失败并返回 `business.cmdb.label.inUse`。
- **主机/分组表单联动**：主机标签和分组条件的 key 使用启用状态的 LabelSchema 作为候选；value 根据 key 联动展示 `options`，`free` 标签仍允许手动输入。

### 9.7 页面状态规范

所有页面必须覆盖：加载中、空数据、空筛选、无权限（403）、服务端错误、提交中（表单）、删除确认弹窗。状态变体的具体视觉、文案、ARIA 标注遵循 base 的 `EMPTY_LOADING_ERROR_STATES.md`。

### 9.8 主题与可达性

- 配色使用 base 的主题 token（`THEME_TOKENS_REFERENCE.md`），不在 CMDB 内引入新颜色变量
- 暗色模式适配遵循 base 的 `DARK_MODE_DESIGN.md`，不为 CMDB 单独写暗色样式
- 键盘、ARIA、焦点环遵循 base 的 `ACCESSIBILITY.md`；表格、抽屉、命令面板按其规范实现

### 9.9 响应式

- 主机列表表格列按 `MOBILE_RESPONSIVE_BREAKPOINTS.md` §4 的列优先级机制声明；`xs/sm` 断点下切换为卡片视图
- 分组页左树右表布局在 `md` 以下退化为单列（树折叠到顶部下拉）

引用规范（位于 base，通过 workspace 继承）：

- `../../../pantheon-base/docs/designs/FRONTEND_UI_SPEC.md`
- `../../../pantheon-base/docs/designs/FRONTEND_PAGE_TEMPLATES.md`
- `../../../pantheon-base/docs/designs/BACKOFFICE_STYLE_CONSTRAINTS.md`
- `../../../pantheon-base/docs/designs/ACCESSIBILITY.md`
- `../../../pantheon-base/docs/designs/THEME_TOKENS_REFERENCE.md`
- `../../../pantheon-base/docs/designs/DARK_MODE_DESIGN.md`
- `../../../pantheon-base/docs/designs/EMPTY_LOADING_ERROR_STATES.md`
- `../../../pantheon-base/docs/designs/MOBILE_RESPONSIVE_BREAKPOINTS.md`
- `../../../pantheon-base/DESIGN.md`

## 10. 多语言设计

i18n key 前缀：`business.cmdb.*`。

按层级：

| 层级 | 前缀                      | 覆盖内容                                     |
| :--- | :------------------------ | :------------------------------------------- |
| 菜单 | `operations.cmdb.*`       | 导航标题                                     |
| 主机 | `business.cmdb.host.*`    | 页面标题、表格列、表单字段、按钮、空态、错误 |
| 分组 | `business.cmdb.group.*`   | 页面标题、表单字段、按钮、空态、错误         |
| 标签 | `business.cmdb.label.*`   | 标签编辑、预置 key 名称                      |
| 采集 | `business.cmdb.collect.*` | SSH 弹窗、连接错误、成功提示                 |

至少补齐：

- 菜单标题、页面标题、面包屑
- 筛选区字段标签
- 表格列名
- 表单字段标签、占位符、校验消息
- 按钮文案
- 状态文案（pending/online/offline/maintenance）
- OS 文案（Linux/Windows）
- 预置标签 key 的显示名
- 错误提示、空状态文案、删除确认文案

后端错误 key 前缀：`business.cmdb.*`（见 6.4 节与 `BUSINESS_ERROR_SEMANTICS_APPENDIX.md`），与前端 i18n 分离，但必须共享同一业务语义命名空间。

## 11. 字典与配置依赖

### 11.1 依赖字典

| 字典类型           | 用途         | 字典项                                        |
| :----------------- | :----------- | :-------------------------------------------- |
| `cmdb_host_status` | 主机状态枚举 | `pending`、`online`、`offline`、`maintenance` |
| `cmdb_os_type`     | 操作系统类型 | `linux`、`windows`                            |
| `cmdb_label_key`   | 预置标签 key | `env`、`biz`、`cluster`、`region`、`db_type`  |
| `cmdb_env`         | 环境标签取值 | `dev`、`test`、`prod`                         |

CMDB 的标签规范归 `business/cmdb` 所有。它可以通过 `dict_code` 引用系统字典项作为候选值，但字典模块不理解"哪些标签用于分组、哪些标签必填、哪些标签被主机引用"这些业务规则。

### 11.2 依赖配置

| 配置 key                   | 目标用途                                                    | 当前实现                                                                                                                                                                                                                                                           |
| :------------------------- | :---------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cmdb.ssh.collect_timeout` | 通过 `system/config` 管理 SSH 采集连接超时（秒），默认 `10` | 已被 `host/host_config.go` 解析逻辑读取：缺失回落默认 `10s`，非法/超大值有界回落（上限 10 分钟）；`host_service.go` `Collect` 已使用 `collectTimeout()`。解析先在整数秒内与上限比较再转 `time.Duration`，避免 MaxInt64 数量秒乘 duration 溢出为负数                |
| `cmdb.ssh.default_port`    | 通过 `system/config` 管理默认 SSH 端口，默认 `22`           | 已被 `host/host_config.go` 解析逻辑读取：缺失回落 `22`，无效端口有界回落；显式 Host 端口优先。`host_service.go` `Create` 在主机未显式填端口时持久化 `defaultSSHPort()`（回落 `22`），使配置 default_port 在运行时真正生效，而不只是 `effectiveSSHPort(0)` 的死分支 |

目标态仍是通过 base 提供的配置能力读取上述业务配置：CMDB 依赖 `GetByKey` 形状的
`ConfigReader`（与公开 `tenant.SettingFlagReader` 一致）注入到 `HostService`，不直接
import `system/config` 内部 Service，也不以环境变量替代。

当前状态与剩余 gap：

- 已实现 (business 边界内)：`cmdb/` host 包的配置解析/边界/回落逻辑（`host_config.go`）与
  `Collect` 接线；配套回归测试（配置生效、默认回落、显式端口优先、非法值有界回落、
  超大溢出回落到上限、配置变更随注入 reader 下次 collect 生效）。`Create` 持久化配置
  default_port（见表格），使 default_port 运行时生效。
- 业务边界内不假关闭、也未实现（2026-11-16 历史收尾批如实保留，不本地绕过）：
  1. 共享层需一个面向业务模块的**取值侧**公共 seam：业务不能 import `system/config/setting`
     内部 Service（本设计 §2 边界），而现有 `tenant.SettingFlagReader` 只是接口形状、
     `pkg/contracts RegisterRuntimeSettingReloader` 只是变更刷新回调，两者都不提供
     "注入一次 tenant 作用域 setting view 后业务可读取" 的供应端。
  2. 业务配置 seed 注册：Base `setting_seed.go` 的 `defaultSettingSeeds` 为硬编码清单，
     无 `RegisterSettingSeed` 消费者 API，`cmdb.ssh.*` 两 key 无法随系统配置面生成。
- **最小所需公共 contract（Base canonical 落点，不在此仓本地复制）：**
  1. 取值 seam：参照 `pkg/contracts` 既有 `RegisterBusinessAuthorizationReader` /
     `RegisteredBusinessTenantModeReader` 单例注册模式，在 Base `backend/pkg/contracts`
     增加 `RegisterBusinessSettingReader(r tenant.SettingFlagReader)` +
     `RegisteredBusinessSettingReader()`；`opsinit` 装配点将 `*setting.SettingService`
     的 tenant 作用域 view 一次性注册到此 seam，业务（cmdb/host）经
     `RegisteredBusinessSettingReader()` 取用，不 import 内部 Service。
  2. seed 注册：Base `backend/modules/system/config/setting/setting_seed.go` 暴露
     `RegisterSettingSeed(...)` 消费者 API（或直接纳入 `cmdb.ssh.collect_timeout` /
     `cmdb.ssh.default_port`：valueType=number, module=business.cmdb）。
     这两个 contract 落在 Base，需 pantheon-base 最小修复并重新锁 foundation 后再接线。
     此 gap 由 `2026-07-17-cmdb-ssh-config-externalize` 跟踪，Codex 验收关闭前任务保持 in-progress。

## 12. 审计与安全要求

### 12.1 审计点

| 动作     | 审计 action                        | 记录内容             |
| :------- | :--------------------------------- | :------------------- |
| 新增主机 | `business.cmdb.host.audit.create`  | 主机名、IP           |
| 编辑主机 | `business.cmdb.host.audit.update`  | 变更字段             |
| 删除主机 | `business.cmdb.host.audit.delete`  | 主机名、IP           |
| SSH 采集 | `business.cmdb.host.audit.collect` | 主机名、IP、采集结果 |
| 新增分组 | `business.cmdb.group.audit.create` | 分组名               |
| 编辑分组 | `business.cmdb.group.audit.update` | 变更条件             |
| 删除分组 | `business.cmdb.group.audit.delete` | 分组名               |

后续导入、导出、批量操作必须补对应审计点。

### 12.2 安全要求

- **零凭据持久化**：SSH 密码/私钥仅在 HTTP 请求生命周期内存存在，不回显、不入库、不写日志。
- **私钥优先**：SSH 采集弹窗中提示用户优先使用私钥认证。
- **审计不可抵赖**：所有 SSH 采集操作记录审计日志，含操作人、时间、目标主机。
- **表单防抖**：主机创建/编辑提交按钮防重复提交。
- **软删保护**：主机和分组均使用软删除，误删可恢复。
- **Windows WinRM**：后续实现时同样遵循"即采即弃"策略，不持久化凭据。

## 13. Seed 与初始化

CMDB 模块需要以下 seed：

| 类别 | 内容                                                                                                      | 说明              |
| :--- | :-------------------------------------------------------------------------------------------------------- | :---------------- |
| 菜单 | `operations`、`operations.cmdb`、`operations.cmdb.host`、`operations.cmdb.group`、`operations.cmdb.label` | 一级导航 + 子模块 |
| 权限 | `business:cmdb:host:*`（8 项）、`business:cmdb:group:*`（6 项）、`business:cmdb:label:*`（5 项）          | 见第 7 节         |
| i18n | `business.cmdb.*`、`operations.*`                                                                         | 中英文语言包      |
| 字典 | `cmdb_host_status`、`cmdb_os_type`、`cmdb_label_key`                                                      | 见 11.1 节        |
| 配置 | `cmdb.ssh.collect_timeout`、`cmdb.ssh.default_port`                                                       | 见 11.2 节        |

组件键注册：

- `business/cmdb/host/CmdbHostList` → 前端 `componentRegistry` + 后端菜单组件白名单
- `business/cmdb/host/CmdbHostDetail` → 前端 `componentRegistry` + 后端菜单组件白名单
- `business/cmdb/group/CmdbGroupList` → 前端 `componentRegistry` + 后端菜单组件白名单
- `business/cmdb/label/CmdbLabelSchemaList` → 前端 `componentRegistry` + 后端菜单组件白名单

## 14. 风险与边界外事项

### 14.1 明确不做

- 完整的 ITIL CMDB（CI 类型建模、关系拓扑图、变更影响分析）。
- 自动发现（IP 段扫描、云 API 同步），属于后续 Agent 或部署管理阶段。
- 主机存活探测与告警，属于监控告警子系统。
- 凭据库或堡垒机集成，CMDB 只需 SSH 即采即弃，堡垒机后续独立设计。
- 批量导入导出（Excel/CSV），第一版不做，后续按需加入。

### 14.2 风险

| 风险                      | 缓解                                                       |
| :------------------------ | :--------------------------------------------------------- |
| SSH 采集依赖网络可达      | 手动录入作为降级方案，采集失败不影响 CMDB 可用性           |
| 标签 key 自由扩展导致混乱 | 预置 key 提供语义约定，管理视图可展示未使用 key 的清理建议 |
| 分组条件复杂度膨胀        | 首版仅支持 AND/OR + eq/neq/in/notIn，不引入嵌套子表达式    |
| 多数据库兼容性            | 所有查询走 GORM，不使用原生 SQL 或数据库特定语法           |

## 15. 测试与验收

### 15.1 接口测试

- Host CRUD 全链路。
- Group CRUD + 成员计算。
- SSH 采集成功/失败场景（连接超时、认证失败、不支持 OS）。
- 状态流转。
- 重复 IP 拦截。

### 15.2 权限测试

- 无权限用户不可见运维平台菜单。
- 有 `view` 无 `list` 用户，可进入页面骨架但列表接口返回 403 或页面展示无权限数据态。
- 有 `list` 无 `create` 用户，新增按钮不可见且创建接口 403。
- 有 `view + list` 无 `detail` 用户，详情按钮不可见且详情接口 403。
- 无权限用户调用采集接口返回 403。

### 15.3 UI 状态测试

- 空列表 → 空状态引导。
- 筛选无结果 → 空状态提示调整筛选项。
- 删除确认弹窗。
- 表单校验错误提示。
- 提交按钮防抖。
- 加载态骨架屏。

### 15.4 多语言测试

- 中英文切换后菜单、页面、表单、状态文案完整。
- 错误提示中英文对应。

### 15.5 浏览器 smoke

- 命令：`cd frontend && npm run test:smoke:business:cmdb`
- 覆盖：登录后访问 `/business/cmdb/host`、`/business/cmdb/host/1`、`/business/cmdb/group`。
- 断言：侧栏 `operations.cmdb.menu` 显示为 `CMDB`，主机页存在 hero 与筛选区，分组页存在左侧分组树容器；当无分组数据时展示空状态而不是隐藏业务入口。
- 证据截图：`tmp/cmdb-qa/cmdb-host-list.png`、`tmp/cmdb-qa/cmdb-host-detail.png`、`tmp/cmdb-qa/cmdb-group-list.png`。

### 15.6 审计测试

- 新增/编辑/删除主机产生审计记录。
- 新增/编辑/删除分组产生审计记录。
- SSH 采集产生审计记录（含结果）。

### 15.7 数据范围与权限收口（Host）

- 确认 `business/cmdb/host` 的菜单挂接在业务域入口下。
- 确认主机列表、详情、表单都沿用系统页模板的 hero / card / modal 视觉节奏，而不是平台页的旧式散装样式。
- 确认列表接口接入 `DataScopeReq + WithDataScope`。
- 确认业务路由接入 `DataScopeMiddleware`，角色数据范围策略由 `/system/permission` 的"数据权限"页统一配置。
- 确认 `biz_cmdb_host.dept_id` 作为数据范围字段参与 `dept / dept_and_children / custom` 过滤。
- 自动化证据：`go test ./backend/modules/business/cmdb/host` 覆盖 `dept_and_children` 有权限/无权限数据集过滤。
- 确认创建、编辑、删除有审计 action。
- 确认按钮权限不复用列表权限。
- 确认页面进入权限使用 `business:cmdb:host:view`，不与列表查询权限混用。
- 确认错误 key 使用 `business.cmdb.host.*` / `business.cmdb.collect.*`。

### 15.8 数据范围与权限收口（Group）

- 确认 `business/cmdb/group` 的成员列表和成员数量都基于当前请求的数据范围计算。
- 确认分组详情与分组成员接口不会越权读取不可见主机。
- 确认分组条件在创建/更新时做基础合法性校验，避免空规则和非法操作符。
- 确认分组页左侧采用树形结构，右侧承载当前选中分组的表格视图或成员抽屉，不再只用单表平铺。
- 自动化证据：`go test ./backend/modules/business/cmdb/group` 覆盖成员过滤和条件校验。
- 确认创建、编辑、删除有审计 action。
- 确认页面进入权限使用 `business:cmdb:group:view`，不与列表查询权限混用。
- 确认错误 key 使用 `business.cmdb.group.*` / `business.cmdb.label.*`。

引用验收标准（位于 base）：

- `../../../pantheon-base/docs/acceptances/ACCEPTANCE_CHECKLIST.md`
- `../../../pantheon-base/docs/acceptances/BUSINESS_MODULE_ACCEPTANCE_MATRIX.md`

# 16. 远程访问、WebShell 与主机文件管理（Phase 3 第一批）

## 16.1 模块边界

- `backend/modules/business/shared/remoteaccess` 是 Ops 内部共享技术能力，按调用方拆分 `ShellSessionProvider` 与 `RemoteFileProvider`，不依赖 CMDB/Deploy/FileDist 业务模块。
- CMDB 业务入口位于 `cmdb/webshell`、`cmdb/filemanager` 与 `cmdb/remote`（元数据事件）；仅依赖 host 资源解析与 credential resolver，不依赖 Deploy/FileDist 业务实现。
- SSH、SFTP、WebShell、主机凭据与主机指纹不进入 `pantheon-base`。

## 16.2 安全与凭据

- 每个入口经 Base 认证、租户上下文、RBAC 权限与 DataScope 中间件；业务层再次按主机 ID 解析可见主机。
- 凭据只按主机 `default_credential_ref_id` 通过 `business/credential` 解析；缺失、停用、不支持方式、解密/解析失败均 fail-closed，不回退请求体或主机明文密码。
- Host Key 必须与主机已信任 SHA256 指纹严格一致；缺失或变化拒绝连接并记录 `security.host_key` 事件，无 `InsecureIgnoreHostKey`、自动信任或关闭校验路径。
- 连接/握手/文件操作/传输有超时，会话有绑定超时、空闲超时、最大时长；会话与文件操作分别有并发与大小上限。

## 16.3 API 与 WebShell 协议

- `POST /api/v1/business/cmdb/hosts/:id/webshell/sessions` 创建绑定认证用户、租户、主机的待附加会话（SSH PTY 在返回前建立，凭据/Host Key 错误同步返回）。
- `GET /api/v1/business/cmdb/hosts/:id/webshell/sessions/:sessionId/ws` 一次性附加；握手前校验身份、租户、DataScope、主机可见性、权限、Origin（`PANTHEON_ALLOWED_ORIGINS` 或同源）与会话绑定。
- 协议：服务端→客户端 Binary 帧为 PTY 原始输出；Text 帧为 JSON 控制 `{type:"ready"|"exit"|"error"|"pong", ...}`。客户端→服务端仅 Text JSON：`input`（data ≤ 16 KiB）、`resize`（cols 20..500、rows 5..200）、`ping`、`close`；未知字段/类型/超限按协议错误关闭并记录 `webshell.protocol_violation`。
- 浏览器断线、主动关闭、空闲/最大时长、SSH 无提示退出与服务端关闭均关闭 WebSocket、SSH session 与底层连接；不支持录屏、回放、多人共享或断线恢复。
- 认证、租户、DataScope、主机可见性、RBAC 权限与 Origin 在会话创建和 WebSocket 附加握手时校验；已附加会话不周期复查登出或权限撤销，暴露窗口由最大时长（默认 25 分钟）与空闲超时（默认 5 分钟）限制；会话中途强制失效/管理端踢出不在本批范围。

## 16.4 文件管理 API 与路径策略

- `GET /hosts/:id/files?path=`（列表）、`GET /hosts/:id/files/download?path=`（流式下载）、`POST /hosts/:id/files/upload?path=&overwrite=`（raw body 流式上传）、`POST /hosts/:id/files/directories` `{path}`、`POST /hosts/:id/files/rename` `{from,to}`、`DELETE /hosts/:id/files?path=`。
- 允许根为 SFTP 登录主目录（`RealPath(".")`）。虚拟路径必须为规范绝对路径，拒绝 `..`/`.`/空段、反斜杠、控制字符与百分号编码序列；解析后逐级 RealPath 并以路径段前缀校验处于根内，防止符号链接逃逸。
- 上传写同目录随机临时文件后提交：默认 `overwrite=false` 使用标准 SFTP `RENAME`（协议要求目标已存在时拒绝，不依赖进程内锁或仅靠事前 `Lstat`），显式 `overwrite=true` 才使用 `posix-rename@openssh.com` 原子替换；重命名接口始终使用标准 `RENAME` 不覆盖，目标在预检查后被其他客户端/实例创建时返回 canonical `business.cmdb.file.alreadyExists` 且不覆盖已有文件。失败/中断清理临时文件。非空目录、根目录、符号链接的修改/删除拒绝，不做递归删除。
- 文件操作超时截止时间会传递到 SFTP 底层连接，取消/断开会关闭在途连接以中断阻塞的 SFTP 初始化与读写；被中断上传的临时文件通过新的有界连接清理。
- 下载流式输出 `application/octet-stream` 与经过清理的 `Content-Disposition`，按元数据设置 `Content-Length`；不将大文件整体读入内存；流式读取同时累计字节数，超过下载上限即中止。
- 上传/下载路由注册精确的 Base `requestlimits` 策略（路径、body 上限 256 MiB、Timeout 15 分钟等），未注册路由保持默认 10 MiB / 30 秒。

## 16.5 权限、审计与迁移

- 权限键：`business:cmdb:host:webshell`（创建会话 + WebSocket 附加）、`business:cmdb:host:file-read`（列表/下载）、`business:cmdb:host:file-write`（上传/建目录/重命名/删除）；后端路由绑定、菜单 seed、前端权限声明与 i18n 一致。
- 迁移 `000055_cmdb_host_remote_event` 创建 `biz_cmdb_host_remote_event`；只记录租户、主机、操作者、会话 ID、事件类型、操作、虚拟路径/目标路径（截断）、结果、稳定错误键、字节数、耗时与时间。
- 事件表与日志不记录凭据、私钥、终端输入输出、文件内容或目标地址；WebShell 与文件管理路由注册为 Base Audit metadata-only 策略，中间件不读取/不落盘上传与请求体，Base Audit 仅记录操作摘要元数据。授权后的处理入口写入 `SafeMetadata` 的租户/操作者归因，流式下载与 WebSocket 附加成功路径显式设置 `OutcomeSuccess`（流式写失败记 `OutcomeUpstream`，校验/权限失败记 `OutcomeDenied`）。事件写入脱离请求取消并保留租户上下文，客户端断开/超时后的失败与取消事件仍会被记录。
- 前端主机详情提供 WebShell 与文件管理入口弹窗，复用 Design System 组件与 5 locale i18n；覆盖连接/断开/失败/重连告知、目录加载/空/错误/刷新、上传下载进度与取消、覆盖/删除二次确认与只读权限隐藏写操作。

# 17. 单机命令执行、主机巡检与运维历史（Phase 3 第二批）

## 17.1 模块边界

- `backend/modules/business/shared/remoteaccess` 在既有严格 Host Key、凭据 fail-closed、`dialSSHConn` 与事件底座上新增最小 `CommandProvider`（默认实现 `SSHCommandProvider`），只提供单次非交互命令执行；不引入万能 SSH SDK 或跨业务连接池。
- CMDB 新增 `cmdb/command`（单机命令）、`cmdb/inspection`（固定只读 Linux 巡检基线）、`cmdb/history`（统一运维历史聚合）；均只依赖 `HostService.ResolveRemoteTarget` 与 Ops 共享技术层，不依赖 Deploy/FileDist 业务实现。
- `pantheon-base` 不新增 SSH/命令/巡检/运维历史逻辑；仅复用 Base 既有认证、租户、DataScope、RBAC、Audit metadata-only、requestlimits 与 Design System。

## 17.2 单机命令执行（CMDB-14）

- API：`POST /api/v1/business/cmdb/hosts/:id/commands`，请求 `{command, timeoutSeconds}`；`command` 去除首尾空白后非空、无 NUL、UTF-8 字节长度不超过 8 KiB；`timeoutSeconds` 默认 30 秒、范围 1–300 秒（`remoteaccess.Limits.Command*` 可配置，最大 5 分钟）。
- `CommandProvider` 复用 `resolveCredential` 与 `dialSSHConn`，强制 SHA256 Host Key 精确匹配；连接/握手/执行均受 timeout 与 context 取消约束，取消/超时通过关闭在途连接中断。并发上限默认全局 8、单用户 2、单主机 2；stdout/stderr 总量上限默认 1 MiB，超限截断并标记 `truncated`，仍返回总输出字节数。
- 响应返回 `id/hostId/result/exitCode/stdout/stderr/truncated/outputBytes/durationMs/occurredAt`，stdout/stderr 仅本次响应可见且不落库/日志/Audit。非零退出仍返回业务成功响应并携带 `exitCode`，`result=failed`。
- 元数据表 `biz_cmdb_host_command_execution` 仅保存租户、主机、操作者、结果、退出码、输出字节数、截断标记、耗时、稳定错误键与时间；不保存命令文本、输出、凭据或目标地址。执行前先写入 `running` 元数据行；记录写入失败则拒绝执行并返回 `business.cmdb.command.historyFailed`。

## 17.3 主机巡检（CMDB-15）

- 仅实现固定只读 Linux 基线 `linux-baseline-v1`，不提供用户脚本、脚本市场、巡检 DSL 或定时任务中心。
- 单次 SSH exec 执行固定常量只读脚本，解析五项检查：`system`（内核与运行时间）、`load`（1 分钟负载/核数，>1.0 警告、>2.0 失败）、`memory`（可用内存占比，≥80% 警告、≥90% 失败）、`disk`（`df -Pk` 最大容量占比，≥80% 警告、≥90% 失败）、`systemd`（`running` 通过；`degraded`/启动中警告；`offline`/`stopping`/`maintenance` 失败；不可用未知）。摘要只包含技术指标值，控制字符清理并截断。
- API：`POST /api/v1/business/cmdb/hosts/:id/inspections` 发起巡检并返回当次快照；`GET /api/v1/business/cmdb/hosts/:id/inspections/:runId` 按主机/租户边界读取历史巡检详情。非 Linux 主机返回 `business.cmdb.inspection.unsupportedOS`，不建立 SSH 连接。
- 元数据表 `biz_cmdb_host_inspection_run` 保存结果、总体状态、错误键、检查计数、耗时、检查项 JSON 快照与时间；不保存凭据、主机地址或原始命令输出。巡检依赖既有 `CommandProvider` 的严格凭据/Host Key/超时/并发边界。

## 17.4 统一运维历史与主机工作台（CMDB-16）

- API：`GET /api/v1/business/cmdb/hosts/:id/operations/history?limit=&category=`，按主机授权后聚合命令执行、巡检运行、配置采集与 WebShell/文件/主机密钥远程事件的元数据，按时间倒序返回；`category` 支持 `command/inspection/collection/remote`，`limit` 默认 20、最大 100。聚合查询均带租户与主机条件，不返回命令文本、命令输出、文件/终端内容、凭据或目标地址。
- 主机详情新增“运维工作台”卡片：按各自权限显示 WebShell、文件管理、单机命令、主机巡检入口；内嵌最近运维历史（加载/空/错误/成功态、刷新、类别/结果/耗时/退出码/巡检摘要与历史巡检详情入口）；命令与巡检弹窗复用 Base Design System、AppModal/Status/Alert/AppTable 与五语言 i18n，命令弹窗明确提示命令与输出不写入历史。
- 主机详情页头保留生命周期、部署、采集与返回操作；WebShell/文件管理入口迁移到工作台卡片，避免重复入口造成权限/视觉歧义。

## 17.5 权限、审计、迁移与限制

- 新权限键：`business:cmdb:host:command-exec`（执行单机命令）、`business:cmdb:host:inspect`（发起巡检）、`business:cmdb:host:history`（查看统一运维历史与巡检历史详情）；后端路由绑定、菜单 seed、前端 permissions 声明、五语言 locale/fallback 与后端 i18n seed 保持一致。
- 新路由注册 Base `requestlimits`（命令/巡检 POST body ≤64 KiB、timeout 覆盖命令最大时长 + 5 秒；历史 GET 60 秒）与 metadata-only Audit 策略，中间件不读取/不落盘命令请求体；授权处理器写入 `SafeMetadata` 租户/操作者归因，按 `common.Success/Fail` 记录 outcome。远程事件仍由 `remote.Recorder` 记录，审计/事件/日志不得包含命令内容或输出。
- 迁移 `000056_cmdb_host_operations` 创建命令执行与巡检运行表；`AutoMigrate` 在测试与启动路径保持幂等。`business-overlay.json` 与生成迁移副本同步。
- 范围外且显式延期：定时任务中心、Agent 管理、堡垒机录屏回放、Windows WinRM（后续独立阶段）；批量命令/批量巡检已由 Phase 4 第一批实现（见 #19），脚本市场与命令/巡检 DSL 已由 Phase 4 第二批实现（见 #20）。
- 真实 Linux 验收（OpenSSH）：共享靶机覆盖非破坏性命令成功输出 UTF-8、非零退出记录、1.1 MB 输出截断（stdout 保留 1 MiB、总字节记录 1.1 MB）、固定五项巡检完成与详情读取、历史聚合不包含命令标记、凭据停用 fail-closed；专用隔离 Docker Linux 靶机覆盖破坏性/故障注入验收（见 #18）。

# 18. Phase 3 收尾：流式下载、受限角色 E2E 与隔离靶机故障注入验收

## 18.1 浏览器大文件下载流式化

- `downloadHostFile` 不再使用 `XMLHttpRequest(responseType="blob")`：支持 File System Access API 时先由用户手势调用 `showSaveFilePicker`，再用 `fetch` + `ReadableStream` 按块写入 `FileSystemWritableFileStream`，提供进度、取消与错误 key 解析；用户取消 picker 或流中断映射为 `business.cmdb.remote.cancelled`。
- 不支持 File System Access API 时回退同源原生浏览器下载（隐藏 anchor click，由浏览器网络栈直接流式落盘），不再在 JS 内存中构造整文件 Blob；回退完成提示使用五语言键 `business.cmdb.file.downloadStarted`。原生 anchor 无法附带自定义请求头，因此无租户视角（`X-Tenant-Id`）时走原生回退，而平台租户视角固定租户时保留携带完整请求头的兼容下载路径，避免跨租户错取；原生回退本身无法解析后端 JSON 错误 key（浏览器按普通下载响应处理）。后端文件下载继续使用既有 32 KiB 缓冲流式响应与 requestlimits/Audit 边界。

## 18.2 受限角色浏览器 E2E

- Playwright CMDB smoke 新增 detail-only、command-only、inspect-only、history-only 受限角色场景，经真实 `/system/role`、`/system/user` 创建用户并登录浏览器，验证：detail-only 不渲染运维工作台且不请求 command/inspection/history；command-only 仅显示单机命令与禁止历史提示；inspect-only 仅显示主机巡检与禁止历史提示；history-only 仅显示历史与巡检详情入口且不发送写请求；1440/390 视口无横向溢出且无原始 i18n key。

## 18.3 专用隔离靶机破坏性/故障注入验收

- 使用本地 Docker 专用 Linux 容器（随机回环端口、临时密钥、容器结束销毁）执行真实 SSH 破坏性验收：Host Key 缺失拒绝、轮换/清除后 mismatch 与重新信任恢复、SSH 停服 fail-closed 与重启恢复、网络挂起（容器 pause）下命令超时（约 2 秒关闭连接）与恢复、并发上限拒绝第三条在途命令且前两条正常完成、历史仅记录元数据不含命令内容。
- 验收不操作共享靶机，临时主机/凭据/业务域/容器全部清理；证据 `isolated-acceptance-summary.json` 脱敏归档。

## 18.4 后续独立阶段

- 定时任务中心、Agent 管理、堡垒机录屏回放、Windows WinRM 为后续独立产品阶段，不包含在 Phase 3 收尾范围；批量命令/批量巡检见 #19，脚本市场与命令/巡检 DSL 见 #20。

# 19. 批量命令与批量巡检（Phase 4 第一批）

## 19.1 模块边界

- 新增 `cmdb/batch` 仅做批量输入校验、有界并发编排与逐主机结果映射；每台主机仍调用既有 `cmdb/command.Service.Execute` 与 `cmdb/inspection.Service.Run`，完整继承租户/DataScope 授权、凭据 fail-closed、Host Key 校验、超时/并发/输出上限与单机元数据落库边界。
- 无新增数据库表/迁移、权限键、菜单或 Base 改动；`pantheon-base` 不包含批量/CMDB 逻辑。

## 19.2 API、权限与限制

- `POST /api/v1/business/cmdb/hosts/batch/commands`：`{hostIds, command, timeoutSeconds}`；`hostIds` 必须 1–20 个正整数且不重复；`command` 去除首尾空白后非空、无 NUL、UTF-8 字节长度 ≤8 KiB；`timeoutSeconds` 省略时默认 30，范围 1–60。空主机列表返回 `business.cmdb.batch.hostsRequired`，超过 20 台返回 `business.cmdb.batch.tooManyHosts`，0/重复主机返回 `business.cmdb.batch.invalidHost`；命令校验复用 `business.cmdb.command.required/invalid/tooLong`。
- `POST /api/v1/business/cmdb/hosts/batch/inspections`：`{hostIds}`，同样 1–20 正整数唯一主机；对每台主机执行固定只读 Linux 基线 `linux-baseline-v1`。
- 权限复用既有 `business:cmdb:host:command-exec`（包含批量命令）与 `business:cmdb:host:inspect`（包含批量巡检），不扩张其他动作或方法；两条新路由注册 `requestlimits`（JSON body ≤64 KiB、timeout 11 分钟，覆盖 20 台在 worker=2 与 60 秒单机上限下的最长执行）与 metadata-only Base Audit；授权处理器写入租户/操作者 `SafeMetadata` 归因，中间件不读取或持久化请求体。

## 19.3 执行语义与结果

- 批量编排使用 worker=2（与既有命令 Provider 单用户/单主机上限 2 对齐）并保持 `hostIds` 顺序；逐主机调用独立授权，跨租户/DataScope 外或不可见主机仅该主机失败，不短路其他主机。
- 批量命令响应 `requested/succeeded/failed/results[]`；逐主机结果包含 `hostId/result/exitCode/stdout/stderr/truncated/outputBytes/durationMs/errorKey`。`stdout/stderr` 仅本次响应临时返回，不新增持久化；非零退出返回 `result=failed` 与退出码；超时/取消/被拒绝分别映射 `timeout/cancelled/rejected`，未知错误收敛为 `request.failed`，不泄漏底层错误。
- 批量巡检响应同样包含 `requested/succeeded/failed/results[]`；逐主机结果包含 `hostId/result/runId/overallStatus/errorKey/checkCount/passCount/warnCount/failCount/unknownCount/durationMs/checks[]`。每台主机的巡检元数据与脱敏检查项快照仍由单机巡检服务保存，非 Linux 主机逐台返回 `rejected` + `business.cmdb.inspection.unsupportedOS` 且不建立 SSH 连接。
- 请求 context 取消时未开始的主机返回 `cancelled`，已开始主机由单机服务关闭在途连接并落库取消/超时元数据；批量层不新增命令文本/输出/检查项之外内容存储。

## 19.4 前端主机列表批量工作台

- 主机列表多选后按权限显示“批量命令”“批量巡检”；弹窗展示已选主机（单次批量上限 20 台，超过 20 台时弹窗即时提示并禁用执行，服务端同样返回 `tooManyHosts`）、安全提示、命令/超时表单或巡检说明、运行态与请求级错误。前端两条批量 API 显式设置 11 分钟 + 5 秒响应缓冲的请求超时（覆盖后端最长执行）并设置 `skipErrorMessage`，由弹窗内联错误单一承载。
- 批量命令结果表展示逐主机结果/退出码/耗时/输出字节/截断/错误，支持切换查看临时 stdout/stderr；批量巡检结果表展示整体状态、计数、耗时、错误，并支持查看逐项检查快照（隐藏按钮使用独立的 `business.cmdb.batch.hideChecks` 文案）。1440 与 390 视口无横向溢出、无原始 i18n key；五语言模块 locale 与 fallback、后端 zh-CN/en-US seed 同步。

## 19.5 验证与显式范围

- 后端单元/处理器/真实 MySQL 路由/limits/Audit 测试、前端单测与真实后端 Playwright smoke（两主机无凭据批量失败闭环、错误/输出/检查项展示、390 截图）；本地 Docker 专用隔离 Linux 双主机真实批量命令/巡检（两台成功、部分失败隔离、真实超时、历史仅元数据、容器与临时资源清理）。
- 定时任务中心已由 Phase 4 第三批实现（见 #21），Agent 管理已由 Phase 4 第四批实现（见 #22）；堡垒机录屏回放与 Windows WinRM 仍为后续独立阶段；脚本市场与命令/巡检 DSL 见 #20。

# 20. 脚本市场与命令/巡检 DSL（Phase 4 第二批）

## 20.1 模块边界

- 新增 `cmdb/script`（`model/dto/dsl/service/handler`）：租户脚本 CRUD、只读内置脚本 seed、参数 schema 校验与 `{{key}}` 模板安全渲染；命令脚本直接复用 `command.Service.Execute`，巡检脚本直接复用 `inspection.Service.RunCustom`，不复制远程访问、凭据解析、Host Key 校验、并发/输出上限或运维历史实现。
- `cmdb/inspection` 新增 `RunCustom`：只解析有界声明式检查并逐项调用既有 `CommandProvider`，复用目标解析、`Run` 历史表与元数据落库；仅保存检查状态与固定摘要，不保存原始输出、渲染命令或参数值。
- 迁移 `000057_cmdb_script_marketplace` 创建 `biz_cmdb_script`（`tenant_id`、`key`、`name`、`description`、`kind`、`is_builtin`、`body`、`parameters` JSON、`checks` JSON、`timeout_seconds`、`status`、`version`、审计时间与操作者，唯一键 `(tenant_id,key)`），双副本与 `business-overlay.json businessMigrations` 同步；迁移不保存命令输出/参数运行值/凭据。`pantheon-base` 不包含脚本市场或 DSL 逻辑；仅追加 Ops overlay 组件白名单键，不改系统域逻辑。

## 20.2 API、权限与限制

- `/api/v1/business/cmdb/scripts` `GET/POST`，`/scripts/:id` `GET/PUT/DELETE`；新增权限键 `business:cmdb:script:view/create/update/delete`，菜单 `/business/cmdb/script`、组件 `business/cmdb/script/CmdbScriptList` 与权限/动作 seed 同步。
- `POST /api/v1/business/cmdb/hosts/:id/scripts/commands/:scriptId` 与 `.../inspections/:scriptId` 分别复用 `business:cmdb:host:command-exec` 与 `business:cmdb:host:inspect`；脚本 CRUD 与执行路由均注册 metadata-only Base Audit 与租户/操作者 `SafeMetadata`，请求体不进入 Audit。处理器额外要求 `business:cmdb:script:view` 与执行权限，匹配前端入口显隐；租户自定义巡检脚本可声明任意检查命令，因此除 `host:inspect` 外还要求 `host:command-exec`（内置只读巡检脚本仅需 `script:view + host:inspect`）。
- `requestlimits`：脚本 CRUD 请求体 ≤64 KiB、超时 10 秒；命令脚本执行请求体 ≤64 KiB、超时 `CommandMaxDuration + 5s`；巡检 DSL 请求体 ≤64 KiB、超时 3 分钟（覆盖 5 项检查 × 30 秒上限与持久化余量）。
- `is_builtin=true`（`tenant_id=0`）为全局可见只读内置脚本（`uptime`、`disk-usage`、`service-status`、`linux-readiness`），不可修改/删除（`business.cmdb.script.builtinReadonly`）。普通租户脚本按 `tenant_id` 隔离，跨租户列表/详情/更新/删除不可见/返回 `business.cmdb.script.notFound`；单租户/compat 模式（请求租户上下文为 0）的平台管理员自定义脚本保存为 `tenant_id=0,is_builtin=false`，保持可编辑/删除且不暴露给 `tenant_id>0` 租户。`key` 需匹配 `^[a-z][a-z0-9_-]{0,47}$` 且在可见范围（内置 + 当前租户）唯一。

## 20.3 DSL、执行语义与数据边界

- 参数定义最多 20 个，类型支持 `string/number/boolean/enum`；支持 `required/default/pattern/min/max/options/maxLength(≤500)/description`；`enum` 选项 1–50 且唯一并满足参数 `maxLength`，`pattern` 需为可编译且不匹配空串的正则；模板占位符仅允许 `{{key}}` 且必须已声明，被模板引用的参数必须 `required` 或声明非空 `default`，禁止孤立 `{{`/`}}`、NUL 与控制字符（body 允许换行/制表）。规范化定义（含参数/检查 JSON 与 body）≤48 KiB，确保规范请求体处于 64 KiB 路由上限内；更新操作拒绝修改既有脚本的 `key` 与 `kind`。
- 命令脚本 body 去空白后非空、≤8 KiB，默认超时 30 秒（范围 1–60）；巡检脚本 checks 1–5 项、唯一 ID `^[a-z][a-z0-9_-]{0,31}$`、检查命令 ≤2 KiB、`expectExitCode` 默认 0（0–255）、`expectContains` ≤256 字节、可选 `warnOnly`，默认超时 15 秒（范围 1–30）。
- 运行参数仅接受已声明 key，缺失必填/类型不符/范围/枚举/正则失败分别返回稳定错误 key；字符串/枚举值先校验再按 POSIX 单引号转义（`'` → `'\''`），数字/布尔以规范文本替换；渲染后命令 ≤8 KiB。命令执行直接委托 `command.Service.Execute`，stdout/stderr 仅本次响应返回且不落库；巡检逐项经 `CommandProvider` 执行，任一项执行失败/截断 fail-closed，历史仅保存检查状态与固定摘要（`exit N`、`exit N (expected M)`、`exit N, expected output matched/not found`）与 `profile=dsl:<key>`，非 Linux 主机沿用 `unsupportedOS` 拒绝。

## 20.4 前端脚本市场与工作台执行弹窗

- 新增 `/business/cmdb/script` `CmdbScriptList`：汇总指标/治理抽屉、关键词+类型+状态搜索、标准批量/新增操作条、表格展示标识/名称/类型/来源/状态/超时/版本/描述/更新时间；内置脚本标记只读并隐藏编辑/删除，租户脚本按权限显示编辑/删除。
- `CmdbScriptFormModal` 支持新增/编辑（编辑锁定 key 与 kind）、命令体/状态/超时表单、参数定义编辑器（类型/必填/默认值/正则/长度/枚举/min/max）、检查项编辑器（ID/名称/命令/期望退出码/期望输出/仅警告），提交前客户端校验与统一错误 Alert；五语言模块 locale、fallback 与后端 seed 同步，1440/390 无溢出且无原始 i18n key。
- 主机详情工作台新增“执行脚本”入口，仅当具备 `business:cmdb:script:view` 且具备 `command-exec` 或 `inspect` 时显示；`CmdbScriptRunModal` 加载启用脚本并按命令/巡检权限分组展示（无 `command-exec` 时仅展示内置巡检脚本，租户自定义巡检脚本隐藏），按参数定义生成必填/类型/枚举/布尔/数字控件并做字段级校验，运行异常内联展示；运行期间禁用脚本选择与参数控件并中止在途请求，避免结果错配；命令脚本响应展示临时 stdout/stderr，巡检脚本响应复用既有检查结果表与状态汇总；API 显式设置 70 秒（命令上限 60 秒+余量）与 160 秒（5×30 秒+余量）超时并关闭全局错误 toast，关闭后刷新运维历史。

## 20.5 验证与显式范围

- 后端 DSL/服务/处理器/真实 MySQL 测试与 CGO `-race`，前端 type-check/lint/unit/build（含 `scriptDsl`/`scriptApi` 单测），真实后端 Playwright CMDB smoke（脚本市场 CRUD/搜索/内置只读/受限角色只读、参数/检查编辑、工作台脚本失败闭环与历史刷新、1440/390 截图），本地 Docker 隔离 Linux 真实脚本命令/巡检 DSL/参数注入防护/历史元数据验收。
- 定时任务中心已由 Phase 4 第三批实现（见 #21），Agent 管理已由 Phase 4 第四批实现（见 #22）；堡垒机录屏回放与 Windows WinRM 仍为后续独立阶段；其中堡垒机回放需先明确终端内容持久化/加密/保留策略。

# 21. 定时任务中心（Phase 4 第三批）

## 21.1 模块边界

- 新增 `cmdb/schedule`（`model/dto/cron/service/worker/handler`）：租户级定时任务 CRUD、5 段最小 cron 解析与显式 IANA 时区、未来 5 次触发预览、跨实例 MySQL 租约 single-flight、后台 tick 循环与手动 run-now；执行逐主机复用 `script.Service.RunCommand` / `RunInspection`（进而复用既有单机命令/巡检安全底座与历史），不复制远程访问、凭据、Host Key、并发/输出上限或巡检历史实现。
- 平台 `SCHEDULER_CENTER_DESIGN.md` 属 Base `platform` 域且未实现；本批仅在 Ops `business/cmdb` 实现 CMDB 业务定时任务，不修改 `pantheon-base`，不引入 cron 第三方依赖（Go 标准库 `time` + `time/tzdata`）。
- 迁移 `000058_cmdb_schedule_center` 创建 `biz_cmdb_schedule_job`（租户任务配置与调度状态）、`biz_cmdb_schedule_run`（元数据-only 运行历史与逐主机固定摘要）、`biz_cmdb_schedule_lease`（跨实例租约与 fencing token），双副本与 `business-overlay.json businessMigrations` 同步；迁移不保存命令文本/输出/参数运行值/凭据/主机地址。

## 21.2 API、权限与限制

- `/api/v1/business/cmdb/schedules` `GET/POST`；`/schedules/preview` `POST`；`/schedules/:id` `GET/PUT/DELETE`；`/schedules/:id/state` `PATCH`；`/schedules/:id/run` `POST`；`/schedules/:id/runs` `GET`（`limit` 默认 20、最大 100）。
- 新增权限 `business:cmdb:schedule:view/create/update/delete/run`，菜单 `/business/cmdb/schedule`、组件 `business/cmdb/schedule/CmdbScheduleList` 与动作/权限 seed 同步；Ops overlay 白名单仅追加该组件键，不改系统域逻辑。
- 创建/更新/启用/立即执行处理器额外校验 `business:cmdb:script:view` 与脚本类型执行权限（命令脚本 `business:cmdb:host:command-exec`；巡检脚本 `business:cmdb:host:inspect`，租户自定义巡检 DSL 额外要求 `host:command-exec`；内置只读巡检仅需 `script:view + host:inspect`）；停用仅需 `schedule:update` 路由权限。
- `requestlimits`：schedule CRUD/preview/state 请求体 ≤64 KiB、超时 10 秒；`GET` 列表/详情/历史超时 10 秒；run-now 请求体 ≤64 KiB、超时 11 分钟（覆盖单任务 10 分钟执行上限与持久化余量）。所有 schedule 路由注册 metadata-only Base Audit + `SafeMetadata`，请求体不进入 Audit。

## 21.3 调度、租约与数据边界

- cron 仅支持 5 段最小语法（minute/hour/day-of-month/month/day-of-week 的 `*`、`*/n`、`a`、`a-b`、`a,b,c`、`a-b/n`），拒绝秒段、宏、`L/W/#`、别名月份、`a/n` 与带符号数字，规范化表达式 ≤128 字节；时区为显式 IANA 名（空值默认 `UTC`，拒绝 `Local`）；DOM/DOW 同时受限时按 OR 语义，任一字段以 `*` 开头（含 `*/1`）时按标准 cron AND 语义，DST 不存在时间跳过且重复时间只触发一次。服务端预览返回规范化表达式、时区与未来 5 次 RFC3339 触发时间。
- 任务名称租户内唯一（≤100 rune，非法控制字符拒绝），描述 ≤500 rune；脚本必须为当前租户可见且启用；主机 1–20 台唯一正整数并在创建/更新时按调用者租户/DataScope 校验存在性；参数在保存前按脚本参数 schema 校验且 JSON ≤16 KiB，执行时重新加载脚本并再次校验；`next_fire_at` 以 UTC DATETIME(3) 落库，未变更 cron/时区/启用状态时保留原游标，停滞/停机后自动触发按 `skip` 合并推进。
- 后台 tick 每 60 秒查询到期任务（最多 50 个），通过 `biz_cmdb_schedule_lease` 条件更新原子领取，`lease_version` 单调递增作为 fencing token；执行期间按 `lease_seconds/3` 续租，续租失败/失租取消执行 ctx 且不覆盖新持有者；领取新租约时将遗留 `running` 行收敛为 `failed/leaseLost`。自动触发以 `cron:<scheduled_for UTC>` 为幂等键，`(job_id, fire_instance)` 唯一键防重复执行；run-now 在租约占用时返回 `business.cmdb.schedule.busy`。
- 单次运行最多 10 分钟、worker=2 并发主机，逐主机经脚本服务执行（命令脚本复用 `command.Service.Execute`，巡检脚本复用 `inspection.Service.RunCustom`）；每次触发（含失败/取消/超时/配置错误）均写运行记录，历史仅保存状态/计数/耗时/错误 key/固定摘要/主机 ID/巡检计数，不保存 raw stdout/stderr、渲染命令、参数值、凭据或地址；每任务保留最近 50 条运行，删除任务清理租约与运行历史。

## 21.4 前端定时任务页面

- 新增 `/business/cmdb/schedule` `CmdbScheduleList`：治理汇总指标与侧栏抽屉、关键词+启用状态+脚本类型筛选、标准新增操作条、表格展示任务/脚本/主机数/cron+时区/启用状态/下次触发/最近执行与错误 key；立即执行、启停、历史、编辑、删除按权限显隐，立即执行期间禁用重复提交并刷新最近执行状态。
- `CmdbScheduleFormModal` 加载当前权限可执行的启用脚本与主机（最多 100 台候选，主机选择上限 20），复用 `CmdbScriptParamFields` 参数控件并做字段级校验，cron/时区变更清空旧预览，支持服务端预览未来 5 次触发；`CmdbScheduleRunsModal` 展示元数据-only 运行历史与逐主机结果（复用巡检状态 tone 与固定摘要展示），提供加载/空/错误/重试状态。
- 五语言模块 locale、fallback 与后端 zh-CN/en-US seed 同步；1440/390 视口无横向溢出、无原始 i18n key；smoke 断言控制台无错误。

## 21.5 验证与显式范围

- 后端 cron/时区/预览/CRUD/租户隔离/租约并发/过期接管/fencing/失租取消/ProcessDue 错过点与幂等/RunLoop/run-now/历史保留/处理器权限矩阵/limits/Audit 测试与 CGO `-race`；前端 type-check/lint/unit/build（`scheduleDsl`/`scheduleApi`）；真实后端 Playwright smoke（定时任务 CRUD/预览/启停/立即执行失败闭环/历史/受限角色只读/1440/390 截图与 console error 断言）；本地 Docker 隔离 Linux 真实 run-now 执行与历史元数据验收。
- Agent 管理已由 Phase 4 第四批实现（见 #22）；堡垒机录屏回放与 Windows WinRM 仍为后续独立阶段；其中堡垒机回放需先明确终端内容持久化/加密/保留策略，Windows WinRM 需确认 Windows 靶机与依赖。

# 22. Agent 管理（Phase 4 第四批）

## 22.1 模块边界

- 新增 `cmdb/agent`（`model/token/dto/service/handler`）：租户级 Agent 注册、绑定主机、一次性令牌签发/轮换/启停/删除，以及 Token 认证的单向只读上报端点；在 `host` 包新增最小事务方法 `ApplyAgentReportTx`，复用既有主机字段校验、`hostStatusFromState` 状态计算和租户隔离，不复制远程访问、凭据、Host Key、并发/输出上限或运维历史逻辑。
- 迁移 `000059_cmdb_agent_management` 创建 `biz_cmdb_agent`（`tenant_id`、`name`、`host_id`、`token_hash`、`token_hint`、`status`、`last_report_at`、`last_agent_version`、`report_count`、审计字段），唯一键 `(tenant_id,name)`、`(tenant_id,host_id)`、`token_hash`，双副本与 `business-overlay.json businessMigrations` 同步；数据库仅保存 SHA-256 令牌哈希和短提示，不保存明文令牌、凭据、命令、输出或终端内容。

## 22.2 API、权限与限制

- 管理路由：`/api/v1/business/cmdb/agents` `GET/POST`，`/agents/:id` `GET/PUT/DELETE`，`/agents/:id/state` `PATCH`，`/agents/:id/rotate` `POST`；新增权限 `business:cmdb:agent:view/create/update/delete`，菜单 `/business/cmdb/agent`、组件 `business/cmdb/agent/CmdbAgentList` 与动作/权限 seed 同步；Ops overlay 白名单仅追加该组件键，不改系统域逻辑。
- 创建/更新绑定主机时处理器额外要求 `business:cmdb:host:view`；启停与令牌轮换仅需 `agent:update`，删除需 `agent:delete`，列表/详情需 `agent:view`。全部管理路由与上报路由注册 metadata-only Base Audit 与 requestlimits；管理路由 `SafeMetadata` 写入调用者租户/操作者，上报路由写入令牌解析出的租户（actor=0），请求体与令牌不进入 Audit/日志。
- 上报端点 `POST /api/v1/business/cmdb/agent/report` 挂载在 `/api/v1` 根组而非用户会话/RBAC 组，使用 `Authorization: Bearer <agent-token>` 认证；因 Base 全局 CSRF 中间件覆盖非安全方法，机器客户端同时发送匹配的 `X-CSRF-Token` 与 `pantheon_csrf_token` cookie（不依赖用户会话）。禁用令牌返回 `business.cmdb.agent.disabled`，缺失/未知/轮换/删除后的令牌返回 `business.cmdb.agent.unauthorized`。
- `requestlimits`：Agent 管理 CRUD/状态/轮换与上报请求体 ≤64 KiB、超时 10 秒；`GET`/`DELETE` 超时 10 秒。

## 22.3 令牌、上报与数据边界

- 令牌格式为 `pantheon_ca_` + 32 字节 `crypto/rand` 的 base64url 编码；数据库仅存 SHA-256 十六进制哈希与短提示；创建/轮换响应仅一次返回明文，列表/详情/错误/Audit 永不回显明文或哈希；轮换立即失效旧令牌，删除立即移除凭据并失效令牌。
- Agent 名称租户内唯一（≤100 rune，控制字符拒绝），一租户一主机最多绑定一个 Agent；绑定主机必须属于当前租户、未删除且未退役，并按调用者 DataScope 校验；跨租户与不存在资源统一不可见。
- 上报 payload 仅接受 `agentVersion`（可选）、`hostname`（可选）、`os`、`osVersion`、`cpuCores`、`memoryGb`、`diskGb` 与 `installedComponents`（可选，≤100 项且名称唯一，仅 name/version）；拒绝控制字符、负资源、非有限数值与超限结构（`business.cmdb.agent.reportInvalid`），请求体上限 64 KiB。
- 上报服务端生成 UTC 观测时间，事务内 `FOR UPDATE` 锁定 `id + token_hash + status=active` 的 Agent 行，复用 `host.ApplyAgentReportTx` 锁定绑定主机并更新允许字段、`connectivity_state=reachable`、`connectivity_observed_at`、`state_version+1`、`updated_by=agent:<id>` 与按生命周期计算的 `status`，再原子更新 `last_report_at/last_agent_version/report_count`；不修改标签、业务域/部门、凭据、生命周期、IP/SSH 端口或来源；轮换/禁用/删除后的旧令牌即时拒绝且不更新主机。

## 22.4 前端 Agent 管理页面

- 新增 `/business/cmdb/agent` `CmdbAgentList`：治理汇总指标与侧栏抽屉、关键词+状态筛选、标准操作条（新增/接入说明）、表格展示名称/绑定主机/启用状态/上报健康度/最近上报/上报次数/Agent 版本/令牌提示/最近管理更新；轮换令牌、启停、编辑、删除按权限显隐，页面创建/编辑要求 `agent:create/update` 与 `host:view`，禁用期间防止重复提交，健康度基于 10 分钟新鲜度派生（正常/过期/从未上报/已禁用）。
- `CmdbAgentFormModal` 加载主机候选（首 100 台，超出说明通过主机页或 API 绑定）、名称与主机选择校验；`CmdbAgentTokenModal` 在创建/轮换后一次性展示明文令牌（告警仅显示一次、复制按钮、关闭后不再可见），并展示上报端点、Bearer 令牌与 CSRF 双提交头、示例 payload 与只读边界说明；接入说明入口复用同一弹窗但不显示明文令牌。
- 五语言模块 locale、fallback 与后端 zh-CN/en-US seed 同步；1440/390 视口无横向溢出、无原始 i18n key；smoke 断言控制台无错误。

## 22.5 验证与显式范围

- 后端 `cmdb/agent` 与 `host` 测试覆盖令牌生成/哈希/一次性返回/轮换/启停/删除、CRUD/名称与主机唯一/跨租户/退役主机、上报校验/事务原子性/字段白名单/连通性与状态版本、旧令牌失效、处理器权限矩阵与 Audit/SafeMetadata；CGO `-race`、前端 type-check/lint/unit/build（`agentDsl`/`agentApi`）、真实后端 Playwright smoke（Agent CRUD/令牌弹窗/真实上报/轮换/启停/编辑/删除/受限角色只读/1440/390 截图）与本地隔离真实上报验收。
- 堡垒机录屏回放与 Windows WinRM 已由 Phase 4 第五批（见 #23）与第六批（见 #24）实现；录屏默认关闭，需租户在主机工作台开启并配置保留天数。

# 23. 堡垒机录屏回放（Phase 4 第五批）

## 23.1 模块边界

- 新增 `cmdb/recording`（`model/dto/service/handler`）：租户级 WebShell 录屏开关与保留期策略、asciicast v2 录制句柄（`OnInput/OnOutput/OnResize/Close`）、AES-256-GCM 加密落库、元数据列表/详情、授权解密回放与保留期清理；`webshell` 包新增 `RecordingHandle/Recorder/RecordingPolicy` 接入点，`ws_bridge` 转发终端事件并在关闭时结束录制。
- 迁移 `000060_cmdb_webshell_recording` 创建 `biz_cmdb_webshell_recording`（租户/主机/会话唯一键/操作者/状态/格式/列行/事件数/字节/`content_cipher`/起止/过期时间）与 `biz_cmdb_webshell_recording_setting`（每租户一行开关与保留天数），双副本与 `business-overlay.json businessMigrations` 同步；不保存明文终端内容、凭据或原始命令。

## 23.2 API、权限与限制

- 路由：`GET /api/v1/business/cmdb/hosts/:id/recordings`（元数据列表）、`GET /hosts/:id/recordings/:recordingId`（元数据详情）、`GET /hosts/:id/recordings/:recordingId/replay`（解密回放）、`GET/PUT /api/v1/business/cmdb/recording/policy`（租户策略）；新增权限 `business:cmdb:host:recording`（列表/详情/回放/读取策略）与 `business:cmdb:host:recording-config`（写入策略），菜单动作与中英文 seed 同步。
- 主机 scoped 路由必须经 `host.HostService.ResolveRemoteTarget(ctx, hostID, common.GetDataScope(c))` 做租户 + DataScope 主机授权，未配置解析器时 fail-closed 返回 403 `permission.denied`；不可见/跨租户主机映射 404 `business.cmdb.host.notFound`。策略路由按租户隔离。
- 全部路由 metadata-only Base Audit 与 requestlimits：GET 10 秒；PUT 64 KiB/10 秒；请求体与终端内容不进入 Audit/日志。

## 23.3 录制、加密与清理

- 录屏默认关闭（`Enabled=false`，保留期默认 30 天，限定 1–365 天，越界回落默认）；仅在租户策略开启时 WebShell `CreateSession` 才创建录制句柄。
- 终端输入/输出/resize 事件以 asciicast v2（首行 header JSON，事件行 `[time,"i"|"o"|"r",data]`）追加内存；单会话原始数据上限 2 MiB，超限标记 `truncated` 并停止追加；`cols/rows` 越界回落 80×24；非法 UTF-8 事件丢弃。
- 会话/桥接关闭时整体内容经 `secrets.Encrypt`（AES-256-GCM，`v1:` 信封）写入 `content_cipher`；列表/详情只返回元数据，不返回密文或明文；回放接口在授权请求内解密返回，不缓存。
- `PurgeExpired` 删除 `expires_at` 已过期记录；`RunRetention` 后台每小时清理一次，由组合根 `LifecycleManager` 的 `cmdb-recording-retention` 启动/取消，并保留 shutdown hook 兜底。

## 23.4 前端录屏弹窗

- 主机工作台新增“会话录屏”入口（`business:cmdb:host:recording` 权限可见）；`CmdbRecordingModal` 展示历史列表（会话 ID/操作者/状态/事件数/大小/开始时间/保留至）、按事件时间回放的禁用输入 xterm 终端、策略开关与保留天数（仅 `recording-config` 可编辑，否则禁用且隐藏保存）；覆盖 loading/empty/error/回放加载/回放失败/策略保存中状态。
- 五语言模块 locale、fallback 与后端 zh-CN/en-US seed 同步；1440/390 视口无横向溢出、无原始 i18n key。

## 23.5 验证与显式范围

- 后端 `recording` 测试覆盖策略边界/租户隔离、asciicast v2 加密存储与回放、保留清理、越界截断与主机授权 fail-closed/DataScope 传递/畸形 ID 早拒；前端 type-check/build/单测与 `verify:slice --scope cmdb`。
- 录屏导出/下载/搜索/多人共享与回放进度拖动不在本批。

# 24. Windows WinRM 配置采集（Phase 4 第六批）

## 24.1 模块边界

- 在 `host` 包新增 `host_winrm.go`：`collectWindowsHost` 通过 `masterzen/winrm` 执行固定只读 PowerShell 清点命令，解析 OS 版本/CPU 核数/内存/磁盘后复用 `applyCollectedInfo` 与 `recordCollectionRun` 更新主机配置、连通性与采集运行；不新增路由、权限或迁移。
- 依赖 `github.com/masterzen/winrm` 登记 `business-overlay.json goDependencies` 与 `backend/go.mod/go.sum`。

## 24.2 端点、凭据与安全边界

- 端口/协议：`Host.SSHPort` 为空或 22 时使用 5985 HTTP；显式 5986 使用 HTTPS；其他显式端口按 HTTP；HTTPS 端点 `Insecure=false`，始终校验服务器证书，不提供跳过开关。
- 凭据即采即弃：优先托管凭据（按主机业务域与请求 DataScope 解析），否则请求内 `SSHUser/SSHPassword`；`private_key` 返回 `business.cmdb.collect.winrmAuthUnsupported`；空用户/口令返回 `common.param_invalid`；口令不落库/不写日志/不进入失败消息。
- 固定只读命令仅 `Get-CimInstance` 读取 `Win32_OperatingSystem`/`Win32_Processor`/`Win32_ComputerSystem`/`Win32_LogicalDisk`，不接受用户输入拼接；输出 key=value 解析并校验 OS=windows、版本非空与正资源值。
- 超时受 `collectTimeout`/`collectCommandTimeout` 约束，上下文取消在发送前失败；超时错误映射 `business.cmdb.collect.winrmTimeout`。

## 24.3 验证与显式范围

- `host_winrm_test.go` 覆盖端点选择、清点解析、取消/缺项拒绝、凭据校验、客户端构建与 HTTPS 证书校验；定向 `go test`、`go build` 与前端校验。
- Windows 命令执行/巡检/WebShell/文件管理、证书/Kerberos 认证与自定义 CA 不在本批；真机 WinRM 实测依赖开发机 WinRM 服务与可用账号，结果或显式 gap 记录在任务证据。

# 25. 主机列表与详情工作台交互减法（NEXT-301）

## 25.1 交互收敛

- 主机列表行操作列改为复用 `SystemRowActions`：行内只保留“详情”，编辑/采集配置/删除收进行尾“操作”更多菜单；授权不足的菜单项不渲染，删除确认复用统一确认弹窗。
- 主机列表批量操作：批量命令、批量巡检保持行内可见；批量标签与批量删除收进批量“操作”菜单，选择为空或提交中时禁用。
- 主机详情页头移除独立的“采集配置”按钮，统一收进“运维工作台”卡片（仅具备 `business:cmdb:host:collect` 权限且 Linux 主机显示）；WebShell、文件管理、单机命令、执行脚本、主机巡检入口与运维历史位置不变。
- 不新增后端接口、权限码、菜单或 i18n key；既有 smoke 选择器与受限角色按钮隐藏逻辑保持不变。

## 25.2 验证与显式范围

- 前端 type-check、UI contract/search-toolbar/architecture 门禁；`verify:slice --scope cmdb` 与 Playwright CMDB smoke、1440/390 Light/Dark 截图对比归档在任务证据。
- 不改变任何后端 API、DataScope 或权限语义；未新增 CMDB 功能。
