# Execution Queue：2026-12-28-ops-s6-rel-delivery-readiness

图例：`[x]` 已完成；`[ ]` 未开始；`[~]` 进行中。状态词仅用 harness 允许值。

- [x] REL-001 新环境安装清单：继承部署/运维/备份/迁移文档与 `.env.example` 30/30 检查 PASS；overlay 契约 OK；静态漂移发现（Dockerfile/go.mod/指南 Go 版本不一致、k8s secret 示例缺必需键/旧库名、k8s image tag 旧）仅登记 Base-first。
- [x] REL-002 初始化幂等性：opsinit（含 `TestSeedOpsInitModuleIsIdempotent`）、deploy/observability/service/modulegovernance/k8s release/ingress 幂等用例、business 初始化 preflight、credential scope 迁移幂等用例 PASS。
- [x] REL-003 外部依赖诊断：platform health/migration/Redis 诊断用例与 `RequireRedis` fail-fast、metrics bearer 用例 PASS。
- [x] REL-004 密钥和配置管理：secrets/credential/security、deploy 内联秘密拒绝/秘密参数加密/损坏失败关闭、ArgoCD/K8s 加密用例 PASS；静态漂移发现见 REL-001。
- [x] REL-005 Base Foundation Release 升级：business-overlay 测试 61/61 PASS；shared drift 校验 965 共享文件/955 一致/10 白名单漂移/52 业务迁移一致 PASS；实际升级到新 release 留待下次发行。
- [x] REL-006 数据库迁移前置检查：迁移清单 58 up/58 down/1 preflight，11 个破坏/数据影响 up、10 个最小 down、1 DROP TABLE（000031 带 preflight）、2 非幂等建表、2 无条件建索引；preflight 与 dirty 守卫用例 PASS；清单写入验收矩阵。
- [x] REL-007 升级中断恢复：dirty bootstrap 134 用例 PASS（保留 dirty 状态、未知状态拒绝、干净/缺省状态保留）。
- [x] REL-008 应用回滚与数据库兼容：`TestMigrationChainRollsBackAndReapplies` PASS；回滚限制由 REL-006 清单与指南说明登记。
- [x] REL-009 FileDist 数据备份恢复：filedist 包 488 用例 PASS；本地目录复制+清单校验演练 PASS（篡改检测 true）；对象存储/SFTP/生产规模 gap 保留。
- [x] REL-010 数据库备份恢复：本地隔离 MySQL 8.0.36 scratch 库演练 PASS（72/72 表一致、checksum 0 不一致、应用层迁移/探针 ok、scratch 库与 dump 清理）；生产规模与 binlog/RPO gap 保留。
- [x] REL-011 密钥与凭据恢复：Agent/录屏/credential/secrets 包测试 PASS；deploy 凭据轮换/预览签名/秘密参数用例 PASS；静态密钥清单输出；真实密钥备份恢复演练 gap 保留。
- [x] REL-012 容量模型：`cmd/tenantsizing` 8 用例 PASS；本地 dev 库快照 117 表/7082 行（in-scope 3859）与估算工作表产出；非生产容量测量 gap 保留。
- [x] REL-013 性能基线：audit operation-log 列表、session 列表、SSRF 校验微基准实跑并归档；完整并发 P50/P95/P99/吞吐/资源基线 gap 保留。
- [x] REL-014 容量与性能整改：本轮未测得需整改的瓶颈，不做无数据支撑优化；待生产规模基线后重评。
- [x] harness 校验：intake/task-packet/evidence/review/render-task-index 通过；未触碰禁止边界。

## 风险与 gap

- 生产规模容量/性能基线与真实生产备份恢复、binlog 重放未做（需维护者提供隔离预发/生产规模环境）。
- Base 共享文档/清单版本漂移按 Base-first 登记，不在 Ops 本地修改。
- 无独立只读评审子代理，采用实现代理验收自查并显式记录 review gap。
