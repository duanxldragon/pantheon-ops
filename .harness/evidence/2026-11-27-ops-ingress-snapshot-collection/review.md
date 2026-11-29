# Ingress 采集修复 — findings-first 审查（实现者自审）

作者：主 agent（本包实现者）。范围：采集入口、范围裁剪、权限键、错误分类、前端入口与验证。**这是实现者自审，不替代独立评审**。

## Machine Readable

```json
{
  "taskId": "2026-11-27-ops-ingress-snapshot-collection",
  "verdict": "approved with documented P2 follow-up",
  "reviewerType": "implementer-self-review",
  "findings": [
    {
      "id": "ING-COLLECT",
      "status": "fixed",
      "severity": "high",
      "summary": "biz_k8s_ingress had no write path. Added SyncIngresses plus POST /ingresses/sync; live run collected a real traefik ingress (synced=1) and the list returned it."
    },
    {
      "id": "ING-SCOPE",
      "status": "fixed",
      "severity": "high",
      "summary": "Batch refresh is pinned to the readable namespace set. Delete and insert share the same scope, so rows in unreadable or other-cluster namespaces are never removed. Covered by unit test."
    },
    {
      "id": "ING-PERM",
      "status": "fixed",
      "severity": "medium",
      "summary": "Frontend referenced business:k8s:ingress:sync, which never existed in the seed, so the sync action was permanently hidden. Now uses the seeded update key; the batch route is registered under the same key."
    },
    {
      "id": "ING-AUDIT",
      "status": "fixed",
      "severity": "medium",
      "summary": "replaceScopedRows preserves created_at/created_by for rows that survive a refresh, so repeated collection does not reset audit metadata. Covered by unit test."
    },
    {
      "id": "ING-I18N-RUNTIME",
      "status": "fixed",
      "severity": "medium",
      "summary": "The first pass only seeded the backend key, so the button rendered the raw string business.k8s.ingress.syncAll. Frontend runtime resources and the declarative v12 locale now carry the key; the new browser case asserts no i18n key leaks into the page."
    },
    {
      "id": "ING-VISUAL",
      "status": "fixed",
      "severity": "medium",
      "summary": "Ingress page had zero smoke coverage. Added a case covering light/dark at 1440x900 and 390x844 in empty and rows states, with screenshots, no-overflow assertions and a zero-console-error assertion. check-visual-evidence --strict reports 0 warnings."
    },
    {
      "id": "ING-ROLE",
      "status": "fixed",
      "severity": "medium",
      "summary": "Non-admin matrix now measured: a role holding only :list gets 200 on GET and 403 on sync; a role holding only :update gets 200 on sync and 403 on GET. A grant does not bypass namespace ownership (still 403 on an unbound namespace)."
    },
    {
      "id": "ING-STATUS-CODE",
      "status": "fixed",
      "severity": "low",
      "summary": "Unbound namespace answered 500. ingressErrorCode classifies the exact namespace ownership keys to 403 while provider failures stay internal, and fail-closed behaviour is unchanged (no binding still yields an empty snapshot with 200)."
    },
    {
      "id": "ING-PERM-UPDATE-IMPLIES-LIST",
      "status": "open",
      "severity": "low",
      "summary": "Holding business:k8s:ingress:update does not imply business:k8s:ingress:list, so a sync-capable role cannot read the page it writes to. Pre-existing permission-model shape, not introduced here; recording the observed 403 rather than silently widening the grant."
    },
    {
      "id": "ING-NOT-FOUND-CODE",
      "status": "open",
      "severity": "low",
      "summary": "k8s.ingress.not_found (unknown snapshot id) still answers the internal code instead of 404. Deliberately left alone: outside the declared gap set, and changing it needs its own acceptance."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-27-ops-ingress-snapshot-collection/manifest.json",
    "evidence": ".harness/evidence/2026-11-27-ops-ingress-snapshot-collection/commands.json",
    "reviewFile": ".harness/evidence/2026-11-27-ops-ingress-snapshot-collection/review.md",
    "summaryFile": ".harness/evidence/2026-11-27-ops-ingress-snapshot-collection/summary.md",
    "changeRef": "none",
    "planRefs": [".harness/tasks/2026-11-20-ops-review-remediation/plan.md"],
    "candidateHead": "820f01b1c7dc60b9ff451ef522c2e535e9ca31e8"
  }
}
```

## 为什么仍是 approved with documented P2 follow-up

三个 high/medium 缺口是"能力不存在"级别，现在都有真实运行证据：采集能落库、provider 变更能跟随、范围外数据不被删、审计不被冲掉。原先挂在 open 的三项（视觉证据、非管理员矩阵、500 语义）本轮已经逐项用运行结果关闭，不是靠推断。

留下两项 open 都是低危且**故意不改**：一个是既有权限模型形状（update 不隐含 list），一个是范围外的错误码精度（not_found → 404）。二者都要动到本包没有声明的契约，写进 summary 比悄悄扩大改动面更诚实。

## 本轮最值得记的教训

**视觉证据抓到了一个单测和接口测试都抓不到的缺陷。** 后端 seed 补了 `business.k8s.ingress.syncAll`，单测全绿、接口全绿、Playwright 第一次跑也能"看见按钮"——但按钮文案是原始 key。原因是前端 i18n 有自己的一套运行时资源（`src/i18n/resources/business/*.ts`）和声明式清单（`v12locales/*.json`），后端 seed 只喂 API 侧的 key 集合，不会自动同步到前端。如果只按"接口 200、按钮存在"判定完成，这个界面缺陷会一路带到用户面前。

## 值得注意的设计选择

- **复用 `ingress:update` 而不是新造 `:sync` 键**：同仓 `storage` 的 pv/pvc sync 就挂在 `storage:update` 下，保持一致；新增键会多动 seed、i18n、permission_routes 三处，收益只是语义好看。
- **错误分类复用 `service/handler.go` 的字符串精确分类契约**，而不是把 `bindingWithContext` 改成 typed error：后者会影响 configmap/secret/service/storage/workload/namespace 六个包和它们的断言，属于越权改动。
- **不给产品侧创建 Ingress 的能力**：T19 的原始缺口只是"采不进来"，创建对象属于集群写操作，应另开包。

## 实现者没有做的事

- 没有为了验证而手工往 `biz_k8s_ingress` 塞行，采集路径是真实 kubectl 建对象 + 产品 API 落库。
- 错误分类与授权矩阵的探针引入了一行**任务自有**的临时集群记录（宿主机不被触碰），因为归属校验需要一条可读的集群行；该行与创建的角色/用户在探针的 finally 里全部删除，删除回执在 `gap-closeout-probe.json` 里。
- 该探针**不声称验证了 k8s 行为**：未绑定命名空间必须在建 clientset 之前就被拒绝，所以这条链路本来就不该触达 provider；远程集群行为由 `accept-ing-2303` 的 12/12 负责。
- 没有改 traefik/IngressClass 或共享平台代码。
