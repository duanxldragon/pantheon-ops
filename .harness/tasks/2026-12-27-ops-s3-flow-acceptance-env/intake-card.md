# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L1
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、未记录的产品代码/API/DB/权限/i18n 变更、.pr-body-sonar2.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S3 FLOW-001：定义四条黄金路径的真实验收环境、测试租户/权限角色、测试主机/集群、服务样例、部署包与可观测性数据源，探测当前可用环境并列出可用/缺失项、隔离与清理规则、后续 FLOW 任务输入。
- Out of Scope: 执行 FLOW-002～022 的代码改造或端到端验收；创建/修改生产数据或外部集群；修改 API/DB/权限/i18n/Base。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 既有 `.env.local` 环境（只按变量名读取，不打印）、Docker `pantheon-cmdb-isolated-ssh:latest` 隔离 Linux 靶机、本地 MySQL/Redis、既有 Playwright smoke/验收脚本、既有 2026-12-08 主机监控联动与 2026-12-24 isolated Linux lane 证据、`scripts/verify-slice.mjs`。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 验收统一使用独立测试租户/测试前缀；管理员用于准备数据，另建只读受限角色验证无权限/只读路径；不得复用生产账号。
- Negative / Boundary Cases: 测试数据必须可清理（唯一前缀 + API 删除 + Docker `--rm` + 临时库）；禁止写生产数据；外部数据源/集群不可用时必须标记 gap，不以 Mock 或假数据通过验收。

## 5. UI 六态与交互锚点

- UI States & Prototype: 后续 FLOW/UX 真实浏览器验收覆盖 1440×900 与 390×844、加载/空/错误/部分失败/模块关闭/无权限六态；本任务仅定义环境与清理规则，不修改 UI。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增/修改 i18n/权限/菜单/迁移；验收结果与缺口写入 `S3-FLOW-001-ENVIRONMENT.md` 与 `env-probe.json`。
- Verification Command: `node .tmp/flow001-env-probe.mjs`（仅输出可用性布尔/状态，不输出凭据）；harness 聚焦校验。
- Open Questions: none
