# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、.pr-body-sonar2.md、共享契约语义改动（需 Base-first）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S5 SEC-005 秘密与凭据治理验收：覆盖凭据/配置秘密加解密与密钥校验、观测数据源/通知/Webhook 秘密加密与脱敏、Deploy 秘密参数/预览/下载/内联秘密拒绝、WebShell 主机密钥错误不泄露、K8s/OIDC 安全断言与静态安全模式检查 triage，形成矩阵与显式 gap。
- Out of Scope: 改动加密/凭据框架或共享契约；密钥轮换基础设施；Base/系统域改动；SEC-006～SEC-010 其余安全条目。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: Base `backend/pkg` 加密与凭据契约、业务 `credential`/`secrets` 模块与测试、observability 加密/脱敏测试、deploy 秘密参数/预览/下载测试、`scripts/check-security-patterns.mjs`、`.tmp/run-with-env.mjs` 按变量名注入凭据。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 复用既有 Credential/Datasource/Deploy/Task 权限与 DataScope；不新增权限码。
- Negative / Boundary Cases: 无密钥/空值加密拒绝、篡改密文解密失败、损坏/旧重复秘密不泄露新值、内联秘密引用拒绝、预览不回显秘密、WebShell 主机密钥错误不落密钥、SMTP 私网拒绝与邮箱 CRLF 拒绝、跨租户凭据/数据源不可读写。

## 5. UI 六态与交互锚点

- UI States & Prototype: 后端凭据/秘密治理验收，不改前端组件/视觉；不新增截图证据。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增/修改 i18n key。
- Verification Command: `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m -run 'Test(CredentialEncryptDecryptRoundTripAndKeyValidation|...)' ./modules/business/credential ./modules/business/secrets ./modules/business/observability ./modules/business/deploy ./modules/business/cmdb/webshell ./modules/business/k8s/rbac`；`npm run check:security-patterns`（记录 29 fresh findings）。
- Open Questions: none
