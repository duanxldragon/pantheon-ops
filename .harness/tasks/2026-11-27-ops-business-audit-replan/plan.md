# Pantheon Ops 业务审查整改计划

基线为 2026-11-27 核对的 GitHub `main`（`ebeeaeb93cac151865ffbea9a199ac2a98ef2efc`），锁定 Pantheon Base `v0.19.1`（`7f5cc804b86394724d42a60dbbb559b610fa2279`）。外部输入为 `pantheon-ops-business-audit-report.md`（报告分支为 main，未注明 commit，SHA-256 `6d394d45df01da0fafc9573ecd093cc28f9ec4596015cd68a619f94740d6d4c6`）和维护者追加的四项人工发现。报告编号用于追溯。实施范围和验收以本任务树、锁定合同及开工候选为准。

[执行队列](./EXECUTION_QUEUE.md) · [GitHub / 本地对账](../../evidence/2026-11-27-ops-business-audit-replan/summary.md) · [父任务包](../../../docs/harness/tasks/2026-11-27-ops-business-audit-replan.task.md)

## 范围与交付次序

1. **先保全已有成果和运行态边界。** 以最新 main 为基准隔离 T20–T22，补验证后按任务提交。T05、T10、T12–T14 对照各原始分支和证据逐包提取。T19 在开工时即预检各环境，可用的一项验证一项。已合入、仅本地提交、未提交、已观察和未验证分别记录。
2. **优先处理四项人工发现。** 先修服务目录导航与右侧重复入口，锁定安装部署步骤和参数契约，同时做业务表只读清点和业务域详情的关系设计。数据库迁移与可观测运行态代码按同一张表清单协调，不能并行改动同一批 SQL。
3. **补核心闭环。** 交付部署任务编排、实例到真实执行结果、业务域上下文、文件分发和按模块的租户隔离。可观测、ArgoCD、Velero 首先验证 feature flag、实际菜单、运行入口和 provider，以可运行的功能分阶段验收。
4. **串联资源及完成交付。** 补 CMDB/K8s 与其他模块的可用入口，验收后更新已有设计文档与能力说明。T17 使用同一候选验证全新安装、历史库升级、回滚和发布材料。

Ops owns `business/*`，在现有应用、服务、实例、业务域、环境、资产及执行模型中小步调整。Base owns 平台层、`system/*`、共享路由壳层和权限、审计基础设施。业务菜单和业务授权接线归 Ops。若最小实例证明问题出自共享路由/菜单壳，记录 Base 复现与版本依赖，由 Base 修复并通过正式 release 重建消费。范围限定常用 Kubernetes 资源及日常排障。

## 人工发现和验收

### 服务目录菜单和页面内容 P1

- 证据：`backend/modules/business/service/seed.go:37` 将父级及三个二级菜单注册到 `ServiceCatalog`；`frontend/src/modules/business/service/index.ts` 也注册对应路由；`ServiceCatalog.tsx:637` 使用内部 Tabs 导航。现有服务目录 nav smoke 预期右侧保留 Tabs，该断言需按新验收改写。重复入口可静态确认，打开后迅速返回属于人工观察，具体触发链需在真实菜单/动态注册与受限角色下录制。
- 实施：先录路由、菜单激活、权限加载与请求阶段，冻结父级落点。现有应用、服务、实例三个二级路由分别控制一个内容视图，复用列表、操作表单和跨实体的有意跳转。核实独立 `serviceinstance/ServiceInstanceList.tsx` 的实际可达性后再决定保留、路由兼容或合并。
- 验收：点击父级稳定展开或稳定进入实际可访问的默认子页。点击「应用」只显示应用列表和应用动作，「服务」「服务实例」同理。直接访问、刷新、前进后退、快速切换、慢加载和权限不足时，左侧激活态对应页面，页面无跳回、旧列表闪现或重复同级标签。通过菜单契约、授权/seed/i18n 检查与 1440px/390px 浏览器回归。

### 安装部署任务编排 P1（T13，关联 T22）

- 证据：`frontend/src/modules/business/deploy/template/DeployTemplateList.tsx:705` 使用 Form.List，已有步骤、依赖与条件字段；`deploy_template_service.go` 和 `task_preview_plan.go` 是保存/预览验证入口。T13 本地两提交覆盖顺序和部分反馈，T22 覆盖安装资产与执行器口径。
- 实施：核对定义、序列化、预览、快照与执行的真实顺序。先补严格 JSON/schema 校验、确定性依赖排序、跨步骤同名参数和全局/步骤作用域及优先级，再调整模板编辑与任务创建。区分基础元数据、步骤、参数和高级配置，任务沿模板/包→目标→参数→预览→确认走既有 ticket 和幂等机制。
- 验收：可用键盘调整步骤，保存回读、计划顺序和执行轨迹一致；循环、缺依赖、无效 JSON 可定位到字段/步骤；同名参数无意外覆盖，仅向声明的步骤注入参数。敏感值不回显，保留/替换语义可验证。覆盖旧模板、回滚父子关联、慢请求/重复点击、无权限、失败重试和已有安装包/执行器提示。

### 业务域与环境 P1

- 证据：`frontend/src/modules/business/bizscope/BizScopeDetail.tsx`、`EnvironmentList.tsx`、`HostBinding.tsx` 和 `backend/modules/business/bizscope/environment_service.go` 已有详情、环境、主机绑定和归属接口；T21 本地候选新增服务目录统计，原验证记录指出链接缺业务域筛选。报告 §4.8 为重点核实项。
- 实施：冻结业务域→环境→资产/应用→服务→实例的现有真实归属。业务域详情展示可访问的环境、资产、应用、服务、实例和部署对象，支持进入有业务域/环境上下文的列表；告警入口等真实关联和能力开关验收后接入。复用已有查询和 provider 能力，并用已有权限和后端资源范围检查约束汇总和绑定。
- 验收：用两个业务域和至少两个环境核实统计、详情和深链接过滤一致；用户可进入资产、应用、服务、实例或部署的相关视图。空列表、失败、不可访问和无关联各有明确状态；存在引用时停用/删除有明确保护，批量绑定冲突可定位。部署/文件分发选择器只采用已核实且支持的归属维度。

### Ops 业务表统一为 biz_ P1，L2 数据迁移

- 证据：`docs/designs/BUSINESS_MODELING_REVIEW_CHECKLIST.md:81` 要求 `biz_`；源码已确认至少 9 个 `obs_*` 名称：`obs_prometheus_datasource`、`obs_query_history`、`obs_saved_view`、`obs_query_owner_budget`、`obs_schema_capability`、`obs_alert_rule`、`obs_alert_event`、`obs_notification_channel`、`obs_notification_log`。`biz_observability_target` 已符合要求。出处为 `observability/*_model.go`、`query_expression.go`、`schema_readiness.go` 和业务迁移 `000037`、`000043`。人工所见库的实际表全集需再核对。
- 实施：先在本地或授权验收库查询 `information_schema`，列出 Ops 自有表、来源、历史/当前变体、目标名、索引、外键、视图、读写者及 feature flag。优先沿既有 `biz_observability_*` 风格拟定映射，逐一校验重名。保持已发布 SQL 字节，新增编号唯一的业务 up/down 迁移；同步 GORM、原生 SQL、schema readiness、测试、业务 overlay 声明和生成副本。对迁移后才启用功能的空库确定建表时机；对混合版本先设计停写切换或带时限的兼容方案。
- 验收：验证空库安装、含真实形态历史数据的升级、双旧/新表冲突时安全中止、重试、中途失败恢复和回滚。比对行数、主键、外键、索引、租户字段、唯一性、状态和业务读写。已发布的 `000037`、`000043` 与 Base 共享表字节不变。独立评审和恢复演练通过后再进入生产迁移门禁。

## 共用验证与评审

- 每个任务开工按候选 SHA 对照菜单/组件→API→权限/审计→服务/模型→测试，实测过的与计划验证分开记录。各 provider 任务提供能力开关、角色、配置环境、提交状态和最终观察状态的证据。
- UI 采用现有业务工作台/列表风格和 Base 组件，以内容层级、键盘和窄屏可操作为验收。按 Impeccable 检查桌面、窄屏、加载/空数据/错误/拒绝、危险确认和实际操作；本轮规划不产生新 UI 截图。
- 各候选记录定向测试、overlay/clean rebuild、菜单/权限/i18n、必要的 MySQL/Redis 与完整 Windows CGO race、前端检查和业务 smoke。L2 留下独立 review，最终功能/视觉由维护者验收，生产和门禁豁免单独处理。
