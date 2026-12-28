# Plan：2026-12-27-ops-s2-cmdb-acceptance

## 目标

执行路线图 S2 CMDB Phase 4 验收波次：建立 CMDB-001～016/018 验收矩阵，用当前 HEAD 的测试与 verify-slice 得到真实结果，记录未验证 gap 与真实缺陷，为 CMDB-018 冻结评审提供输入。

## 步骤

1. 整理既有 CMDB Phase 1–4 任务/证据与当前测试清单（后端 45 个测试文件、前端 smoke 26 用例、2026-12-21～24 历史证据）。
2. 运行 `go test -count=1 ./modules/business/cmdb/...`（本地 MySQL/Redis，环境变量由 `.env.local` 注入，不输出凭据）。
3. 运行 `node scripts/verify-slice.mjs --infra local --scope cmdb`（真实后端 Playwright smoke + 前端检查 + CGO race；若环境阻塞则记录实际输出）。
4. 将 CMDB-001～016/018 逐项映射到本轮实跑或历史证据，标注通过/风险/gap。
5. 若有真实失败：最小复现、记录文件/测试/错误，登记 CMDB-017 缺陷清单；不擅自扩大修复范围。
6. 编写验收矩阵、S2 报告、任务包证据/评审；更新 STATUS/TASK_INDEX；运行聚焦校验。

## 验收

- 验收矩阵覆盖 CMDB-001～016/018 全部编号。
- Go 测试与 verify-slice 有真实运行结论与日志/报告。
- 未验证项（WinRM 真机、外部靶机/集群等）显式登记。
- 未修改产品代码、API/DB/权限/i18n 或 Base。
