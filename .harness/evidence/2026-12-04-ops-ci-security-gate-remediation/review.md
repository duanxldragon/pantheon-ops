# CI 安全门禁整改审查（非独立审查）

本记录为执行者 findings-first 自审，不构成独立 L2 评审。

## 已核对

- 依赖修复只改 frontend 开发依赖图；运行时依赖（React、Arco、axios 等）未变。
- `overrides` 的 glob 14.0.6 满足 rimraf 6 的 `^14.0.3`；nyc/test-exclude 的 `^13` 声明被 override 覆盖后，`npm ci`、lint、type-check、build 均通过。
- 11 个 NOSONAR 点逐一确认是字面量键 + 绑定参数，与 `tenant_plan_store.go` 先例一致；没有对动态表名或字符串拼接 SQL 放行。
- `.harness/**` 排除只影响 Sonar 分析范围，不改证据文件字节，也不影响产品代码分析。
- 未修改 `.github/workflows/security.yml`、`.github/workflows/sonarcloud.yml` 或质量门禁条件。

## 未关闭

| ID         | 事项                                               | 状态                  |
| ---------- | -------------------------------------------------- | --------------------- |
| CI-GATE-R1 | Sonar 371 个存量 code smell                        | 开放，非本门禁阻塞项  |
| CI-GATE-R2 | 独立 L2 评审                                       | 开放，显式 review gap |
| CI-GATE-R3 | pantheon-base 目录不是 git 仓库，无法交付/清理分支 | 开放，环境阻塞        |

## 结论

依赖审计已从 13 high 降到 0，Sonar 安全命中有代码层与范围层处置且未削弱规则；本地构建与静态检查全绿。门禁最终状态以 PR / main 的 GitHub Actions 与 SonarCloud 回读为准。

## Machine Readable

```json
{
  "taskId": "2026-12-04-ops-ci-security-gate-remediation",
  "reviewer": "execution agent (findings-first self-review; not independent)",
  "verdict": "approved",
  "scope": "frontend dependency audit, gosecurity:S3649 annotations, sonar analysis scope",
  "findings": [
    {
      "id": "CI-GATE-R1",
      "severity": "P2",
      "status": "open",
      "summary": "371 pre-existing code smells remain in the Sonar new-code period."
    },
    {
      "id": "CI-GATE-R2",
      "severity": "P2",
      "status": "open",
      "summary": "Independent L2 review was not obtained."
    },
    {
      "id": "CI-GATE-R3",
      "severity": "P2",
      "status": "open",
      "summary": "pantheon-base is not a git repository on this host, so it cannot be delivered or branch-cleaned."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-04-ops-ci-security-gate-remediation/manifest.json",
    "evidence": ".harness/evidence/2026-12-04-ops-ci-security-gate-remediation/commands.json",
    "reviewFile": ".harness/evidence/2026-12-04-ops-ci-security-gate-remediation/review.md",
    "changeRef": "none",
    "planRefs": []
  }
}
```
