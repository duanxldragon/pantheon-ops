# 开发任务表

[交接入口](HANDOFF.md) · [工作包](EXECUTION_QUEUE.md) · [缺口](GAPS.md) · [动态状态](../../TASK_INDEX.md)

点击编号读取任务卡。前置指必须已完成的直接依赖，001 为已交付的离线检查。分支汇合时必须全部通过。

| 编号                                                                           | 排期 | 责任模块         | 子任务                 | 前置                                              |
| ------------------------------------------------------------------------------ | ---- | ---------------- | ---------------------- | ------------------------------------------------- |
| [KUB-01-01](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-01-01.task.md) | P0   | k8s              | 正式名称与多语言资源   | 无                                                |
| [KUB-01-02](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-01-02.task.md) | P0   | k8s              | 菜单与存量覆盖迁移     | KUB-01-01                                         |
| [KUB-02-01](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-02-01.task.md) | P0   | modulegovernance | 模块依赖与所有权       | KUB-01-02                                         |
| [KUB-02-02](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-02-02.task.md) | P0   | modulegovernance | 停用与重启保护         | KUB-02-01                                         |
| [KUB-02-03](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-02-03.task.md) | P0   | modulegovernance | 最小与反向组合         | KUB-02-02                                         |
| [KUB-03-01](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-03-01.task.md) | P0   | k8s              | 节点登记和来源         | KUB-02-03                                         |
| [KUB-03-02](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-03-02.task.md) | P0   | k8s              | 连接和节点身份         | KUB-03-01                                         |
| [KUB-03-03](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-03-03.task.md) | P0   | k8s              | 系统与网络预检         | KUB-03-02                                         |
| [KUB-03-04](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-03-04.task.md) | P0   | k8s              | 离线介质制作           | KUB-03-03                                         |
| [KUB-03-05](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-03-05.task.md) | P0   | k8s              | 介质入库和预载         | KUB-03-04                                         |
| [KUB-04-01](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-04-01.task.md) | P0   | k8s              | 创建入口和草稿         | KUB-03-05                                         |
| [KUB-04-02](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-04-02.task.md) | P0   | k8s              | 节点角色与容量         | KUB-04-01                                         |
| [KUB-04-03](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-04-03.task.md) | P0   | k8s              | 网络与存储规划         | KUB-04-02                                         |
| [KUB-04-04](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-04-04.task.md) | P0   | k8s              | 仓库与扩展选择         | KUB-04-03                                         |
| [KUB-04-05](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-04-05.task.md) | P0   | k8s              | 预检与二次确认         | KUB-04-04                                         |
| [KUB-05-01](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-05-01.task.md) | P0   | k8s              | 安装任务持久化         | KUB-04-05                                         |
| [KUB-05-02](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-05-02.task.md) | P0   | k8s              | 调度与租约             | KUB-05-01                                         |
| [KUB-05-03](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-05-03.task.md) | P0   | k8s              | 运行时准备             | KUB-05-02                                         |
| [KUB-05-04](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-05-04.task.md) | P0   | k8s              | 首控制面初始化         | KUB-05-03                                         |
| [KUB-05-05](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-05-05.task.md) | P0   | k8s              | 网络插件与工作节点加入 | KUB-05-04                                         |
| [KUB-05-06](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-05-06.task.md) | P0   | k8s              | 任务恢复与取消         | KUB-05-05                                         |
| [KUB-06-01](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-06-01.task.md) | P0   | k8s              | 集群基础验收           | KUB-05-06                                         |
| [KUB-06-02](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-06-02.task.md) | P0   | k8s              | 扩展安装与复检         | KUB-06-01                                         |
| [KUB-06-03](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-06-03.task.md) | P0   | k8s              | 命名空间初始化         | KUB-06-02                                         |
| [KUB-06-04](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-06-04.task.md) | P0   | k8s              | 分层交付报告           | KUB-06-03                                         |
| [KUB-07-01](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-07-01.task.md) | P0   | k8s              | 原生镜像仓库引用       | KUB-02-03                                         |
| [KUB-07-02](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-07-02.task.md) | P0   | k8s              | 真实拉取验证           | KUB-07-01                                         |
| [KUB-07-03](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-07-03.task.md) | P0   | k8s              | 轮换与解除绑定         | KUB-07-02                                         |
| [KUB-08-01](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-08-01.task.md) | P1   | k8s              | 工作负载统一操作       | 009-03                                            |
| [KUB-08-02](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-08-02.task.md) | P1   | k8s              | 网络与入口资源         | KUB-08-01                                         |
| [KUB-08-03](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-08-03.task.md) | P1   | k8s              | 配置和存储运维         | KUB-08-02                                         |
| [KUB-08-04](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-08-04.task.md) | P1   | k8s              | 终端与实时日志         | KUB-08-03                                         |
| [KUB-08-05](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-08-05.task.md) | P1   | k8s              | 扩展资源与权限         | KUB-08-04                                         |
| [KUB-08-06](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-08-06.task.md) | P1   | k8s              | Helm 仓库与目录        | KUB-08-05                                         |
| [KUB-08-07](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-08-07.task.md) | P1   | k8s              | Helm 发布生命周期      | KUB-08-06                                         |
| [KUB-09-01](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-09-01.task.md) | P1   | k8s              | 高可用入口和控制面     | KUB-06-04                                         |
| [KUB-09-02](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-09-02.task.md) | P1   | k8s              | etcd 仲裁保护          | KUB-09-01                                         |
| [KUB-09-03](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-09-03.task.md) | P1   | k8s              | 节点扩缩与维护         | KUB-09-02                                         |
| [KUB-09-04](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-09-04.task.md) | P1   | k8s              | 退役与销毁保护         | KUB-09-03                                         |
| [KUB-10-01](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-10-01.task.md) | P2   | k8s              | 替代范围盘点           | KUB-08-07、013-04、014-05                         |
| [KUB-10-02](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-10-02.task.md) | P2   | k8s              | 只读并行核验           | KUB-10-01                                         |
| [KUB-10-03](../../../docs/harness/tasks/2026-12-30-ops-plan-kub-10-03.task.md) | P2   | k8s              | 切换与回退演练         | KUB-10-02                                         |
| [002-01](../../../docs/harness/tasks/2026-12-30-ops-plan-002-01.task.md)       | P0   | bizscope         | 项目环境授权读取       | 001                                               |
| [002-02](../../../docs/harness/tasks/2026-12-30-ops-plan-002-02.task.md)       | P0   | bizscope         | 简易模式与默认空间     | 002-01                                            |
| [002-03](../../../docs/harness/tasks/2026-12-30-ops-plan-002-03.task.md)       | P0   | bizscope         | 历史引用盘点           | 002-02                                            |
| [002-04](../../../docs/harness/tasks/2026-12-30-ops-plan-002-04.task.md)       | P0   | bizscope         | 兼容迁移与回滚         | 002-03                                            |
| [003-01](../../../docs/harness/tasks/2026-12-30-ops-plan-003-01.task.md)       | P0   | components       | 组件定义与版本         | 002-04                                            |
| [003-02](../../../docs/harness/tasks/2026-12-30-ops-plan-003-02.task.md)       | P0   | components       | 实例登记与接管         | 003-01                                            |
| [003-03](../../../docs/harness/tasks/2026-12-30-ops-plan-003-03.task.md)       | P0   | components       | 共享与授权             | 003-02                                            |
| [003-04](../../../docs/harness/tasks/2026-12-30-ops-plan-003-04.task.md)       | P0   | components       | 依赖影响与退出         | 003-03                                            |
| [004-01](../../../docs/harness/tasks/2026-12-30-ops-plan-004-01.task.md)       | P0   | deploy           | 事实采集与计划版本     | 003-04                                            |
| [004-02](../../../docs/harness/tasks/2026-12-30-ops-plan-004-02.task.md)       | P0   | deploy           | 蓝图版本与复制         | 004-01                                            |
| [004-03](../../../docs/harness/tasks/2026-12-30-ops-plan-004-03.task.md)       | P0   | deploy           | 蓝图交换与参数覆盖     | 004-02                                            |
| [004-04](../../../docs/harness/tasks/2026-12-30-ops-plan-004-04.task.md)       | P0   | deploy           | 项目环境交付预览       | 004-03                                            |
| [004-05](../../../docs/harness/tasks/2026-12-30-ops-plan-004-05.task.md)       | P0   | deploy           | 漂移与重新初始化       | 004-04                                            |
| [005-01](../../../docs/harness/tasks/2026-12-30-ops-plan-005-01.task.md)       | P0   | components       | Harbor 安装与接入      | 004-05                                            |
| [005-02](../../../docs/harness/tasks/2026-12-30-ops-plan-005-02.task.md)       | P0   | components       | 项目与策略             | 005-01                                            |
| [005-03](../../../docs/harness/tasks/2026-12-30-ops-plan-005-03.task.md)       | P0   | components       | 拉取与发布身份         | 005-02                                            |
| [005-04](../../../docs/harness/tasks/2026-12-30-ops-plan-005-04.task.md)       | P0   | components       | 凭据滚动更新           | 005-03                                            |
| [006-01](../../../docs/harness/tasks/2026-12-30-ops-plan-006-01.task.md)       | P0   | components       | Nacos 安装与接入       | 004-05                                            |
| [006-02](../../../docs/harness/tasks/2026-12-30-ops-plan-006-02.task.md)       | P0   | components       | 空间与配置分组         | 006-01                                            |
| [006-03](../../../docs/harness/tasks/2026-12-30-ops-plan-006-03.task.md)       | P0   | components       | 运行与发布账号         | 006-02                                            |
| [006-04](../../../docs/harness/tasks/2026-12-30-ops-plan-006-04.task.md)       | P0   | components       | 身份轮换与恢复         | 006-03                                            |
| [007-01](../../../docs/harness/tasks/2026-12-30-ops-plan-007-01.task.md)       | P0   | k8s              | Harbor 到原生绑定      | 005-04、KUB-07-03                                 |
| [007-02](../../../docs/harness/tasks/2026-12-30-ops-plan-007-02.task.md)       | P0   | k8s              | 轮换与解绑联动         | 007-01                                            |
| [008-01](../../../docs/harness/tasks/2026-12-30-ops-plan-008-01.task.md)       | P0   | deploy           | 交付编排与续跑         | 006-04、007-02                                    |
| [008-02](../../../docs/harness/tasks/2026-12-30-ops-plan-008-02.task.md)       | P0   | deploy           | 应用依赖与上线         | 008-01                                            |
| [008-03](../../../docs/harness/tasks/2026-12-30-ops-plan-008-03.task.md)       | P0   | deploy           | 健康验证与回退         | 008-02                                            |
| [008-04](../../../docs/harness/tasks/2026-12-30-ops-plan-008-04.task.md)       | P0   | deploy           | 操作中心与报告         | 008-03                                            |
| [009-01](../../../docs/harness/tasks/2026-12-30-ops-plan-009-01.task.md)       | P0   | k8s              | 已有集群接入           | KUB-02-03                                         |
| [009-02](../../../docs/harness/tasks/2026-12-30-ops-plan-009-02.task.md)       | P0   | k8s              | 资源浏览与授权         | 009-01                                            |
| [009-03](../../../docs/harness/tasks/2026-12-30-ops-plan-009-03.task.md)       | P0   | k8s              | 事件日志与诊断         | 009-02                                            |
| [010-01](../../../docs/harness/tasks/2026-12-30-ops-plan-010-01.task.md)       | P1   | observability    | 预置监控看板           | 008-04、009-03                                    |
| [010-02](../../../docs/harness/tasks/2026-12-30-ops-plan-010-02.task.md)       | P1   | observability    | 国产数据库指标         | 010-01                                            |
| [010-03](../../../docs/harness/tasks/2026-12-30-ops-plan-010-03.task.md)       | P1   | observability    | 告警与变更关联         | 010-02                                            |
| [010-04](../../../docs/harness/tasks/2026-12-30-ops-plan-010-04.task.md)       | P1   | observability    | 巡检模板与调度         | 010-03                                            |
| [010-05](../../../docs/harness/tasks/2026-12-30-ops-plan-010-05.task.md)       | P1   | observability    | 整改复检与报告         | 010-04                                            |
| [011-01](../../../docs/harness/tasks/2026-12-30-ops-plan-011-01.task.md)       | P0   | deploy           | 裸机基线与磁盘         | KUB-06-04                                         |
| [011-02](../../../docs/harness/tasks/2026-12-30-ops-plan-011-02.task.md)       | P0   | deploy           | 离线软件源             | 011-01                                            |
| [011-03](../../../docs/harness/tasks/2026-12-30-ops-plan-011-03.task.md)       | P0   | deploy           | 蓝图断网建群           | 011-02                                            |
| [012-01](../../../docs/harness/tasks/2026-12-30-ops-plan-012-01.task.md)       | P1   | components       | Redis 安装与接管       | 008-04                                            |
| [012-02](../../../docs/harness/tasks/2026-12-30-ops-plan-012-02.task.md)       | P1   | components       | Redis 初始化与权限     | 012-01                                            |
| [012-03](../../../docs/harness/tasks/2026-12-30-ops-plan-012-03.task.md)       | P1   | components       | Redis 备份与恢复       | 012-02                                            |
| [012-04](../../../docs/harness/tasks/2026-12-30-ops-plan-012-04.task.md)       | P1   | components       | Redis 生命周期         | 012-03                                            |
| [012-05](../../../docs/harness/tasks/2026-12-30-ops-plan-012-05.task.md)       | P1   | components       | MySQL 安装与接管       | 012-04                                            |
| [012-06](../../../docs/harness/tasks/2026-12-30-ops-plan-012-06.task.md)       | P1   | components       | MySQL 初始化与权限     | 012-05                                            |
| [012-07](../../../docs/harness/tasks/2026-12-30-ops-plan-012-07.task.md)       | P1   | components       | MySQL 备份与恢复       | 012-06                                            |
| [012-08](../../../docs/harness/tasks/2026-12-30-ops-plan-012-08.task.md)       | P1   | components       | MySQL 生命周期         | 012-07                                            |
| [012-09](../../../docs/harness/tasks/2026-12-30-ops-plan-012-09.task.md)       | P1   | components       | MinIO 安装与接管       | 012-08                                            |
| [012-10](../../../docs/harness/tasks/2026-12-30-ops-plan-012-10.task.md)       | P1   | components       | MinIO 初始化与权限     | 012-09                                            |
| [012-11](../../../docs/harness/tasks/2026-12-30-ops-plan-012-11.task.md)       | P1   | components       | MinIO 备份与恢复       | 012-10                                            |
| [012-12](../../../docs/harness/tasks/2026-12-30-ops-plan-012-12.task.md)       | P1   | components       | MinIO 生命周期         | 012-11                                            |
| [013-01](../../../docs/harness/tasks/2026-12-30-ops-plan-013-01.task.md)       | P1   | k8s              | 集群版本升级           | 011-03、KUB-09-04                                 |
| [013-02](../../../docs/harness/tasks/2026-12-30-ops-plan-013-02.task.md)       | P1   | k8s              | 证书维护               | 013-01                                            |
| [013-03](../../../docs/harness/tasks/2026-12-30-ops-plan-013-03.task.md)       | P1   | k8s              | etcd 灾备              | 013-02                                            |
| [013-04](../../../docs/harness/tasks/2026-12-30-ops-plan-013-04.task.md)       | P1   | k8s              | 应用灾备               | 013-03                                            |
| [014-01](../../../docs/harness/tasks/2026-12-30-ops-plan-014-01.task.md)       | P0   | modulegovernance | 平台离线安装           | 008-04、009-03、011-03                            |
| [014-02](../../../docs/harness/tasks/2026-12-30-ops-plan-014-02.task.md)       | P0   | modulegovernance | 平台备份与恢复         | 014-01                                            |
| [014-03](../../../docs/harness/tasks/2026-12-30-ops-plan-014-03.task.md)       | P0   | modulegovernance | 平台升级与回退         | 014-02                                            |
| [014-04](../../../docs/harness/tasks/2026-12-30-ops-plan-014-04.task.md)       | P0   | modulegovernance | 离线授权与续期         | 014-03                                            |
| [014-05](../../../docs/harness/tasks/2026-12-30-ops-plan-014-05.task.md)       | P0   | modulegovernance | 组合交付与资源核算     | 014-04                                            |
| [015-01](../../../docs/harness/tasks/2026-12-30-ops-plan-015-01.task.md)       | P2   | modulegovernance | 信创兼容与容量         | 010-05、011-03、012-12、013-04、014-05、KUB-10-03 |
| [015-02](../../../docs/harness/tasks/2026-12-30-ops-plan-015-02.task.md)       | P2   | modulegovernance | 商业交付清单           | 015-01                                            |
| [015-03](../../../docs/harness/tasks/2026-12-30-ops-plan-015-03.task.md)       | P2   | modulegovernance | 客户文档与诊断         | 015-02                                            |
| [015-04](../../../docs/harness/tasks/2026-12-30-ops-plan-015-04.task.md)       | P2   | modulegovernance | 旧能力退役演练         | 015-03                                            |
| [015-05](../../../docs/harness/tasks/2026-12-30-ops-plan-015-05.task.md)       | P2   | modulegovernance | 试点签收与维护         | 015-04                                            |
