# CI 安全门禁与 SonarCloud 质量门禁整改

## Candidate

HEAD `9949b33c`（分支 `verify/ops-ux-final-acceptance-20261202`）+ 本轮整改工作树。Base 锁定 pantheon-base-v0.19.1 / `7f5cc804b86394724d42a60dbbb559b610fa2279`。

## 问题

- main `46823413983` 的 `Security Gates` 失败：`Dependency Vulnerabilities` 中 `npm audit (frontend)` 报 13 个 high 漏洞（eslint/@typescript-eslint 链、glob 13.0.6、minimatch 11.0.1、nyc/test-exclude/vite-plugin-istanbul）。
- SonarCloud `duanxldragon_pantheon-ops` 质量门禁 `ERROR`：唯一红灯 `new_security_rating = 5.0`，来自 11 个 `gosecurity:S3649` GORM 误报与 5 个落在 `.harness` 证据脚本的 shell 规则命中。

## 修正

- frontend `overrides`：`minimatch@>=7.0.0` → `11.0.10`，`glob@>=13.0.5 <=14.0.5` → `14.0.6`；升级 `eslint` 至 `^10.16.0`、`typescript-eslint` 至 `^8.74.0`。未降级 `nyc` / `vite-plugin-istanbul` 主版本。
- 11 个 `gosecurity:S3649` 命中均为 map 键字面量 + 绑定参数的 gorm 调用（`Updates(map)`、主键 `First`），按 `tenant_plan_store.go` 已接受的处置先例加行尾 `// NOSONAR gosecurity:S3649` 并写明理由。
- `sonar-project.properties` 把 `.harness/**` 排除出分析范围：任务包、审查与证据原件是审计记录，其中的对抗性验证脚本被故意保留原样。

## 验证

- `npm audit --audit-level=high`（frontend）：13 high → **0 vulnerabilities**。
- `npm run type-check`、`npm run lint`、`npm run build` 全部通过。
- `go build ./...`、`go vet`（6 个业务模块）、`gofmt -l`（9 个改动文件）、`npm run check:gorm-sql-literal` 全部通过。
- PR CI 抓到 1 个 staticcheck QF1008（`workload_service.go` 对嵌入 `Time` 的冗余选择器），已改为 `e.EventTime.After(lastSeen.Time)`；`go build` 与 workload 包测试通过。
- SonarCloud 门禁结果需等 PR / main 分析：本轮以 GitHub Actions 与 Sonar API 回读为准。

## 显式 gap

- Sonar 新代码期仍有 371 个 code smell 未清零；它们不触发 `Sonar way` 红灯（new_maintainability_rating 已为 1），本轮不扩围。
- 未取得独立 L2 评审，登记为 review gap。
- pantheon-base 目录不是 git 仓库，无法纳入本次提交与分支清理。

完整命令见 [commands.json](commands.json)，自审见 [review.md](review.md)。
