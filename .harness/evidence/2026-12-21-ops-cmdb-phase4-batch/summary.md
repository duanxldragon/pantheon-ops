# 2026-12-21-ops-cmdb-phase4-batch 收口总结

## 范围与边界

交付 CMDB Phase 4 第一批：批量命令与批量巡检（最多 20 台、worker=2、命令 timeout 1–60 秒、默认 30 秒），复用既有单机命令与固定 Linux 巡检服务、权限、租户/DataScope、凭据/Host Key、并发/输出上限、metadata-only Audit 与 requestlimits。全部改动位于 `pantheon-ops` 业务域与前端业务 overlay；未修改 `pantheon-base`，未触碰 `backend/modules/system/**` 或 `foundation-release.lock.json`，未新增数据库迁移、权限键或菜单，未提交未跟踪用户任务书。

脚本市场、命令/巡检 DSL、定时任务中心、Agent 管理、堡垒机录屏回放、Windows WinRM 仍为后续独立阶段，不在本切片范围内。

## 实现摘要

- **后端 `cmdb/batch`**：新增 `dto.go`、`service.go`、`handler.go` 及单测。`Service.ExecuteCommands/RunInspections` 仅做输入校验（1–20 个唯一正整数主机 ID、空主机 `business.cmdb.batch.hostsRequired`、超 20 台 `business.cmdb.batch.tooManyHosts`、0/重复 `business.cmdb.batch.invalidHost`、命令校验复用 `business.cmdb.command.*`、timeout 1–60 默认 30）、worker=2 有界并发编排并保持 `hostIds` 顺序，逐主机调用既有 `command.Service.Execute` / `inspection.Service.Run`；跨主机错误隔离为逐主机结果，未知错误收敛 `request.failed` 不泄漏底层信息；取消后未开始主机返回 `cancelled`，进行中主机由单机服务关闭在途连接与落库元数据。批量响应临时返回 stdout/stderr 与巡检检查项快照，不新增持久化。
- **路由与安全接线**：`POST /business/cmdb/hosts/batch/commands` 复用 `business:cmdb:host:command-exec`，`POST /business/cmdb/hosts/batch/inspections` 复用 `business:cmdb:host:inspect`；两条路由注册 `requestlimits`（JSON body ≤64 KiB、timeout 11 分钟覆盖 20 台在 worker=2 与 60 秒单机上限下的最长执行）与 metadata-only Base Audit（中间件不读取/不落盘请求体）；`remote.AuthorizeRequest` 校验身份并写租户/操作者 `SafeMetadata` 归因；`cmdb/module.go` 新增 3 个 batch 错误 key 的 zh-CN/en-US seed。
- **前端批量工作台**：`host/api.ts` 新增批量命令/巡检类型与 API（显式 `timeout` 11 分钟 + 5 秒响应缓冲覆盖后端最长执行，`skipErrorMessage` 由弹窗内联错误单一承载）；`hostBatch.ts` 提供 timeout 归一化/状态 tone/label key/输出判定；`CmdbBatchCommandModal.tsx` 与 `CmdbBatchInspectionModal.tsx` 覆盖已选主机标签（超过 20 台即时提示并禁用执行）、安全提示、命令/超时表单、运行态、请求级错误、逐主机结果表、临时 stdout/stderr 切换查看与巡检检查项快照查看（隐藏按钮使用独立的 `business.cmdb.batch.hideChecks` 文案）；共享 `hostBatchController.ts`（弹窗状态/请求编排/取消）与 `CmdbBatchModalParts.tsx`（主机摘要、页脚、结果区、操作按钮）消除两弹窗重复逻辑；`CmdbHostList.tsx` 多选后按 `command-exec` / `inspect` 权限显示“批量命令”“批量巡检”；`cmdb.css` 增补批量主机/输出布局类。五语言模块 locale JSON 与 `src/i18n/resources/business/*.ts` fallback 同步新增全部批量 UI key（含 `hideChecks`）。
- **测试与验收**：新增 `backend/modules/business/cmdb/batch/{service_test.go,handler_test.go}`、`frontend/tests/unit/business/cmdb/{hostBatch.test.ts,hostBatchApi.test.ts}`；更新路由权限/动作/limits/Audit 测试（含批量命令请求体不进入 Audit 的处理器测试）；真实后端 Playwright smoke 扩展主机列表批量命令/巡检失败闭环、错误/输出/检查项展示与 1440/390 截图（CMDB smoke spec 在 `beforeEach` 将用例超时设为 60 秒以适配本机冷启动/多角色清理慢响应，断言保持不变）；新增本地 Docker 专用隔离 Linux 双主机真实批量验收脚本（脱敏归档）。
- **文档**：更新中英文 `BUSINESS_CMDB_MODULE_DESIGN.md/.en.md` 新增 #19 批量命令与批量巡检章节并移出延期列表；更新中英文 `BUSINESS_ERROR_SEMANTICS_APPENDIX.md/.en.md` 3 个 batch 错误 key；新增 `docs/reviews/cmdb/CMDB-PHASE4-BATCH-DESIGN.md`。

## 验证证据

- **本地 Docker 隔离 Linux 双主机真实验收**：`node .tmp/isolated-batch-acceptance.mjs` **15/15 checks PASS**（`ISOLATED_BATCH_ACCEPTANCE_OK`）：两台独立 Linux 容器主机批量命令均成功；含未信任 Windows 主机时逐主机失败隔离且另一台成功；真实 1 秒超时映射 `business.cmdb.remote.timeout`；批量巡检两台 Linux 成功（5 项检查）；非 Linux 主机逐台 `rejected` + `business.cmdb.inspection.unsupportedOS` 且另一台成功；两台主机运维历史仅含元数据不含命令/输出；临时容器与主机/凭据/业务域清理。脱敏摘要 `isolated-batch-summary.json`。
- **完整切片验证**：`$env:VITEST_MAX_WORKERS='4'; node scripts/verify-slice.mjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-phase4-batch.json` **17/17 steps PASS**：静态/边界/overlay/UI contract/GORM、前端 type-check/lint/i18n audit（5 语言 6163 keys，0 missing/extra）/unit **86 文件 571 用例**/build、后端 `cmdb/...` CGO `-race`、真实后端 Playwright CMDB smoke **18 passed**（含新增批量命令/巡检与 390 视口场景）。说明：未限制 worker 时两台既有无关前端单测（`argocd-detail.test.tsx`、`service-instance-monitoring.test.tsx`）在本机高并发下超过默认 5s/1s 超时，单独复跑 7/7 通过；最终完整切片以 4 worker 运行全量单测并通过，未修改测试配置。CMDB smoke spec 在 `beforeEach` 将用例超时设为 60 秒以适配本机 Vite 冷启动与多角色清理慢响应（断言未放宽）。报告归档 `verify-slice-report.json`。
- **后端定向 race / build / lint**：`go test -race -count=1 -p 1 -timeout 600s ./modules/business/shared/remoteaccess ./modules/business/cmdb/...` PASS；`go build ./...` PASS；`golangci-lint run --new-from-rev=origin/main ./modules/business/shared/remoteaccess/... ./modules/business/cmdb/...` 0 issues。
- **静态/收口门禁**：check:encoding、check:structure、check:boundaries、check:harness-permission-contract、check:ui-quality-gate、check:business-boundaries、check:business-overlay、check:business-ui-contract、check:gorm-sql-literal、check:docs-frontmatter、check:shared-drift、check:inheritance-contract、check:method-consumption、intake/task-packet/evidence/review 与 overlay 哈希核对通过。
- **独立只读评审**：两轮独立只读评审（首轮 1 个 P1 + 1 个 P2 + 4 个 P3；修复 F-01 前端批量 API 默认 10s 超时/F-02 重复错误 toast/F-03 文档错字/F-05 超 20 台提示与独立巡检隐藏文案后复审确认 P1/P2 关闭，最终 verdict `approved`，无未解决 P0/P1/P2；F-04/F-07 为已记录 P3 follow-up），见 `review.md`。

## 已知缺口与后续阶段

- 脚本市场、命令/巡检 DSL、定时任务中心、Agent 管理、堡垒机录屏回放、Windows WinRM 属后续独立产品阶段；其中堡垒机回放需先明确终端内容持久化/加密/保留策略，Windows WinRM 需要 Windows 靶机验收。
- 本地批量真实验收使用本地 Docker 专用隔离 Linux 容器，不替代后续独立阶段的生产网络或 Windows 真机验收。
- 已记录的 P3 测试/UI follow-up：受限角色 Playwright smoke 未逐场景断言主机列表批量按钮隐藏；有输出/检查项的非空弹窗呈现由隔离 Docker API 验收与组件助手单测覆盖，弹窗级 populated-output E2E 作为后续测试补充；批命令 8 列结果表在 1440 弹窗内需横向滚动且主机列未固定，列为后续 UI 优化；既有单机命令/巡检 API 的前端默认 10s 超时与全局错误 toast 行为不在本批范围，记录为后续共享层 follow-up。
