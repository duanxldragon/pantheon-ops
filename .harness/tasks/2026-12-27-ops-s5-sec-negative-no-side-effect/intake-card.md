# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、.pr-body-sonar2.md、共享契约语义改动（需 Base-first）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S5 SEC-009 负向测试无副作用断言验收：实跑 16 个业务包负向/拒绝/取消/失败关闭/回滚/无副作用 pattern 定向 Go 测试，复用 SEC-002/003/004/006 权限与隔离证据，形成负向矩阵与显式 gap（不替代浏览器/HTTP 全角色 403 矩阵）。
- Out of Scope: 修改权限/远程执行/事务产品代码；Base/系统域改动；SEC-010 风险接受；S7 UX-007 浏览器逐页 403 矩阵。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 既有负向/拒绝/取消/回滚测试命名与测试库；SEC-002 权限合同、SEC-003 DataScope/资源授权、SEC-004 远程安全、SEC-006 文件访问控制证据；.tmp/run-with-env.mjs 按变量名注入凭据。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 复用既有业务权限/DataScope 与受限角色测试夹具；不新增权限码。
- Negative / Boundary Cases: 未授权/跨租户/拒绝前不产生 DB 写入；取消上下文不调用执行器/远端；失败关闭无副作用；非法输入前置拒绝且无写入；事务失败回滚；错误可观测且不泄露秘密；非法状态转换拒绝。

## 5. UI 六态与交互锚点

- UI States & Prototype: 后端负向无副作用断言验收，不改前端组件/视觉；全角色逐页浏览器 403/无副作用矩阵留 S7 UX-007/RC1。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增/修改 i18n key；错误语义沿用既有 canonical key。
- Verification Command: node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m -run 'Test(.*(Reject|Denied|Forbidden|WithoutMutation|NoRows|WithoutRows|BeforeRows|NoDBWrite|Canceled|FailClosed|Rollback|DoesNot|NoSideEffect|WithoutSideEffect|Invalid._No|RejectsUnsafe|RejectsForged|NoSecretLeak|PreCanceled|CancelDuring|RequiredPermissions|PermissionDenied)._)' ./modules/business/cmdb ./modules/business/cmdb/host ./modules/business/cmdb/agent ./modules/business/cmdb/remote ./modules/business/cmdb/schedule ./modules/business/cmdb/script ./modules/business/cmdb/filemanager ./modules/business/cmdb/webshell ./modules/business/cmdb/batch ./modules/business/cmdb/command ./modules/business/filedist ./modules/business/k8s/rbac ./modules/business/observability ./modules/business/service ./modules/business/bizscope ./modules/business/modulegovernance
- Open Questions: none
