# 2026-12-22-ops-cmdb-phase4-winrm 总结

## 交付范围

CMDB Phase 4 第六批：Windows WinRM 配置采集。在 `HostService.Collect` 按 `host.OS=windows` 分支，通过 `masterzen/winrm` 执行固定只读 PowerShell 清点命令（Win32_OperatingSystem/Win32_Processor/Win32_ComputerSystem/Win32_LogicalDisk），解析 OS 版本/CPU 核数/内存/磁盘并复用 `applyCollectedInfo`、`recordCollectionRun` 与既有主机校验/状态机更新主机配置、连通性与采集运行记录。凭据即采即弃（托管凭据或请求凭据，拒绝私钥认证）；HTTPS 始终校验证书。依赖 `github.com/masterzen/winrm` 登记 overlay/go.mod/go.sum；错误 key `business.cmdb.collect.winrmTimeout`/`winrmAuthUnsupported` 同步五语言 locale/fallback 与错误附录 §5.6；设计文档 #24。

## 收尾修复

- **HTTPS 证书校验**：原实现 `winrm.NewEndpoint(host, port, https, https, ...)` 将 `Insecure` 参数与 `https` 绑定，导致 5986 HTTPS 跳过证书校验。已抽出 `newWinRMEndpoint` 并固定 `Insecure=false`；新增单元测试断言 HTTPS 端点 `Insecure==false`、默认端点 5985 HTTP 与超时为正。
- 端点为 0/22 → 5985 HTTP、5986 → HTTPS、其他显式端口 HTTP；`private_key` 拒绝、空口令拒绝、取消上下文在发送前失败、缺项输出拒绝均由 `host_winrm_test.go` 覆盖。

## 验证

- `cd backend && go build ./...` PASS。
- `cd backend && go test -count=1 ./modules/business/cmdb/host/...` PASS（含 `host_winrm_test.go` 端点/清点解析/凭据/客户端/HTTPS 校验用例）。
- `cd frontend && npm run type-check` PASS（未新增页面，仅 locale/fallback）。
- 收尾后 `verify:slice --infra local --scope cmdb` 复跑 **18 steps PASS**（2026-12-23T16:31Z，含 cmdb CGO `-race`（含 host WinRM 测试）与真实后端 Playwright CMDB smoke 26/26）；报告归档 `verify-slice-closeout-report.json`。
- 真机 WinRM 只读 lane：本轮未执行（开发机 WinRM 服务/可用账号未验证），登记为显式外部硬件 gap。

## 显式 gap

- 开发机 Windows WinRM 实测未执行；如需真机验收需确认 WinRM 服务、监听与可用账号。
- Windows 命令执行/巡检/WebShell/文件管理、证书/Kerberos 认证与自定义 CA 不在本批。
