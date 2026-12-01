# UX-06 Review (findings-first)

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-ux-06-filedist-workflow",
  "verdict": "approved with documented P2 follow-up",
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-ux-06-filedist-workflow.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-ux-06-filedist-workflow/manifest.json",
    "evidence": ".harness/evidence/2026-11-30-ops-ux-06-filedist-workflow/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-ux-06-filedist-workflow/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md",
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md"
    ]
  },
  "findings": [
    {
      "id": "UX06-CREATE-FAIL-CLOSED",
      "status": "deferred",
      "severity": "P1",
      "summary": "向导提交在隔离候选上返回 403 permission.denied：current-job/source FileDistributionAuthorizer 未接线，CreateAuthorizedTask 保持 fail-closed。该合同接线属 UX-07（受限角色授权），不是 UX-06 的 UI/校验回归；scheduled-task 创建未验证，详情态改用 SQL 夹具渲染取证。"
    },
    {
      "id": "UX06-MAINTAINER-GATE",
      "status": "open",
      "severity": "P1",
      "summary": "维护者最终视觉与功能验收仍未执行；7 张截图覆盖格式不符、陈旧、窄屏、暗色、拒绝、计划详情与失败重试标签。"
    },
    {
      "id": "UX06-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "未取得独立 L2 评审；实现者仅做 findings-first 自查、单测与浏览器探针复核。"
    },
    {
      "id": "UX06-EVENTS-EMPTY",
      "status": "accepted-gap",
      "severity": "P3",
      "summary": "GetTaskEvents 现有合同始终返回空数组；详情事件页无法展示执行历史，属已知产品缺口而非本任务回归。"
    },
    {
      "id": "UX06-PAGINATION",
      "status": "accepted-gap",
      "severity": "P3",
      "summary": "120 目标分页与问题定位由单测锁定；隔离库仅 1 台在线主机，浏览器仅验证 1 个输入，>10 目标的翻页交互未走浏览器。"
    },
    {
      "id": "UX06-SFTP",
      "status": "accepted-gap",
      "severity": "P3",
      "summary": "未接真实 SFTP provider；指纹缺失/格式/状态变化在 UI、payload 与后端三层 fail-closed，但无隔离 SFTP 端到端，不声称 SSH PASS。"
    },
    {
      "id": "UX06-LINT-BASELINE",
      "status": "open",
      "severity": "P3",
      "summary": "仓库级 lint 仍有 4 条既有无关问题；本次触碰文件定向 lint 为零新增。"
    }
  ]
}
```

## Findings

1. **P1 — 授权创建路径 fail-closed（移交 UX-07）。** 浏览器提交 `POST /api/v1/business/filedist/tasks` 返回 403 `permission.denied`；`opsinit.go` 注释说明 job authorization 在 public current-job/source authority contract 可用前保持 fail-closed。接线属 UX-07 的受限角色授权合同，不是本次 UI/校验回归；计划任务通过向导创建未取得 PASS，已在 summary 与 commands.json 记为显式缺口。
2. **P1 — 维护者验收未完成。** 七张截图覆盖 1440×900 格式不符、状态变化、390×844 窄屏、暗色主题、403 拒绝、待执行详情、失败重试标签；最终视觉/功能判断由维护者按实际候选执行。
3. **P2 — 无独立 L2 评审。** 仅实现者 findings-first 自查；按适用合同记录明确评审缺口。
4. **已修复 — 大批量输入控件。** 原实现为每个目标一个 `Form.Item` 输入；改为本地状态 + 每页 10 行渲染，摘要与标签实时计算，120 目标单测验证 12 页与首个问题索引，浏览器验证单目标仅 1 个输入。
5. **已修复 — 不安全提交。** 缺失/格式不符/状态变化三种情况均在 UI 摘要、提交按钮与 `createTaskPayload` 独立阻断；后端在写行前拒绝缺失与非法指纹，并由零行写入测试锁定。
6. **已修复 — 失败原因不可见。** 传输错误映射为本地化 key，详情页对旧原始诊断回退展示；失败任务按钮显示“仅重试失败目标（N）”，重试语义（只重置失败目标）沿用既有服务实现。
7. **P3 缺口 — 事件页空、>10 分页未走浏览器、无真实 SFTP。** 均为显式记录，不在本任务内伪造闭环。

## 证据交叉检查

- 后端 `go test ./modules/business/filedist/...` PASS（2.232s），含零行写入与诊断不泄漏断言。
- 前端定向 vitest 30/30 PASS；`marker` 标签状态、120 目标分页、陈旧 stateVersion 行为均被覆盖。
- Playwright 探针 PASS：1 输入上限、格式不符标签 + 焦点定位、陈旧 Alert + 禁用、恢复后重新核对、明暗与窄屏截图；夹具任务与上传文件均回滚为 0 行。
- `npm run build` 含全部 prebuild 合同检查 PASS；触碰文件定向 eslint 0 findings。
