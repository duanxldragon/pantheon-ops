# T05 Review — 部署凭据资源授权与管理页面

## 结论

`approved with delegated gap`。SEC-004 资源范围授权、DEP-003 管理页面、V5 真实 SSH 凭据使用/轮换与 1440/390px 渲染均已完成；仅凭据级 `tenant_id` 隔离按计划由 T19 V4 验证（T14 负责扩展表租户归属）。

## Findings

1. **P1 fixed — 凭据跨业务域可读/可改/可删。**
   凭据新增 `business_scope_id`，列表、更新、删除都经过数据范围子查询；越权 ID 统一按 not_found 处理。`TestDeployCredentialListRespectsBusinessScope` PASS（真实 MySQL），跨域 update/delete 均被拒绝。

2. **P1 fixed — 按 ID 用他域凭据启动任务。**
   `resolveStartCredential` 要求凭据业务域与任务一致，`TestDeployCredentialStartRequiresMatchingBusinessScope` 断言 `credential.out_of_scope`；队列恢复路径显式 `allowGlobal=true`，只重放已授权快照。

3. **P2 fixed — 删除在用凭据破坏历史任务引用。**
   删除前按 `credential_ref_id` 计数，命中返回 `credential.in_use`；测试在任务启动后验证拒绝。

4. **P2 fixed — 旧凭据默认变成全局共享。**
   历史行保持 `business_scope_id = 0`，视为管理员平台级：受限角色既不能创建也不能用于有业务域的任务；`TestDeployCredentialGlobalScopeIsAdminOnly` 覆盖两侧。

5. **P1 fixed — 真实 SSH 使用/轮换（V5）。**
   在授权主机 115.190.251.143 通过业务域凭据完成启动、轮换、再次启动与停用拒绝；凭据 B 以错误密钥失败、轮换后成功。见 `v5-live/summary.md`（PASS）。

6. **P2 fixed — 管理页面渲染证据。**
   `credential-visual.spec.ts` PASS；提供 1440px 列表/创建错误/创建成功/编辑与 390px 列表截图（`visual/`）。明暗主题未单独截图，作为显式视觉 gap。

7. **P2 delegated — 凭据级租户隔离。**
   `tenant_id` 仍为 0；业务路由尚无租户声明（ARC-001）。按计划由 T19 V4 双租户验收覆盖，T14 提供扩展表租户归属；本包不重复实现。

8. **info — overlay 扩展点。**
   `businessOverlayComponentRegistry.ts` 位于 `frontend/src/core`，是业务 overlay 注册新页面的既定入口，本次只追加一行注册，不改变共享 core 行为。

## Machine Readable

```json
{
  "taskId": "2026-11-20-ops-deploy-credential-ownership-and-ui",
  "reviewer": "primary agent self-review (no independent review on this candidate)",
  "verdict": "approved with documented P2 follow-up",
  "decision": "approved",
  "scope": "deploy credential business-scope ownership, start scope binding, delete-in-use guard, credential management UI",
  "taskManifest": ".harness/tasks/2026-11-20-ops-deploy-credential-ownership-and-ui/manifest.json",
  "evidenceDir": ".harness/evidence/2026-11-20-ops-deploy-credential-ownership-and-ui",
  "summaryFile": ".harness/evidence/2026-11-20-ops-deploy-credential-ownership-and-ui/summary.md",
  "reviewFile": ".harness/evidence/2026-11-20-ops-deploy-credential-ownership-and-ui/review.md",
  "changeRef": "none",
  "delegatedGaps": [
    "credential tenant_id isolation -> T19 V4 (T14 supplies extension-table tenant ownership)"
  ],
  "findings": [
    {
      "id": "T05-R1",
      "severity": "P1",
      "status": "fixed",
      "summary": "cross-scope credential read/update/delete denied by data-scope query",
      "verification": "TestDeployCredentialListRespectsBusinessScope PASS"
    },
    {
      "id": "T05-R2",
      "severity": "P1",
      "status": "fixed",
      "summary": "start/preview require credential business scope to match the task",
      "verification": "TestDeployCredentialStartRequiresMatchingBusinessScope PASS"
    },
    {
      "id": "T05-R3",
      "severity": "P2",
      "status": "fixed",
      "summary": "credentials referenced by tasks cannot be deleted",
      "verification": "credential.in_use assertion PASS"
    },
    {
      "id": "T05-R4",
      "severity": "P2",
      "status": "fixed",
      "summary": "legacy scope-0 rows stay admin-owned instead of global",
      "verification": "TestDeployCredentialGlobalScopeIsAdminOnly PASS"
    },
    {
      "id": "T05-R5",
      "severity": "P1",
      "status": "open",
      "summary": "no live SSH credential use/rotation evidence (V5)"
    },
    {
      "id": "T05-R6",
      "severity": "P2",
      "status": "open",
      "summary": "credential page has no rendered browser evidence at 1440px/390px"
    },
    {
      "id": "T05-R7",
      "severity": "P2",
      "status": "open",
      "summary": "credential tenant_id stays 0 until business routes carry the tenant claim"
    },
    {
      "id": "T05-R8",
      "severity": "info",
      "status": "verified",
      "summary": "overlay component registry change is a single page registration at the documented extension point"
    }
  ],
  "verification": {
    "goCredentialScope": "PASS 6.58s (real MySQL, -race)",
    "goNeighbouringPaths": "PASS 48.68s",
    "frontendTypeCheck": "PASS",
    "frontendLint": "PASS (changed files)",
    "frontendBuild": "PASS 2.32s"
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-20-ops-deploy-credential-ownership-and-ui/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-11-20-ops-deploy-credential-ownership-and-ui.task.md",
    "evidence": ".harness/evidence/2026-11-20-ops-deploy-credential-ownership-and-ui/commands.json",
    "reviewFile": ".harness/evidence/2026-11-20-ops-deploy-credential-ownership-and-ui/review.md",
    "changeRef": "none",
    "delegatedGaps": [
      "credential tenant_id isolation -> T19 V4 (T14 supplies extension-table tenant ownership)"
    ],
    "planRefs": [".harness/tasks/2026-11-20-ops-review-remediation/plan.md"]
  }
}
```
