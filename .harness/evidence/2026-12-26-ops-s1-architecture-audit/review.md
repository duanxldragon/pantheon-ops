# 评审记录：2026-12-26-ops-s1-architecture-audit

## 评审状态

- 评审方式：实现代理只读验收自查（无独立 Reviewer 子代理可用，独立评审 gap 已记录；L1 只读架构审查）。
- 评审对象：S1 报告、问题清单、Backlog、任务包与命令记录。
- 评审范围：ARCH-001～010 覆盖度、代码证据准确性、是否以旧文档代替现状、是否触碰禁止范围、gap 是否显式。

## 核查结论

1. **代码为准**：模块清单、组合根顺序、依赖边、数据表访问、后台任务、前端守卫、迁移数量均来自当前 HEAD `07d54fdb` 的代码/配置扫描与读取；旧架构文档仅作对照并标出漂移（ARCH-F-05）。
2. **发现分级**：ARCH-F-01/02 为 P1 边界/耦合；ARCH-F-03～10 为 P2；每条附文件/行号或扫描事实；未发现 Go 包循环依赖或 P0 启动阻塞。
3. **黄金路径**：区分已有实现/历史证据/本轮未重跑/未验证（WinRM、ArgoCD provider、T19 cancel）；未虚构 E2E 结果。
4. **范围**：仅新增审查报告/Backlog/任务包/证据与 STATUS/TASK_INDEX 更新；未修改产品代码/DB/权限/i18n/Base，未重写 GraphStage/Deploy DAG。
5. **遗留**：P1/P2 为后续独立任务；迁移锁表/回滚深审登记为 ARCH-F-09/REL-006。

## Findings

| 编号      | 级别 | 说明                                                                                      | 处置                                               |
| --------- | ---- | ----------------------------------------------------------------------------------------- | -------------------------------------------------- |
| ARCH-F-01 | P1   | Observability 直接 import cmdb/host、bizscope 并直读 `biz_cmdb_host`/`biz_business_scope` | open — S3/S4 能力化修复                            |
| ARCH-F-02 | P1   | K8s 组合根与 install 持有具体 `*host.HostService`                                         | open — ARCH-010 裁决（能力化或批准有界适配器）     |
| ARCH-F-03 | P2   | BizScope 只读查询 3 张跨模块表做引用检查                                                  | open — 合并能力化或例外                            |
| ARCH-F-04 | P2   | OpsInit 工作台直读 5 张模块表                                                             | open — UX-002/聚合能力或 Ops-owned read-model 例外 |
| ARCH-F-05 | P2   | 2026-12-22 模块治理架构文档漂移                                                           | open — 文档同步                                    |
| ARCH-F-06 | P2   | 多副本任务协调/停止语义缺口                                                               | open — MOD-006/007                                 |
| ARCH-F-07 | P2   | Capability 契约矩阵文档缺口                                                               | open — ARCH-005 文档任务                           |
| ARCH-F-08 | P2   | ModuleGovernance/OpsInit 前端守卫例外待确认                                               | open — MOD-010 前确认                              |
| ARCH-F-09 | P2   | 迁移锁表/回滚/数据兼容未深审                                                              | open — REL-006/007/008                             |
| ARCH-F-10 | P2   | Deploy 仍 import cmdb 类型别名                                                            | open — 后续能力纯净度任务（非本阶段必须）          |

无未解决 P0；本审查交付通过，P1/P2 作为后续任务记录。

## Machine Readable

```json
{
  "taskId": "2026-12-26-ops-s1-architecture-audit",
  "reviewer": "Codebuff implementer read-only verification checklist with independent review gap recorded",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L1",
  "reviewType": "read-only-architecture-audit-checklist",
  "reviewedAt": "2026-12-26",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-26-ops-s1-architecture-audit/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-26-ops-s1-architecture-audit.task.md",
    "evidence": ".harness/evidence/2026-12-26-ops-s1-architecture-audit/commands.json",
    "reviewFile": ".harness/evidence/2026-12-26-ops-s1-architecture-audit/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-26-ops-s1-architecture-audit/plan.md",
      ".harness/tasks/2026-12-26-ops-s1-architecture-audit/EXECUTION_QUEUE.md"
    ]
  },
  "findings": [
    {
      "id": "ARCH-F-01",
      "severity": "P1",
      "status": "open",
      "area": "architecture/boundary",
      "issue": "Observability imports cmdb/host and bizscope directly and queries biz_cmdb_host and biz_business_scope tables.",
      "files": ["backend/modules/business/observability/observability.go"]
    },
    {
      "id": "ARCH-F-02",
      "severity": "P1",
      "status": "open",
      "area": "architecture/boundary",
      "issue": "K8s composition root and install package hold concrete *host.HostService from CMDB.",
      "files": [
        "backend/modules/business/k8s/k8s.go",
        "backend/modules/business/k8s/install/install.go"
      ]
    },
    {
      "id": "ARCH-F-03",
      "severity": "P2",
      "status": "open",
      "area": "architecture/data-ownership",
      "issue": "BizScope service performs read-only cross-module table reference checks on biz_application, biz_k8s_cluster, biz_deploy_task.",
      "files": ["backend/modules/business/bizscope/bizscope_service.go"]
    },
    {
      "id": "ARCH-F-04",
      "severity": "P2",
      "status": "open",
      "area": "architecture/data-ownership",
      "issue": "OpsInit dashboard provider directly reads five module tables for workbench aggregation.",
      "files": ["backend/modules/business/opsinit/dashboard_provider.go"]
    },
    {
      "id": "ARCH-F-05",
      "severity": "P2",
      "status": "open",
      "area": "documentation/drift",
      "issue": "Module governance architecture docs baseline 2026-12-22 still describe fixed k8s VMProbe direct table write and filedist cmdb import as open.",
      "files": ["docs/architecture/module-governance"]
    },
    {
      "id": "ARCH-F-06",
      "severity": "P2",
      "status": "open",
      "area": "runtime/background-jobs",
      "issue": "k8s/observability/argocd/deploy background tasks lack documented leader election/lease coordination; deploy reconciler has no custom stop callback.",
      "files": ["backend/modules/business/opsinit/opsinit.go"]
    },
    {
      "id": "ARCH-F-07",
      "severity": "P2",
      "status": "open",
      "area": "contracts/capability",
      "issue": "Capability catalog lacks unified version, idempotency, timeout and error-code compatibility matrix.",
      "files": ["backend/modules/business/capability"]
    },
    {
      "id": "ARCH-F-08",
      "severity": "P2",
      "status": "open",
      "area": "frontend/route-guard",
      "issue": "Frontend route guard covers 8 visible business module prefixes; ModuleGovernance and OpsInit internal pages are not guarded (exception to confirm).",
      "files": ["frontend/src/core/router/routeGuardRegistry.ts"]
    },
    {
      "id": "ARCH-F-09",
      "severity": "P2",
      "status": "open",
      "area": "database/migrations",
      "issue": "Lock risk, irreversible down migrations and data compatibility not reviewed line-by-line; deferred to REL-006/007/008.",
      "files": ["backend/pkg/database/migrations"]
    },
    {
      "id": "ARCH-F-10",
      "severity": "P2",
      "status": "open",
      "area": "architecture/tech-debt",
      "issue": "Deploy still imports cmdb package for compatibility type aliases and DeployCMDBCapability.",
      "files": ["backend/modules/business/deploy"]
    }
  ]
}
```
