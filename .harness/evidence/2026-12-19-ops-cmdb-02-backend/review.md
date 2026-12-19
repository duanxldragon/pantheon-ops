# 2026-12-19-ops-cmdb-02-backend 独立只读评审

Reviewer: Independent read-only reviewer subagent (general agent, session ses_d71ff007bffeXEgpOK4zqixGXD)

## Review Rounds

- Round 1: changes requested (evidence provenance/claim timing; P2 product findings).
- Round 2: verdict approved with documented P2 follow-up; all backend P2 findings verified fixed: Preview failed counts distinct failed rows, import OS normalization, IPv6 JoinHostPort dial address, Export preserves common.param_invalid.

## Findings

- P1（resolved）：Host 列表过滤/排序改为服务端共享实现，排序字段走白名单映射且非法值返回 `common.param_invalid`；关键字 `EscapeLikePattern`；分组过滤经租户/DataScope 查询后再按条件链匹配，跨租户 group id 返回 `cmdbgroup.not_found`。
- P1（resolved）：创建/更新统一规范化与校验（`netip.ParseAddr`、端口范围、长度、非负资源、重复标签）；`Update` 支持 `expectedStateVersion` CAS 并递增 `state_version`，过期返回 `cmdbhost.state.stale`。
- P1（resolved）：`Preview`/`Import` 共用 `prepareHostImport`，预览不写库、仅统计无错误行；导入写库校验一致并同步 lifecycle/connectivity；`Export` 复用列表过滤/排序；`impexp.ErrTooManyRows` 映射 `import.error.too_many_rows`。
- P1（resolved）：preview 路由绑定既有 `business:cmdb:host:import`；22 个 CMDB 权限 key 与路由模板边界测试通过；Host/Group/Label CRUD 审计元数据补齐。
- P2（documented）：D-07 凭据适配器仍委托 Deploy；D-08 无独立采集运行模型；D-09～D-13 保持显式登记；本任务未新增 migration/权限点。

## Verified

- `go test -count=1 ./modules/business/cmdb/...` 与 `CGO_ENABLED=1 go test -race -count=1 ./modules/business/cmdb/...` 四包通过（本地真实 MySQL）。
- 新增 `host_phase1_search_test.go` 覆盖过滤/排序白名单/分组/跨租户与 DataScope/字段校验/CAS/预览不落库/导入校验/导出过滤；`TestHostPermissionRoutesKeepListAndCSVActionsSeparate`、`TestCMDBRegisteredActionsDoNotGrantOtherEndpoints` 通过。
- 仅修改 `backend/modules/business/cmdb/**`；未触碰 Base、Deploy/FileDist/K8s/Observability 产品代码或迁移目录。

## Residual Risks

- 未重复真机 115 SSH 采集；采集与指纹逻辑本任务未改写。
- 未运行全仓库 `go test ./...`。

## Verdict

**Approved with documented P2 follow-up.** 后端改动满足主机资产补全、权限隔离与兼容性要求。

## Machine Readable

```json
{
  "taskId": "2026-12-19-ops-cmdb-02-backend",
  "reviewer": "Independent read-only reviewer subagent (general agent, session ses_d71ff007bffeXEgpOK4zqixGXD)",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "independent-read-only-subagent",
  "reviewedAt": "2026-12-19",
  "findings": [
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "Server-side filters/sort whitelist/escaped keyword/group filter stay within tenant and DataScope"
    },
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "Host create/update validation and expectedStateVersion optimistic lock added"
    },
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "CSV preview/import share validation; preview does not write; export reuses filters; too-many-rows mapped"
    },
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "Preview route bound to existing host:import permission; CRUD audit metadata added"
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "Preview failed rows deduped, import OS lowercased, IPv6 dial uses JoinHostPort, export error preserves common.param_invalid"
    },
    {
      "severity": "P2",
      "status": "documented",
      "summary": "D-07..D-13 retained as explicit follow-up"
    }
  ],
  "verified": {
    "goTest": "pass",
    "goRace": "pass",
    "mysql": "local real MySQL test DSN",
    "newMigrations": 0,
    "newPermissions": 0,
    "permissionKeys": 22,
    "baseModified": false,
    "fileDistOrDeployImportedInCmdb": false
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-19-ops-cmdb-02-backend/manifest.json",
    "evidence": ".harness/evidence/2026-12-19-ops-cmdb-02-backend/commands.json",
    "reviewFile": ".harness/evidence/2026-12-19-ops-cmdb-02-backend/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-19-ops-cmdb-phase1/plan.md",
      ".harness/tasks/2026-12-19-ops-cmdb-phase1/EXECUTION_QUEUE.md"
    ]
  }
}
```
