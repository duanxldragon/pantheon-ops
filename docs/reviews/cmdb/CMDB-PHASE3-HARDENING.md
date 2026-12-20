---
title: CMDB Phase 3 收尾：流式下载、受限角色 E2E 与隔离靶机故障注入验收
doc_type: Assessment
layer: business/*
status: Active
updated_at: 2026-12-20
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - .harness/tasks/2026-12-20-ops-cmdb-phase3-hardening/intake-card.md
---

# CMDB Phase 3 收尾设计与验收记录

## 1. 目标与边界

完成 Phase 3 第二批遗留的三项收尾：专用隔离 Linux 靶机破坏性/故障注入验收、受限角色浏览器 E2E、浏览器大文件下载流式落盘优化。不修改 `pantheon-base`，不新增后端路由/权限/迁移，不改动共享生产靶机。批量/脚本市场/DSL/定时中心/Agent/回放/WinRM 属后续独立阶段。

## 2. 阶段 0 只读审查结论

- 本机 Docker Desktop（Linux 引擎）可用，可用 Alpine SSH 容器创建专用隔离靶机；共享 `ACCEPT_SSH` 靶机不再执行破坏性操作。
- 后端文件下载已经以 32 KiB 缓冲流式读取并设置 `Content-Disposition`/`Content-Length`，主要内存风险来自前端 `XMLHttpRequest.responseType='blob'` 的整文件 Blob 驻留。
- CMDB 主机详情页的“运维工作台”已按 `hasPermission` 控制动作按钮与历史加载；Playwright smoke 已有通过 `/system/role`、`/system/user` 创建受限角色并通过 cookie session 登录的真实后端模式可复用。
- 既有错误 key `business.cmdb.remote.cancelled` 可复用于下载取消；回退原生下载需要新增 `business.cmdb.file.downloadStarted` 五语言提示。

## 3. 实施摘要

### 3.1 浏览器大文件下载流式化

- `frontend/src/modules/business/cmdb/host/api.ts` 的 `downloadHostFile` 改为：
  - 支持 `showSaveFilePicker` 时，用户手势选择保存位置，`fetch` + `ReadableStream` 按块写入 `FileSystemWritableFileStream`，上报进度；取消/超时/错误按稳定 key 拒绝；`reader.cancel()` / `writable.abort()` 正确清理。
  - 不支持时回退隐藏 anchor 的原生浏览器下载，由浏览器网络栈流式落盘，不创建 Blob URL 或整文件 Blob。
- `CmdbFileManagerModal.tsx` 区分流式下载完成与原生浏览器下载开始提示；新增 `business.cmdb.file.downloadStarted` 同步模块 locale JSON 五语言与 `src/i18n/resources/business/*.ts` fallback。
- 新增单元测试覆盖流式写盘进度、错误响应、取消、picker 取消、原生回退与无 Blob URL。

### 3.2 受限角色浏览器 E2E

- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts` 新增真实受限角色测试：创建 detail-only / command-only / inspect-only / history-only 四个角色与用户，验证运维工作台动作按钮与历史可见性、禁止历史提示、无越权 API 请求、巡检详情弹窗、1440/390 视口无溢出与无原始 i18n key，并归档截图。

### 3.3 专用隔离靶机破坏性/故障注入验收

- 本地 Docker 专用 Alpine SSH 容器（随机回环端口、临时 ed25519 密钥、完成后销毁）执行 `.tmp/isolated-destructive-acceptance.mjs`：Host Key 缺失拒绝、轮换/清除后 mismatch、重新信任恢复、SSH 停服 fail-closed 与重启恢复、容器 pause 网络挂起下命令约 2 秒超时并恢复、并发上限拒绝第三条在途命令、历史仅记录元数据无命令内容；临时主机/凭据/业务域/容器全部清理，证据脱敏归档。

## 4. 验收结果

- 专用隔离靶机破坏性验收：**21/21 checks PASS**，`ISOLATED_ACCEPTANCE_OK`，容器销毁，证据 `.harness/evidence/2026-12-20-ops-cmdb-phase3-hardening/isolated-acceptance-summary.json`。
- 前端 type-check/lint/unit/build 与 `verify:slice --infra local --scope cmdb`：见 `summary.md` 与 `verify-slice-report.json`。
- 独立只读评审：见 `review.md`。
