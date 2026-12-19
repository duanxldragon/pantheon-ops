# CMDB 第一批（CMDB-01 + CMDB-02）Harness 拆解计划

来源任务书：`pantheon-ops/pantheon-ops-cmdb-phase1-taskbook.md`（v1.0，2026-12-19）。
基线：`main` `440ea0c099c8966cd0fac3e63bd36a79cafeae31`，Foundation `pantheon-base-v0.26.3`，`VERSION=0.26.3`。
执行原则：先审查再实施；不修改 Base；不重写既有 Host/Group/Label/CSV 架构；不新增重复时间字段；不扩展到 WebShell/SFTP/远程命令/巡检中心。

## 任务树

| 任务 ID                                  | 任务书批次                              | 交付                                                                                                | 依赖                    |
| ---------------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------- |
| `2026-12-19-ops-cmdb-phase1`             | 总控（第一至五部分）                    | 计划/队列、最终交付报告、状态与索引                                                                 | 四个子任务              |
| `2026-12-19-ops-cmdb-01-review`          | PR/提交批次 1 · CMDB-01                 | `docs/reviews/cmdb/CMDB-01-CURRENT-STATE-REVIEW.md`（12 节 + 缺陷分级 + CMDB-02 清单）              | 无                      |
| `2026-12-19-ops-cmdb-02-backend`         | PR/提交批次 2 · CMDB-02 A–F 后端/数据层 | Host 查询/排序/过滤、校验与乐观锁、CSV 预览与校验、审计、`host:import` preview 权限、单元/安全测试  | CMDB-01                 |
| `2026-12-19-ops-cmdb-02-frontend`        | PR/提交批次 3 · CMDB-02 B/C/D/E/G 前端  | 列表筛选/排序/预览/批量逐项反馈、详情生命周期与状态展示/操作、i18n、单测与 smoke                    | backend                 |
| `2026-12-19-ops-cmdb-02-acceptance`      | PR/提交批次 4 · 第三部分验收            | 本地真实 MySQL/后端/Playwright 回归、质量门禁、证据归档、独立只读评审核对                           | review/backend/frontend |
| `2026-12-19-ops-cmdb-115-e2e-acceptance` | 补充真机验收 · 115                      | 删除旧 115 主机后真实 115 全链路 E2E（含新增查询/预览/CAS 断言）与 CMDB smoke 13 用例、脱敏截图归档 | acceptance              |

## 任务书子任务映射

| 任务书子任务                  | 覆盖内容                                                                                                                                          | 落点                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| 2.3 A 主机列表与查询体验      | 关键字转义、连接/生命周期/来源/分组/标签过滤、后端分页与白名单排序、前端筛选/排序/空/错/加载态                                                    | backend + frontend + acceptance                    |
| 2.4 B 主机详情页信息组织      | 基础信息、资源归属、连接/观测时间、生命周期/创建更新时间、关联资源/监控卡片隔离；不伪造采集模型                                                   | frontend + review                                  |
| 2.5 C 创建/编辑/生命周期      | 后端权威校验、IP/端口/长度、唯一性保持（IP per tenant，hostname 非全局唯一）、`expectedStateVersion` CAS、软删除/引用检查、前端分配/维护/退役确认 | backend + frontend                                 |
| 2.6 D 分组与标签体验复核      | Group 动态条件/删除约束、Label 引用删除约束、主机编辑标签、列表按组/标签过滤、详情展示                                                            | backend + frontend（复用既有 Group/Label，不重写） |
| 2.7 E CSV 导入导出复核补全    | 模板、上传、解析校验、预览、错误行、确认导入、结果反馈、行列/大小上限、BOM、公式注入转义、权限与 DataScope 过滤                                   | backend + frontend                                 |
| 2.8 F 批量操作边界            | 仅现有低风险批量删除；逐项结果反馈；不扩展批量远程命令                                                                                            | frontend + backend                                 |
| 2.9 G 菜单/权限/i18n/设计系统 | 复用既有 22 个权限键；preview 归入 `business:cmdb:host:import`；5 locale + fallback 同步；复用 Base/现有组件与 CSS token                          | backend + frontend                                 |

## 明确不做（Out）

- WebShell/xterm.js/WebSocket SSH、主机文件浏览/上传/下载/删除、交互式或批量远程命令、巡检中心/DSL。
- FileDist/Deploy/K8s/Observability 功能扩展；Agent/堡垒机/录像/回放；云厂商/OpenStack/VMware 自动发现；Pod→Node→VM 全量拓扑；全屏拓扑/工作流/ITSM。
- 将 SSH/SFTP/任务执行迁入 Base；提前拆分公共仓库/微服务；新增第二套 UI 组件库或大型状态管理框架。
- 删除既有 API/字段/迁移/权限点/路由；降低测试或安全门禁；mock 替代真实 API。
- 凭据基础设施独立化（D-07）与独立采集运行模型（D-08）：作为后续任务，不在本批次大规模重写。

## 风险与受控边界

- 凭据解析适配器仍经 `opsinit/cmdb_credential_adapter.go` 委托 Deploy；CMDB 包内不新增 Deploy import，保留最小 `CredentialResolver` 契约并在审查报告登记架构债。
- 采集失败摘要/独立采集模型缺失：按任务书不新增重复时间字段，登记 D-08。
- `trustNewHostKey` 显式刷新 pin 指纹保持既有兼容，默认路径 fail-closed；登记 D-09。
- 115 真实 SSH 采集沿用既有 evidence（2026-12-17 / 2026-12-18）；本批次用本地真实 MySQL 集成测试 + 本地运行后端 + Playwright smoke 验收。
