# 2026-12-21-ops-cmdb-phase4-script-dsl 执行计划

## 目标

交付 CMDB Phase 4 第二批：脚本市场与命令/巡检 DSL。允许租户在脚本市场管理可复用脚本（内置只读 + 租户自定义），以声明式参数校验和安全渲染生成命令，复用既有单机命令/巡检安全执行底座；原始命令与输出仍不落库。

## 阶段 0 审查结论

- `command.Service.Execute` 已封装租户/DataScope 主机授权、凭据/Host Key fail-closed、超时/并发/输出上限与 metadata-only 历史；`command` 路由已绑定 `business:cmdb:host:command-exec`。
- `inspection.Service` 已有 `target/finalize/runOutcome`、检查计数/整体状态助手、Run 历史表与 `GetRun`；可添加 `RunCustom` 执行声明式检查（每个检查通过既有 CommandProvider，摘要仅保存固定文案/退出码，不保存原始输出），复用既有巡检历史与详情读取。
- 前端 `CmdbHostWorkbench` 已按权限展示单机命令/主机巡检入口；可新增脚本执行弹窗并复用 `hostWorkbench` tone/label；脚本市场页可复用列表页/弹窗/搜索契约与 Design System。
- 新表需迁移 000057（双副本 + overlay manifest businessMigrations）；权限/菜单需同步后端 seed、权限路由、requestlimits、metadata-only Audit、前端 CmdbModule 与组件注册表。

## 垂直切片

1. **后端 `cmdb/script`**：`model.go`/`dto.go`/`dsl.go`/`service.go`/`handler.go`；CRUD（租户脚本 + 内置只读种子）、DSL 参数校验/模板渲染（`{{key}}` → POSIX 单引号转义）、命令脚本执行（复用 `command.Service.Execute`）、巡检脚本执行（复用 `inspection.Service.RunCustom`）；稳定错误 key。
2. **巡检自定义检查**：`inspection.Service.RunCustom` 接收有界声明式检查，逐检查调用既有 CommandProvider，不保存原始输出，只保存固定摘要/状态并写入既有 inspection run 历史；单检查失败/超时/截断沿用 fail-closed。
3. **路由/安全接线**：`/scripts` CRUD（view/create/update/delete）、`/hosts/:id/scripts/commands/:scriptId`（command-exec）、`/hosts/:id/scripts/inspections/:scriptId`（inspect）；requestlimits（CRUD 64KiB/10s；命令脚本 64KiB 覆盖最长命令；巡检脚本覆盖 5×30s+余量）、metadata-only Audit、SafeMetadata 归因；菜单/i18n seed。
4. **前端**：`cmdb/script/{api.ts,CmdbScriptList.tsx,CmdbScriptFormModal.tsx}` + 工作台 `CmdbScriptRunModal.tsx`；脚本市场路由/菜单/组件注册；参数/检查编辑器、搜索/空/错/权限六态、内置只读、运行结果临时输出/检查项、1440/390；五语言 locale/fallback。
5. **测试/验收**：后端 DSL/服务/巡检 custom/处理器/路由/limits/audit 测试；前端单测与真实后端 Playwright smoke 扩展（脚本市场 CRUD/只读/搜索/权限/390 + 工作台脚本执行失败闭环与截图）；本地 Docker 隔离 Linux 真实脚本执行/巡检 DSL/参数注入防护/历史不含命令输出验收；文档、证据、独立只读评审、PR/CI 收口。

## 安全与边界

- 脚本 body/参数定义为配置数据（同脚本市场功能必要持久化），不含凭据/私钥；执行时渲染后的命令文本与原始 stdout/stderr 仍仅内存/当前响应，不写入历史/日志/Audit/脚本表。
- 参数替换全部经过类型/范围/枚举/pattern 校验并 POSIX 单引号转义；渲染后 ≤8KiB；检查摘要不得包含原始输出。
- 所有 host 执行经单机 command/inspection 服务（凭据/Host Key/DataScope/并发/超时/输出上限 fail-closed）；跨租户/不可见脚本/主机返回稳定错误；内置脚本不可变。
- metadata-only Audit 覆盖脚本 CRUD 与执行路由，处理器不把 body/params 写入 Audit；请求体上限与超时覆盖最坏执行。
- 不修改 pantheon-base；不操作共享靶机；不提交未跟踪用户任务书。

## 验证命令

- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./modules/business/shared/remoteaccess ./modules/business/cmdb/...`
- `cd backend && go build ./... && golangci-lint run --new-from-rev=origin/main ./modules/business/shared/remoteaccess/... ./modules/business/cmdb/...`
- `cd frontend && npm run type-check && npm run lint && npx vitest run tests/unit/business/cmdb/... && npm run build`
- `$env:VITEST_MAX_WORKERS='4'; node scripts/verify-slice.mjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-phase4-script-dsl.json`
- 本地 Docker 隔离 Linux 真实脚本/巡检 DSL 验收（复用 `pantheon-cmdb-isolated-ssh:latest`，脚本含参数注入样本、成功/失败/超时、巡检检查、内置与租户脚本、history 元数据检查、清理）
- Harness intake/task-packet/evidence/review/task-index/docs-frontmatter/overlay/shared-drift/inheritance/method/boundaries/permission/UI/structure/ui-quality/gorm/encoding。
