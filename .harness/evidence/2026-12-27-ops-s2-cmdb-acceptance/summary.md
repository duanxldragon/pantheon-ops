# 2026-12-27-ops-s2-cmdb-acceptance 总结

## 范围

路线图 S2 CMDB Phase 4 验收波次（CMDB-001～016/018）。未修改产品代码、API、DB、权限、菜单、i18n 或 Base。

## 本轮实跑结果

- `go test -count=1 ./modules/business/cmdb/...`（本地 MySQL/Redis）：15/15 包 PASS（45 个测试文件、221 个测试函数）。
- `go test ./modules/business/credential/... ./modules/business/secrets/...`：2/2 包 PASS。
- `verify-slice --infra local --scope cmdb`：首次因本地缺少 Playwright Chromium Headless Shell 1260 失败（仅环境问题）；安装 1260 后复跑 **17/17 步 PASS**：根检查 9 步、前端 type-check/lint/i18n audit/605 单测/build、后端 CMDB CGO `-race`、后端构建、真实后端 Playwright CMDB smoke **26/26 PASS（3.1m，含受限角色与 1440/390）**。
- 当前 HEAD 重建后端后执行 4 条 Docker 隔离 Linux SSH 靶机 lane（`pantheon-cmdb-isolated-ssh:latest`）：schedule 41/41、batch 15/15、agent 41/41、destructive 21/21 全部 PASS，容器与测试数据已清理。
- 未发现新的产品 P0/P1 缺陷（CMDB-017 本轮无代码修复项）。

## 验收矩阵结论

详见 `.harness/evidence/2026-12-27-ops-s2-cmdb-acceptance/acceptance-matrix.md` 与 `docs/reviews/roadmap-2026-12/S2-CMDB-ACCEPTANCE.md`：

- 完全通过（本轮自动化+smoke/单测+隔离 Linux lane）：CMDB-001、002、003、004、005、008、009、010、011、012（单实例真机链）、013、017。
- 部分通过并登记 gap：CMDB-006（真实 SFTP 未重跑）、CMDB-007（真实 WebShell 会话未重跑）、CMDB-014（录屏真实浏览器回放/清理未重跑）、CMDB-016（全 API 越权无副作用矩阵留 S5）。
- 未验证/待确认：CMDB-015（WinRM 真机，维持维护者搁置）；CMDB-018（冻结评审待维护者签署）。
- 主要 gap：多实例定时任务并行竞争/故障注入、真实远程 SFTP/WebShell 会话、录屏真实浏览器回放/清理、全 API 越权无副作用矩阵未在本轮重跑。

## 证据

- `acceptance-matrix.md`、`S2-CMDB-ACCEPTANCE.md`
- `cmdb-go-test.log`、`cmdb-support-test.log`
- `verify-slice-cmdb-report.json`、`verify-slice-cmdb.log`
- `verify-slice-cmdb-attempt1-missing-browser.json`（环境失败记录）
- `isolated-linux-{schedule,batch,agent,destructive}-summary.json` / `.log`（4 条隔离 Linux 真机 lane）
- 本 `summary.md` / `commands.json` / `review.md`

## 残留与 Gate

- CMDB-018 冻结评审：需维护者基于验收矩阵确认冻结范围、未验证限制与风险接受人。
- CMDB-015：WinRM 真机是否继续搁置需维护者确认。
- S0-F-01（3 条 S3776）已由独立任务重构，待提交后 SonarCloud 复扫确认。
- 无独立只读评审（已记录 gap）。
