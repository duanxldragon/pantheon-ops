# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: pantheon-base, foundation-release.lock.json, 产品业务源码

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 官方脚本更新 method-consumption 回执 pin 至已审查 harness commit 并通过严格校验；在干净提交上重建 RC1-011 候选事实文件。
- Out of Scope: 不重发 Base 发行，不修改产品代码或 foundation-release.lock.json。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: check-method-consumption.mjs --update, rebuild 后干净的 main 基线, frontend npm run build, go build ./cmd/server, git-archive/lock 校验字段。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: N/A（治理与候选构建事实，不改运行时权限）。
- Negative / Boundary Cases: 工作树非干净（含 backend/frontend 未提交变更）时脚本 fail-closed 拒绝标 clean。

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A（构建 frontend dist 走完整 prebuild 门禁）。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: N/A（不修改 i18n）。
- Verification Command: node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-30-ops-next-002-rc1-candidate-closeout/intake-card.md --profile pantheon && node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-30-ops-next-002-rc1-candidate-closeout.task.md
- Open Questions: none
