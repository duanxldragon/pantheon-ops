# 2026-12-29-ops-v02610-foundation-consume 收口总结

## 范围

消费官方 `pantheon-base-v0.26.10` Foundation Release，把 Ops 告警中心与操作日志的 `?keyword=` 深链预填收归 Base 共享页，消除 Ops 对 `frontend/src/modules/system/audit/OperationLogList.tsx` 的本地覆写，并同步 v0.26.9/v0.26.10 继承修复。

## 交付结果

- **官方发布锁定**：`foundation-release.lock.json` 锁定 `pantheon-base-v0.26.10` / `ffda334d1a9283b2b2f3c3342f2a0531b893cd58`；annotated tag `pantheon-base-v0.26.10` 指向该 commit；GitHub Release 为 Latest，4 个资产校验通过（bundle SHA-256 `cea2e8b2c50dc0ee28b88311bf793de8a7bbdfc3e45fb7b8e9a877ef621d3cbd`，repo.tar SHA-256 `756a68e28253d0a82855b02c9759b63e7d21f544bf84040f8645a8f9b1b467d7`）。
- **Base 改动内容**：共享操作日志页支持有界 `?keyword=` 深链预填（128 字符上限），包含 v0.26.9 的安装清单/文档修复（Go 1.26.12、Kubernetes 必需 secret 键与 `pantheon_base` 库名、`PANTHEON_ENABLE_DYNAMIC_MODULES=false`、镜像 tag）与 post-v0.26.8 依赖更新；无数据库迁移、业务 API、权限、菜单、审计或 i18n 数据合同变更。
- **Ops 消费与同步**：`VERSION=0.26.10`；同步 Base 继承的 Dockerfile、Kubernetes 清单、共享文档与测试、前端操作日志页；更新 README、docs 索引、`docs/PROJECT_INHERITANCE{,.en}.md` 版本锚点与 `docs/release-notes/RELEASE_NOTES_v0.26.10.md`。
- **Overlay 与重建器**：`business-overlay.json` 补充声明 Ops 既有 `docs/release-notes`、RC1 运维文档、`config/security-pattern-baseline.json`、acceptance smoke 与 `playwright.acceptance.config.ts`；重建器保留 `check:module-governance`/`test:module-governance` 脚本与 module-governance 路由守卫注册，确保 clean rebuild 不再丢失 Ops 资产。

## 验证摘要

- 官方资产 SHA-256 与 lock/commit 校验通过；clean rebuild（`.tmp/clean-base-overlay`，62 declared paths / 6698 owned+generated files）通过 `check-business-overlay` 与 `check-shared-drift`；活动 Ops tracked 树与 rebuild 树 diff=0、missing=0。
- 根仓库一致性：`shared drift` 比较 965 项、955 项完全一致、10 项已声明 allowlist、618 项业务 overlay 跳过、52 个派生迁移验证通过，无非法漂移。
- `check-business-overlay`、`check-shared-drift`、`check-shared-design-contract`（843 files / 243 business）、`check-inheritance-contract`（0 findings）、`test:business-overlay`（61/61）与前端 `tsc -b` 通过。

## 已知缺口

- 本会话无独立只读评审，review gap 已记录在 `review.md` 与 manifest humanGates；Ops 变更未在本会话提交或创建 PR。

## CI 自愈补记（2026-12-29）

- Docs Governance `test:scripts` 暴露 clean rebuild 覆盖 Ops 适配的 `tests/scripts/merge-queue-workflow.test.mjs`（Base 版本断言 `.github/workflows/ci.yml` / Base 检查名，Ops 无该 workflow）。
- 修复：将该测试文件声明进 `business-overlay.json` 的 `repositoryOverlayPaths`，恢复 Ops 检查名适配，重跑 clean rebuild 确认保留（owned+generated 6699）；本地 `test:scripts` 312/312 PASS，`check:business-overlay` OK。
