---
title: Base 未发布工作的推送、发版与 Ops 消费协调
doc_type: Remediation
layer: business
status: Active
updated_at: 2026-11-25
linked_contracts:
  - docs/contracts/TENANT_CONTRACT_V1.md
  - docs/PROJECT_INHERITANCE.md
---

# Task Packet: 2026-11-25-ops-base-release-coordination

Base 未发布工作的推送、发版与 Ops 消费协调

## Goal

把 pantheon-base 本地独立存在的 7 个未发布提交（job 授权端口、业务运行时设置、depguard 修复、release 命名、archive 格式化保护、证据脚本修复、方法消费）与 main 上已合并的 #525/#526 合并成一次正式 foundation release，由 Ops 按锁定快照消费并重建，使 T18、T10 与 O-02 的前置依赖闭合。

## Primary Layer

business/*

## Dependency Layers

- business/*
- inheritance-sync

## Harness Profile

- Template: custom
- Overlay: pantheon-ops
- Quality Profile: runtime-quality
- Delivery Tier: L2
- Priority: P0
- Coverage Dimensions:
  - behaviour
  - architecture-fitness

## Workspace Context

- Target Repository: pantheon-ops
- Repository Role: business-consumer
- Upstream Dependencies: pantheon-base
- Downstream Consumers: none
- Sync Expectation: deferred
- Release Requirement: foundation-release
- Downstream Sync Note: 前置是 Base 正式发布携带 `63940437`（#525 静态/参数路由隔离）的 foundation release，并按锁定快照消费重建；不在 Ops 手抄 Base 文件或 override 路由匹配器。

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/TASK_PACKET_OPS_TEMPLATE.md`
- `docs/contracts/TENANT_CONTRACT_V1.md`
- `docs/reviews/pantheon-ops独立评审与外部报告核实-2026-11-20.md`
- `docs/reviews/pantheon-ops真实环境验证清单-2026-11-20.md`
- `business-overlay.json`
- `foundation-release.lock.json`

## Source Findings

- ARC-001
- 2026-11-25 pantheon-base 复核（本包 STATUS 记录）

## Scope

### In

- 核实 Base 本地分支 chore/prepare-v0.18.9 上 7 个提交的去向：上游已删除，无远程分支包含，须先决定推送或开 PR（维护者动作）
- 与维护者确定下一次 release 的范围与版本号（含 #525、#526 及上述未发布提交），记录 T18/T10/O-02 各自依赖其中哪一项
- Base 发版后在 Ops 更新 foundation-release.lock.json 并重建 overlay，核对 sharedPaths 与重建回执，不手抄 Base 文件
- 消费后回写依赖包状态：T18 解除阻塞、T10 可使用 JobAuthorizationReader、O-02 depguard 在 Ops 生效；每项以真实验证为准

### Out

- Base 内部实现与测试（归 pantheon-base 自己的任务）
- 代替维护者执行推送、打 tag、发布 release 或合并 PR
- solo-override 与任何门禁豁免
- 业务代码改动（由 T10/T18 等依赖包承接）

## Assumptions and Open Questions

- Confirmed Facts: 2026-11-25 核实：Base main 含 #525(63940437)、#526(768c3708)，VERSION 仍为 0.18.9 且无新 tag，Ops 锁定 6316f9b7；Base 本地分支 chore/prepare-v0.18.9 上游为 [gone]，git cherry 显示 7 个提交不在 origin/main 且无远程分支包含。fetch 因网络重置失败，origin/main 为本地缓存引用，开工须重新确认。
- Working Assumptions: 下一次 release 将同时携带 #525 与 job 授权端口；具体范围以维护者决策为准。
- Open Questions: 7 个本地提交如何推送、release 版本号、Base 自身门禁红灯是否阻塞发版。
- Evidence State: 本包 planned，尚无执行证据。

## Structural Scope

- Affected Subgraph: 请求路由匹配 -> 租户作用域仓储 -> 详情/导出响应
- Boundary Crossings: business/* -> pkg 公共路由契约；共享缺口 -> Base 正式 release -> Ops 重建
- Risk Nodes: ARC-001
- Graph Focus: sensitive-input-flow

## Expected Files

### Create

- `docs/harness/tasks/2026-11-25-ops-base-release-coordination.task.md`
- `.harness/tasks/2026-11-25-ops-base-release-coordination/manifest.json`
- `.harness/tasks/2026-11-25-ops-base-release-coordination/HANDOFF.md`
- `.harness/tasks/2026-11-25-ops-base-release-coordination/STATUS.md`

### Modify

- `foundation-release.lock.json`
- `business-overlay.json`
- `backend/modules/system/**`
- `backend/internal/**`
- `backend/pkg/**`
- `frontend/src/core/**`

### Do Not Touch

- `既有归档原始证据与其他执行者未提交改动`

## Implementation Notes

- Minimal Complexity Rung: reuse
- 先消费正式 release，再绑定业务详情路由；不得用 URL 改写或反向 override 绕过匹配器。
- 迁移与详情绑定按 T04 已完成的 schema 合同复用，不重做迁移。
- 接口/权限/i18n/overlay 同步关闭；未达验收保持 gap。

### Work Breakdown

- S1 核实 Base 现状：本地分支、upstream、origin/main、tag；网络可用时重新 fetch，记录 7 个提交的哈希与去向
- S2 交维护者决策：推送或开 PR、release 范围与版本号、是否先处理 Base 自己的 Sonar/门禁既有红灯；本包不代替这些外向动作
- S3 Base 发版后读取 release 资产与 checksum，按 foundation release 流程更新 Ops 锁定快照并重建 overlay
- S4 重建后跑边界检查与业务后端测试，核对 sharedPaths 未被手改，记录差异清单
- S5 回写依赖：T18 解除阻塞可开工；T10 登记使用 JobAuthorizationReader 的接入点；O-02 在 Ops 复核 depguard 是否生效
- S6 保存同候选证据（lock 前后、重建回执、测试输出）并做 findings-first review

## Acceptance Criteria

- [ ] Base 的 7 个本地提交已推送到远程或有明确处置决定，不再仅存在于单机
- [ ] 存在包含 #525 与 job 授权端口的正式 foundation release 及其 tag/asset，范围由维护者确认
- [ ] Ops 锁定快照已升级并重建，foundation-release.lock.json 与重建产物一致，重建回执入证据
- [ ] T18、T10、O-02 各自的依赖状态已回写，且未使用手抄 Base 文件或 override

## Verification Plan

- `node scripts/harness/check-boundaries.mjs --strict`，工作目录 `.`
- `go test -count=1 ./modules/business/...`，工作目录 `backend`
- 只在实际完成验收时关闭任务；缺 release 保持 gap

## Execution Roles

- Implementer Posture: 业务租户路由负责人；只改声明的业务文件，消费正式 release，不手抄 Base。
- Reviewer Posture: 对照 ARC-001/V2、双租户反例与候选哈希审查，优先验证跨租户越权面。

## Stop Points

- Base 未发布或未获授权推送时停止，不进入 Ops 侧重建。
- 需要推送、tag、发布或豁免时交维护者。

## State Plan

- Checkpoint Expectation: 开工记录锁定快照 commit 与重建回执；每轮验证追加候选绑定证据。

## Linkage

- Task ID: 2026-11-25-ops-base-release-coordination
- Task Manifest: .harness/tasks/2026-11-25-ops-base-release-coordination/manifest.json
- Evidence Directory: .harness/evidence/2026-11-25-ops-base-release-coordination/
- Review File: none
- OpenSpec Change: none
- Change Ref: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-20-ops-review-remediation/plan.md

## Evidence Required

- commands.json 含真实执行状态/cwd/源码及构建身份
- summary.md 记录 release 身份、锁定前后与重建回执
- review.md 为 findings-first 审查并含机器可读 linkage

## Human Gates

- Base 提交的推送/PR、release 范围、版本号、tag 与发布需维护者明确授权
- 需求/范围偏好、门禁策略与豁免、最终功能验收按维护者三触点契约处理

## Rollback Plan

Ops 侧回退到上一版锁定快照并重建；Base 侧动作按其自身 release 回滚流程，不在本包执行。

## Completion Checklist

- [x] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
