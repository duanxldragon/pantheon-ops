# 2026-12-22-ops-cmdb-phase4-recording 总结

## 交付范围

CMDB Phase 4 第五批：堡垒机录屏回放。WebShell 终端输入/输出/resize 事件以 asciicast v2 增量录制并在会话关闭时经 `secrets.Encrypt`（AES-256-GCM）落库；租户级录屏开关与保留期策略（默认关闭，1–365 天）；元数据列表/详情（不含密文/明文）、授权解密回放、保留期后台清理；主机工作台录屏弹窗（历史、xterm 回放、策略配置）；迁移 000060 双副本 + overlay；权限 `business:cmdb:host:recording` / `recording-config`、菜单动作与 seed、requestlimits、metadata-only Audit。

## 关键实现

- 后端 `cmdb/recording`：`model.go`/`dto.go`/`service.go`/`handler.go` + `service_test.go`/`handler_test.go`；`webshell/recording.go` 与 `service.go`/`ws_bridge.go`/`handler.go` 接入录制句柄；`remote_access.go` 注入 HostResolver 与 `cmdb-recording-retention` 生命周期；`opsinit/module_plan.go` 记录后台任务。
- 前端 `host/CmdbRecordingModal.tsx`、`host/api.ts` 录屏 API、`CmdbHostWorkbench.tsx` 入口、五语言 locale/fallback。

## 收尾修复

- **主机 DataScope 授权**：收尾审查发现主机 scoped 录屏列表/详情/回放原实现仅按 token 租户查询，未校验主机在调用者 DataScope 内的可见性。已新增 `HostResolver`（注入 `hostService`）与 `authorizeHost`，经 `ResolveRemoteTarget` 校验主机并取归属租户；未配置解析器时 fail-closed 返回 403 `permission.denied`，不可见主机返回 404；新增 `handler_test.go` 覆盖四类边界。
- 保留期/开关默认关闭、越界保留天数回落 30 天、单会话 2 MiB 截断、非法 UTF-8 丢弃等既有行为由 `service_test.go` 覆盖。

## 验证

- `cd backend && go build ./...` PASS；`go test -count=1 ./modules/business/cmdb/recording/... ./modules/business/cmdb/host/... ./modules/business/cmdb/webshell/... ./modules/business/opsinit/...` PASS（recording 含新增主机授权回归测试）。
- `cd frontend && npm run type-check` PASS；`npx vitest run tests/unit/business/modulegovernance` 5/5 PASS。
- `npm run check:module-governance` PASS；`npm run test:module-governance` 8/8 PASS。
- 收尾后 `verify:slice --infra local --scope cmdb` 复跑 **18 steps PASS**（2026-12-23T16:31Z，含 cmdb CGO `-race` 与真实后端 Playwright CMDB smoke 26/26）；报告归档 `verify-slice-closeout-report.json`；独立只读评审见 review.md。

## 显式 gap

- 真实 WebShell 录制→回放浏览器级 smoke 未新增；由后端 recording/webshell 测试与既有 WebShell 冒烟覆盖。
- 录屏导出/下载/搜索/共享与回放进度拖动不在本批。
