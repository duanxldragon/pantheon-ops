# NEXT-301 Summary

CMDB 主机列表与详情工作台交互减法完成；静态前端门禁、Playwright CMDB smoke 与 1440/390 Light/Dark 截图对比均已完成。

## 变更

- 主机列表 `CmdbHostList`：行操作列复用 `SystemRowActions`（`maxInlineActions=1`），行内只保留“详情”，编辑/采集配置/删除进入行尾“操作”更多菜单，权限不足的项不渲染；操作列宽由 `wide` 收窄为 `medium`。批量操作保留“批量命令/批量巡检”行内按钮，批量标签与批量删除收进批量“操作”下拉菜单（空选择/提交中禁用，删除确认复用 `showAppModalConfirm`）。
- 主机详情 `CmdbHostDetail` / `CmdbHostWorkbench`：页头移除独立“采集配置”按钮，统一收进“运维工作台”卡片（仅 `canCollect && host.os === 'linux'` 显示）；其余入口（WebShell/文件管理/单机命令/执行脚本/主机巡检）与历史不变。
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md` 更新 9.1/9.2 并新增第 25 节交互减法说明。
- 未新增后端接口、权限码、菜单或 i18n key；未修改既有 smoke 选择器与受限角色隐藏逻辑。

## 验证

- 静态门禁：`node scripts/run-frontend-typecheck.mjs`（tsc -b 通过）、`frontend/scripts/check-ui-contract.mjs`（0 finding/588 files）、`check-search-toolbar-contract.mjs`（0 finding/294 files）、`check-frontend-architecture.mjs`（997 files passed）、`check-business-ui-contract.mjs`（PASS）。
- Playwright CMDB smoke：复用本地隔离后端（127.0.0.1:8080）+ Vite（127.0.0.1:5173）执行 `tests/smoke/business/cmdb/cmdb-pages.spec.ts`，**26/26 passed（3.1m）**，日志见 `cmdb-smoke.log`。
- 截图对比：Light/Dark × 1440/390 共 8 张（主机列表 + 主机详情，见 `screenshots/` 与 `capture-result.json`），`data-color-mode` 均正确切换，390 视口横向溢出为 0，console error 为 0，采集配置按钮位于运维工作台内（count=1）；抽查列表/详情截图行操作收敛为“详情 + …”、工作台入口完整。
- 说明：`verify:slice --infra local --scope cmdb` 的 `go test -race` 阶段仍受本机 gcc 工具链环境缺口阻断（既有登记），因此本次直接执行该 slice 的 smoke 步骤与前端静态门禁，未伪造 `-race` 通过。
