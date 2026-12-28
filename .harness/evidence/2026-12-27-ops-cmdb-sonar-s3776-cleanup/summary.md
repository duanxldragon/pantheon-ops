# 2026-12-27-ops-cmdb-sonar-s3776-cleanup 总结

## 范围

修复 S0-F-01：Ops main 3 条未解决 SonarCloud `go:S3776`（认知复杂度）。仅内部重构，无行为/API/DB/权限/i18n 变更，无新增 suppression 或规则放宽。

## 改动

- `backend/modules/business/cmdb/schedule/service_test.go`：`TestScheduleCreateValidationAndIsolation` 拆为根测试 + 4 个 `t.Helper()` 断言辅助函数（oversized params、created snapshot/lease、租户隔离与 List、DataScope 透传），保留全部原有断言。
- `backend/modules/business/cmdb/history/service.go`：`List` 拆出 `normalizeHistoryListArgs`、`loadHistoryItems`、`sortHistoryItems`；保留 category/limit 校验、租户目标解析、排序与截断语义。
- `backend/modules/business/cmdb/webshell/ws_bridge.go`：`bridge` 拆出 `configureBridgeConn`、`violateBridge`、`readBridgeLoop`、`readBridgeMessage`；保留读限制/超时/pong、ready 控制消息、协议违规记录+取消会话、控制消息处理和关闭/wait 顺序。

## 验证

- `go test -count=1 ./modules/business/cmdb/schedule/... ./modules/business/cmdb/history/... ./modules/business/cmdb/webshell/...`：3/3 包 PASS。
- `go vet` 同三包：PASS。
- `gofmt -l` 三文件：无输出（已格式化）。
- 主机 Windows `-race` 手工复跑因 CGO/gcc 链接失败（环境问题，非断言失败）；S2 verify-slice 在本重构前已跑绿 CMDB `-race`，本次重构后仅跑普通测试+vet，未重跑完整 verify-slice。

## 残留

- SonarCloud 3 条 S3776 是否清零需提交并在 PR CI/SonarCloud 复扫确认（本任务未提交/推送）。
- 无独立只读评审（已记录 gap）。
