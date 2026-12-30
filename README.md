# Pantheon Ops

English version: [README.en.md](./README.en.md)

Pantheon Ops 是构建在 [Pantheon Base](https://github.com/duanxldragon/pantheon-base) 之上的运维业务产品。它采用“完整 Base 快照 + 声明式 business overlay”的继承模式：平台层、系统域、认证、IAM、审计、共享 UI 与基础壳层由 Base 提供；Ops 负责运维业务域、业务装配、业务菜单/权限/i18n、品牌配置和业务验收。

## 版本与 Base 消费

| 项                                     | 当前值                                                                                                                                                                                                                       |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ops 产品版本（[`VERSION`](./VERSION)） | `0.26.11`                                                                                                                                                                                                                    |
| 消费的 Base 正式发行                   | `pantheon-base-v0.26.11`（release line `release/0.26`）                                                                                                                                                                      |
| 消费的 Base 提交                       | `8045a309379e034c913a47c4678f073c44fd3a10`（2026-12-30 锁定）                                                                                                                                                                |
| 锁文件                                 | [`foundation-release.lock.json`](./foundation-release.lock.json)（`releaseVersion`、`baseCommit`、资产与共享路径 SHA-256 的唯一权威来源）                                                                                    |
| Base 变更记录                          | [Base 发布说明索引](https://github.com/duanxldragon/pantheon-base/blob/main/docs/release-notes/README.md) / [v0.26.11](https://github.com/duanxldragon/pantheon-base/blob/main/docs/release-notes/RELEASE_NOTES_v0.26.11.md) |
| 继承说明                               | [`docs/PROJECT_INHERITANCE.md`](./docs/PROJECT_INHERITANCE.md)（升级、重建、所有权与验证门禁）                                                                                                                               |

`VERSION` 必须与锁文件的 `releaseVersion` 数值一致。升级 Base 时使用 `npm run fetch:base-release -- --release pantheon-base-vX.Y.Z` 获取并校验官方资产，再通过 `npm run rebuild:from-base` 重建，不手工复制 Base 文件。

## 业务能力与边界

当前处于试点交付准备阶段，尚未完成试点验收。以下能力按源码与装配现状描述，不等于当前候选已通过全部验收。

| 领域                             | 当前实现与说明                                                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| CMDB                             | 主机、分组、标签、状态与引用关系；主机资产清单、分组匹配与导入导出相关能力。                                             |
| BizScope                         | 业务域、环境与资源绑定，为其他业务域提供范围与环境上下文。                                                               |
| Applications（领域仍称 Service） | 应用、服务、服务实例及生命周期管理，向部署与 Kubernetes 提供实例关联；模块治理 canonical ID 为 `business.applications`。 |
| Deploy                           | 软件包、任务模板、部署任务、SSH 执行、队列/租约/checkpoint、取消、重试与回滚相关能力。                                   |
| Kubernetes                       | 集群与 namespace 绑定、工作负载、镜像 Release、RBAC 同步与变更保护；Helm 专用模块只做登记记录，不执行 Chart 安装。       |
| Observability                    | Prometheus/VM、Loki、Tempo 等 provider 查询、告警与工作区维护相关能力。                                                  |
| FileDist                         | 文件分发任务、存储与执行相关能力；真实传输需按目标环境单独验收。                                                         |
| CICD / ArgoCD                    | ArgoCD provider 与 GitOps 应用集成；生产 webhook 沿用既定合同。                                                          |
| ModuleGovernance                 | 业务模块目录、模块启用/禁用计划、集成开关与后台任务生命周期治理。                                                        |
| OpsInit                          | Ops overlay 组合根：业务模块装配、菜单/权限/i18n seed、品牌配置与运维工作台。                                            |
| Credential / Secrets             | 凭据与业务加密密钥相关共享能力，供部署、Kubernetes、可观测等业务模块复用。                                               |

Helm 专用接口只提供发布记录登记、查询和删除登记，不执行 Chart 安装、升级、回滚或卸载。新建记录固定为 `registered`，请求中的运行状态不作为执行结果保存；所有响应的 `status` 和兼容字段 `effectiveStatus` 均为 `registered`，历史原始状态保留在 `storedStatus`，不重写历史数据库行。删除登记不会卸载集群资源。

## 品牌与登录体验

Ops 通过自身业务初始化 seed 设置产品品牌，不修改 Base 共享源码：

- `site.name` 设为 `Pantheon Ops`，`site.logo` 设为 `/brand/pantheon-ops.svg`（资产位于 `frontend/public/brand/pantheon-ops.svg`，由 `business-overlay.json` 声明）。
- 登录页文案、功能亮点、页脚与应用名在 5 个语言（`zh-CN`、`en-US`、`ja-JP`、`ko-KR`、`fr-FR`）中由 `business.opsinit` 的 startup i18n seed 覆盖为 Ops 运维业务描述。
- 登录后左上角品牌标识读取 `site.logo`，产品名读取 `site.name`，因此不再显示 Base 标识。
- seed 只在数据库行缺失或仍等于 Base 内置默认值时替换；运维管理员已自定义的品牌设置或文案会保留。Base 提供 `i18n.ReloadDefaultCache()` 与 `i18n.BuiltinLocaleValue()` 支持该流程。

## 架构与继承

- Base 拥有：`platform`、`system/*`、`auth/*`、共享前后端、生成器与产品级工程配置。
- Ops 拥有：`business/*` 业务模块、业务 smoke、业务设计、品牌资产与仓库治理文件。
- [`business-overlay.json`](./business-overlay.json) 是 Ops 唯一机器可读资产清单；重建器从锁定的官方 Base 资产生成完整工作树并注入 Ops 业务文件。
- 共享能力或通用问题先在 Base 修复并发布正式 release，再由 Ops 锁定、重建和验证；Ops 不维护 Base 共享源码副本。
- 兼容性阅读以锁定快照内继承的 `docs/contracts/*` 为准；sibling Base HEAD 只作演进参考。

## 技术栈与环境

- 后端：Go `1.26.12`、Gin、GORM、Casbin、MySQL 8、Redis 7。
- 前端：React 19、TypeScript、Vite、Arco Design、Zustand、i18next。
- 凭据与本地环境变量放在被 `.gitignore` 忽略的文件（例如 `.env.local`）或系统环境中，禁止提交或打印明文密码、Token 与密钥。配置项名称参考 [`.env.example`](./.env.example) 与 Base [部署指南](https://github.com/duanxldragon/pantheon-base/blob/main/docs/DEPLOYMENT_GUIDE.md)。

## 快速开始

前置条件：准备可用的 MySQL 与 Redis，并设置 `PANTHEON_DSN`、`PANTHEON_REDIS_ADDR` 等环境变量（完整变量见 `.env.example`；不要使用示例密码）。

```bash
# 1. 安装依赖
cd frontend && npm install && cd ..

# 2. 启动后端（在 backend/ 目录）
cd backend
go run ./cmd/server

# 3. 另开终端启动前端（在 frontend/ 目录）
cd frontend
npm run dev
```

生产/准生产环境使用版本化迁移与运行时 seed；本地开发是否启用 `PANTHEON_AUTO_MIGRATE=true` 以当前环境约定为准。启动后可在前端使用管理员账号登录；初始管理员密码通过环境变量设置，不要使用示例值。

## 验证与门禁

在仓库根目录执行：

```bash
# 继承与 overlay 校验
npm run check:business-overlay
npm run check:shared-drift
npm run check:shared-design-contract
npm run check:inheritance-contract

# 业务基础门禁
npm run check:business-foundation

# 文档与任务包检查
npm run check:docs-frontmatter
npm run check:task-packet
npm run check:harness-encoding
```

后端与前端验证：

```bash
cd backend
go test ./...
# 隔离环境完整 CGO race 验收按任务执行：
# go test -race ./...

cd frontend
npm run type-check
npm run lint
npm run test:unit
npm run build
```

业务修改按子任务运行对应业务测试、smoke 与完整 CGO race。编译通过不替代真实外部环境、真机或用户流程验收。仓库也提供 `npm run verify:slice` 用于按任务切片执行自动验证。

## 当前计划与文档

- [文档索引](./docs/README.md)：业务设计、继承说明与验收文档入口。
- [继承说明](./docs/PROJECT_INHERITANCE.md)：版本字段口径、升级流程、业务迁移与所有权。
- [业务功能设计](./docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md)：能力矩阵与边界。
- [导航 IA 与 Applications 身份](./docs/architecture/business-navigation-ia.md)：菜单目录、兼容合同与依赖方向。
- [业务 QA 验收计划](./docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md) 与 [测试计划](./docs/designs/BUSINESS_TEST_PLAN.md)：验收场景与验证集合。
- [当前任务状态](./.harness/STATUS.md) 与 [归档索引](./.harness/ARCHIVE.md)：任务状态与历史证据。
- [试点交付计划（归档）](./.harness/archive/2026-11/tasks/2026-11-16-ops-pilot-delivery/plan.md)（当前任务以 `.harness/STATUS.md` 为准）。
- [AGENTS.md](./AGENTS.md)：仓库协作与验证规则。

共享能力改动先进入 [pantheon-base](https://github.com/duanxldragon/pantheon-base)。许可证见 [LICENSE](./LICENSE)。
