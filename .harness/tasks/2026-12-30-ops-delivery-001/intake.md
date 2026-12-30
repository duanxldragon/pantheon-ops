# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: Base, VERSION, foundation lock, live infrastructure, user documents, existing permissions

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: Validate and preview a local project environment plan for existing Harbor, Nacos and Kubernetes instances.
- Out of Scope: Remote access, credentials, account creation, cluster writes, UI changes and schema migration.

## 3. 强制复用既有 Helper / 组件

- Must Reuse: BizScope businessScopeId and BusinessEnvironment id, business-overlay.json, Node standard library and node:test

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: N/A offline files only, no HTTP or authorization claims
- Negative / Boundary Cases: Reject tenant, project or environment mismatch, wrong reference, unknown fields and ambiguous ownership. No server change or new 403 path.

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A offline CLI only

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: N/A no web text, runtime locales, DB seed, menu or permissions changed
- Verification Command: npm run verify:slice, node --test tests/scripts/environment-plan.test.mjs, npm run check:business-overlay
- Open Questions: none
