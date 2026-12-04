# UX-09 ArgoCD 登记与 Application 工作台 — review（findings-first 自评审）

- 候选：`26b5f098` + 未提交工作树。评审时间：2026-11-30。
- 独立评审未取得（与本轮 UX-01/02/04/05/06/13 批次一致，评审额度约束）；本文为 findings-first 自评审，独立评审作为显式 gap 登记。

## Findings

### F1（P1，已修复）：同步预检失败不落库，UI 停留成功态

- 场景：应用行的服务端 endpoint 无法通过 SSRF 预检（DNS 解析失败）时，`SyncApplication` 在 `newClient()` 处提前返回，行状态保持 `Synced/Healthy`、`last_error=NULL`，同步历史无任何行——「远端成功以动作证据为准」被违反（首次探针实测 `DEBUG db Synced Synced NULL`）。
- 修复：预检失败进入既有失败落库路径（history `Failed`+finished、行 `Error`+last_error+状态归 Unknown）；新增 `TestSyncPreflightFailurePersistence` 回归。复跑探针确认行渲染 `Error` 徽标与本地化最近错误。
- 残余评估：预检失败即「请求未发出」，定 `Error` 无远端未知态风险；传输失败/5xx 仍保持 `Progressing`（不宣称失败），两条路径边界由 `TestSyncRequestFailurePersistence` 固定。

### F2（P2，已修复）：密码输入绕过共享组件合同

- `ArgoCDList.tsx` 两处 `Input.Password`（服务端令牌、仓库密码）触发 password toggle contract 2 findings（Arco 自带切换无可访问名称）。已换共享 `PasswordInput`，合同 0 findings，探针复跑通过。

### F3（P3，设计确认，不改）：无 provider 时 UI 删除应用被拒

- `DeleteApplication` 先远端后本地，探针 fixture 的 provider 不可达 → 删除被诚实拒绝。这是既有合同的正确行为（避免本地/远端漂移），探针从「期待删除成功」改为「断言拒绝 + SQL 清理」，并以此作为远端优先语义的证据。

### F4（P3，记录不阻塞）：受限角色矩阵未实测

- 权限合同已注册（list/view/create/delete 四键），但探针只以 admin 全权限执行。最小角色登录、越权 403 呈现未在本包取证；登记为 gap，转运行/发布验收包。

## 边界核查

- 改动仅落 `business/cicd/argocd`（manifest expectedFiles 范围内）+ 探针脚本；Base 锁定快照、已发布迁移、历史证据原件未触碰。
- 错误处理：预检失败返回原始 endpoint 错误（保留 `cicd.argocd_invalid_endpoint` 信号），handler 侧 fallback key `cicd.argocd.app_sync_failed` 不变，i18n 五语言资源已有该 key，无新增 key。
- 门禁：encoding/boundaries/business-overlay/ui-quality-gate/gorm-sql-literal、golangci-lint new-from-rev、tsc/eslint/build 全 PASS。

## 结论

- 代码级关闭：两条验收标准（登记/编辑/查看状态旅程 + 本地写入与远端动作呈现准确）均有同候选隔离栈证据。
- 开放：独立 L2 评审、维护者视觉/功能终验、最小角色矩阵、真实 provider 动作成功路径（T12 范围）。

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-ux-09-argocd-workspace",
  "verdict": "approved with documented P2 follow-up",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-30-ops-ux-09-argocd-workspace/manifest.json",
    "evidence": ".harness/evidence/2026-11-30-ops-ux-09-argocd-workspace/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-ux-09-argocd-workspace/review.md",
    "changeRef": "none",
    "planRefs": []
  }
}
```
