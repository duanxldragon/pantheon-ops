---
title: S6 交付、升级、恢复与容量性能验收报告（REL-001～014）
doc_type: Acceptance
layer: business/*
status: Active
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/DEPLOYMENT_GUIDE.md
  - docs/runbooks/PRODUCTION_BACKUP_RESTORE_DRILL_G2.md
  - .harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness/intake-card.md
---

# S6 交付、升级、恢复与容量性能验收报告

- 作者：Ops main 07d54fdb21672386c6244dd24d250cd514eddc7f
- 任务包：`2026-12-28-ops-s6-rel-delivery-readiness`（`docs/harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness.task.md`）
- 验收矩阵：`.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/acceptance-matrix.md`
- 证据目录：`.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/`
- 边界：仅新增任务包/证据/报告/状态文档；未修改产品代码、API、数据库迁移、权限码、菜单、i18n、共享契约、Base、系统域、锁文件、已发布迁移、历史归档 evidence 或 `.pr-body-sonar2.md`。
- 环境：本地隔离 MySQL 8.0.36 @127.0.0.1:3306、Redis @127.0.0.1:6379、Go 1.26.11 windows/amd64、Node 24.14.0；Docker daemon 不可用；无生产或预发环境访问。

## 结果摘要

- REL-001～REL-014 逐项验收完成：REL-001～004、REL-006～007 主要可测项通过；REL-005、REL-008～013 通过/部分通过并保留显式 gap；REL-014 本轮未触发整改。
- 本轮由 `node .tmp/run-s6-evidence.mjs` 逐条复跑并归档全部 REL-001～REL-013 命令，`RUNNER_EXIT=0 / ALL S6 EVIDENCE COMMANDS PASSED`；33 个日志/结果 JSON 归档。
- 关键演练：FileDist 本地目录备份/恢复/篡改检测 PASS；本地 MySQL 8.0.36 双 scratch 库备份恢复 PASS（72/72 表一致、checksum 0 mismatch、`schema_migrations=61/0`、临时资源清理）；overlay 契约 60 paths OK、overlay 测试 61/61 PASS、shared drift 965/955/10/616/52 PASS。
- 发现 7 项 Base 共享安装文档/清单漂移（只读登记，Base-first）与若干显式 gap；已测范围无未解决 P0/P1；结论 `approved with documented P2 follow-up`。
- **S6 整体为 completed with documented gaps**：不宣称“真实生产规模性能容量基线”“生产备份恢复”或“真实密钥恢复”已完成；对应 Human Gate 保留。

## 逐项结果

| 任务 ID | 主题                         | 结论                       | 本轮实测要点                                                                                                                                                    | 显式 gap                                                                   |
| ------- | ---------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| REL-001 | 新环境安装清单               | 通过（带 Base-first 发现） | 继承文档/配置 30/30 PASS；overlay 60 paths OK；静态漂移 7 findings                                                                                              | 无真实 Docker/K8s 安装；Base 共享清单漂移 F1                               |
| REL-002 | 初始化幂等性                 | 通过                       | opsinit 15 tests；幂等 suite 7 tests/6 pkgs；preflight 9；deploy 迁移幂等 2                                                                                     | 未在全新生产库实跑完整初始化两次                                           |
| REL-003 | 外部依赖诊断                 | 通过                       | platform health 13 tests；Redis fail-fast/metrics 10 tests/2 pkgs                                                                                               | 未实跑真实进程断连/网络/证书故障与监控采集端到端                           |
| REL-004 | 密钥和配置管理               | 通过（测试+清单）          | secrets/credential/security 8 tests/3 pkgs；deploy 5 tests；ArgoCD/K8s 加密 18 tests/2 pkgs                                                                     | k8s secret 示例/清单漂移 F1；真实 KMS gap                                  |
| REL-005 | Base Foundation Release 升级 | 部分通过                   | overlay 测试 61/61；shared drift 965 比较/955 一致/10 白名单/616 skipped/52 派生迁移校验                                                                        | 未执行新 release 实际升级（F6）                                            |
| REL-006 | 数据库迁移前置检查           | 通过（清单+预检）          | 116 SQL=58 up/58 down/1 preflight；11 破坏/数据影响 up；10 最小 down；1 DROP TABLE（preflight 59 行）；2 非幂等建表；2 无条件索引文件；3 tests PASS             | 历史迁移不改写；生产 DDL 未执行（F5）                                      |
| REL-007 | 升级中断恢复                 | 通过                       | dirty bootstrap 134 PASS entries（201.434s）                                                                                                                    | 未在真实长迁移中途杀进程/断网                                              |
| REL-008 | 应用回滚与数据库兼容         | 部分通过                   | `TestMigrationChainRollsBackAndReapplies` PASS（62.288s）                                                                                                       | minimal down/000031 不可逆；未做旧二进制运行时回滚（F5）                   |
| REL-009 | FileDist 数据备份恢复        | 部分通过                   | filedist 488 PASS entries；本地目录演练 PASS（3 files/263202 bytes，backup 31ms/restore 17ms，mismatch 0，tamper true）                                         | 非 S3/SFTP/对象存储/DB 元数据/生产规模（F4）                               |
| REL-010 | 数据库备份恢复               | 部分通过                   | MySQL 8.0.36 scratch 库演练 PASS：migrate 27463ms，dump 1687ms/101983 bytes，restore 13749ms，72/72 表、checksum 0 mismatch、`schema_migrations=61/0`、清理完成 | 小 fixture；RTO 仅 restore；RPO 快照 0；无 binlog/生产规模/HTTP 启动（F4） |
| REL-011 | 密钥与凭据恢复               | 部分通过                   | deploy 凭据/轮换 5 tests；agent/recording/credential/secrets 4 pkgs；静态清单 4 个业务 key referenced=true                                                      | 未演练真实密钥丢失/备份恢复/KMS（F4）                                      |
| REL-012 | 容量模型                     | 部分通过                   | tenantsizing 8 tests；本地 dev 快照 117 表/7082 行/3859 in-scope；plan 2366.9s/4733.8s 与 estimate 4.527s/9.054s（默认口径不同），ESTIMATE-READY                | 仅本地 dev，数据/维度不完整，非生产基线；G3 待签（F2）                     |
| REL-013 | 性能基线                     | 部分通过                   | 本机微基准：audit 20.91/36.87/32.79ms/op；session 286.39ms/op；SSRF 288.0µs/69.29ns                                                                             | 仅 3 项微基准，无 P50/P95/P99/吞吐/资源/并发/HTTP 端到端（F3）             |
| REL-014 | 容量与性能整改               | 未触发                     | 基于 REL-013 日志与 REL-012 模型，未形成需整改瓶颈；无产品改动                                                                                                  | 需生产规模基线后重评（F2/F3）                                              |

## 安装清单与配置漂移（F1，Base-first）

静态只读核对 `rel001-install-drift.log` 发现 7 项；这些文件均属 Base 共享继承范围，本次未在 Ops 修改，需在 `pantheon-base` 修复并随 foundation release 同步：

- **P2 Go 版本漂移**：`backend/go.mod` 为 `go 1.26.12`，`Dockerfile` 为 `FROM golang:1.26.11-alpine`，`docs/DEPLOYMENT_GUIDE.md` 写 Go 1.26.10。
- **P2 k8s Secret 示例缺键**：`k8s/secret.yaml.example` 缺 DEPLOYMENT_GUIDE §4 的 7 个 active 必需键：`PANTHEON_INITIAL_ADMIN_PASSWORD`、`PANTHEON_ACCESS_TOKEN_SECRET`、`PANTHEON_REFRESH_TOKEN_SECRET`、`PANTHEON_OP_TOKEN_SECRET`、`PANTHEON_SETTING_SECRET`、`PANTHEON_MFA_SECRET`、`PANTHEON_ALLOWED_ORIGINS`（后者仅注释存在）。
- **P3 DSN 库名**：`k8s/secret.yaml.example` 的 DSN 使用旧库名 `pantheon`，部署指南要求 `pantheon_base`。
- **P3 清单缺键**：`k8s/configmap.yaml` 与 secret 示例均未提供 `PANTHEON_ENABLE_DYNAMIC_MODULES`（指南要求固定 `false`）。
- **P3 镜像 tag**：`k8s/backend/deployment.yaml` 示例镜像为 `ghcr.io/duanxldragon/pantheon-base/backend:v0.12.0`，与 `VERSION 0.26.8` 不一致。
- **INFO 本地差异**：`docker-compose.yml` 使用 `MYSQL_DATABASE: pantheon_ops`（本地 dev 约定），部署指南生产库名为 `pantheon_base`。

## 关键证据要点

- **初始化/升级/回滚**：opsinit、deploy/observability/service/modulegovernance/release/ingress 幂等用例、business preflight、`pkg/database` 000031 preflight/dirty 守卫、dirty bootstrap（134 PASS entries）与迁移链回滚重放均已实跑 PASS；迁移清单（58 up/58 down/1 preflight）完整登记破坏/数据影响项与回滚限制。
- **备份恢复**：
  - REL-009：`.tmp/s6-rel009-filedist-drill.mjs` 本地目录演练 PASS：3 files、263202 bytes、backup 31ms、restore 17ms、manifest restore mismatches=0、one-byte tamper detected=true；结果 JSON `rel009-filedist-drill-result.json`。
  - REL-010：`.tmp/s6-rel010-backup-restore-drill.mjs` 在本地 MySQL 8.0.36 用两个 scratch 库实跑 migrate→mysqldump(single-transaction)→mysql restore→逐表 checksum/行数/schema_migrations/应用层 helper 校验；72/72 表一致、checksum 0 mismatch、`schema_migrations=61/0`、`migrationsHealthy=true/probeRows=1`，scratch 库与 dump 已清理；结果 JSON `rel010-drill-result.json`。
- **密钥/凭据**：deploy 秘密参数加密/损坏失败关闭/轮换、credential/secrets/security、agent/recording、ArgoCD/K8s 加密用例 PASS；静态清单确认 4 个业务加密环境变量均有引用（仅输出名字，无值）。
- **容量/性能**：tenantsizing 8 tests PASS；本地 dev 快照 117 表/7082 行/3859 in-scope；plan 与 estimate 两种默认口径结果分别为 2366.9s/4733.8s 与 4.527s/9.054s，均标注 ESTIMATE-READY（仅本地估算）；本机微基准记录 3 组 `go test -bench` 结果，无生产规模/并发/HTTP 端到端数据。

## 显式 gap / 开放 finding

- **F1（P2）**：上述 7 项 Base 共享安装文档/清单漂移，Base-first 修复；Ops 未修改。
- **F2（P2）**：REL-012 容量模型仅本地 dev 快照与不同默认假设估算，未覆盖主机/服务/集群/Pod/Agent/心跳/WebShell/录屏/文件增长/告警量/并发，非生产容量基线；G3 签认待维护者。
- **F3（P2）**：REL-013 仅 3 项本机微基准，无 P50/P95/P99、吞吐、CPU/内存、DB 连接数、存储增长、并发负载或应用 HTTP 基线；REL-014 未触发整改，待生产规模基线后重评。
- **F4（P2）**：REL-009/010/011 恢复演练均为本地目录/scratch 库/单测与静态清单；生产规模、对象存储/SFTP、binlog 重放/RPO、应用 HTTP 启动、真实密钥丢失恢复与 KMS 未验证（G2 保留）。
- **F5（P2）**：10 个 minimal down、000031 DROP TABLE（带 preflight）、2 个非幂等 CREATE TABLE（000040/000045）、2 个无条件 CREATE INDEX 文件（000010/000012）；未做旧二进制对已迁移库的运行时回滚，回滚依赖备份/前向修复。
- **F6（P3）**：REL-005 仅完成 overlay/shared drift 契约校验，未执行新 Foundation release 升级；下次 release 后补演练。
- **F7（P3）**：无独立只读 Reviewer 子代理，采用实现代理验收自查并记录 review gap。
- **F8（P3）**：本地 shell `npm` shim 触发 WSL relay 错误，`npm run check:intake` 未能通过 npm 执行，改用等价直接 node 命令通过（环境问题，非产品缺陷）。
- **环境/流程**：Docker daemon 不可用、无生产/预发/真实外部系统；S3 FLOW-005～022 按维护者指示暂搁置。

## 下一步

1. 将 F1 安装文档/清单漂移转 `pantheon-base`（Base-first）修复并同步下一次 foundation release。
2. 在隔离预发/生产规模环境采集 REL-012 容量数据与 REL-013 完整性能基线（P50/P95/P99、吞吐、资源、并发、HTTP），据此决定 REL-014 是否需要整改。
3. 按 G2/RC1 在预发/生产规模环境补做数据库备份恢复（含 binlog/RPO/应启动）、FileDist 对象存储/SFTP 恢复与真实密钥备份恢复演练。
4. 继续 S7 UX（含浏览器全角色 403 矩阵）与 S8 RC1 加固；S3 FLOW-005～022 保持搁置待维护者指示。

## 2026-12-29 RC1-R08 本地隔离演练更新

- `node .tmp/rc1-r08-drill.mjs .tmp/rc1-r08-rerun` **PASS**（`rc1-r08-drill-result.json` / `rc1-r08-drill.log`，本地隔离合成环境，非生产硬件基线）：
  - **MySQL binlog PITR**：MySQL 8.0.36 log_bin=ON、ROW 格式；备份后变更再按 binlog 文件 `binlog.000021` 区间 `131744410 → 131746041` 回放；回放后 payloadRows=3、id1=`updated-after-backup`、deleted=0/inserted=1、`migrationsHealthy=true`。
  - **密钥恢复 live restart**：ArgoCD 凭据密文落库（前缀校验通过）；同密钥连接成功；错误密钥 fail-closed `argocd.ciphertext_tampered`；恢复原密钥并重启后连接成功。
  - **合成容量与 HTTP 基线**：fixture 3000 hosts / 300 services / 600 instances / 3000 alertEvents；4 条接口各 80 请求、并发 8、0 errors——health rps 193.9 / p50 29.99ms / p95 98.49ms / p99 126.01ms；cmdbHosts rps 94.3 / p95 121.18ms；serviceServices rps 79 / p95 192.35ms；alertEvents rps 91.5 / p95 110.55ms；workingSet 约 65.8MB。
  - **重启持久化**：重启后 host 列表可读且 3000 hosts 全部保留。
- **R08 剩余 gap**：该演练覆盖 binlog PITR/密钥恢复/本地合成规模性能基线，但非真实生产硬件规格、长稳、多节点集群与生产数据量；生产上线前仍需在隔离预发/生产规模环境复验容量与恢复（G2/G3 保留）。
