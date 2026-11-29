# 安装包、模板与执行器能力一致性

先读[父计划](../2026-11-20-ops-review-remediation/plan.md)、[本包task packet](../../../docs/harness/tasks/2026-11-25-ops-install-assets-executor-consistency.task.md)、[manifest](./manifest.json)与[状态](./STATUS.md)。

本包负责人为安装部署负责人。开工时记录实际commit、未提交改动与前置合同，核实来源发现是否仍存在，按task packet的实施步骤、验收与验证执行。

协同包：2026-11-20-ops-review-delivery-and-closeout、2026-11-20-ops-deploy-template-and-task-experience。共享文件冲突按父计划串行交接。

执行验证时创建 `.harness/evidence/2026-11-25-ops-install-assets-executor-consistency/commands.json`、`summary.md`、真实`review.md`，并同步manifest和task packet的Review File。

缺环境/provider/凭据记录实际gap。安全可逆步骤自主完成，维护者负责范围偏好、门禁策略与最终功能/视觉验收。
