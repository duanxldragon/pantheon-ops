---
title: Pantheon Ops 本地开发环境 + 115 真机从 CMDB 开始功能验证
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-17
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
---

# Task Packet: 2026-12-17-ops-live-runtime-verification-115

## Goal

利用本地开发环境（本地后端 8080、本地 MySQL/Redis、前端 Vite/smoke runner），以 115 作为真机 SSH 目标，从 CMDB 开始验证 pantheon-ops 业务功能：CMDB 主机/分组/标签/真实 SSH 采集/指纹拒绝，BizScope 归属绑定，Deploy 凭据与真实 SSH 部署任务，Service Catalog 实例，FileDist 本地存储，Observability 真实 datasource 查询，以及 CMDB 与相关业务模块 UI smoke 和渲染证据；验证后将真实 K8s 集群（节点/命名空间/工作负载/Pods/Events/YAML/Service/ConfigMap）与真实 Prometheus（datasource/catalog/instant/range/labels）验证固化为可复用 Playwright live smoke specs，并清理全部测试数据、复核真机残留状态。

## Scope

### In

- 本地环境预检：后端 `127.0.0.1:8080/healthz`、admin 登录 + cookie/CSRF、CMDB 主机列表、本地 MySQL/Redis 可用性、115 SSH 连通性与远端工具检查。
- CMDB 真实链路：115 主机详情；错误主机指纹拒绝且无状态变更（`cmdbhost.ssh_host_key_mismatch`）；正确指纹真实 SSH 采集更新 OS/CPU/内存/磁盘/指纹/可达状态；主机创建/列表/更新/详情/删除与标签条件主机组成员。
- 下游集成链路：创建测试 BizScope 并绑定 115 主机；创建 Deploy 凭据（响应不泄露 secret）；通过凭据采集 115 并保存默认凭据；创建 Service Catalog 应用/服务/VM 实例指向 115；创建 Deploy 包与 SSH install 任务，真实在 115 执行无害 `echo` 标记并校验 stdout/主机写回；创建 host-only uninstall 任务清理临时组件；FileDist 本地上传/列表/下载/删除；Observability datasource 列表/连接测试/PromQL `up` 查询。
- 可复用 real live smoke specs（Playwright，opt-in）：
  - 真实 K8s：创建临时 BizScope 与带 `businessScopeId` 的 cluster，注册/同步 115 k3s，读取节点；创建 ownership 绑定的临时 namespace；通过产品 API 读取 workloads/Pods/Events/workload YAML，创建/列表/详情读取 ConfigMap，读取临时 Deployment 的 ClusterIP Service；清理临时 namespace（等待删除）/cluster/BizScope。
  - 真实 Prometheus：自动发现既有健康 Prometheus datasource，验证 `/test`、`/query-fields` catalog、instant query `up`、range query `up`、`/labels`、`/label-values?label=__name__`。
- UI/渲染验证：`test:smoke:business:cmdb` 10 项 UI/API smoke；临时 Playwright 渲染 spec 采集 CMDB 主机列表与 115 主机详情的桌面 Light/Dark 和移动端截图（截图前在 DOM 中掩码目标 IP）；运行 observability（含 filedist 页面）、service、k8s、deploy API 业务 smoke 套件。
- 测试数据清理与残留复核：全部创建的 scope/host/group/credential/application/service/instance/package/task/file 清理；115 主机恢复 `businessScopeId=0`、`defaultCredentialRefId=0`、无临时 installed component；真实 K8s 临时 namespace/rolebinding 无残留。

### Out

- 不修改任何产品源码、API、权限、菜单、i18n、数据库迁移或契约。
- 不删除/修改既有非本任务本地 DB 数据；不执行外部生产操作。
- 不在对话、日志、证据或提交中写入密码、Token、SSH 目标地址/私钥路径等凭据明文。
- 不在 115 上执行破坏性命令；仅无害 `echo` 标记、只读探测及可清理临时命名空间内资源；不使用临时 Python 探测脚本作为长期测试。

## Primary Layer

business/*

## Dependency Layers

- `platform`: local dev backend/frontend build, MySQL/Redis, shared contracts and Foundation release facts.
- `business/*`: CMDB, BizScope, Deploy, Service Catalog, FileDist, Observability, K8s UI smoke verification and reusable K8s/Observability live smoke.

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: ui-runtime
- Delivery Tier: L2
- Priority: P1
- Coverage Dimensions:
  - behaviour
  - runtime-quality
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `docs/reviews/pantheon-ops真实环境验证清单-2026-11-20.md`

## Baseline

- Ops main: `f9d7bc0eea9b1f1273e774bd598cf6893fd2fe68`
- Foundation: `pantheon-base-v0.26.1` / `bb295111d4b20337fbd1b4d4376b6f95978bb8a8`
- VERSION: `0.26.1`

## Expected Files

### Create

- `.harness/tasks/2026-12-17-ops-live-runtime-verification-115/manifest.json`
- `docs/harness/tasks/2026-12-17-ops-live-runtime-verification-115.task.md`
- `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/live-result.json`
- `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/live-smoke-summary.json`
- `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/raw-k8s-live-summary.json`
- `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/raw-observability-live-summary.json`
- `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/ui/*.png`
- `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/summary.md`
- `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/commands.json`
- `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/review.md`
- `frontend/tests/smoke/business/k8s/k8s-live.spec.ts`
- `frontend/tests/smoke/business/observability-live.spec.ts`
- `frontend/tests/smoke/helpers/live-env.ts`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`
- `frontend/package.json`
- `frontend/tests/smoke/README.md`

### Do Not Touch

- `frontend/src/**` product source
- `backend/**` product source
- `foundation-release.lock.json`
- `pantheon-base/**`

## Implementation Notes

- 最小复杂度阶梯：复用既有本地开发后端/MySQL/Redis、既有 smoke runner、Playwright API config、既有 `.env.local` 真机凭据和既有业务 API 契约；仅新增 2 个 opt-in live specs、1 个环境 helper 和 `package.json` scripts，不新增产品代码或依赖。
- 仅做可逆验证与自有测试数据清理；所有新建 fixture 使用 `live115-*` / `k8s-live-*` 唯一标识并在 finally 中按依赖顺序清理。
- 凭据仅在进程内从 `.env.local` 读取，不写入日志/证据；kubeconfig 通过本地被忽略文件或 base64 环境变量提供并在内存中重写 API server，不输出内容；目标 IP 在证据与截图中掩码；115 上只执行无害 `echo`、只读探测和可清理临时命名空间资源。
- 真实 K8s 读取需要 cluster scope + namespace ownership binding；Service 读取携带服务端派生 impersonation identity，live spec 在临时 namespace 内通过只读 `view` RoleBinding 提供该身份访问并在删除 namespace 后自动清理，不修改产品权限实现。

## Verification Plan

- 历史已执行（不再作为长期测试入口）：`python .tmp/ssh_probe.py`（已删除）、`node .tmp/live-run.mjs`（一次性 live harness，证据留存 `live-result.json`）
- `cd frontend && npm run test:smoke:business:cmdb`
- 历史临时 Playwright visual spec（运行后移除）生成 `ui/*.png`
- `cd frontend && npm run test:smoke:business:observability && npm run test:smoke:business:service && npm run test:smoke:business:k8s && npm run test:smoke:business:deploy:api`
- `cd frontend && npm run test:smoke:business:k8s:live`
- `cd frontend && npm run test:smoke:business:observability:live`
- `cd frontend && npx eslint tests/smoke/business/k8s/k8s-live.spec.ts tests/smoke/business/observability-live.spec.ts tests/smoke/helpers/live-env.ts && npm run type-check && npm run check:smoke-coverage-contract && npm run check:smoke-web-base`
- `npm run check:task-packet`、`check:evidence`、`check:review --strict` 及结构/编码/文档 frontmatter 检查

## Evidence Required

- `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/live-result.json`
- `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/live-smoke-summary.json`
- `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/raw-k8s-live-summary.json`
- `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/raw-observability-live-summary.json`
- `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/ui/*.png`
- `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/summary.md`
- `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/commands.json`
- `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/review.md`

## Human Gates

- 维护者指令：利用本地开发环境，115 作为真机，从 CMDB 开始验证 pantheon-ops 的功能；测试须复用现有 smoke/Playwright 框架并可长期复用，不临时拼凑 Python 脚本。

## Acceptance Criteria

- [x] A1 本地开发环境与 115 真机预检通过，登录/cookie/CSRF 与 SSH 连通性正常，凭据未输出。
- [x] A2 CMDB 正常/异常指纹与真实 SSH 采集、主机 CRUD/组标签归属验证通过。
- [x] A3 BizScope + 凭据 + Service Catalog + Deploy SSH install/uninstall + FileDist + Observability 集成链路通过。
- [x] A4 CMDB UI smoke 10/10 与渲染截图证据（桌面 Light/Dark、移动端、IP 已掩码）完成；相关业务 smoke 结果如实记录。
- [x] A5 清理与残留复核完成（115 主机 scope/credential/installed components 恢复；真实 K8s 临时 namespace/rolebinding 无残留）；evidence/commands/review 完整且无凭据/目标地址泄漏。
- [x] A6 可复用 Playwright live specs（真实 K8s 集群读取真实数据；真实 Prometheus datasource/test/catalog/instant/range/labels/label-values）已新增、通过 lint/type-check 与实际运行并清理，不使用临时 Python 探测脚本。

## Linkage

- Task ID: `2026-12-17-ops-live-runtime-verification-115`
- Task Manifest: `.harness/tasks/2026-12-17-ops-live-runtime-verification-115/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/`
- Review File: `.harness/evidence/2026-12-17-ops-live-runtime-verification-115/review.md`
- Plan References: `docs/PROJECT_INHERITANCE.md`, `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX refreshed
