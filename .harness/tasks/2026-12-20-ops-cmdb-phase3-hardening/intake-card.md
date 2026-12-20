# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/system/**; foundation-release.lock.json; 历史归档 evidence; 未跟踪的 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 完成 CMDB Phase 3 遗留收尾：在本地 Docker 专用隔离 Linux 靶机执行破坏性/故障注入验收（Host Key 轮换/清除、SSH 停服、网络中断/挂起、超时与并发上限）；补齐新命令/巡检/历史界面的受限角色浏览器 E2E；将浏览器大文件下载从 XHR Blob 改为流式落盘/原生浏览器下载，避免整文件驻留 JS 内存。
- Out of Scope: 批量命令/巡检、脚本市场、命令/巡检 DSL、定时任务中心、Agent 管理、堡垒机回放、Windows WinRM 属独立后续阶段，不在本收尾切片内；不修改 pantheon-base；不修改共享生产靶机。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 既有 `shared/remoteaccess` SSH/Host Key/凭据 fail-closed/超时/并发/输出上限；CMDB command/inspection/history API；Base tenant/DataScope/RBAC/requestlimits/metadata-only Audit；Playwright smoke helpers + `/system/role`、`/system/user` 管理 API；CMDB `AppModal`/`Alert`/`Progress`/i18n 五语言 locale + fallback。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 受限测试角色仅拥有 `business:cmdb:host:view` + `business:cmdb:host:detail` 及按需单个 `command-exec`/`inspect`/`history`；验证工作台动作按钮按权限显示/隐藏、无权限动作不渲染且不发起越权请求。
- Negative / Boundary Cases: 专用隔离靶机故障注入期间命令/巡检 fail-closed（Host Key mismatch / connectionFailed / timeout / tooMany）；无权限受限角色访问命令/巡检/历史接口 403；下载路径继续遵循既有凭据/路径/审计边界，不新增内容落库或日志。

## 5. UI 六态与交互锚点

- UI States & Prototype: 文件管理弹窗下载保留进度/取消/取消提示；支持 File System Access API 时流式写入磁盘，浏览器不支持时回退原生下载并提示已交给浏览器；受限角色主机详情覆盖 loading/empty/error/forbidden/success 可见态与 1440/390 视口截图；不出现原始 i18n key。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 新增下载回退提示键同步 5 语言模块 locale + `src/i18n/resources/business/*.ts` fallback；更新中英文 CMDB 设计/错误语义附录与 Harness 证据；不新增权限/迁移/后端路由（除非验证需要最小修正）。
- Verification Command: `npm run check:intake -- --card pantheon-ops/.harness/tasks/2026-12-20-ops-cmdb-phase3-hardening/intake-card.md --profile pantheon`；`npm run verify:slice -- --infra local --scope cmdb`；后端 `go test -race ./modules/business/cmdb/...`；前端 `type-check`/`lint`/unit/build；专用隔离 Docker 靶机破坏性验收脚本；harness/overlay/drift/boundary/encoding 门禁。
- Open Questions: none
