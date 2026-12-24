# 2026-12-22-ops-cmdb-phase4-winrm 执行计划

## 目标

交付 CMDB Phase 4 第六批：Windows WinRM 配置采集。Windows 主机经 WinRM 执行固定只读清点命令，复用既有主机校验/状态机/连通性/采集运行记录，凭据即采即弃，HTTPS 证书校验保持开启。

## 阶段 0 审查结论

- `HostService.Collect` 目前统一走 SSH；`host.OS` 已支持 `windows` 值，`applyCollectedInfo` 可复用于非 SSH 路径更新字段/连通性/状态版本与采集记录。
- 设计文档早期约定 Windows WinRM 使用 `masterzen/winrm`，端口 5985/5986；需要按主机 OS 分支，不改变 Linux SSH 行为。
- 测试阶段发现 `winrm.NewEndpoint(..., https, https, ...)` 把 `insecure` 与 `https` 绑定，HTTPS 下跳过证书校验；修正为 `insecure=false`。
- 真机 WinRM 验收依赖开发机 WinRM 服务与账号配置；不可用时按显式 gap 记录。

## 垂直切片

1. **WinRM 采集实现**：`host_winrm.go`（端点解析、凭据解析、固定 PowerShell 清点命令、解析、受控客户端、`collectWindowsHost`）与 `host_service.go` 的 `os == windows` 分支。
2. **依赖与文档**：`go.mod/go.sum` 引入 `masterzen/winrm`，`business-overlay.json goDependencies` 登记；设计文档 #24、错误附录 §5.6。
3. **i18n**：`business.cmdb.collect.winrmTimeout` / `winrmAuthUnsupported` 进入五语言 locale + fallback。
4. **测试/验收**：`host_winrm_test.go`；定向 `go test`、`go build`、前端校验；真机 lane 结果或显式 gap。

## 安全与边界

- HTTPS 端必须验证服务器证书（`Insecure=false`）；不提供跳过验证开关。
- 凭据仅用于本次采集内存，不落库、不写日志；拒绝 `private_key` 认证。
- PowerShell 命令为固定只读清点，不接收用户输入拼接。
- 单次采集超时受 `collectTimeout`/`collectCommandTimeout` 约束，取消传播到 WinRM 请求。

## 验证命令

- `cd backend && go build ./... && go test -count=1 ./modules/business/cmdb/host/...`
- `cd frontend && npm run type-check`
- `node scripts/verify-slice.mjs --infra local --scope cmdb`
