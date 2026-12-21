# 2026-12-21-ops-cmdb-phase4-batch 执行计划

## 目标

交付 CMDB Phase 4 第一批：批量命令与批量巡检（最多 20 台、worker=2、命令 timeout 1–60 秒），复用既有单机服务、权限（command-exec/inspect）、租户/DataScope、metadata-only Audit 与 requestlimits，不修改 Base、不新增迁移/权限/菜单。

## 阶段 0 审查结论

- 单机 `command.Service.Execute` 与 `inspection.Service.Run` 已完成授权、Host Key/凭据 fail-closed、并发/输出/超时与元数据落库；批量服务只做输入校验、有界并发编排、逐主机结果映射，不复制远程访问逻辑。
- 现有 `/hosts/batch/labels` 静态批量路由与 `/hosts/:id` 共存，可新增 `/hosts/batch/commands`、`/hosts/batch/inspections`；现有 `permissionroutes`/`requestlimits`/`auditpolicy` 支持按模板注册。
- 前端主机列表已支持跨页多选（`selectedRowKeys`）与 `TableBatchActionBar`；弹窗可复用 Design System 与既有命令/巡检 i18n/状态标签。

## 垂直切片

1. **后端 `cmdb/batch`**：`Service.ExecuteCommands/RunInspections`（输入校验、worker 并发 2、保持选择顺序、逐主机结果/临时输出、错误 key 映射、取消处理）；`Handler` 两路由；复用 `command-exec`/`inspect` 权限、requestlimits（body ≤64KiB、timeout 覆盖批量最长执行）、metadata-only Audit、租户/操作者 SafeMetadata 归因。
2. **前端主机列表批量工作台**：API 类型/请求；`CmdbBatchCommandModal.tsx`（命令/超时表单、逐主机结果、临时 stdout/stderr 切换查看）；`CmdbBatchInspectionModal.tsx`（逐主机整体状态/计数/检查项查看）；批量按钮按权限显示且绑定已选主机；五语言 locale/fallback。
3. **测试/验收**：batch service/handler/路由/limits/audit 测试；前端单测与真实后端 smoke 扩展（两主机批量命令/巡检失败闭环、输出/检查项展示、390 视口）；本地 Docker 隔离 Linux 双主机真实批量命令/巡检验收；独立只读评审与 PR/CI 收口。

## 安全与边界

- 批量服务不持久化额外命令文本/输出；单机服务仍只落命令/巡检元数据；批量响应中的 stdout/stderr 仅当次返回。
- 每个主机经单机服务独立授权（租户/DataScope/Host Key/凭据），跨租户/不可见主机逐台失败；批量路由带精确 requestlimits 与 metadata-only Audit，中间件不读取请求体。
- worker=2 与既有命令 Provider per-user/per-host=2 对齐，避免批量自身触发并发拒绝；取消时未开始任务返回 cancelled 结果，进行中任务由单机服务关闭连接。
- 不修改 pantheon-base；不新增权限/菜单/迁移；不操作共享靶机。

## 验证命令

- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./modules/business/shared/remoteaccess ./modules/business/cmdb/...`
- `cd backend && go build ./... && golangci-lint run --new-from-rev=origin/main ./modules/business/shared/remoteaccess/... ./modules/business/cmdb/...`
- `cd frontend && npm run type-check && npm run lint && npm run test:unit && npm run build`
- `node scripts/verify-slice.mjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-phase4-batch.json`
- 本地 Docker 隔离 Linux 双主机批量验收脚本（命令成功/失败/超时、巡检、历史元数据）
- Harness/overlay/drift/boundary/encoding/task packet/evidence/review 门禁
