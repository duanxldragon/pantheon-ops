# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: pantheon-base 源码与版本, 业务权限码语义, 已发布迁移文件

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 消费官方正式发行 pantheon-base-v0.26.11（baseCommit 8045a309379e034c913a47c4678f073c44fd3a10），完成官方资产锁定、clean rebuild 与根目录同步、OTLP 1.48.0 与 minimatch 11.0.25 安全补丁引入、合并业务扩展后的内置 i18n 快照再导出，并同步修复 NEXT-105 遗留的三处测试/导航标签问题。
- Out of Scope: 不修改 pantheon-base；不机械改名业务表/API/权限 key；不处理 dependabot 其他分支。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: foundation-release.mjs --release, rebuild-from-base.mjs, check-business-overlay.mjs, check-shared-drift.mjs, export-i18n-builtin-snapshot.mjs, business-overlay.json backendModules/components 声明。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 既有 business:service:_、business:cmdb:_ 等权限码不变。
- Negative / Boundary Cases: 受限角色菜单按可见子项裁剪，空目录隐藏；旧 /business/service-catalog 路径与兼容组件键 business/service/ServiceCatalog 保留。

## 5. UI 六态与交互锚点

- UI States & Prototype: 新导航目录显示本地化中文标签（非原始 i18n key），服务目录在应用交付下正常展开与跳转；ServiceCatalog.nav.spec.ts 覆盖。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: navigation/locales 五语言资源补齐 operations.navigation.* 静态翻译，重新导出 builtin_locale_resources.json 并在 .foundation/allowed-drift.json 声明。
- Verification Command: node scripts/business-overlay/rebuild-from-base.mjs --target .tmp/clean-base-overlay-02611-v4 && node scripts/business-overlay/check-business-overlay.mjs && node scripts/business-overlay/check-shared-drift.mjs
- Open Questions: none
