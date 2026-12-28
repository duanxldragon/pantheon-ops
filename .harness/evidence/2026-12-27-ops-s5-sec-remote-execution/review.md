# 评审记录：2026-12-27-ops-s5-sec-remote-execution

## 评审状态

- 评审方式：实现代理验收自查（无独立 Reviewer 子代理可用，独立评审 gap 已记录；L2 安全相关验收任务）。
- 评审对象：SEC-004 验收矩阵、CMDB/deploy 定向安全测试日志、security-patterns 日志与 triage、任务包与报告。

## 核查结论

1. **真实执行**：CMDB 9 包定向 PASS（schedule no tests to run 如实记录）；deploy 定向 PASS 29.3s；`check:security-patterns` 实跑 FAILED 29 项且未伪称通过。
2. **覆盖完整**：命令/批量/脚本/WebShell/文件/录屏/远程事件与 Deploy 模板注入/SSH 主机密钥与取消/来源 URL/秘密参数/预览脱敏均有具体测试与通过结果。
3. **诚实性**：triage 29 项为 27 SQL pattern（参数化/静态）与 2 模板占位符密码 pattern；未擅自改 baseline，登记 P2 open；未夸大真实靶机/外部系统/浏览器覆盖。
4. **边界**：未修改产品代码/共享契约/权限键/Base/系统域/锁文件/迁移/历史证据；凭据仅按变量名注入。

## Findings

| 编号 | 级别 | 说明                                                                                                                                                                                                               | 处置                                                                 |
| ---- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| F1   | P2   | `check:security-patterns` 失败 29 项 fresh findings：27 条参数化/静态 SQL pattern 未在旧 baseline；2 条固定模板占位符 `$ADMIN_PASSWORD` 触发 hardcoded password（含本地生成二进制 `backend/.tmp/test-server.exe`） | open — 需安全评审决定重录 baseline 或改代码/排除生成目录；未自行消警 |
| F2   | P2   | 未连接真实 SSH 靶机/外部 Git/K8s；S3 暂搁置                                                                                                                                                                        | open — 显式 gap                                                      |
| F3   | P3   | 无独立只读评审子代理                                                                                                                                                                                               | open — review gap 已记录                                             |

无未解决 P0/P1；SEC-004 定向测试通过但安全模式门禁 open（`approved with documented P2 follow-up`）。

## Machine Readable

```json
{
  "taskId": "2026-12-27-ops-s5-sec-remote-execution",
  "reviewer": "implementer verification checklist with independent review gap recorded",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "acceptance-verification-checklist",
  "reviewedAt": "2026-12-27",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-27-ops-s5-sec-remote-execution/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-27-ops-s5-sec-remote-execution.task.md",
    "evidence": ".harness/evidence/2026-12-27-ops-s5-sec-remote-execution/commands.json",
    "reviewFile": ".harness/evidence/2026-12-27-ops-s5-sec-remote-execution/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-27-ops-s5-sec-remote-execution/plan.md",
      ".harness/tasks/2026-12-27-ops-s5-sec-remote-execution/EXECUTION_QUEUE.md"
    ]
  },
  "findings": [
    {
      "id": "F1",
      "severity": "P2",
      "status": "open",
      "area": "security/static-gate",
      "issue": "check:security-patterns fails with 29 fresh findings: 27 parameterized/static SQL Raw/Exec pattern hits outside stale baseline, plus 2 hardcoded-password false positives for '$ADMIN_PASSWORD' template placeholder (deploy_fixed_templates.go:632 and local generated backend/.tmp/test-server.exe). Baseline not updated pending security review.",
      "files": [
        "config/security-pattern-baseline.json",
        "backend/modules/business/deploy/deploy_fixed_templates.go",
        "backend/modules/business/deploy/attempt_ownership.go",
        "backend/modules/business/cmdb/capability.go",
        "backend/modules/business/k8s/cluster/cluster_service.go",
        "backend/modules/business/observability/schema_readiness.go",
        "backend/modules/business/observability/migration_recovery.go"
      ]
    },
    {
      "id": "F2",
      "severity": "P2",
      "status": "open",
      "area": "runtime/external",
      "issue": "No real SSH/Linux target, external Git/artifact source or K8s connection; S3 set aside per maintainer instruction.",
      "files": []
    },
    {
      "id": "F3",
      "severity": "P3",
      "status": "open",
      "area": "review/independent",
      "issue": "No independent read-only reviewer subagent available; implementer verification checklist recorded.",
      "files": []
    }
  ]
}
```
