# 试点交付包、安装回滚与审查收口

- Status: completed（演练完成；F1/F2 上游缺口与维护者终验显式开放）
- Updated: 2026-11-28
- Owner: 试点交付负责人
- Priority: P0
- Activation: core
- Dependencies: T16（已 completed）
- 候选：`855969f3`（113 dirty）/ foundation `pantheon-base-v0.19.1`
- 基线：`875331ba`（origin/main）
- 证据：[summary](../../evidence/2026-11-20-ops-review-delivery-and-closeout/summary.md) · [commands](../../evidence/2026-11-20-ops-review-delivery-and-closeout/commands.json) · [review](../../evidence/2026-11-20-ops-review-delivery-and-closeout/review.md)

## 2026-11-28 执行结果

本机 Docker Desktop 已可用（server 29.8.0），按路径 ① 在隔离 compose 项目内完成四类演练：

| 演练                 | 结果 | 关键核对                                                                                          |
| -------------------- | ---- | ------------------------------------------------------------------------------------------------- |
| 全新安装             | PASS | 健康三项 ok；登录/种子 15 根菜单、258 菜单、5 策略、1 用户；主机行 API+DB 一致；88 表 / 50 biz 表 |
| 升级 `875331ba`→候选 | PASS | 43→45 dirty=0；86→88 表；250→258 菜单；40→50 biz 表；升级前主机行保留，升级后写入成功             |
| 故障恢复             | PASS | DB 断开 exit 1 + 健康 000；恢复 DB 后健康 200、数据完整                                           |
| 回滚                 | PASS | 仅回退二进制被 migration 45 拒绝（exit 1）；恢复备份后回到 43，健康 200，数据回到备份时点         |

交付包：`.tmp/delivery-20261128/candidate/`（`server`+`dist`+compose+`.env.example`+`INSTALL.md`+`PACKAGE.json`+169 项 `SHA256SUMS`），
tarball SHA256 `96e2e16398518a07fd0a4754e969c8100fef70fba8fe703d00622e5a7eb56d85`。二进制不提交。

## 发现与处置

- **F1（P1，Base 上游）**：`server` 不托管 `dist/`，`/`、`/index.html`、`/assets/*` 均 404；`DEPLOYMENT_GUIDE` 的合并镜像表述不成立。
  交付包要求外部静态服务器托管 `dist/`；修复归 Base，不在 Ops 改 platform。
- **F2（P2，Base 上游）**：Dockerfile `-X pantheon-base/pkg/version.Version` 路径错误，镜像版本会停留 `dev`。本包用正确路径构建。
- **F3（P3）**：新库启动早期 deploy reconciler 打印 `biz_deploy_task_attempt` 不存在；bootstrap 随后建表，健康/业务无影响。
- 离线限制：registry 不可达，`mysql:8.0`/`redis:7-alpine` 与 Docker 基础镜像未实拉/未构建；演练用 8.4.11 / 8.10.1。

## Known Gaps

- F1/F2 需 Base 正式修复或维护者批准替代方案；生产镜像构建与固定 tag 实拉未执行。
- 维护者功能/视觉终验未取得；生产发布与生产迁移窗口保持开放。
- 独立评审未安排（L2 self-review gap）。
