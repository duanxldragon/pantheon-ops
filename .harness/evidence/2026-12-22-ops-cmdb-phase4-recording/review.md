# 评审记录：2026-12-22-ops-cmdb-phase4-recording

## 评审状态

**收尾自查（findings-first）；独立只读 Reviewer 子代理回执在收尾时未能取得（Agent 工具不可用），登记为显式 review gap（F-REVIEW-GAP）。**

## 评审范围

- `backend/modules/business/cmdb/recording/{model.go,dto.go,service.go,handler.go,service_test.go,handler_test.go}`
- `backend/modules/business/cmdb/webshell/{recording.go,service.go,ws_bridge.go,handler.go}`
- `backend/modules/business/cmdb/{remote_access.go,permission_routes.go,request_limits.go,remote_audit.go,module.go,*_test.go}`
- `backend/modules/business/opsinit/module_plan.go`
- 迁移 `000060_cmdb_webshell_recording.{up,down}.sql` 双副本、`business-overlay.json`
- 前端 `frontend/src/modules/business/cmdb/host/{CmdbRecordingModal.tsx,api.ts,CmdbHostWorkbench.tsx,CmdbHostDetail.tsx}`、`cmdb/index.ts`、`cmdb.css`、五语言 locale + fallback
- 文档 `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md/.en.md` #23、`docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md/.en.md` §5.6、`docs/reviews/cmdb/CMDB-PHASE4-RECORDING-REPLAY-DESIGN.md`

## 发现与处置

| 编号 | 级别 | 发现                                                                                                                       | 处置                                                                                                                                                                 | 状态             |
| ---- | ---- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| F-01 | P1   | 主机 scoped 录屏列表/详情/回放仅按 token 租户查询，未校验主机在调用者 DataScope 内可见，同租户跨部门用户可越权读取主机录屏 | 新增 `HostResolver` 并经 `HostService.ResolveRemoteTarget` 校验主机可见性并取归属租户；未配置解析器 fail-closed 403；不可见主机 404；新增 `handler_test.go` 回归测试 | closed           |
| F-02 | P2   | 完整 `verify:slice --scope cmdb` 未在本轮收尾重跑                                                                          | 已在 commands.json 显式记录为 gap；前端 type-check/单测与后端定向测试已重跑                                                                                          | open（显式 gap） |
| F-03 | P3   | 浏览器级“开启录屏→WebShell→回放”smoke 未新增                                                                               | 后端 recording/webshell 测试与既有 WebShell 冒烟覆盖；登记后续                                                                                                       | open（已记录）   |
| F-04 | P3   | 录屏导出/下载/搜索/共享与回放进度拖动不在本批                                                                              | 范围外，已在设计文档与 summary 记录                                                                                                                                  | open（已记录）   |

## 已验证要点

- 默认关闭录制；仅租户策略开启时 WebShell CreateSession 创建录制句柄；保留天数 1–365 越界回落 30。
- 终端事件以 asciicast v2 追加、单会话 2 MiB 截断、cols/rows 越界回落 80×24、非法 UTF-8 丢弃；关闭时 `secrets.Encrypt`（AES-256-GCM `v1:`）落库。
- 列表/详情只返回元数据，不返回密文/明文；回放仅在授权请求内解密返回。
- 主机 scoped 路由 fail-closed 授权与 DataScope 传递有测试；策略路由按租户隔离；全部路由 metadata-only Audit + requestlimits。
- 迁移 000060 双副本一致、overlay 已登记、菜单/权限/五语言 locale+fallback 与 seed 同步。

## Machine Readable

```json
{
  "taskId": "2026-12-22-ops-cmdb-phase4-recording",
  "reviewer": "Closeout findings-first review (independent read-only reviewer subagent unavailable at closeout; explicit review gap F-REVIEW-GAP)",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "closeout-review-with-explicit-independent-review-gap",
  "reviewedAt": "2026-12-23",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-22-ops-cmdb-phase4-recording/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-22-ops-cmdb-phase4-recording.task.md",
    "evidence": ".harness/evidence/2026-12-22-ops-cmdb-phase4-recording/commands.json",
    "reviewFile": ".harness/evidence/2026-12-22-ops-cmdb-phase4-recording/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-22-ops-cmdb-phase4-recording/plan.md",
      ".harness/tasks/2026-12-22-ops-cmdb-phase4-recording/EXECUTION_QUEUE.md"
    ]
  },
  "findings": [
    {
      "id": "F-01",
      "severity": "P1",
      "status": "closed",
      "area": "backend/authorization",
      "issue": "Host-scoped recording list/detail/replay lacked host DataScope authorization; fixed via ResolveRemoteTarget fail-closed gate with tests.",
      "files": [
        "backend/modules/business/cmdb/recording/handler.go",
        "backend/modules/business/cmdb/remote_access.go",
        "backend/modules/business/cmdb/recording/handler_test.go"
      ]
    },
    {
      "id": "F-02",
      "severity": "P2",
      "status": "open",
      "area": "verification/verify-slice",
      "issue": "Full verify:slice --scope cmdb not re-run in closeout; recorded as explicit gap in commands.json.",
      "files": [
        ".harness/evidence/2026-12-22-ops-cmdb-phase4-recording/commands.json"
      ]
    },
    {
      "id": "F-03",
      "severity": "P3",
      "status": "open",
      "area": "verification/browser-smoke",
      "issue": "No browser-level record-then-replay smoke added; backend tests and existing WebShell smoke cover the path.",
      "files": ["frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts"]
    },
    {
      "id": "F-04",
      "severity": "P3",
      "status": "open",
      "area": "scope",
      "issue": "Recording export/download/search/sharing and replay scrubbing are out of scope.",
      "files": ["docs/reviews/cmdb/CMDB-PHASE4-RECORDING-REPLAY-DESIGN.md"]
    },
    {
      "id": "F-REVIEW-GAP",
      "severity": "P2",
      "status": "open",
      "area": "process/review-gap",
      "issue": "Independent read-only reviewer subagent receipt not obtained at closeout (Agent tool unavailable); review is closeout findings-first review.",
      "files": [
        ".harness/evidence/2026-12-22-ops-cmdb-phase4-recording/review.md"
      ]
    }
  ]
}
```
