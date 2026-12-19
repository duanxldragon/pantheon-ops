# 2026-12-19-ops-cmdb-phase1 总控总结

## 结果

将 `pantheon-ops-cmdb-phase1-taskbook.md` 拆解为 `.harness` 下 1 个总控任务 + 4 个 L2 子任务（审查、后端、前端、验收），并完成全部交付。**PASS**。

任务树：

- `2026-12-19-ops-cmdb-phase1`（总控）→ plan/queue + 最终交付报告
- `2026-12-19-ops-cmdb-01-review` → `docs/reviews/cmdb/CMDB-01-CURRENT-STATE-REVIEW.md`
- `2026-12-19-ops-cmdb-02-backend` → Host 查询/排序/过滤、校验/乐观锁、CSV 预览/校验、审计、preview 权限、后端测试
- `2026-12-19-ops-cmdb-02-frontend` → 列表筛选/排序/导入预览/批量逐项反馈、详情生命周期操作、i18n、单测/smoke
- `2026-12-19-ops-cmdb-02-acceptance` → 本地真实 MySQL/后端/Playwright 13 用例、前端 build、harness 门禁、证据归档

## 验证结果

- 后端：`go test -count=1 ./modules/business/cmdb/...` 四包 PASS；`CGO_ENABLED=1 go test -race -count=1 ./modules/business/cmdb/...` 四包 PASS（本地真实 MySQL）。
- 前端：`npm run type-check` PASS、eslint 0、Vitest CMDB 3 文件 9 tests PASS、`npm run build`（含 prebuild tokens/arch/i18n/UI contract/contrast 等）PASS。
- 运行态：本地真实后端 8080 重建启动，health database/migrations/redis 均 ok；`npm run test:smoke:business:cmdb` 最终 13/13 PASS（含新增导入预览确认、生命周期分配/维护/退役、API 查询/预览规则；一次 Vite 冷启动 30s 超时已重跑）。截图归档 `.harness/evidence/2026-12-19-ops-cmdb-02-acceptance/ui/`。
- 独立只读评审首轮要求修正 evidence 时点与 P2 项；相关 P2 已关闭（预览 failed 按行计数、导入 OS 小写、IPv6 JoinHostPort、导出错误透传、分页保留选择、预览错误本地化与 catch、状态转换错误与刷新、批量逐项弹窗、编辑清空标签、共享文件改动撤回）并重跑测试；review 记录保留首轮 findings 与复审结论。
- Harness：task-packet、evidence、review、docs-frontmatter、encoding、structure、TASK_INDEX 刷新/校验通过；独立只读 Reviewer 复核见各任务 `review.md`。

## 最终交付报告（任务书 4.4 十二问）

1. **本批次完成了哪些用户可见能力？** Host 列表支持关键字、连接状态、OS、业务域、分组、标签、来源筛选与表头服务端白名单排序、后端分页；CSV 导入前可预览解析行数/新增/更新/错误行并确认导入；批量删除展示逐项成功/失败结果；Host 详情展示生命周期状态、连接状态、最近观测时间、创建/更新时间，并按权限提供分配/维护/退役确认操作；5 种语言文案完整。
2. **哪些已有能力仅做了复核，没有改动？** Group 动态条件树/C R U D/成员统计/删除子分组约束、Label schema CRUD/选项/被引用删除拒绝、BizScope 绑定/解绑能力接口、Deploy 写回能力、Host 采集/SSH 指纹/超时逻辑、Host 详情既有服务实例/部署/监控/匹配分组卡片均复核未重写。
3. **修复了哪些真实缺陷？** D-01 列表排序/过滤缺失与 LIKE 未转义/导出过滤不一致；D-02 更新无乐观锁与字段校验；D-03 详情无生命周期操作入口与状态展示；D-04 CSV 无预览与逐行校验；D-05 Host/Group/Label CRUD 审计元数据缺失；D-06 批量删除无逐项反馈。
4. **修改了哪些后端、前端、migration、权限和菜单？** 后端 `cmdb/host/{host_dto,host_service,host_import_export,host_handler,host_validation,host_phase1_search_test}.go`、`permission_routes.go`+测试、`group_handler.go`、`label_handler.go`；前端 `cmdb/host/{api,hostListQuery,CmdbHostList,CmdbHostDetail,statusTone}.ts(x)`、`cmdb.css`、5 locale JSON、5 `i18n/resources/business/*.ts`、单测与 smoke；**无新增 migration**；preview 路由复用既有 `business:cmdb:host:import`（22 个权限键不变）；**无菜单变更**。
5. **是否引入 API 或数据库兼容性变化？** 数据库无变更、兼容现有数据（`source_type`/`status`/`lifecycle_state`/`connectivity_state` 复用并回填导入语义）；API 向后兼容新增可选查询参数 `lifecycleState/connectivityState/sourceType/groupId/sortBy/sortOrder`、可选 `expectedStateVersion`、新增 `GET/POST` 兼容扩展 `POST /hosts/import/preview`（复用 import 权限）。
6. **租户、业务域和资源级权限测试结果如何？** `TestHostListFiltersStayInsideTenantAndDataScope`、`TestHostListGroupFilterUsesDynamicGroupConditions`（跨租户 group id fail-closed）、`TestHostTenantIsolationAcrossListGetUpdateDeleteExportAndImport`、`TestGroup/LabelTenantIsolation...`、`TestHostImportPreviewAndValidation` 与 Playwright API 查询/预览校验、权限路由测试全部通过；过滤/排序/分页不扩大可见范围。
7. **是否有凭据或敏感数据泄露风险？** 未发现：HostResponse 仅返回 `defaultCredentialRefId`，不返回明文/密文/私钥；采集错误只返回稳定 key；审计仅元数据；CSV 导出白名单字段且 `impexp.WriteCSV` 做公式注入转义；本批次无凭据写入证据/日志。显式风险 D-09 `trustNewHostKey` 刷新 pin 需后续独立权限/审计。
8. **哪些测试真实执行通过，哪些未执行？** 已执行通过：后端 CMDB 四包普通与 CGO `-race`（真实 MySQL）、前端 type-check/eslint/Vitest CMDB/build（prebuild 全门禁）、Playwright CMDB smoke 13/13、harness 门禁。未执行：真机 115 SSH/监控/部署实测（沿用既有 2026-12-17/2026-12-18 evidence）、全仓库全量 `go test ./...` 与全部业务模块 smoke、push/PR/合并。
9. **是否有未解决的 P0/P1/P2 问题？** 无未解决 P0/P1；P2 显式保留 D-07 凭据适配器仍委托 Deploy、D-08 无独立采集运行模型、D-09 trustNewHostKey 独立权限/审计、D-10 生命周期 assigned 需经 maintenance 退役且无 unretire、D-11 无批量标签/分组调整 API、D-12 前端多余 list 权限声明、D-13 历史错误 key 未重命名。
10. **CMDB 对 Deploy/FileDist 的业务依赖是否已消除或被明确隔离？** CMDB 包内无 FileDist/Deploy import，依赖方向保持 CMDB→最小 `CredentialResolver`/`ServiceInstanceReferenceReader` 能力契约；Deploy 侧仅经 opsinit 装配适配器实现凭据解析，登记为 D-07 明确隔离边界。FileDist 无依赖。
11. **是否仍然保持 Base 不包含任何 Ops 专属能力？** 是，未修改 `pantheon-base`，未向 Base 新增 SSH/SFTP/CMDB/任务执行等 Ops 能力。
12. **下一批 WebShell、文件管理、命令执行开发需要哪些接口契约？** 建议后续以最小契约扩展：`HostAccessTarget`（host id/ip/port/tenant/bizScope/fingerprint/credentialRef 解析）、`SshCredentialResolver` 独立凭据基础设施（迁出 Deploy D-07）、`HostConnectivityProbe/CollectionRun` 观测模型（D-08）、会话/命令审计契约（actor/tenant/host/command hash/禁止明文参数）、权限点 `business:cmdb:host:shell/file/exec` 与资源级 DataScope 校验、连接超时/指纹 fail-closed/命令输出脱敏约束；均保持在 Ops 侧，不放入 Base。

## 已知限制与编译/运行边界

- 未修改 Base；未 push main、未创建/合并 PR。
- 本地后端重启后保持运行（127.0.0.1:8080）；前端 smoke 使用临时 Vite 实例并在结束后清理。
- 未执行全仓库全量测试与真机 115 重复实测，均已如实记录在 manifests `runtimeGap` 与 commands `knownGaps`。
