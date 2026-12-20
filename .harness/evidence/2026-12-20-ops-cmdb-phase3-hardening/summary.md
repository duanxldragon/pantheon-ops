# 2026-12-20-ops-cmdb-phase3-hardening 收口总结

## 范围与边界

完成 CMDB Phase 3 第二批遗留的三项收尾：

1. 本地 Docker 专用隔离 Linux 靶机破坏性/故障注入验收（Host Key 轮换/清除、SSH 停服、网络挂起超时、并发上限）；
2. 新增命令/巡检/历史界面的受限角色浏览器 E2E；
3. 浏览器大文件下载从 XHR Blob 改为流式落盘/原生浏览器下载回退。

全部改动位于 `pantheon-ops` 业务域与前端业务 overlay；未修改 `pantheon-base`，未新增后端路由/权限/迁移，未操作共享验收靶机。批量命令/巡检、脚本市场、命令/巡检 DSL、定时任务中心、Agent 管理、堡垒机回放、Windows WinRM 属后续独立阶段，不在本收尾切片内。

## 实现摘要

- **大文件下载流式化**：`frontend/src/modules/business/cmdb/host/api.ts` 移除 `XMLHttpRequest(responseType='blob')` 整文件 Blob 路径；支持 File System Access API 时由用户手势调用 `showSaveFilePicker`，`fetch` + `ReadableStream` 按块写入 `FileSystemWritableFileStream`，上报进度、支持取消并映射稳定错误 key；不支持时回退同源隐藏 anchor 原生浏览器下载。`CmdbFileManagerModal.tsx` 区分流式完成与原生回退提示（`business.cmdb.file.downloadStarted`，5 语言模块 locale + fallback 同步）。新增 5 个单元测试覆盖流式写盘/进度、错误响应、picker 取消、下载中取消与原生回退，并补充 `file-manager-modal` 回退提示测试。
- **受限角色浏览器 E2E**：`frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts` 通过真实 `/system/role`、`/system/user` 创建 detail-only、command-only、inspect-only、history-only 四种受限角色，在真实后端 Playwright 中验证：detail-only 不渲染运维工作台且不调用 command/inspection/history；command-only 仅显示单机命令、历史显示禁止提示；inspect-only 仅显示主机巡检、历史显示禁止提示；history-only 仅显示历史与巡检详情；无越权 POST；1440/390 视口无横向溢出且无原始 i18n key，归档 5 张截图。
- **专用隔离靶机破坏性/故障注入验收**：`.tmp/isolated-destructive-acceptance.mjs` 启动本地 Docker Alpine SSH 容器（随机回环端口、临时 ed25519 密钥、临时主机/凭据/业务域），完成 Host Key 缺失拒绝、轮换/清除后 `hostKeyMismatch` 与重新信任恢复、SSH 停服 fail-closed 与重启恢复、容器 pause 网络挂起下命令约 2.2s 超时并恢复、并发上限拒绝第三条在途命令且前两条正常完成、历史只含元数据不含命令内容；容器与临时资源全部清理。
- **文档**：更新中英文 `BUSINESS_CMDB_MODULE_DESIGN.md` 第 17.5/新增第 18 节，新增 `docs/reviews/cmdb/CMDB-PHASE3-HARDENING.md`。五语言 `downloadStarted` 已同步模块 locale JSON 与 `src/i18n/resources/business/*.ts` fallback。

## 验证证据

- **专用隔离靶机验收**：`node .tmp/isolated-destructive-acceptance.mjs` **21/21 checks PASS**，`ISOLATED_ACCEPTANCE_OK`；容器已销毁；脱敏摘要归档 `isolated-acceptance-summary.json`。
- **完整切片验证**：`node scripts/verify-slice.mjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-hardening.json` **17/17 steps PASS**；前端 type-check/lint/i18n audit/unit **84 files / 565 tests** 与 production build PASS；后端 `cmdb/...` CGO `-race` PASS；真实后端 Playwright CMDB smoke **17/17 passed**（含新增受限角色场景）。
- **后端定向 race**：`CGO_ENABLED=1 go test -race -count=1 -p 1 -timeout 300s ./modules/business/shared/remoteaccess` PASS。
- **静态/收口门禁**：check:encoding、check:structure、check:boundaries、check:permission-contract、check:ui-quality-gate、check:business-boundaries、check:business-overlay、check:business-ui-contract、check:gorm-sql-literal、check:docs-frontmatter、check:shared-drift、check:inheritance-contract、check:method-consumption、intake/task-packet/evidence/review 与 overlay 哈希核对通过。
- **独立只读评审**：见 `review.md`。

## 已知缺口与后续阶段

- 批量命令/批量巡检、脚本市场、命令/巡检 DSL、定时任务中心、Agent 管理、堡垒机录屏回放、Windows WinRM 仍为后续独立产品阶段，本切片未实施；需各自 L2 任务包、权限/审计/迁移/UI 设计与验收（其中 WinRM 需 Windows 靶机，堡垒机回放需明确终端内容落库策略变更）。
- 本次真实 Linux 破坏性验收在本地 Docker 专用隔离容器执行；不替代后续独立 Windows/WinRM 或真实生产网络故障验收。
