# Pantheon Ops document index

Current execution: [remediation plan](../.harness/tasks/2026-11-20-ops-review-remediation/plan.md), [task index](../.harness/TASK_INDEX.md) and [status](../.harness/STATUS.md). The archived pilot plan remains a historical residual source.

Chinese primary index: [README.md](./README.md)

Ops owns business designs, business acceptance and local inheritance guidance. Platform and system-domain rules remain in the [Base documentation](../../pantheon-base/docs/README.md).

Ops currently consumes the official Base release `pantheon-base-v0.26.11` (commit `8045a309379e034c913a47c4678f073c44fd3a10`); the authoritative lock and shared-file digests are in [`foundation-release.lock.json`](../foundation-release.lock.json), and the current product version is `0.26.11`.

## Current delivery

[Environment delivery design (Chinese)](./designs/BUSINESS_ENVIRONMENT_DELIVERY.md) · [Kubernetes delivery backlog (Chinese)](../.harness/tasks/2026-12-30-ops-delivery-001/EXECUTION_QUEUE.md)

The November 16 pilot is archived under its original scope. Open acceptance and residual work are tracked by the current remediation manifests.

- [Pilot delivery plan](../.harness/archive/2026-11/tasks/2026-11-16-ops-pilot-delivery/plan.md): six required core packages and four conditional extensions; the archived execution plan for its original scope.
- [Execution queue](../.harness/archive/2026-11/tasks/2026-11-16-ops-pilot-delivery/EXECUTION_QUEUE.md), [task status](../.harness/STATUS.md), [archive index](../.harness/ARCHIVE.md) and [task packet entry](./harness/tasks/README.md).
- [Inheritance](./PROJECT_INHERITANCE.en.md) and [TASK_PACKET_OPS_TEMPLATE.md](./TASK_PACKET_OPS_TEMPLATE.md) ([English companion](./TASK_PACKET_OPS_TEMPLATE.en.md)) for business work and `base -> ops` sync.
- [Business functional design](./designs/BUSINESS_FUNCTIONAL_DESIGN.md), [target architecture](./designs/BUSINESS_TARGET_ARCHITECTURE_DESIGN.md), [QA acceptance plan](./designs/BUSINESS_QA_ACCEPTANCE_PLAN.md), [test plan](./designs/BUSINESS_TEST_PLAN.md) and [error semantics](./designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md).

## Historical references

- [Development estimate](./designs/BUSINESS_DEVELOPMENT_PLAN.md) and [August V1 checklist](./V1_RELEASE_CHECKLIST.md) have been superseded by the current delivery plan. Historical checkmarks are not acceptance of the current candidate.
- [V1.0 readiness review](./audits/v1.0/pantheon-ops_v1.0冻结前综合评审报告.md) and [business-flow review](./audits/v1.0/pantheon-ops_v1.0业务模块关联性与闭环检查报告.md).
- V1.2 historical designs: [part one](../.harness/v1.2-docs/V1.2_COMPLETE_DESIGN.md), [part two](../.harness/v1.2-docs/V1.2_COMPLETE_DESIGN_PART2.md), [part three](../.harness/v1.2-docs/V1.2_COMPLETE_DESIGN_PART3.md). These do not establish delivered capabilities.

## 按需方法参考

以下是继承与方法维护的索引；普通业务任务按当前任务路由读取。Inherited shell references describe the locked Base snapshot; active method policy uses the explicit receipt.

- [Inherited shell contract](./harness/HARNESS_ENGINEERING_CONTRACT.md)
- [Inherited method playbook](./harness/HARNESS_METHOD_PLAYBOOK.md)
- [patterns/README.md](../../pantheon-harness/patterns/README.md)
- [patterns/harness-core-model.md](../../pantheon-harness/patterns/harness-core-model.md)
- [patterns/harness-coverage-model.md](../../pantheon-harness/patterns/harness-coverage-model.md)
- [patterns/harness-template-taxonomy.md](../../pantheon-harness/patterns/harness-template-taxonomy.md)
- [patterns/tool-adapter-matrix.md](../../pantheon-harness/patterns/tool-adapter-matrix.md)
- [patterns/method-playbook.md](../../pantheon-harness/patterns/method-playbook.md)
- [patterns/execution-guardrails.md](../../pantheon-harness/patterns/execution-guardrails.md)
- [patterns/context-engineering-protocol.md](../../pantheon-harness/patterns/context-engineering-protocol.md)
