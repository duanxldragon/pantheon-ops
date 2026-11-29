# Ops 业务表 biz_ 前缀迁移（A+B 档）— findings-first 审查（实现者自审）

作者：主 agent（本包实现者）。**这是实现者自审，不替代独立评审**；Codex 额度耗尽，独立评审按 L2 登记为显式 gap。
B 档去留已由维护者决定：改名 `biz_` 并处理 000037 重放路径。

## Machine Readable

```json
{
  "taskId": "2026-11-27-ops-business-table-prefix",
  "verdict": "approved with documented P2 follow-up",
  "reviewerType": "implementer-self-review",
  "findings": [
    {
      "id": "PFX-INDEX-DRIFT",
      "status": "fixed",
      "severity": "high",
      "summary": "MySQL 的 RENAME TABLE 保留索引原名称，升级库会停留在旧索引名，而全新安装由 AutoMigrate 生成 biz_* 索引名。000045/000046 显式 RENAME INDEX，并用真实 MySQL 的 information_schema 逐列 diff 钉住（A 档 77 行；B 档 29 行）。"
    },
    {
      "id": "PFX-FRESH-SKIP",
      "status": "fixed",
      "severity": "high",
      "summary": "迁移每条语句都用 information_schema 守卫（旧表不存在或新表已存在则 SELECT 1），空库、重放与半应用状态都不会报错；新二进制在空库上跑完整迁移链成功启动。"
    },
    {
      "id": "PFX-MODEL-DRIFT",
      "status": "fixed",
      "severity": "high",
      "summary": "只改迁移不改 GORM 模型会让 AutoMigrate 在旧名上重建表。A 档 4 个模型文件、B 档 5 个 TableName() 与相关索引标签同步改名；升级库上业务查询走 biz_* 表并通过健康检查。"
    },
    {
      "id": "PFX-NO-ROWS-LOST",
      "status": "fixed",
      "severity": "high",
      "summary": "真实库验证：A 档 8 表 up/down 行数与租户归属不变；B 档 5 表 up 后 2/2/2/1/1 行保留，down 复原旧名后行数不变，再 up 索引集合与 fresh 完全一致。"
    },
    {
      "id": "PFX-IDEMPOTENT",
      "status": "fixed",
      "severity": "medium",
      "summary": "在已改名的真实库上直接重放 up，所有守卫输出 SELECT 1，索引集合不变；B 档 replay helper 对已改名 schema 提前返回，避免 000037 在 biz_* 表旁重建空的 obs_* 副本。"
    },
    {
      "id": "PFX-B-TIER-GATE",
      "status": "fixed",
      "severity": "medium",
      "summary": "维护者决定改名并处理重放路径。新增 000046 只做条件式改名，000037 保持发布态不编辑；Bootstrap/Recovery 在重放 000037 后必然重放 000046，schema_readiness 与 maintenance 的 SQL/索引口径同步到 biz_*。"
    },
    {
      "id": "PFX-REPLAY-STATE",
      "status": "fixed",
      "severity": "high",
      "summary": "新增 prerename 状态：000037 已建好 v2 形状但尚未改名时只重放 000046；真正 legacy/empty 才重放 37+46。dirty-37 恢复若发现任一 biz_* 表存在即拒绝，避免把 000037 重放到半改名 schema 上。"
    },
    {
      "id": "PFX-RETENTION-HASH",
      "status": "fixed",
      "severity": "medium",
      "summary": "恢复前后的数据保留哈希原先只读新表名，改名后会把 before 算成空集。改为优先读新表、缺失时回退 obs_ 表，恢复用例重新覆盖真实密文保留。"
    },
    {
      "id": "PFX-DOC-DRIFT",
      "status": "fixed",
      "severity": "low",
      "summary": "租户合同/资源矩阵仍写 obs_* 表名；已更新为 biz_* 并在矩阵标注 000046，模型语义与所有权不变量未变。"
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-27-ops-business-table-prefix/manifest.json",
    "evidence": ".harness/evidence/2026-11-27-ops-business-table-prefix/commands.json",
    "reviewFile": ".harness/evidence/2026-11-27-ops-business-table-prefix/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-27-ops-business-audit-replan/EXECUTION_QUEUE.md"
    ]
  },
  "residualRisks": [
    "no independent reviewer (Codex quota exhausted); maintainer acceptance not obtained",
    "verification used isolated databases; no production switch",
    "biz_velero_drill ownership still undecided (out of scope)"
  ]
}
```

## 细节

- **索引名是真正的坑**：`RENAME TABLE` 不会改索引名，而模型标签与 shape 校验按名比对。两个迁移都把索引改名与表改名放在一起，保证"升级库 = 新装库"。
- **B 档不在 000037 上动刀**：000037 是已发布的 go:embed 迁移，保留原字节；改名用新的 000046 承接，正常链、开发 bootstrap 与 dirty-37 恢复都按 37→46 顺序执行。
- **守护未知状态**：`dirty 37 + biz_* 表存在` 直接失败关闭；`prerename` 只跑改名；旧 GORM legacy 形状仍走完整重放。
- **验证边界**：隔离测试库，非生产；`biz_velero_drill` 未处理；无独立评审人。
