# Task Packet: 2026-12-04-ops-ci-security-gate-remediation

CI 安全门禁与 SonarCloud 质量门禁整改

## Goal

清除 frontend 依赖图的高危漏洞与新代码安全漏洞，使 main 的 `Security Gates` 与 `SonarCloud Scan` 质量门禁转绿；不改动门禁规则、必需检查策略或 Sonar 质量门禁条件。

## Primary Layer

business/*

## Dependency Layers

改动限于 business 业务模块的 GORM 调用点注释、frontend 依赖图与 Sonar 分析范围声明。共享平台/系统域代码未修改。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `AGENTS.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`
- `backend/modules/system/iam/tenant/tenant_plan_store.go`（既有 S3649 NOSONAR 处置先例）

## Scope

### In

- frontend devDependency 升级：`eslint`、`typescript-eslint`，并用 `overrides` 把 `minimatch` 固定到 11.0.10、`glob` 固定到 14.0.6。
- 11 处 `gosecurity:S3649` GORM 绑定参数误报按既有先例加行尾 `// NOSONAR gosecurity:S3649` 并写明理由。
- `sonar-project.properties` 排除 `.harness/**`（任务包、审查与证据原件，不是产品代码）。

### Out

- Sonar 存量 371 个 code smell 整改。
- 门禁规则、必需检查与 Sonar 质量门禁条件修改。
- pantheon-base 仓库交付（该目录当前不是 git 仓库）。

## Expected Files

### Create

- `.harness/tasks/2026-12-04-ops-ci-security-gate-remediation/2026-12-04-ops-ci-security-gate-remediation.task.md`
- `.harness/tasks/2026-12-04-ops-ci-security-gate-remediation/manifest.json`
- `.harness/evidence/2026-12-04-ops-ci-security-gate-remediation/commands.json`
- `.harness/evidence/2026-12-04-ops-ci-security-gate-remediation/summary.md`
- `.harness/evidence/2026-12-04-ops-ci-security-gate-remediation/review.md`

### Modify

- `frontend/package.json`、`frontend/package-lock.json`
- `sonar-project.properties`
- `backend/modules/business/{cmdb/group,cmdb/label,deploy,filedist,k8s/backup,observability,service}` 下 9 个 service 文件
- `.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `backend/modules/system/**`、`backend/internal/**`、`frontend/src/**`
- `foundation-release.lock.json`
- `.harness/evidence/**` 历史证据原件

## Implementation Notes

- `Updates(map)` 与主键 `First` 均通过 gorm 绑定参数执行；map 键是字面量，与 `tenant_plan_store.go` 已确认并被维护者接受的误报类型一致。
- 依赖修复优先使用 `overrides`，避免降级 `nyc`/`vite-plugin-istanbul` 主版本。
- 证据脚本属于审计原件，必须保持字节不变，因此用分析排除而不是改内容。

### Source References

- `.github/workflows/security.yml`（Dependency Vulnerabilities 门禁）
- `.github/workflows/sonarcloud.yml`
- `frontend/package.json`

## Verification Plan

- `cd frontend && npm audit --registry=https://registry.npmjs.org --audit-level=high`
- `cd frontend && npm run type-check && npm run lint && npm run build`
- `cd backend && go build ./... && go vet ./modules/business/...`
- `gofmt -l` 对改动文件
- GitHub Actions main push / pull_request 运行结果与 SonarCloud `project_status`。

### Acceptance Criteria

- frontend 审计 0 vulnerabilities。
- SonarCloud 新代码安全评级回到 1（A），质量门禁 OK。
- 本地构建与 lint 全绿，CI 两个工作流 success。

## Linkage

- Task ID: 2026-12-04-ops-ci-security-gate-remediation
- Task Manifest: .harness/tasks/2026-12-04-ops-ci-security-gate-remediation/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: .harness/evidence/2026-12-04-ops-ci-security-gate-remediation/
- Review File: .harness/evidence/2026-12-04-ops-ci-security-gate-remediation/review.md

## Evidence Required

- commands.json 记录命令、cwd、状态与关键输出。
- summary.md 记录候选、修复内容、验证与显式 gap。
- review.md 记录 findings-first 自审与 review gap。

## Human Gates

- 无强制人工门禁；独立 L2 评审未取得，登记为显式 review gap。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
