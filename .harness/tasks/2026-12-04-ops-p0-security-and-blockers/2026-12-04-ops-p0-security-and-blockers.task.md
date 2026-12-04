# Task Packet: 2026-12-04-ops-p0-security-and-blockers

Ops P0 安全边界与阻断级硬伤止血

## Goal

在推进本批体验改造前，清零全局审查暴露的跨租户隔离、命令注入、通知失效、幂等冲突与前端功能阻断缺陷。

## Primary Layer

business/*

## Dependency Layers

`business/filedist`、`business/deploy`、`business/k8s`、`business/observability`、`business/cicd`、`business/cmdb`、`business/opsinit`。平台层与系统域的共享行为按正式 Base release 消费。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `DESIGN.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`

## Scope

### In

- 后端租户与安全隔离止血：修复 `filedist` `DistributionService.WithTenantContext` 传播 `storageService` 租户上下文、`UpdateStorage` 补 `tenantScoped`、`getFilePathContext` 修复受限角色查询 `FileStorage` 的 SQL 500、`opsinit` 接线 `FileDistributionAuthorizer`；修复 `k8s/release` `WithTenantContext` 闭包逃逸与 `Rollback` 写校验、`k8s/namespace` 建同名失败不误删既有 Binding、`k8s/rbac` 补租户过滤与精确动作匹配；重构 `opsinit` 幂等中间件按 `tenant+user+method+path` 隔离且失败释放。
- 后端注入、事务与核心功能止血：修复 `deploy` Nginx 模板 `SOURCE_URL` 校验与单引号转义、`curl` 补 `--` 与协议白名单、Harbor 密码换行拦截；修复 `deploy` CSV 导入不可变锁与原子事务回滚；补齐 `POST /tasks/:id/rollback` 权限路由与 `CanRollback` 状态一致；修复 `k8s/ingress` `rule.HTTP` 空指针 panic 与 `storage.DeletePV`；修复 `observability` Slack/钉钉/飞书通知二次包裹与签名、Loki 多租户 GET 与 VM `8428`/Tempo `3200` 端口白名单；修复 ArgoCD 64 字符 hex 密钥解码（兼容历史密文读取）与事务外调用外部 Sync。
- 前端阻断级硬伤止血：CMDB 主机列表与 Deploy 任务列表打通直达完整详情页入口（不再被静态 Modal 阻断）；`DeployCredentialList` 私钥模式切换为 `SecretTextArea` 保留 PEM 换行；放开非 nginx 内置模板的 SSH 执行器选择并补全参数标签 i18n；修复 6 处 `canCreate` 误隐藏导出/导入按钮；修复 `k8s/index.ts` 漏注册 `k8sDashboardWidgets`、`ClusterList` 编辑丢失 `kubeconfig`、`CmdbHostList` 无效 Arco Tag 色值与 `DeployTemplateList` Switch 双子元素。

### Out

- 页面大改版、Base 共享源码改动、空壳执行器新能力开发（分别归属对应后续子任务与 Base 排期）。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-p0-security-and-blockers/summary.md`
- `.harness/evidence/2026-12-04-ops-p0-security-and-blockers/commands.json`
- `.harness/evidence/2026-12-04-ops-p0-security-and-blockers/review.md`

### Modify

- `backend/modules/business/filedist/distribution_service.go`
- `backend/modules/business/filedist/storage_service.go`
- `backend/modules/business/opsinit/opsinit.go`
- `backend/modules/business/opsinit/idempotency_middleware.go`
- `backend/modules/business/deploy/deploy_service.go`
- `backend/modules/business/deploy/deploy_fixed_templates.go`
- `backend/modules/business/deploy/deploy_import_export.go`
- `backend/modules/business/deploy/permission_routes.go`
- `backend/modules/business/k8s/release/release_service.go`
- `backend/modules/business/k8s/namespace/namespace_service.go`
- `backend/modules/business/k8s/rbac/rbac.go`
- `backend/modules/business/k8s/ingress/ingress.go`
- `backend/modules/business/k8s/storage/storage.go`
- `backend/modules/business/observability/notification_service.go`
- `backend/modules/business/observability/datasource_service.go`
- `backend/modules/business/cicd/argocd/argocd_encryption.go`
- `backend/modules/business/cicd/argocd/argocd_service.go`
- `frontend/src/modules/business/cmdb/host/CmdbHostList.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskList.tsx`
- `frontend/src/modules/business/deploy/task/deployTaskListColumns.tsx`
- `frontend/src/modules/business/deploy/credential/DeployCredentialList.tsx`
- `frontend/src/modules/business/deploy/template/DeployTemplateList.tsx`
- `frontend/src/modules/business/k8s/index.ts`
- `frontend/src/modules/business/k8s/cluster/ClusterList.tsx`
- 按任务范围同步受影响模块的权限、locale、单测与 smoke。

### Do Not Touch

- Base 锁定快照的共享产品源码（变更由 Base 承接）
- 已发布迁移、历史验收凭证及生产配置

## Implementation Notes

- 作为本批 [开发计划](../2026-12-04-ops-grok-ux-remediation/plan.md) 的 Batch 0 最优先前置包，全部其余子任务在此止血包完成后或以其为基线推进。
- ArgoCD 64 字符 hex 密钥修复必须实现双解密回退（优先 `hex.DecodeString` 32 字节密钥，失败回退历史前 32 ASCII 字节并支持轮换），确保平滑兼容存量加密数据。
- 涉及 `filedist` 跨租户与受限角色下载的单测必须走真实 `WithTenantContext` 克隆路径与受限角色下载自身文件路径，消灭“测试替身掩盖真漏洞”。

### Source References

- `.harness/tasks/2026-12-04-ops-grok-ux-remediation/plan.md`
- `backend/modules/business/filedist/distribution_service.go`
- `backend/modules/business/opsinit/idempotency_middleware.go`
- `backend/modules/business/deploy/deploy_service.go`
- `backend/modules/business/k8s/release/release_service.go`
- `backend/modules/business/observability/notification_service.go`

## Verification Plan

- Windows 启用 MinGW + CGO 运行受影响模块与完整 `go test -race ./...`；前端运行 `npm run type-check`、`npm run lint`、`npm run build`、`npm run test:unit` 及 `npm run test:smoke:business`；仓库根运行 `npm run check:business-foundation` 与 `npm run check:harness-permission-contract`。

### Acceptance Criteria

- 新增并跑通真实 MySQL 跨租户回归测试：验证 `filedist` 跨租户文件引用拒绝、默认存储互不干扰、受限角色下载本人文件 200 与 CMDB Selection 正常授权；验证 `k8s/release` 租户闭包隔离、`namespace` 建重名不删既有绑定、`rbac` 租户隔离；验证 `opsinit` 幂等键按租户/路径隔离且 4xx/5xx 释放。
- 新增安全与边界单测覆盖 `deploy` 命令/参数注入拦截、CSV 导入不可变与事务原子性、`rollback` 权限路由、`ingress` nil HTTP 防护、通知渠道协议与签名、Loki GET 与端口白名单、ArgoCD 密钥解码兼容。
- 前端回归验证 CMDB/Deploy 列表可直达完整详情页、私钥输入保留多行 PEM、全部内置模板可选 SSH、导入/导出按各自权限可见、K8s 首页 Widget 注册生效且编辑 kubeconfig 正确提交，所有受影响 Go race（Windows MinGW+CGO）与前端 lint/type-check/build/smoke 全绿。

## Linkage

- Task ID: 2026-12-04-ops-p0-security-and-blockers
- Task Manifest: .harness/tasks/2026-12-04-ops-p0-security-and-blockers/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-grok-ux-remediation/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-p0-security-and-blockers/
- Review File: .harness/evidence/2026-12-04-ops-p0-security-and-blockers/review.md

## Evidence Required

- 在任务证据目录保存候选 SHA、命令与退出码、跨租户/安全反例回归回执、受影响页面 1440×900/390px 渲染证据。
- 高风险安全与跨租户改动保留独立评审回执或显式 L2 review gap。

## Human Gates

- 涉及既有 ArgoCD 加密密钥兼容升级路径时需确认迁移策略；随父计划完成维护者验收。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
