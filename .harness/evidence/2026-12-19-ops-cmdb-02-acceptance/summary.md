# 2026-12-19-ops-cmdb-02-acceptance 验收总结

## 结果

CMDB-02 在本地真实 MySQL/Redis 后端 + Playwright smoke 环境下完成验收；后端四包测试与 CGO `-race`、前端 type-check/eslint/unit/build、CMDB smoke 13 用例、harness 文档/结构/编码门禁全部通过。**PASS**。

## 验证结果

- 本地后端 `127.0.0.1:8080` 重建并隐藏启动，`/api/v1/health` 返回 200，`database/migrations/redis` 均 `ok`；新二进制含 preview/state 路由。
- `go test -count=1 ./modules/business/cmdb/...`：4/4 包 PASS；`CGO_ENABLED=1 go test -race -count=1 ./modules/business/cmdb/...`：4/4 包 PASS。
- `npm run type-check` PASS；eslint 0；Vitest CMDB 3 文件 9 tests PASS，追加全量 `npm run test:unit` 79 files / 544 tests PASS；`npm run build` 含 prebuild 全门禁 PASS。
- `npm run test:smoke:business:cmdb`：最终 13 passed (56.6s)。首轮 12/13，新增导入预览用例因成功结果弹窗断言需调整；评审修正后一次运行首个用例因 Vite 冷启动 30s 超时失败，重跑 13/13。
- 截图：`.harness/evidence/2026-12-19-ops-cmdb-02-acceptance/ui/cmdb-host-import-preview.png`、`ui/cmdb-host-lifecycle-retired.png`（及 SMOKE 渲染截图）。
- harness：`check-task-packet`、`check-harness-evidence`、`check-harness-review`、`check:docs-frontmatter`、`check:encoding`、`check:structure`、`render-task-index --check` 通过。

## 未执行与环境限制

- 未重复连接真机 115 执行 SSH 采集/监控/部署实测；沿用 2026-12-17/2026-12-18 既有 evidence。
- 未运行全仓库全部业务 smoke / 全量 `go test ./...`；前端已追加全量 `npm run test:unit`，后端以 CMDB 四包 + race 为验收集合。
- 未 push main、未创建/合并 PR、未修改 Base。
- 残留 P2：D-07 凭据适配器仍委托 Deploy；D-08 无独立采集运行模型；D-09 trustNewHostKey 独立权限/审计；D-10 生命周期语义保持；D-11 无批量标签/分组调整；D-12 前端多余 list 权限声明；D-13 历史错误 key 未重命名。
