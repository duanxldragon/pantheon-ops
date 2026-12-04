# 复核记录 — 业务表只读清点

## 性质声明

本包是**清点**，不是**变更**。没有 DDL、没有代码改动、没有库切换，因此没有"改完是否还对"这一层复核；需要复核的是**映射与成本判断是否站得住**，以及有没有把推断当成事实。

复核方式：把 `INVENTORY.md` 里每条结论回退到 `commands.json` 的命令或 `inventory.txt` 的快照行。凡是不能回溯的，都降级为 `knownGaps`。

## 逐条可回溯性

| 结论                                 | 依据                                                        |
| ------------------------------------ | ----------------------------------------------------------- |
| 53 张业务表 = 40 `biz_*` + 13 非前缀 | `inventory.txt` 的 `information_schema.TABLES` 全量行       |
| 视图 0、外键 0                       | 同文件 `VIEWS` / `KEY_COLUMN_USAGE` 两段计数                |
| 13 张表的行数/列数/索引数            | 同文件末尾 `candidate tables` 段                            |
| 索引名内嵌旧前缀                     | `information_schema.STATISTICS` 查询输出（见 commands[3]）  |
| 8 张表无 `CREATE TABLE` 迁移         | `grep -rln "CREATE TABLE[^;]*<table>"` 对 13 张表逐个返回 0 |
| 5 张表由 000037 创建                 | 同上，返回 2（双目录各一份）                                |
| 000037 出现 196 次 `obs_*`           | `grep -o ...                                                | sort | uniq -c` |
| `validateQueryTable` 按索引名比对    | 读 `schema_readiness.go:119-152`                            |
| 无功能开关                           | `system_setting` 三条件 `LIKE` 查询返回 0 行                |
| `biz_velero_drill` 零引用            | `grep DisasterRecoveryDrill` 排除自身文件后返回 0 行        |

## 发现（本包内）

| 编号         | 级别 | 内容                                                                         | 状态 |
| ------------ | ---- | ---------------------------------------------------------------------------- | ---- |
| INV-DRILL    | 中   | `biz_velero_drill` 声明但无创建者、无调用方；演练功能实际不可用              | 记录 |
| INV-EMBED    | 高   | 5 张查询工作台表被 `go:embed` 迁移 000037 反向绑定，改名必须连带退役重放路径 | 记录 |
| INV-SHAPE    | 高   | `schema_readiness` 按索引名严格比对，改名漏改即整块功能不可用                | 记录 |
| INV-NOCREATE | 中   | 8 张表只有 `AutoMigrate` 建表，改名迁移必须条件式，否则新装库上报错          | 记录 |
| INV-0044     | 低   | 本地库 version 41，000044 未应用；`biz_cicd_webhook_*` 缺失属预期            | 记录 |

以上 5 条都不在本包处置范围内（`scope.out` 明确排除 DDL），全部移交给 `2026-11-27-ops-business-table-prefix`。

## 自我纠正

第一次抽取 `TableName()` 用的是单行正则，漏掉 20 个跨行写法，导致"源码 36 张表"的错误结论。改为容忍跨行的正则后得到 56 张，与库的差异因此从"20 张缺失"收敛到真实的 3 张。该轮结论已作废。

## 未复核项

- 复核由实施者自己完成，**不是独立复核**。按仓库对高风险包的要求，独立复核是人工门禁，本包不声称通过。
- 生产库未访问，"生产是否存在同名旧表/残留数据"完全未验证。
- 目标名的最终取舍（尤其 B 档是否改、还是干脆保留 `obs_` 前缀）留给迁移包评审，本包不替代该决策。

## Machine Readable

```json
{
  "taskId": "2026-11-27-ops-business-table-inventory",
  "verdict": "approved with documented P2 follow-up",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-27-ops-business-table-inventory/manifest.json",
    "evidence": ".harness/evidence/2026-11-27-ops-business-table-inventory/commands.json",
    "reviewFile": ".harness/evidence/2026-11-27-ops-business-table-inventory/review.md",
    "changeRef": "none",
    "planRefs": []
  }
}
```
