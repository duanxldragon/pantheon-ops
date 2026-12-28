# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**（Base-first 安装漂移在 base 仓独立分支处理）、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、.pr-body-sonar2.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S3 FLOW-005～022 真实环境验收补齐（Deploy 005/006/015～020、主机监控 007/008、K8s 009～014、告警 021/022），修复验收发现的真实缺陷并归档证据/报告。
- Out of Scope: 新增菜单/权限/迁移/i18n；在生产环境写入；向 115 写入持久资源（只建可清理临时 namespace/application 并清理）。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `flow-live-run.mjs` 隔离后端 bootstrap（临时 MySQL 库 + 本地 Redis + 随机端口）、`frontend/tests/smoke/business/deploy/*`、`.../k8s/k8s-live.spec.ts`、`.../observability-live.spec.ts`、`.env.local` 115 验收端点、既有 deploy/service/observability/k8s Go 单测与 `validateStopTransition` 状态机。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 管理员创建/清理验收数据；受限角色 403 无副作用由 S5 SEC-002/003/009 与 deploy/k8s smoke 既有用例覆盖并引用。
- Negative / Boundary Cases: 预览目标漂移 409、重复启动冲突、取消后主机 skipped、探活失败 unhealthy/down、无数据查询空结果、非法 kubeconfig `k8s.kubeconfig_invalid`、不可达集群创建失败、未绑定 namespace 拒绝 `business.service.target_not_found`、无卸载命令回滚拒绝、不支持的告警关闭/结构化资源关联登记 gap。

## 5. UI 六态与交互锚点

- UI States & Prototype: 复用真实后端 Playwright deploy/k8s/observability smoke（1440/390、只读角色、console error 断言）；AlertCenter 日志/链路/K8s/ArgoCD 深链基于 label 生成（代码核对）；本任务不新增 UI 页面，不改视觉契约。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 未新增/修改 i18n/权限/菜单/迁移；错误 key 复用现有 `business.service.*`/`k8s.*`/`business.deploy.*`。
- Verification Command: `node scripts/verify-slice.mjs --infra local --scope service` 等既有 smoke + `flow-live-run.mjs` / `flow-live-extra.mjs` live checks + 定向 Go 测试
- Open Questions: none（维护者已确认：S3 全部补齐；WinRM 继续搁置并列入 RC1 排除；CMDB-018 冻结评审接受；RC1-010 无评审人保持未执行；RC1-012 保持 pending）
