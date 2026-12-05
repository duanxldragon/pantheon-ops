# Task Packet: 2026-12-04-ops-k8s-oidc-identity-federation

Stage 4：内网 OIDC 身份认证独立化（PoC 与按需激活）

## Goal

在需要工程师直连 `kubectl` 或彻底脱离 KubeSphere 身份体系时，先验证内网多集群 API Server OIDC 兼容性，再打通 Base 不可变用户 ID 与内网 OIDC IdP 的身份联邦并复用既有 RBAC 同步控制器。

## Primary Layer

business/*

## Dependency Layers

`business/k8s`、`system/auth`。若涉及 Base 认证扩展，必须按 Base-first 原则先在 `pantheon-base` 评审并发布正式 release。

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
- `docs/contracts/SYSTEM_AUTH_CONTRACT.md`
- `docs/designs/BUSINESS_K8S_MODULE_DESIGN.md`

## Scope

### In

- 前置环境验证（PoC）：核验目标存量 K8s 集群版本、API Server OIDC 启动参数修改权限、KubeSphere 共存限制、内网 CA 证书/DNS/NTP 同步及内网 IdP（如 Keycloak）选型。
- 若 PoC 通过且需要扩展 Base 登录联邦，先在 `pantheon-base` 立项评估最小认证扩展，再在 Ops 侧建立 Base 不可变用户 ID ↔ OIDC `sub`/group 映射，复用 Stage 1/2 既有的 RoleBinding 模板与同步控制器。
- 明确短 TTL OIDC Token 签发、轮换、禁用账号时的 IdP 同步吊销与 K8s RBAC 回收双保险，支持生成受控个人 kubeconfig（直连 `kubectl`）。

### Out

- 未经 PoC 验证即同时强推 OIDC 与 Impersonation 双写、破坏 Base 现有 Cookie+Opaque Token 会话合同。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-k8s-oidc-identity-federation/summary.md`
- `.harness/evidence/2026-12-04-ops-k8s-oidc-identity-federation/commands.json`
- `.harness/evidence/2026-12-04-ops-k8s-oidc-identity-federation/review.md`

### Modify

- 激活后按 PoC 结论明确受影响集群适配器与文档清单。

### Do Not Touch

- Base 锁定快照的共享产品源码（认证扩展须先经 `pantheon-base` 审定发版）
- 生产集群 API Server 配置

## Implementation Notes

- 归属 [多集群权限与同步架构计划](../2026-12-04-ops-k8s-rbac-and-sync-architecture/plan.md) Stage 4（`deferred`），在 Stage 2 受控 Impersonation 与 RBAC 同步稳定运行后按需激活。

### Source References

- `docs/reviews/pantheon-ops权限整改.txt`
- `docs/contracts/SYSTEM_AUTH_CONTRACT.md`

## Verification Plan

- 隔离内网 IdP + K8s 集群 OIDC 认证/RBAC 403/禁用吊销实测与 Windows CGO `-race`。

### Acceptance Criteria

- 完成内网 OIDC 可行性与风险评估 PoC 报告，明确所有目标集群是否支持配置 OIDC 及 Token 失效窗口策略。
- 激活实施后，多集群可统一识别内网 OIDC 身份并与 Stage 1/2 RBAC 绑定无缝生效，用户禁用后新 Token 不可签发且 RoleBinding 按优先级回收。

## Linkage

- Task ID: 2026-12-04-ops-k8s-oidc-identity-federation
- Task Manifest: .harness/tasks/2026-12-04-ops-k8s-oidc-identity-federation/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-k8s-rbac-and-sync-architecture/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-k8s-oidc-identity-federation/
- Review File: .harness/evidence/2026-12-04-ops-k8s-oidc-identity-federation/review.md

## Evidence Required

- 内网 OIDC PoC 报告、隔离集群 OIDC Token 鉴权与吊销实测回执及独立安全评审。

## Human Gates

- 维护者确认激活条件（存在 `kubectl` 直连或脱离 KubeSphere 身份强需求，且集群允许配置 OIDC）后方可启动。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
