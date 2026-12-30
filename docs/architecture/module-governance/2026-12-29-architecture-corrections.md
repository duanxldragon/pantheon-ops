---
title: Ops 模块治理架构勘误与当前状态
doc_type: Assessment
layer: business/*
status: Active
updated_at: 2026-12-29
linked_contracts:
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - docs/architecture/module-governance/module-dependency-matrix.md
  - docs/architecture/module-governance/module-inventory.md
  - docs/architecture/module-governance/capability-contract-matrix.md
---

# Ops 模块治理架构勘误与当前状态

本页是 `docs/architecture/module-governance/*` 历史基线文档的追加勘误，不改写历史审查结论。历史文档仍保留当时的取证快照；判断当前 HEAD 时以本页和 capability 契约矩阵为准。

## ARCH-F-03 / ARCH-F-04 状态

| 问题                                                                       | 当前状态               | 当前合同与证据                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ARCH-F-03：BizScope 直接读取 Applications/K8s/Deploy 私有表                | **已关闭（NEXT-201）** | `BizScopeReferenceReader`；Applications、K8s、Deploy owner 实现；组合根统一注入；缺能力 fail-closed。见 `backend/modules/business/bizscope/bizscope_service.go`、`backend/modules/business/capability/capability.go`、NEXT-201 evidence。                                 |
| ARCH-F-04：OpsInit dashboard 直接读取五个业务私有表                        | **已关闭（NEXT-202）** | Observability、K8s、Deploy、FileDist、ArgoCD 提供 owner-side dashboard aggregate；OpsInit 只依赖命名能力并保留零计数兼容。见 `backend/modules/business/opsinit/dashboard_provider.go`、NEXT-202 evidence。                                                                |
| ARCH-F-10：Deploy 直接 import `business/cmdb` 使用类型别名/构造 capability | **已关闭（NEXT-204）** | Deploy 生产代码 0 个 `deploy -> cmdb` import；DTO/接口/错误统一消费 `business/capability`；发现路径使用 `DeployReadCapabilityBinder.BindReadDatabase` 非锁读绑定；CMDB 兼容 alias 保留。见 `backend/modules/business/capability/target_selection.go`、NEXT-204 evidence。 |

## ARCH-F-05 文档漂移处理

- K8s VMProbe 已经通过 `CMDBHostDiscoveryCapability` 读取和回写连通性；`k8s/sync/infra_adapters.go` 不再持有 CMDB 表或 HostService。
- FileDist 的目标选择已经通过 `business/capability.TargetSelectionCapability` 装配；历史“直接 import cmdb”描述仅保留在旧快照中。
- Observability 的 host/bizscope 集成使用 `CMDBHostReader`、`BizScopeReader`；历史私表读取描述不代表当前代码。
- Deploy 已在 NEXT-204 关闭 ARCH-F-10：生产代码不再 import `business/cmdb`，统一使用 `business/capability` 合同；CMDB 侧历史类型 alias 继续保留兼容。

## 文档使用规则

1. 历史基线文件的 `HEAD`、行号和“当前仍存在”描述不得直接作为当前架构事实。
2. 新任务引用模块治理文档时，必须同时引用本页和 `capability-contract-matrix.md`。
3. 新 capability 需要登记 owner、消费者、租户范围、错误合同、超时/取消和幂等语义；实现证据以代码与测试为准。
