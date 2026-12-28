# Execution Queue：2026-12-26-ops-roadmap-program

图例：`[x]` 已完成；`[ ]` 未开始；`[~]` 进行中。状态词仅用 harness 允许值。

## 已排队（第一批）

- [x] S0：`2026-12-26-ops-s0-baseline-audit`（completed）— PLAN-001～008
- [x] S1：`2026-12-26-ops-s1-architecture-audit`（completed）— ARCH-001～010
- [ ] 维护者 Gate：确认 S0/S1 报告与 P1/P2 清单

## S2（completes CMDB-001～018）

- [x] S2 验收任务包（逐项 CMDB-001→016/018，`2026-12-27-ops-s2-cmdb-acceptance` completed）→ CMDB-017 无需修复改动 → CMDB-018 冻结报告已产出（维护者签署待确认）
- [ ] 待确认：WinRM 真机验收（CMDB-015）是否继续搁置

## S3（FLOW-001～022）— completed with documented gaps 2026-12-28

- [x] FLOW-001 验收环境定义（`2026-12-27-ops-s3-flow-acceptance-env` completed）
- [x] FLOW-002～004 主机→业务域、业务域→Service、实例→CMDB 资产（2026-12-27 completed，service smoke 22/22）
- [x] FLOW-005～022 验收补齐（`2026-12-28-ops-s3-flow-live-acceptance` completed with documented gaps）：真实环境 live checks + deploy smoke（api 5/5、pages 19/19、acceptance 2/2）+ 定向 Go 回归；13 PASS / 3 PARTIAL（FLOW-013/014/022）+ 1 个 P1 修复（`ef16f3cf` rollback stopped 状态）；见 `docs/reviews/roadmap-2026-12/S3-FLOW-005-022-ACCEPTANCE.md`

## S4（MOD-001～012）

- [x] 模块启停矩阵与运行时治理验收（`2026-12-27-ops-s4-module-governance-runtime` completed；MOD-007 多副本 gap 保留 Human Gate）

## S5（SEC-001～010）— completed 2026-12-27（P2 风险登记待维护者正式签认）

- [x] SEC-001 身份与租户上下文传播验收（`2026-12-27-ops-s5-sec-context-propagation` completed；19 包 487 测试函数 + deploy 定向 7 测试 + 6 包 CGO `-race` PASS）
- [x] SEC-002 角色与业务权限矩阵验收（`2026-12-27-ops-s5-sec-permission-matrix` completed；10 域 188 权限键 + 合同 strict 0 finding/22 warning + 12 包 22 项 Go 测试 + 前端 checkPermission 6/6 PASS）
- [x] SEC-003 DataScope 与资源级授权验收（`2026-12-27-ops-s5-sec-datascope-resource-auth` completed；13 包 + deploy 定向范围/隔离/权限测试 PASS，命中 159 测试函数）
- [x] SEC-004 远程执行安全验收（`2026-12-27-ops-s5-sec-remote-execution` completed with P2 open；CMDB 9 包 + deploy 定向 PASS；`check:security-patterns` FAILED 29 fresh findings 已 triage，baseline 待安全评审）
- [x] SEC-005 秘密与凭据治理验收（`2026-12-27-ops-s5-sec-secret-hygiene` completed with P2 open；6 包定向秘密/凭据测试 PASS；security-patterns 失败同源登记）
- [x] SEC-006 文件与录屏访问控制验收（`2026-12-27-ops-s5-sec-file-recording-access` completed；7 包定向访问控制测试 PASS，cmdb/remote 无匹配测试）
- [x] SEC-007 输入与外部调用安全验收（`2026-12-27-ops-s5-sec-input-ssrf-injection` completed；15 包定向输入/外部调用测试 PASS，4 包无匹配测试）
- [x] SEC-008 审计完整性验收（`2026-12-27-ops-s5-sec-audit-integrity` completed；14 包定向审计测试 PASS；写路由审计覆盖 strict 0 finding/74 warning/520 routes）
- [x] SEC-009 负向测试无副作用断言验收（`2026-12-27-ops-s5-sec-negative-no-side-effect` completed；16 包负向 pattern PASS，3 包无匹配测试；浏览器全角色矩阵留 UX-007/RC1）
- [x] SEC-010 安全复核与风险接受（`2026-12-27-ops-s5-sec-review-risk-acceptance` completed with documented P2/P3 risk register；边界 PASS、安全模式 FAILED 29 项 open、权限合同 0/22、审计覆盖 0/74；正式风险接受待维护者签署）

## S6（REL-001～014）— completed with documented gaps 2026-12-28（容量/性能生产规模基线、生产备份/密钥恢复 gap 保留）

- [x] REL-001 新环境安装清单（`2026-12-28-ops-s6-rel-delivery-readiness`：docs 30/30、overlay 60 paths；Base-first 漂移 7 findings 仅登记）
- [x] REL-002 初始化幂等性（opsinit 15、幂等 suite 7/6 pkgs、preflight 9、deploy 迁移幂等 2 tests PASS）
- [x] REL-003 外部依赖诊断（platform health 13、Redis/metrics 10/2 pkgs PASS；真实断连未实跑）
- [x] REL-004 密钥和配置管理（secrets/credential/security 8/3 pkgs、deploy 5、ArgoCD/K8s 加密 18/2 pkgs PASS；k8s 示例漂移 Base-first）
- [x] REL-005 Base Foundation Release 升级（overlay 61/61、shared drift 965/955/10/616/52 PASS；新 release 实际升级留待下次发行）
- [x] REL-006 数据库迁移前置检查（58 up/58 down/1 preflight；11 破坏/数据影响 up、10 最小 down、1 DROP TABLE、2 非幂等建表、2 无条件索引文件；preflight/dirty 3 tests PASS）
- [x] REL-007 升级中断恢复（dirty bootstrap 134 PASS entries 201.434s）
- [x] REL-008 应用回滚与数据库兼容（`TestMigrationChainRollsBackAndReapplies` PASS 62.288s；不可逆回滚限制登记）
- [x] REL-009 FileDist 数据备份恢复（filedist 488 PASS entries；本地目录演练 PASS 3 files/263202 bytes、tamper true；对象存储/生产规模 gap 保留）
- [x] REL-010 数据库备份恢复（本地 MySQL 8.0.36 scratch 库 PASS：72/72 表、checksum 0 mismatch、`schema_migrations=61/0`、清理；小 fixture/无 binlog gap 保留）
- [x] REL-011 密钥与凭据恢复（deploy 5 tests、agent/recording/credential/secrets 4 pkgs PASS；静态 key 清单；真实密钥恢复 gap 保留）
- [x] REL-012 容量模型（tenantsizing 8 tests；本地 dev 快照 117 表/7082 行/3859 in-scope；plan 2366.9s vs estimate 4.527s 默认口径不同；非生产基线 gap）
- [x] REL-013 性能基线（本机微基准 audit 20.91/36.87/32.79ms/op、session 286.39ms/op、ssrf 288.0µs/69.29ns；完整生产基线 gap）
- [x] REL-014 容量与性能整改（未触发：无实测需整改瓶颈；待生产规模基线后重评）
- [x] 验收报告与证据归档（`docs/reviews/roadmap-2026-12/S6-REL-DELIVERY-READINESS.md`、evidence 33 logs + commands/summary/review/acceptance-matrix）

## S7（UX-001～008）— completed with documented gaps 2026-12-28

- [x] 统一工作台与交互收敛（`2026-12-28-ops-s7-ux-workbench-convergence`）：既有 `/ops/workbench` 服务总览只读聚合+权限门控深链+5 语言 i18n；`verify-slice --scope service --infra local` 17 步全绿（单测 97/613、Go service `-race`、smoke 25/25、6 张截图归档）；全角色逐页 403 矩阵、截图人工验收、画布重写与生产环境验收 gap 保留。

## S8（RC1-001～012）— completed with documented blockers（RC1-012 blocked/pending）2026-12-28

- [x] RC1-001～012 材料（`2026-12-28-ops-s8-rc1-readiness`）：范围/环境/文档核对/测试总报告/真实环境汇总/风险登记 RC1-R01～R12/独立评审材料/候选构建事实/准入决策；docs 30/30 + anchors 66/66 PASS；候选事实记录 Base/HEAD/迁移/构建产物哈希。
- [ ] 维护者 RC1-012 准入签署（**BLOCKED / pending**）：独立评审未执行（RC1-010）、S5 R-01 29 fresh findings、S3 FLOW-005～022 搁置、S0/S1 P1 治理、CMDB/WinRM 决策、Base 安装漂移、生产规模环境验证与冻结提交/tag 重建未完成。

## Base（BASE-M-001～006，pantheon-base 仓独立执行）

- [ ] BASE-M-006 恢复 Base main 分支保护（S0-F-10）
- [ ] BASE-M-001～005 按维护任务限界执行

## 阻塞/依赖

- S2 起需维护者 Gate 与真实验收环境（隔离 Linux 靶机/集群/外部数据源等）。
- P1 治理项（S0-F-01～04、S0-F-10、ARCH-F-01～02）等待维护者排期确认。

## 最终收尾（2026-12-28）

- [x] S0/S1 治理项：S0-F-01 Sonar S3776=0；S0-F-02/03/04 门禁 0 error；S0-F-10 Base 分支保护恢复；ARCH-F-01/02 PR #318
- [x] S2 CMDB-006/007/014 真机复验通过；CMDB-015 WinRM 搁置排除；CMDB-018 维护者接受
- [x] S3 F2/F3/F4/F5 PR #319；F6 负向补证；F7 受控限制登记
- [x] S8 RC1-R10 PR #317；RC1-010 独立评审；RC1-012 委托收口记录
- [x] BASE-M-001～006 收口；三仓仅剩 main，worktree 清理
