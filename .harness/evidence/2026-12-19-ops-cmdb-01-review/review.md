# 2026-12-19-ops-cmdb-01-review 独立只读评审

Reviewer: Independent read-only reviewer subagent (general agent, session ses_d71ff007bffeXEgpOK4zqixGXD)

## Review Rounds

- Round 1: changes requested. Reviewer flagged premature evidence/review provenance and claim timing (full unit/smoke evidence must correspond to final run), plus 8 P2 product items.
- Round 2: after correcting evidence alignment and fixing the reviewer's P2 findings, verdict approved with documented P2 follow-up. Remaining minor P2 (batch-delete labels/reason translation, permission-denied preview wording, duplicate request error toast) were fixed and frontend type-check/eslint/unit/build + smoke rerun.

## Findings

- P1（resolved）：审查确认 Host 列表缺少后端排序/扩展过滤且 LIKE 未转义、更新无乐观锁与字段校验、CSV 无预览/逐行校验、CRUD 审计缺失、详情无生命周期操作入口、批量删除无逐项反馈；均已映射为 CMDB-02 D-01～D-06 并由后续任务关闭。
- P2（documented）：凭据解析适配器仍经 `opsinit/cmdb_credential_adapter.go` 委托 Deploy 服务（D-07）；无独立采集运行/失败摘要模型（D-08）；`trustNewHostKey` 独立权限/审计（D-09）；生命周期 assigned→maintenance→retire 语义保持（D-10）；无批量标签/分组调整 API（D-11）；前端多余 list 权限声明（D-12）；历史错误 key 未重命名（D-13）。
- 未发现 P0 越权、凭据明文响应或指纹默认跳过路径；审查阶段未修改业务代码。

## Verified

- 基线与代码路径：`main` `440ea0c099c8966cd0fac3e63bd36a79cafeae31`，审查报告引用具体 `host_*.go`/`group_*.go`/`label_*.go`、`permission_routes.go`、`opsinit/cmdb_credential_adapter.go`、`deploy/deploy_credential.go`、前端 `CmdbHostList/Detail/Form` 与既有测试/evidence。
- 模型语义：`LifecycleState`/`ConnectivityState`/`ConnectivityObservedAt`/`SourceType` 分离，无重复时间字段；`Status` 兼容投影。
- 权限与租户：`TenantScopedBusinessGroup` + `Scoper` + `WithDataScope` 双层校验；22 个有效权限 key 与路由模板边界一致。
- 凭据与 SSH：fail-closed 指纹校验、context 超时/关闭、错误脱敏；依赖表确认 CMDB 不依赖 FileDist，Deploy 依赖仅出现在 opsinit 装配适配器。

## Residual Risks

- 真机 115 实测沿用既有 evidence，未在审查阶段重复执行。
- D-07～D-13 为显式登记的后续任务，不阻塞本批次主机资产管理补全。

## Verdict

**Approved with documented P2 follow-up.** CMDB-01 审查报告满足交付与边界要求，可作为 CMDB-02 实施基线。

## Machine Readable

```json
{
  "taskId": "2026-12-19-ops-cmdb-01-review",
  "reviewer": "Independent read-only reviewer subagent (general agent, session ses_d71ff007bffeXEgpOK4zqixGXD)",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "independent-read-only-subagent",
  "reviewedAt": "2026-12-19",
  "findings": [
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "CMDB-01 confirmed list/sort/filter, validation/CAS, CSV preview, audit, lifecycle UI and batch feedback gaps mapped to CMDB-02 D-01..D-06"
    },
    {
      "severity": "P2",
      "status": "documented",
      "summary": "Credential resolver adapter still delegates to Deploy service via opsinit (D-07); deferred to independent credential infrastructure task"
    },
    {
      "severity": "P2",
      "status": "documented",
      "summary": "No independent collection run/error summary model (D-08); retained per no-duplicate-timestamp constraint"
    },
    {
      "severity": "P2",
      "status": "documented",
      "summary": "Retained D-09..D-13: trustNewHostKey audit, lifecycle semantics, batch label/group API, legacy permission declarations, legacy error key prefixes"
    }
  ],
  "verified": {
    "baselineMainCommit": "440ea0c099c8966cd0fac3e63bd36a79cafeae31",
    "foundationVersion": "pantheon-base-v0.26.3",
    "reportPath": "docs/reviews/cmdb/CMDB-01-CURRENT-STATE-REVIEW.md",
    "sections": 12,
    "p0Findings": 0,
    "businessCodeModifiedDuringReview": false,
    "baseRepositoryModified": false,
    "tenantDataScopeEscalationFound": false,
    "credentialPlaintextLeakFound": false,
    "fileDistDependencyFound": false
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-19-ops-cmdb-01-review/manifest.json",
    "evidence": ".harness/evidence/2026-12-19-ops-cmdb-01-review/commands.json",
    "reviewFile": ".harness/evidence/2026-12-19-ops-cmdb-01-review/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-19-ops-cmdb-phase1/plan.md",
      ".harness/tasks/2026-12-19-ops-cmdb-phase1/EXECUTION_QUEUE.md"
    ]
  }
}
```
