# 评审记录：2026-12-28-ops-s6-rel-delivery-readiness

## 评审状态

- 评审方式：实现代理验收自查 + S6 证据/边界复核（无独立 Reviewer 子代理可用，独立评审 gap 已记录；L2 交付/恢复验收任务）。
- 评审对象：REL-001～REL-014 验收矩阵、33 个本轮实跑日志/结果 JSON、任务包、总结与报告。

## 核查结论

1. **真实执行**：`node .tmp/run-s6-evidence.mjs` 逐条复跑 REL-001～REL-013 命令并归档日志，`RUNNER_EXIT=0`；本地 MySQL scratch 备份恢复与 FileDist 目录演练 PASS 并清理临时资源；结果与 `commands.json`、`acceptance-matrix.md` 一致。
2. **逐项覆盖**：REL-001～REL-014 均映射到本轮日志/JSON 或静态核对证据；未把本地测试、本地 dev 快照（117 表/7082 行/3859 in-scope）、3 项微基准或目录/scratch 演练表述为生产验证。
3. **边界与凭据**：未修改产品代码、Base、系统域、锁文件、已发布迁移、历史归档 evidence；凭据仅由 `.tmp/s6-exec.mjs` 从 `.env.local` 按变量名注入，日志/证据未打印或落盘凭据；将 scratch 库与 dump 用后清理。
4. **Base-first 发现**：安装文档/清单的 Go 版本、k8s secret 示例缺键/旧库名、PANTHEON_ENABLE_DYNAMIC_MODULES 缺失、k8s image tag 旧等 7 项静态发现仅登记，未在 Ops 越界修改。
5. **显式 gap**：生产规模容量/性能基线、生产备份恢复与 binlog/RPO、真实密钥恢复、新 Foundation release 升级实跑、迁移不可逆回滚与旧二进制兼容、独立只读评审均保留在 findings 与 manifest Human Gates。

## Findings

| 编号 | 级别 | 说明                                                                                                                                                                                                                                                                                                                                                  | 处置                                                                           |
| ---- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| F1   | P2   | Base 共享安装文档/清单版本漂移：go.mod go 1.26.12 vs Dockerfile golang:1.26.11 vs DEPLOYMENT_GUIDE Go 1.26.10；k8s/secret.yaml.example 缺 7 个 §4 必需 active 键（ALLOWED_ORIGINS 仅注释）、DSN 库名非 pantheon_base、缺 PANTHEON_ENABLE_DYNAMIC_MODULES；k8s backend image v0.12.0 vs VERSION 0.26.8（另 compose 库名 pantheon_ops 为本地 dev INFO） | open — Base-first 在 pantheon-base 修复并同步 foundation release；Ops 不修改   |
| F2   | P2   | REL-012 容量模型仅本地 dev 快照（117 表/7082 行/3859 in-scope）；plan 工作表 2366.9s/4733.8s 与 estimate 4.527s/9.054s 默认口径不同；未覆盖主机/服务/集群/Pod/Agent/心跳/WebShell/录屏/文件/告警/并发，非生产容量基线                                                                                                                                 | open — 需隔离预发/生产规模数据采集与 G3 维护者签认                             |
| F3   | P2   | REL-013 仅 3 项本机微基准（audit 20.91/36.87/32.79ms/op；session 286.39ms/op；ssrf 288.0µs/69.29ns）；无 P50/P95/P99、吞吐、CPU/内存、DB 连接、存储增长、并发/HTTP 端到端；REL-014 未触发整改                                                                                                                                                         | open — 生产规模性能基线后重评并决定整改                                        |
| F4   | P2   | 恢复演练范围有限：REL-009 仅本地目录复制（非 S3/SFTP/DB 元数据/生产规模）；REL-010 小 fixture / RTO 仅 restore 13749ms / RPO 快照 0 / 无 binlog 重放、生产规模、应用 HTTP 启动；REL-011 未演练真实密钥丢失/备份恢复/KMS                                                                                                                               | open — 保留 G2 与生产/预发恢复演练 follow-up                                   |
| F5   | P2   | 迁移回滚限制：10 个 minimal down、000031 DROP TABLE（preflight 59 行）、2 个非幂等 CREATE TABLE（000040/000045）、2 个无条件 CREATE INDEX 文件（000010/000012）；未做旧二进制对已迁移库的运行时回滚                                                                                                                                                   | open — 已发布迁移不改写；生产变更依赖备份/前向修复与人工前置检查清单；预发验证 |
| F6   | P3   | REL-005 未执行到新 Foundation release 的实际升级（仅 overlay 61/61 + shared drift 965/955/10/616/52 校验）                                                                                                                                                                                                                                            | open — 下次 foundation release 发布后补升级演练                                |
| F7   | P3   | 无独立只读 Reviewer 子代理，采用实现代理验收自查                                                                                                                                                                                                                                                                                                      | open — 独立评审 gap 已记录                                                     |
| F8   | P3   | 本地 shell 的 `npm` shim 触发 WSL relay 错误，`npm run check:intake` 未能通过 npm 执行；改用等价直接 node 调用通过                                                                                                                                                                                                                                    | open — 环境问题记录；不影响 harness 结果                                       |

无未解决 P0/P1；S6 验收结论为 approved with documented P2 follow-up，S6 整体为 completed with documented gaps。

## Machine Readable

```json
{
  "taskId": "2026-12-28-ops-s6-rel-delivery-readiness",
  "reviewer": "implementer verification checklist with independent review gap recorded",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "delivery-readiness-verification-checklist",
  "reviewedAt": "2026-12-28",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness.task.md",
    "evidence": ".harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/commands.json",
    "reviewFile": ".harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness/plan.md",
      ".harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness/EXECUTION_QUEUE.md"
    ]
  },
  "findings": [
    {
      "id": "F1",
      "severity": "P2",
      "status": "open",
      "area": "delivery/install-manifest-drift",
      "issue": "Base-owned installation docs and manifests drift: go.mod go 1.26.12 vs Dockerfile golang:1.26.11 vs DEPLOYMENT_GUIDE Go 1.26.10; k8s/secret.yaml.example misses 7 active required keys from guide section 4 (PANTHEON_INITIAL_ADMIN_PASSWORD, PANTHEON_ACCESS_TOKEN_SECRET, PANTHEON_REFRESH_TOKEN_SECRET, PANTHEON_OP_TOKEN_SECRET, PANTHEON_SETTING_SECRET, PANTHEON_MFA_SECRET, PANTHEON_ALLOWED_ORIGINS only commented), uses non-pantheon_base DSN DB name; k8s manifests lack PANTHEON_ENABLE_DYNAMIC_MODULES; backend image tag v0.12.0 vs VERSION 0.26.8. Recorded read-only for Base-first; not modified in Ops.",
      "files": [
        "Dockerfile",
        "backend/go.mod",
        "docs/DEPLOYMENT_GUIDE.md",
        "k8s/secret.yaml.example",
        "k8s/configmap.yaml",
        "k8s/backend/deployment.yaml"
      ]
    },
    {
      "id": "F2",
      "severity": "P2",
      "status": "open",
      "area": "capacity/production-baseline",
      "issue": "REL-012 capacity model exercised only against local dev DB snapshot (pantheon_ops, 117 tables, 7082 rows, 3859 in-scope). Plan worksheet (default rehearsal=1) estimates 2366.9s / window 4733.8s while estimate JSON gives 4.527s / 9.054s due to different rehearsal defaults; both local-dev based and ESTIMATE-READY only. Host/service/cluster/pod/agent/heartbeat/webshell/recording growth/alert volume/concurrency dimensions not measured; production G3 sign-off pending.",
      "files": [
        ".harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel012-capacity-drill.log",
        ".harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel012-capacity-evidence.json",
        ".harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel012-estimate.json"
      ]
    },
    {
      "id": "F3",
      "severity": "P2",
      "status": "open",
      "area": "performance/baseline",
      "issue": "REL-013 baseline covers only 3 local microbenchmarks (audit list operation logs 20.91/36.87/32.79 ms/op; session page query 286.39 ms/op; SSRF ValidateURL 288.0us/op and IsPrivateIP 69.29ns/op). No P50/P95/P99, throughput, CPU/memory, DB connection count, storage growth, concurrent load or HTTP end-to-end baseline; REL-014 remediation not triggered.",
      "files": [
        ".harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel013-bench-audit.log",
        ".harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel013-bench-session.log",
        ".harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel013-bench-ssrf.log"
      ]
    },
    {
      "id": "F4",
      "severity": "P2",
      "status": "open",
      "area": "recovery/production-scope",
      "issue": "Recovery drills are local-scope only: REL-009 FileDist local directory copy drill (3 files/263202 bytes, not S3/object storage/SFTP/DB metadata/production scale); REL-010 MySQL 8.0.36 scratch-DB drill (72/72 tables identical, restore 13749ms, snapshot RPO 0, no binlog replay/production scale/app HTTP startup); REL-011 key/credential tests and static inventory only, no real key-loss/backup-restore/KMS drill.",
      "files": [
        ".harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel009-filedist-drill-result.json",
        ".harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel010-drill-result.json",
        ".harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel011-key-inventory.log"
      ]
    },
    {
      "id": "F5",
      "severity": "P2",
      "status": "open",
      "area": "database/migration-rollback",
      "issue": "Migration inventory records 10 minimal-down migrations, 000031 DROP TABLE with 59-line preflight, 2 non-idempotent CREATE TABLE migrations (000040, 000045) and 2 unconditional CREATE INDEX files (000010, 000012). Historical migrations are not rewritten; rollback depends on backup/forward-fix and old-binary compatibility rollback was not runtime-tested.",
      "files": [
        ".harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel006-migration-inventory.log",
        ".harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel008-migration-chain-rollback.log"
      ]
    },
    {
      "id": "F6",
      "severity": "P3",
      "status": "open",
      "area": "upgrade/foundation-release",
      "issue": "REL-005 validated overlay contract and shared drift (61/61 tests, 965 compared/955 identical/10 allowlisted/52 migrations) but no actual new foundation release upgrade was performed; defer to next foundation release.",
      "files": [
        ".harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel005-overlay-tests.log",
        ".harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel005-shared-drift.log"
      ]
    },
    {
      "id": "F7",
      "severity": "P3",
      "status": "open",
      "area": "process/independent-review",
      "issue": "No independent read-only reviewer subagent was available; acceptance used implementer verification checklist with the independent review gap recorded.",
      "files": []
    },
    {
      "id": "F8",
      "severity": "P3",
      "status": "open",
      "area": "environment/npm-shim",
      "issue": "Local npm shim emitted WSL relay error and could not run check:intake; equivalent direct node harness command was executed and passed. Environment-only limitation, not a product defect.",
      "files": []
    }
  ]
}
```
