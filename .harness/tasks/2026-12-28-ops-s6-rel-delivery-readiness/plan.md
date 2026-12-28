# Plan：2026-12-28-ops-s6-rel-delivery-readiness

## 目标

按路线图 S6（REL-001～014）完成交付、升级、恢复与容量性能验收：以本地隔离 MySQL/Redis 和既有 Go 测试、overlay 校验、备份恢复演练、容量/基准脚本为依据，归档可复现证据，明确每项结论与 gap。

## 步骤

1. 逐项运行 REL-001～013 验收命令（安装清单核对、初始化幂等、依赖诊断、密钥配置、Foundation 升级、迁移前置/中断/回滚、FileDist 与数据库备份恢复、密钥凭据恢复、容量模型、性能微基准），日志归档到 `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/`。
2. 静态核对安装文档与清单一致性（Dockerfile/go.mod/DEPLOYMENT_GUIDE/k8s/compose），发现的 Base 共享文件漂移仅登记，不在 Ops 侧越界修改。
3. 编写验收矩阵、总结、评审、任务包与 `docs/reviews/roadmap-2026-12/S6-REL-DELIVERY-READINESS.md`。
4. 更新父任务队列/总结、`ROADMAP-BACKLOG.md`、`STATUS.md`、`TASK_INDEX.md`，运行聚焦 harness 校验。

## 验收

- REL-001～011 有本轮实跑测试/演练证据；REL-012～013 记录本地数据规模与微基准结果并显式保留生产规模 gap；REL-014 记录“未触发有数据支撑的整改”。
- 不修改产品代码、共享契约、Base、锁文件、已发布迁移或历史归档 evidence；凭据不落盘、不打印。
- 任务包、证据、评审通过严格校验；显式 gap 与 Base-first 漂移发现如实登记。
