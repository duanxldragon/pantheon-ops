# RC1-010 独立代码与架构评审材料包（待独立评审）

- 状态：**NOT EXECUTED / pending 独立评审人**
- 说明：本轮无独立只读评审子代理/独立评审人可用；以下为可直接交付独立评审人的材料包、重点复核项和触发记录模板。本文件不构成“独立评审通过”，不得作为 RC1-012 通过依据。

## 评审对象与基线

- Ops 仓库：`pantheon-ops`，`main` HEAD `07d54fdb21672386c6244dd24d250cd514eddc7f` + 本轮未提交工作树（S7 前端改动/任务包/证据/文档；已有其他未提交业务修复）。
- Base Foundation：`pantheon-base-v0.26.8` / commit `1bbf57854b89941bfa7178285e05b07423743adb`（`foundation-release.lock.json`）。
- 产品版本：`VERSION 0.26.8`。
- 数据库迁移：58 up/58 down/1 preflight（S6 清单，`rel006-migration-inventory.log`）。
- 候选构建清单：`rc1-011-candidate-build.json`（当前为未提交工作树候选草案，非 tag 发布物）。

## 评审材料清单

| 类别           | 材料                                                                                                                                                                                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 范围/环境      | `rc1-001-scope-freeze.md`、`rc1-002-environment-matrix.md`                                                                                                                                                                                                                      |
| 文档核对       | `rc1-003-install-init-docs.md`、`rc1-004-runbook-audit.md`、`rc1-005-security-permission-audit.md`、`rc1-006-upgrade-recovery-audit.md`、`rc1-docs-audit.json`、`rc1-003-install-config-check.log`                                                                              |
| 测试与真实环境 | `rc1-007-test-summary.md`、`rc1-008-real-env-summary.md`、S5/S6/S7 证据目录、live acceptance `2026-12-03-ops-live-acceptance/`                                                                                                                                                  |
| 风险           | `rc1-009-known-risks.md`、S5 `risk-register.md`、S0/S1 `S0-S1-FINDINGS.md`                                                                                                                                                                                                      |
| S7 变更重点    | `frontend/src/modules/business/opsinit/{OpsWorkbench.tsx,ServiceOverviewPanel.tsx,serviceOverviewModel.ts,api.ts,ops-workbench.css}`、`frontend/src/modules/business/deploy/task/DeployTaskList.tsx`（`linkedServiceId` 筛选）、5 语言 locales/resources、单测/smoke 与 S7 报告 |
| 候选构建       | `rc1-011-candidate-build.json`、`candidate-facts.log`                                                                                                                                                                                                                           |
| 准入           | `rc1-012-admission-decision.md`                                                                                                                                                                                                                                                 |

## 重点复核清单（必须由独立评审人给出结论）

1. **数据所有权与跨模块调用**
   - ARCH-F-01：observability 直接 import CMDB host/bizscope 并查询 `biz_cmdb_host`/`biz_business_scope` 表；是否已有修复/批准例外。
   - ARCH-F-02：k8s 对 CMDB `*host.HostService` 具体类型硬依赖；是否已能力化或写入架构决策。
   - ARCH-F-03/04：bizscope 引用检查跨表读；opsinit dashboard_provider 直读多个业务模块表；与 S7 服务总览使用公开 HTTP API 只读聚合的边界差异。
   - S7 服务总览是否保持“只聚合与导航、不拥有专业模块数据与执行逻辑”，是否复用既有接口/权限/深链。
2. **安全**
   - S5 R-01 29 fresh findings 逐条评估（SQL 参数化/静态 SQL、模板占位符、本地生成二进制排除）。
   - R-02 权限 warning 与 list 权限动作门控；R-05 全角色浏览器 403 矩阵缺口；R-06 trace/tenant 并发传播。
   - S7 权限门控：服务总览按权限决定请求与链接，未授权不发请求；部署 `linkedServiceId` 参数是否被安全过滤/校验，不越权。
3. **升级兼容**
   - Base 共享安装清单漂移（S6 F1）；Foundation release 升级实跑缺失（S6 F6）。
   - 迁移不可逆/minimal down/非幂等建表/无条件索引/000031 DROP 预检；旧二进制回滚限制；生产备份恢复与 binlog 缺口。
4. **任务可靠性**
   - MOD-007 多副本/租约/election gap；deploy 取消远端状态未知；dirty migration 保护与中断恢复；备份恢复 RTO/RPO 边界。
5. **UI 与交付文档**
   - S7 工作台服务总览六态/移动/暗色/英文/受限角色证据与未覆盖组合；S8 文档缺口（集中 runbook/安全手册/空环境安装）。

## 触发记录

| 项目         | 内容                                                                                           |
| ------------ | ---------------------------------------------------------------------------------------------- |
| 请求状态     | pending / blocked（无独立评审人可用或未指派）                                                  |
| 请求日期     | 2026-12-28（材料包生成）                                                                       |
| 评审人       | 待指定（不得为本实现代理）                                                                     |
| 评审方式     | 建议独立 Reviewer 子代理或维护者指定评审人只读复核；输出 findings/结论到独立评审记录并链接本包 |
| 独立评审结论 | 待填写（approved / approved with P2 follow-up / blocked）                                      |
| 阻断项       | 无独立评审执行记录；RC1-012 不得视为通过                                                       |
