# RC1-006 升级与恢复手册核对

- 核对日期：2026-12-28
- 证据：`rc1-003-006-docs-audit.log`、`rc1-docs-audit.json`、S6 报告与证据、`rc1-003-install-config-check.log`

## 现有入口

| 主题                                 | 文档/证据                                                                                                                                                                    | 核对结果                                                                                                                                  |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 版本发布与消费仓升级/回滚            | `docs/VERSION_MANAGEMENT_GUIDE.md`（发布前置条件/标准发布入口/消费仓升级与回滚）                                                                                             | anchors 命中；S6 REL-005 overlay/shared drift 通过，但未实际升级到新 release                                                              |
| 部署级备份/恢复/回滚                 | `docs/DEPLOYMENT_GUIDE.md` §8/§9                                                                                                                                             | anchors 命中                                                                                                                              |
| 生产备份恢复演练（G2）               | `docs/runbooks/PRODUCTION_BACKUP_RESTORE_DRILL_G2.md`（前置条件/RPO/RTO/应用级验证/G2 放行标准/记录模板）                                                                    | anchors 命中；S6 仅本地 scratch 库演练，未执行生产 G2                                                                                     |
| 租户迁移（compat→multi/共享 schema） | `docs/runbooks/TENANT_MIGRATION_RUNBOOK.md`、`docs/migrations/COMPAT_TO_MULTI_UPGRADE.md`                                                                                    | 存在；Human Gates 与回滚步骤记录                                                                                                          |
| 迁移 000031 DROP 专项                | `docs/runbooks/MIGRATION_000031_PRODUCTION_DROP.md`（风险/前置/预检/表级导出还原证明/回滚/失败模式）                                                                         | 存在；S6 000031 preflight 59 行与 dirty 守卫测试通过                                                                                      |
| 数据库迁移清单/风险                  | S6 `rel006-migration-inventory.log`、`rel006-preflight-dirty-guard.log`、`rel007-dirty-bootstrap.log`、`rel008-migration-chain-rollback.log`、`S6-REL-DELIVERY-READINESS.md` | 58 up/58 down/1 preflight；11 破坏/数据影响 up；10 最小 down；2 非幂等建表；2 无条件索引文件；dirty bootstrap 134 PASS；回滚重放测试 PASS |
| 数据/文件恢复演练                    | S6 `rel009` FileDist 本地目录演练 PASS、`rel010` MySQL scratch 库 72/72 表一致 PASS、`rel011` 密钥/凭据测试 + 静态清单                                                       | 仅本地/小规模；生产规模、对象存储、binlog 重放、真实密钥恢复 gap                                                                          |

## 显式 gap

1. **实际 Foundation Release 升级未演练**（S6 F6）；只验证 overlay 契约与 shared drift。
2. **生产规模恢复/备份**：S6 REL-010 为小 fixture scratch 库（无 binlog 重放、无应用 HTTP 启动/登录、RTO 仅 restore 时长）；REL-009 为本地目录演练，不含 S3/SFTP/对象存储；REL-011 无真实密钥丢失/KMS 恢复；G2 生产演练未执行。
3. **回滚限制**：10 个 minimal down、000031 DROP TABLE 不可逆、2 个非幂等 CREATE TABLE（000040/000045）、2 个无条件 CREATE INDEX 文件；未做旧二进制对已迁移库的运行时回滚验证，依赖备份或前向修复。
4. **Base 共享清单漂移**（S6 F1）仍开放，影响按文档重建镜像/清单的一致性。

## 结论

升级/恢复手册与演练规程齐备、S6 本地测试通过；**实际新 release 升级、生产规模备份恢复与回滚兼容验证未完成**，纳入 RC1-009 风险与 RC1-012 准入条件。

## 2026-12-28 最终状态

安装失败恢复清单已落地并完成隔离空库 production 安装演练（4/4）；Base 安装漂移经 Base PR #608 修复；生产规模恢复/升级仍作为上线前 Gate（RC1-R08）。