# 2026-12-20-ops-v0265-foundation-consume 收口总结

## 范围

消费官方 `pantheon-base-v0.26.5` Foundation Release，为 Ops CMDB Phase 3 提供通用底座能力，不在 `pantheon-base` 写入任何 SSH/SFTP/WebShell/CMDB 业务逻辑。

## 交付结果

- **官方发布锁定**：`foundation-release.lock.json` 锁定 `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`；annotated tag `bee051b41fbf9dc4182af13e1db12ef52e08562f`；GitHub Release 为 Latest，4 个资产校验通过（bundle SHA-256 `cac820be2132b3ac4fe466e0b9fdebb4a136c3760595e9b26df7660abdd92bdd`，repo.tar SHA-256 `b8da8b6370f784f660ce20aa3b94aa93459c1b60b305f5929b49c37d7ac88f9c`）。发布收口 PR #598 已合并（`0c4f7673a231e4a237b3915fbd4219e915970e3e`）。
- **Base 通用能力**：route-scoped `backend/pkg/requestlimits`（`MaxBodyBytes` / `Timeout` 策略与中间件复用）、`operationLogWriter.Unwrap`、Base Vite `/api` 代理 `ws: true`。这些改动只存在于 Base 通用平台层。
- **Ops 消费与同步**：`VERSION=0.26.5`；同步 v0.26.3→v0.26.5 期间新增的 Base 共享文件（含 v0.26.4/v0.26.5 的 upload/setting/requestlimits/middleware/Vite 改动）；更新 `docs/PROJECT_INHERITANCE{,.en}.md`、生成 i18n 资源与 `.business-overlay-report.json`。
- **Overlay**：`business-overlay.json` 补齐 `repositoryOverlayPaths`（含 `frontend/package-lock.json`、CMDB 新迁移 `000054`/`000055`、共享远程访问目录等），保证 clean rebuild 不丢 Ops 文件。
- **边界**：未在 Base 新增任何 CMDB/SSH/SFTP/WebShell 业务实现；Ops 侧业务 overlay 文件完整保留。

## 验证摘要

- 官方资产 SHA-256 与 lock/commit 校验通过；clean rebuild（`.tmp/clean-base-overlay`）通过 `check-business-overlay` 与 `check-shared-drift`。
- 根仓库一致性：`shared drift` 比较 963 项、953 项完全一致、10 项为已声明 allowlist；inheritance contract 0 findings。
- `npm run check:business-overlay`、`npm run check:shared-drift`、`npm run check:inheritance-contract`、`npm run check:method-consumption` 通过（详见 `commands.json`）。

## 已知缺口

- 无功能性缺口。Foundation release 为本任务的外部前置输入，Base 仓库后续文档修改（PR #598）不影响已发布资产。
