# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: pantheon-base, foundation-release.lock.json, 分支保护必需门禁配置, pr-automation.yml 的 Secret 校验

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 完成上线前本地可验证项汇总收口，更新 RC1-012/S9 外部 Gate 记录，将 NEXT-303 与总任务 manifest/队列收口为 completed 并显式列出三项受控外部边界。
- Out of Scope: 不伪造硬件压测、人工签名或 Secret 配置结果；不修改工作流绕过 Secret 检查。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 既有 RC1-R08 演练证据、PR #326 CI check-runs、rc1-012-admission-decision.md、render-task-index.mjs。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: N/A（文档与门禁证据收口）。
- Negative / Boundary Cases: 外部项未完成时绝不写入“已实测生产硬件通过”等虚假结论。

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A（视觉与功能人工验收使用本地 8080/5173 环境由维护者进行）。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: N/A。
- Verification Command: node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-30-ops-next-303-release-gate-closeout/intake-card.md --profile pantheon && node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-30-ops-next-303-release-gate-closeout.task.md
- Open Questions: none
