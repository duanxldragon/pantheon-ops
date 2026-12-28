# 评审记录：2026-12-26-ops-s0-baseline-audit

## 评审状态

- 评审方式：实现代理只读验收自查（无独立 Reviewer 子代理可用，独立评审 gap 已记录；L1 只读审计）。
- 评审对象：S0 报告、问题清单、任务包、命令记录与浏览器证据。
- 评审范围：PLAN-001～008 覆盖度、证据真实性、基线可追溯性、是否触碰禁止范围、缺口是否显式。

## 核查结论

1. **基线**：两仓 SHA/tag/VERSION/Foundation 锁定、PR/Issue、分支保护、本地工作区状态均有命令输出；Base 本地 3 个未提交文档改动与 Base main 无分支保护已如实记录，未把历史 SHA 当现状。
2. **CI/Sonar**：Ops main 最新 SHA 的四个 run 成功，PR #312 必需检查成功；SonarCloud main revision 与 HEAD 一致，3 条未解决 `go:S3776` 有文件行号与复杂度；未发现门禁阈值降低或新增 suppression。Base main 无分支保护已列为 S0-F-10。
3. **边界/漂移**：overlay/shared drift/inheritance/boundary 与 52 迁移副本一致性均有 PASS 输出；未修改 Base 或共享文件。
4. **浏览器验收**：真实 Chrome 运行，隔离临时库，19/19 PASS 并有截图/result.json；未修改认证/API 契约；自动 dev 模式 webdriver 抑制远端 i18n pack 的风险、深色主题与受限角色路径缺口已记录。
5. **Harness 审计**：manifest 计数、STATUS 过期行、checker 失败数、缺失 taskDoc/summary/review 均已记录；未篡改历史任务状态或证据。
6. **范围**：仅新增审查报告/任务包/证据与更新 STATUS/TASK_INDEX；未改产品代码/API/DB/权限/菜单/i18n/Base。

## Findings

| 编号    | 级别 | 说明                                                                                       | 处置                                                       |
| ------- | ---- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| S0-F-01 | P1   | Ops main 3 条未解决 `go:S3776`（PR #312 触达文件）                                         | open — 独立代码修复任务，不降低门禁                        |
| S0-F-02 | P1   | `check-task-packet` 196/224 FAIL，主因 `business/*` Primary Layer 被拒                     | open — 维护者确认 checker 或 errata 方案                   |
| S0-F-03 | P1   | `check-evidence --strict` 107 FAIL / `check-review --strict` 115 FAIL（历史 linkage 缺失） | open — 规则分界或 errata                                   |
| S0-F-04 | P1   | STATUS 计数过期；8 缺 taskDoc / 1 缺 summary / 4 缺 review；多个 L2 无独立评审 gap         | open — PLAN-005 治理；本轮已修正 STATUS 计数并追加当前工作 |
| S0-F-10 | P1   | Base main 无分支保护（gh api 404）                                                         | open — 归 BASE-M-006（Base 仓执行）                        |
| S0-F-05 | P2   | check-method-consumption 本地 checkout 不一致                                              | open — 环境/治理项                                         |
| S0-F-06 | P2   | 自动 dev webdriver 抑制远端 i18n pack；深色主题/受限角色浏览器路径未在本脚本覆盖           | open — 后续浏览器验收补齐                                  |
| S0-F-07 | P2   | sonarcloud 无 merge_group；advisory continue-on-error；Automate Solo PR 非必需失败         | open — 维护者决策                                          |
| S0-F-08 | P2   | WinRM 真机、ArgoCD provider、T19 cancel 未验证                                             | open — 已登记限制                                          |
| S0-F-09 | P2   | Ops 未跟踪 `.pr-body-sonar2.md`；Base 本地 3 个未提交文档改动                              | open — 提交前清理/维护者决定                               |

无未解决 P0。审计交付本身通过；P1/P2 作为后续独立任务/治理项记录，不阻塞 S1 只读审查。

## Machine Readable

```json
{
  "taskId": "2026-12-26-ops-s0-baseline-audit",
  "reviewer": "Codebuff implementer read-only verification checklist with independent review gap recorded",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L1",
  "reviewType": "read-only-audit-checklist",
  "reviewedAt": "2026-12-26",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-26-ops-s0-baseline-audit/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-26-ops-s0-baseline-audit.task.md",
    "evidence": ".harness/evidence/2026-12-26-ops-s0-baseline-audit/commands.json",
    "reviewFile": ".harness/evidence/2026-12-26-ops-s0-baseline-audit/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-26-ops-s0-baseline-audit/plan.md",
      ".harness/tasks/2026-12-26-ops-s0-baseline-audit/EXECUTION_QUEUE.md"
    ]
  },
  "findings": [
    {
      "id": "S0-F-01",
      "severity": "P1",
      "status": "open",
      "area": "quality/sonar",
      "issue": "Three unresolved go:S3776 issues on ops main revision 07d54fdb after PR #312: cmdb/schedule/service_test.go:294 CC19, cmdb/history/service.go:184 CC16, cmdb/webshell/ws_bridge.go:180 CC16.",
      "files": [
        "backend/modules/business/cmdb/schedule/service_test.go",
        "backend/modules/business/cmdb/history/service.go",
        "backend/modules/business/cmdb/webshell/ws_bridge.go"
      ]
    },
    {
      "id": "S0-F-02",
      "severity": "P1",
      "status": "open",
      "area": "harness/task-packet",
      "issue": "check-task-packet fails 196/224 task docs mainly because Primary Layer business/* is rejected by checker; latest task and historical docs both fail.",
      "files": [
        "pantheon-harness/scripts/harness/check-task-packet.mjs",
        "docs/harness/tasks/2026-12-25-ops-docs-branding-i18n-v0267.task.md"
      ]
    },
    {
      "id": "S0-F-03",
      "severity": "P1",
      "status": "open",
      "area": "harness/evidence-review",
      "issue": "Strict evidence/review checks fail 107/115 ops files (and base 22/27) mostly due to legacy linkage fields.",
      "files": [
        ".harness/evidence",
        "pantheon-harness/scripts/harness/check-evidence.mjs",
        "pantheon-harness/scripts/harness/check-review.mjs"
      ]
    },
    {
      "id": "S0-F-04",
      "severity": "P1",
      "status": "open",
      "area": "harness/records",
      "issue": "STATUS count stale (179/2/181 vs 181/2/183); 8 manifests missing taskDoc, 1 missing summary, 4 missing review; multiple L2 tasks record no independent review.",
      "files": [".harness/STATUS.md"]
    },
    {
      "id": "S0-F-10",
      "severity": "P1",
      "status": "open",
      "area": "base/governance",
      "issue": "pantheon-base main branch protection API returns 404 Branch not protected while ops main requires Quality Gates and Security Gates.",
      "files": ["../pantheon-base"]
    },
    {
      "id": "S0-F-05",
      "severity": "P2",
      "status": "open",
      "area": "harness/local-env",
      "issue": "check-method-consumption fails in both repos with Method checkout does not match sourceCommit.",
      "files": []
    },
    {
      "id": "S0-F-06",
      "severity": "P2",
      "status": "open",
      "area": "verification/browser",
      "issue": "Vite dev webdriver path suppresses remote i18n pack; dark-theme comparison and restricted-role 403 browser path not captured by focused script.",
      "files": ["frontend/src/core/runtime/automationPolicy.ts"]
    },
    {
      "id": "S0-F-07",
      "severity": "P2",
      "status": "open",
      "area": "ci/advisory",
      "issue": "sonarcloud.yml lacks merge_group trigger; PR body validation is continue-on-error; Automate Solo PR failed on PR #312 due missing RELEASE_GATE_TOKEN (non-required).",
      "files": [
        ".github/workflows/sonarcloud.yml",
        ".github/workflows/pr-automation.yml"
      ]
    },
    {
      "id": "S0-F-08",
      "severity": "P2",
      "status": "open",
      "area": "known-limitations",
      "issue": "WinRM real-machine acceptance deferred, ArgoCD live provider open, and Deploy T19 remote-cancel caveat remain unverified.",
      "files": []
    },
    {
      "id": "S0-F-09",
      "severity": "P2",
      "status": "open",
      "area": "workspace-state",
      "issue": "Ops has untracked .pr-body-sonar2.md; base has 3 modified docs/evidence files uncommitted.",
      "files": [".pr-body-sonar2.md"]
    }
  ]
}
```
