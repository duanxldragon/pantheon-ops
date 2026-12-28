# Plan：2026-12-27-ops-cmdb-sonar-s3776-cleanup

## 范围

仅修复 S0-F-01 的三条 `go:S3776` 认知复杂度问题，重构三个函数，不改变行为、API、DB、权限、i18n。

## 步骤

1. 拆分 `schedule/service_test.go` 的 `TestScheduleCreateValidationAndIsolation` 为多个带 `t.Helper()` 的断言辅助函数。
2. 拆分 `history/service.go` 的 `List` 为 `normalizeHistoryListArgs`、`loadHistoryItems`、`sortHistoryItems`。
3. 拆分 `webshell/ws_bridge.go` 的 `bridge` 为 `configureBridgeConn`、`violateBridge`、`readBridgeLoop`、`readBridgeMessage`。
4. 运行受影响三包 Go 测试（本地 MySQL/Redis）、`go vet`、`gofmt -l`；确认无 suppression 新增。
5. 归档证据、评审、STATUS/TASK_INDEX；提交后在 PR CI/SonarCloud 复扫确认 3 条 S3776 清零（本任务不自动提交）。

## 验收

- 三包测试与 vet/gofmt 全绿。
- 重构保持错误键、校验顺序、租户/DataScope、websocket 协议处理语义不变。
- SonarCloud 复扫待提交后确认。
