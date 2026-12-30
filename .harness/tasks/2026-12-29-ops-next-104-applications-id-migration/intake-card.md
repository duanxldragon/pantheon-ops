# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: `../pantheon-base/**`, `backend/modules/business/k8s/service/**`, `business:service:*`, `/business/service`, `biz_*` 表名

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 将模块治理 ID 与 Service 相关集成 ID 迁移到 Applications canonical ID，提供幂等、冲突 fail-closed 和旧 ID 兼容读取。
- Out of Scope: 权限 key、API group、错误码、数据库业务表、导航 M 目录和视觉改造。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `modulegovernance.Service.Migrate`、现有唯一键模型、`FindModule`/`FindIntegration`、OpsInit integration checker。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 保持模块治理现有权限合同。
- Negative / Boundary Cases: 旧/新 ID 同时存在且状态冲突时迁移失败；旧 ID 单独存在时保持 enabled/disabled、版本和审计历史。

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A（本切片不改 UI）。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不改 `business.service` 错误与 i18n namespace。
- Verification Command: `go test ./modules/business/modulegovernance ./modules/business/applications ./modules/business/opsinit ./modules/business/deploy`
- Open Questions: none
