# T13 Review — 模板编辑与回滚追溯体验

Findings-first self-review, candidate `ce8e114f` + worktree. This is not an independent review.

## Machine Readable

```json
{
  "taskId": "2026-11-20-ops-deploy-template-and-task-experience",
  "candidate": "ce8e114f011b2492c755c6bb0b3993827b7fb4d6+worktree",
  "verdict": "changes requested",
  "findings": [
    {
      "id": "T13-R1",
      "severity": "medium",
      "status": "fixed",
      "summary": "Step order had no keyboard-operable control; only add/remove existed.",
      "resolution": "Form.List.move wired to up/down buttons with aria-labels, bounds disabled; serialized sort follows the final array order.",
      "evidence": "DeployTemplateList.tsx Form.List render props and step header"
    },
    {
      "id": "T13-R2",
      "severity": "medium",
      "status": "fixed",
      "summary": "Rollback parent/child relation was not visible from task detail.",
      "resolution": "Detail shows a parent link from rollbackTaskId and resolves the derived child through the scoped rollback endpoint; failures hide the link without breaking the page.",
      "evidence": "DeployTaskDetail.tsx buildTaskProfileItems, rollback effect; api.ts getDeployRollbackTask"
    },
    {
      "id": "T13-R3",
      "severity": "medium",
      "status": "fixed",
      "summary": "A business-scope option failure silently broke filtering and the create form.",
      "resolution": "Scope options load independently and expose an error Alert with a retry that reloads only scopes.",
      "evidence": "DeployTaskList.tsx loadScopeOptions"
    },
    {
      "id": "T13-R4",
      "severity": "medium",
      "status": "partially-fixed",
      "summary": "Reorder and scope retry now have browser evidence at 1440px and 390px; rollback links, dark theme and long-running interactions remain unverified.",
      "rationale": "screenshots/template-step-reorder-*.png and template-experience.spec.ts (2 passed); acceptance criterion 3 remains partially open."
    },
    {
      "id": "T13-R5",
      "severity": "medium",
      "status": "open",
      "summary": "No independent review and no race claim.",
      "rationale": "Recorded as human gate; local Go race toolchain is blocked on this host."
    }
  ],
  "checks": {
    "typecheck": "tsc -b exit 0",
    "lint": "eslint changed files exit 0",
    "build": "npm run build exit 0",
    "backend": "go build ./... and targeted service/deploy regression tests green"
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-20-ops-deploy-template-and-task-experience/manifest.json",
    "evidence": ".harness/evidence/2026-11-20-ops-deploy-template-and-task-experience/commands.json",
    "reviewFile": ".harness/evidence/2026-11-20-ops-deploy-template-and-task-experience/review.md",
    "changeRef": "none",
    "planRefs": [".harness/tasks/2026-11-20-ops-review-remediation/plan.md"],
    "summary": ".harness/evidence/2026-11-20-ops-deploy-template-and-task-experience/summary.md",
    "commands": ".harness/evidence/2026-11-20-ops-deploy-template-and-task-experience/commands.json"
  }
}
```
