# 2026-12-22-ops-mg-p0-baseline-inventory 总结

## 交付

- `docs/architecture/module-governance/repository-baseline.md`：P0-1 仓库与 Foundation 基线（工作区/分支/HEAD、锁定 release/commit、sibling Base HEAD 仅参考、继承文件所有权、overlay 声明概览、变更归属判断、质量门禁状态）。
- `docs/architecture/module-governance/module-inventory.md`：P0-2 真实模块资产清单（8 个可启停候选模块 + 6 类内部支撑目录，含 entrypoint/routes/frontend/permissions/menus/migrations/background_tasks/provides/dependencies/disable_safe/open_questions；组合根现状；前端注册链；7 项发现移交后续 P0 任务）。

## 关键结论

1. 当前分支 `feat/ops-cmdb-phase4-agent`、HEAD `0e10578806b85f44d4d976fb4868be2af2b5b68f`，工作区脏（Phase 4 未提交 + 本次任务包 + 未跟踪用户任务书）；后续任务必须重新核对候选并保留他人改动。
2. 锁定基线 `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`，`VERSION=0.26.5`。
3. Ops 自有路径以 `business-overlay.json` 为唯一来源：56 条 businessPaths、33 个组件、25 对业务迁移、9 个 frontendModules、1 个 backendModules（opsinit）。
4. 内部支撑（credential/secrets/metrics/capability/shared/opsinit）不应直接暴露为用户可启停模块。
5. 只读发现 7 项跨模块/生命周期/配置问题（直接 import、后台任务脱离统一 parent context、CMDB-BizScope 弱绑定、K8s install 硬依赖 HostService、Observability 直接查 BizScope 表、DataScope 依赖、Base Business Runtime Settings 未被 Ops 使用），移交 P0-3/P0-4/P0-5/P0-8 与 ADR。

## 边界

- 未修改任何业务代码、迁移、overlay 生成文件或 Base 文件。
- 未提交未跟踪用户任务书。

## 验证

- 只读取证命令与结果见 `commands.json`；`check-business-overlay` 与 harness 门禁因执行器分类器间歇不可用记为 `not-run`，由收口/后续任务复跑。

## 残留

- `check-business-overlay`、`check-task-packet`、`check-evidence`、`check-review`、`render-task-index --check` 尚未实际执行退出码；执行器恢复后复跑。
