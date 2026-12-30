# 2026-12-30-ops-v02611-foundation-consume 收口总结

## 消费结果

- 锁定官方 `pantheon-base-v0.26.11`（tag 不可变指向 `8045a309379e034c913a47c4678f073c44fd3a10`，GitHub Release 4 资产齐全）：`bundle` SHA-256 `3eb708ba6e566a5ef158a790977081b837f61a407d652b94d1354981e4d419d3`，`repo.tar` SHA-256 `4237a77922a6182d305db1237be6b2b5f6657daa4aaae873c6371943fa121170`。
- 引入 Base v0.26.11 内容：OTLP trace 导出器 `1.47.0 → 1.48.0`（修复 GHSA-49pp-h3pg-v763 / GHSA-fjhj-hvgg-j937 / GHSA-g3pw-h497-xqr9）、`minimatch` `11.0.10 → 11.0.25`（修复 GHSA-p9q2-3w37-w9wr）、i18n 缺失治理与内置快照仅收本语言译文、`FillMissingLocales` 占位不误判。
- 根 tracked 树与官方 clean rebuild 树对比：`missing=0, diff=0`；`check-business-overlay`（64 declared paths）与 `check-shared-drift`（965 比较、954 一致、11 allowlisted、0 非法漂移）在根目录与 clean rebuild 双侧通过。
- i18n 快照：`builtin_locale_resources.json` 在根目录与 clean rebuild 分别执行新导出器生成，字节哈希一致并 `--check` 通过；在 `.foundation/allowed-drift.json` 声明业务合并快照。
- Overlay 接线收口：`navigation` 目录 seed 从手工改 Base `business.go` 改为 `backendModules` 的 `navigation.Init` 注入；`business/service/ServiceCatalog` 兼容组件键写入 manifest `components`；补声明 `architecture_contract_test.go` 与 `docs/architecture/business-navigation-ia.md`。
- 顺带修复此前 CI 红灯根因：
  - `navigation/seed_test.go` 主键自增标注修正；
  - `applications_id_migration_test.go` 补 `ChangedAt` 非零时间，消除 MySQL `NO_ZERO_DATE` 拒绝；
  - NEXT-105 侧栏目录缺静态翻译导致显示原始 key `operations.navigation.*`：在 `frontend/src/modules/business/navigation/locales/` 补齐五语言资源，重建生成 `business/*.ts`；
  - `ServiceCatalog.nav.spec.ts` 按新 IA（`资源管理`/`应用交付` 两级目录）重写树断言与分层定位器，本地真实隔离栈 Playwright 验证。
