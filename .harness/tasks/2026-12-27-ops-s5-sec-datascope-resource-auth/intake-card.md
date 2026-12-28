# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、.pr-body-sonar2.md、共享契约语义改动（需 Base-first）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S5 SEC-003 DataScope 与资源级授权验收：盘点并实跑部门/仅本人/全部数据范围在业务域资源读写、列表/详情/导出/导入、目标选择、批量写、凭据/主机/任务可见性与请求取消中的边界测试，形成验收矩阵与显式 gap。
- Out of Scope: 新增/修改 DataScope 框架或共享契约；权限键/角色矩阵变更（SEC-002）；远程执行安全深化（SEC-004）；秘密治理（SEC-005）；文件/录屏（SEC-006）；输入/SSRF（SEC-007）；审计完整性（SEC-008）；负向无副作用全矩阵（SEC-009）；风险接受（SEC-010）；Base 改动。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: Base 既有 DataScope/租户上下文契约、业务模块 `read_scope.go`/`data_scope.go`/target_selection 与 capability 复用层、既有 DataScope/隔离/授权 Go 测试、`node .tmp/run-with-env.mjs` 按变量名注入凭据。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 本切片不新增角色/权限码，复用既有部门数据范围与业务角色模型。
- Negative / Boundary Cases: 跨租户读写猜测 ID 拒绝；越权资源不出现在列表/看板/导出/目标选择；批量写与导入按行拒绝不可见/跨部门对象且不产生副作用；凭据/主机/任务写操作在锁内重检范围且范围撤销立即失败关闭；FileDist 拒绝不支持的 DataScope 并放行部门/仅本人；取消/越界资源返回 canonical 错误。

## 5. UI 六态与交互锚点

- UI States & Prototype: 本切片为后端 DataScope 与资源级授权验收，不改前端组件/视觉；不新增截图证据，浏览器路径沿用既有 smoke 与后续 UX/RC1 验收。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增/修改 i18n key；错误语义沿用既有 canonical key（`ResolveBizScopeErrorKey`/错误映射测试覆盖）。
- Verification Command: `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m -run 'Scope|Isolation|Tenant|Permission|Forbidden|Denied|OutOfScope|CrossTenant' ./modules/business/bizscope ./modules/business/service ./modules/business/cmdb ./modules/business/cmdb/host ./modules/business/cmdb/remote ./modules/business/cmdb/agent ./modules/business/cmdb/schedule ./modules/business/k8s ./modules/business/k8s/rbac ./modules/business/observability ./modules/business/filedist ./modules/business/cicd/argocd ./modules/business/modulegovernance` 与 `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m -run 'Scope|Isolation|Tenant|Permission|Forbidden|Denied|OutOfScope|CrossTenant' ./modules/business/deploy`。
- Open Questions: none
