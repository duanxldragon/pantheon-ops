# v0.26.11 Consume Test Log

- `foundation-release.mjs --release pantheon-base-v0.26.11`: PASS（锁定 8045a309 与 4 资产 SHA-256）。
- `rebuild-from-base.mjs` 干净重建：PASS（64 declared paths / 6907+ owned+generated files）；根 tracked 树与重建树 `missing=0, diff=0`。
- `export-i18n-builtin-snapshot.mjs` 与 `--check`（根目录与重建目录）：PASS，产物 SHA-256 相同；`export-i18n-builtin-snapshot.test.mjs`：1/1 PASS。
- `check-business-overlay.mjs`（根与重建）：PASS；`check-shared-drift.mjs`（根与重建）：PASS（0 非法漂移）。
- 定向 CGO `-race`（msys64、本机 MySQL 独立测试库）：`navigation` seed 2/2 PASS、`modulegovernance` Applications ID 迁移 2/2 PASS。
- 静态门禁：`check:encoding`、`check:structure`、`check:pr-governance`、`check:business-boundaries`、`check:module-governance`、`check:ui-quality-gate`、`check:harness-permission-contract`、`check:business-ui-contract`、`check:shared-design-contract`、`check:checker-wiring`、`test:scripts`（313 PASS）、`check:inheritance-contract --strict` 全部 PASS。
- 本机原生 MySQL 隔离临时库 + 原生 Redis + 真实后端与官方 `start-smoke-vite.mjs`：
  - `ServiceCatalog.nav.spec.ts` 3/3 PASS（资源管理/应用交付分组断言 6.6s、30 个业务入口导航 1.3m、服务目录三项历史/深链/刷新 18.3s）；
  - `service-pages.spec.ts` + `ops-workbench-overview.spec.ts` 22/22 PASS；合计 25/25 PASS（在关闭旧 8080/5173 冲突服务后的干净单栈下执行）。
- 追加定向 CGO `-race`（`-p 1` 串行 + `.env.local` Redis 密码）：`navigation` 4.55s PASS、`modulegovernance` 6.77s PASS、`opsinit` 5.84s PASS、`system/i18n` 变更相关用例 9.32s PASS。
- 前端 `node scripts/run-frontend-typecheck.mjs` PASS、`eslint ServiceCatalog.nav.spec.ts` PASS、`npm --prefix frontend run build`（含全部 prebuild 门禁）PASS（27.38s）。
