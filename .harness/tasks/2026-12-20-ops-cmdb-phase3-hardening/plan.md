# 2026-12-20-ops-cmdb-phase3-hardening 执行计划

## 目标

在既有 CMDB Phase 3 交付之上完成 3 项遗留收尾：专用隔离 Linux 靶机破坏性/故障注入验收、受限角色浏览器 E2E、浏览器大文件下载流式落盘优化。不改变既有权限/审计/内容不落库边界。

## 阶段 0 审查结论

- 本机 Docker Desktop 可用（Linux 引擎），可创建独立 Alpine SSH 容器作为专用隔离靶机；共享 ACCEPT_SSH 靶机不再执行破坏性操作。
- 现有前端下载 `downloadHostFile` 使用 `XMLHttpRequest(responseType='blob')`，整文件进入 JS 内存；后端下载已按 32 KiB 流式响应，无需改动。
- 现有 smoke 可通过 `/system/role`、`/system/user` 创建受限角色并用 cookie session 登录浏览器；CMDB 工作台已按 `hasPerm` 控制动作按钮与历史加载。

## 垂直切片

1. **隔离靶机故障注入验收**：本地 Docker 专用 Linux SSH 靶机（随机端口/临时凭据/容器销毁清理），覆盖 Host Key 轮换→mismatch、重新信任、Host Key 清除后 required、SSH 停服→连接失败/恢复、网络挂起/中断→超时/恢复、并发上限拒绝、超时关闭连接；脱敏证据归档。
2. **受限角色浏览器 E2E**：新增受限角色（detail-only / command-only / inspect-only / history-only）浏览器测试，验证工作台按钮与历史可见性、禁止跨权限调用、无原始 i18n key、390 视口无溢出，并归档截图。
3. **大文件下载流式化**：`downloadHostFile` 优先 File System Access API `showSaveFilePicker` + `fetch` 流式写盘（进度/取消/错误解析）；不支持时回退原生浏览器下载（无 Blob 内存驻留）；新增 `downloadStarted` 五语言 i18n 与单元测试。
4. **集成验收**：定向 CGO `-race`、前端 type-check/lint/unit/build、`verify:slice --infra local --scope cmdb`、隔离靶机验收、独立只读评审与 harness/overlay/drift/boundary/encoding 门禁。

## 边界与安全

- 不修改 `pantheon-base`；不新增后端路由/权限/迁移；不改变下载 API 契约与审计边界。
- 隔离靶机凭据只在内存与容器内临时存在，不写入证据/日志/Repo；验收脚本与容器均在结束清理。
- 文件下载不新增 Blob 驻留路径；流式写入失败/取消时正确 abort/close，保持 `business.cmdb.file.*` 稳定错误 key。

## 验证命令

- `npm run verify:slice -- --infra local --scope cmdb`
- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./modules/business/shared/remoteaccess ./modules/business/cmdb/...`
- `cd frontend && npm run type-check && npm run lint && npm run test:unit && npm run build`
- 专用隔离 Docker 靶机验收脚本（破坏性/故障注入）
- Harness/overlay/drift/boundary/encoding/task packet/evidence/review 门禁
