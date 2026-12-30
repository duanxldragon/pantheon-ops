# NEXT-303 Test Log

- GitHub PR #326（合入 `main` 60690503）：`Backend Tests` PASS (10m5s)、`Smoke Sanity` PASS (21m27s)、`Quality Gates` PASS、`Security Gates` PASS、`SonarCloud` / `CodeQL` PASS。
- 本地真实隔离栈 Playwright：`test:smoke:business:applications` 三个 spec 共 25/25 PASS。
- 本地定向 CGO `-race`：`navigation` / `modulegovernance` / `opsinit` / `system/i18n`（相关用例）均 PASS。
- 历史 RC1-R08 本地隔离恢复演练：`rc1-r08-drill-result.json`（binlog PITR、密钥恢复、合成容量与 HTTP 基线）PASS。
- `RELEASE_GATE_TOKEN` 配置：两次被平台安全策略拒绝（禁止把个人 `gh auth token` 持久写入仓库 Secret）。安全替代方式：维护者本人在终端运行交互式 `gh secret set RELEASE_GATE_TOKEN --repo duanxldragon/pantheon-ops` 并粘贴专用 fine-grained PAT（仅授予本仓库 Actions Contents/Pull requests 所需权限）。配置后 `Automate Solo PR` 可正常工作。
