---
title: CMDB Phase 4 第一批（批量命令与批量巡检）设计与验收记录
doc_type: Assessment
layer: business/*
status: Active
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
updated_at: 2026-12-21
---

# CMDB Phase 4 第一批：批量命令与批量巡检

## 1. 目标与边界

在既有 CMDB Phase 3 单机命令、固定巡检、统一历史与安全底座上交付 Phase 4 第一批批量能力：最多 20 台主机的批量命令与批量巡检，worker=2、有界超时/输出、逐主机结果与临时输出/检查项展示。不修改 `pantheon-base`，不新增数据库迁移、权限键或菜单；后续脚本市场/DSL/定时中心/Agent/回放/WinRM 仍为独立阶段。

## 2. 阶段 0 审查与设计决策

- `cmdb/command.Service.Execute` 与 `cmdb/inspection.Service.Run` 已封装租户/DataScope 主机授权、Host Key/凭据 fail-closed、并发/输出/超时上限及元数据落库，可直接作为批量单机执行器，不需要也不允许复制远程访问逻辑。
- 批量输入校验放在批量层，避免对无效请求创建执行元数据；逐主机业务/授权/远程失败保留在每台主机结果中，不短路其他主机。
- 批量路由复用 `business:cmdb:host:command-exec` / `inspect`，不新增权限/菜单；请求体上限 64 KiB，路由 timeout 11 分钟覆盖 20 台在 worker=2 与 60 秒单机上限下的最长执行；注册 metadata-only Audit，授权处理器写 SafeMetadata。
- 新增 batch 错误 key：`business.cmdb.batch.hostsRequired`、`business.cmdb.batch.tooManyHosts`、`business.cmdb.batch.invalidHost`，同步前端五语言/fallback、后端 zh-CN/en-US seed 与错误语义附录中英文。

## 3. 实现摘要

- 后端 `cmdb/batch`：`Service` 输入校验/worker=2 编排/有序结果/错误映射；`Handler` 两个 POST 路由；`remote.AuthorizeRequest` 统一身份校验与审计归因；路由绑定、requestlimits 与 Audit 注册。前端批量 API 显式设置 `timeout`（11 分钟 + 5 秒缓冲，覆盖后端最长执行）与 `skipErrorMessage`，避免默认 10 秒客户端超时中断合法批量执行以及全局 toast 与弹窗内联错误重复。
- 前端：`CmdbBatchCommandModal.tsx`（命令/超时表单、超过 20 台即时提示并禁用执行、逐主机结果、临时 stdout/stderr 切换）、`CmdbBatchInspectionModal.tsx`（逐主机整体状态/计数、检查项快照、独立“收起巡检详情”文案）、共享 `hostBatchController.ts`（弹窗状态/请求编排/取消）与 `CmdbBatchModalParts.tsx`（主机摘要/页脚/结果区/批量操作按钮）、`hostBatch.ts` 辅助与单测（含批量请求 11 分钟 + 5 秒缓冲超时与 `skipErrorMessage` 配置回归）；主机列表多选后按权限显示批量动作，弹窗 1440/390 响应式。
- 文档：CMDB 设计中英文新增 #19 并从延期列表移出批量能力；错误语义附录中英文；本设计/验收记录。

## 4. 验收结果

- 本地 Docker 隔离双主机真实验收 15/15 checks PASS（两主机命令成功、部分失败隔离、真实 1 秒超时、巡检成功/非 Linux 拒绝、历史仅元数据、资源清理），脱敏摘要 `isolated-batch-summary.json`。
- 后端 `go test -race`（`shared/remoteaccess` + `cmdb/...`）、`go build ./...`、`golangci-lint` 与前端 type-check/lint/unit/build：见 `summary.md` / `commands.json`。
- `verify:slice --infra local --scope cmdb` 17/17 steps PASS：前端 type-check/lint/i18n audit（5 语言 6163 keys）/unit 86 文件 571 用例/build；后端 `cmdb/...` CGO `-race`；真实后端 Playwright CMDB smoke 18/18 passed（含新增批量命令/巡检失败闭环与 390 截图；本机高并发下两台既有无关单测超过默认超时、单独复跑通过，最终完整切片以 `VITEST_MAX_WORKERS=4` 运行全量单测，未改测试配置；CMDB smoke spec 在 `beforeEach` 将用例超时设为 60 秒以适配本机 Vite 冷启动/多角色清理慢响应，断言不变）。
- 独立只读评审：两轮独立只读评审，首轮 1 P1（批量 API 默认 10s 超时）+ 1 P2（重复错误 toast）+ 4 P3，均已修复/记录并复审确认 P1/P2 关闭，最终 verdict `approved`（无未解决 P0/P1/P2；F-04/F-07 为已记录 P3 follow-up），见 `review.md`。
