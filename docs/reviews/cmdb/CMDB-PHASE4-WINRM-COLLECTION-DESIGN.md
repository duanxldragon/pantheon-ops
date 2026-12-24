---
title: CMDB Phase 4 第六批（Windows WinRM 配置采集）设计与验收记录
doc_type: Assessment
layer: business/*
status: Active
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
updated_at: 2026-12-22
---

# CMDB Phase 4 第六批：Windows WinRM 配置采集

## 1. 目标与边界

在既有 CMDB 主机配置采集入口上为 Windows 主机补齐 WinRM 只读清点：经 WinRM（5985 HTTP / 5986 HTTPS）执行固定 PowerShell 清点命令，解析 OS 版本/CPU 核数/内存/磁盘，复用主机字段校验、状态机、连通性观测与采集运行记录。凭据即采即弃；HTTPS 始终校验证书。不修改 `pantheon-base`、不新增路由或权限；仅沉淀 `host` 包与依赖/i18n/错误附录/设计文档。

## 2. 阶段 0 审查与设计决策

- **OS 分支**：`HostService.Collect` 在授权主机并准备 `failRun` 后按 `strings.EqualFold(strings.TrimSpace(host.OS), "windows")` 分流到 `collectWindowsHost`；Linux 仍走既有 SSH 路径，不改变 Host Key 固定/自动钉扎与凭据解析逻辑。
- **端点解析**：`Host.SSHPort` 为 0 或默认 22 时使用 WinRM 默认 5985 HTTP；显式 5986 使用 HTTPS；其他显式端口按 HTTP 使用。Windows 主机复用 SSH 端口字段承载 WinRM 端口，避免新增加列/迁移。
- **HTTPS 证书校验**：`winrm.NewEndpoint(host, port, https, insecure, ...)` 的第 4 个参数为 `Insecure`；测试阶段发现实现将其与 `https` 绑定，导致 5986 HTTPS 跳过证书校验。修正为 `Insecure=false`，HTTPS 始终使用系统证书链校验；不提供跳过开关。
- **凭据**：优先 `effectiveCollectCredentialID` 从托管凭据解析用户名/口令（尊重请求 DataScope 与主机业务域），否则使用请求内 `SSHUser/SSHPassword`。WinRM 仅支持口令认证：`private_key` 返回 `business.cmdb.collect.winrmAuthUnsupported`；空用户/口令返回 `common.param_invalid`。凭据仅存在于本次采集内存与 WinRM 客户端，不落库、不写日志、不进入失败消息。
- **固定只读清点命令**：PowerShell 仅调用 `Get-CimInstance` 读取 `Win32_OperatingSystem`/`Win32_Processor`/`Win32_ComputerSystem`/`Win32_LogicalDisk`，输出固定 key=value（`os`/`os_version`/`cpu_cores`/`memory_gb`/`disk_gb`），不接受用户输入拼接；解析复用 `parseSystemInfoOutput` 并强制 OS=windows、版本非空与正资源值。
- **复用更新链路**：成功后调用既有 `applyCollectedInfo` 更新主机字段、`connectivity_state=reachable`、`connectivity_observed_at`、`state_version+1` 与生命周期派生状态；成功/失败都写 `recordCollectionRun`，失败错误 key 经 `collectionErrorKey` 归一；含 `timeout` 的错误映射 `business.cmdb.collect.winrmTimeout`。
- **超时与取消**：客户端 HTTP 超时使用 `collectTimeout`，命令上下文使用 `collectCommandTimeout`；上下文取消在发送前直接失败，不执行远端命令。
- **依赖与 overlay**：引入 `github.com/masterzen/winrm`，其传递依赖写入 `backend/go.mod/go.sum`，并在 `business-overlay.json goDependencies` 登记以保持重建/漂移检查一致。
- **i18n/错误附录**：新增 `business.cmdb.collect.winrmTimeout`、`business.cmdb.collect.winrmAuthUnsupported` 至五语言模块 locale、`src/i18n/resources/business/*.ts` fallback 与错误附录 §5.6（后端采集错误 key 不写入模块 seed 的既有约定保持不变）。

## 3. 实现摘要

- **后端 `cmdb/host`**：
  - `host_winrm.go`：`winrmEndpoint`、`resolveWinRMCredential`、`collectWindowsSystemInfoCommand`、`winrmCommandRunner`、`collectWindowsSystemInfo`、`newWinRMEndpoint`（Insecure=false）、`newWinRMClient`、`collectWindowsHost`。
  - `host_service.go`：`Collect` 增加 `os == windows` 分支调用 `collectWindowsHost`，成功/失败记录采集运行。
  - `host_winrm_test.go`：端点选择表驱动测试、清点输出解析、取消与缺项拒绝、凭据校验（私钥拒绝/空口令/托管凭据解析器未配置/正常口令）、客户端构建与 HTTPS 证书校验保持开启、默认端点与超时。
- **依赖/overlay**：`backend/go.mod`/`go.sum` 引入 winrm 及传递依赖；`business-overlay.json goDependencies` 新增 `github.com/masterzen/winrm`。
- **文档/i18n**：`BUSINESS_CMDB_MODULE_DESIGN.md/.en.md` 更新 Windows 主机采集状态；`BUSINESS_ERROR_SEMANTICS_APPENDIX.md/.en.md` 新增 §5.6 WinRM 采集错误 key；五语言模块 locale + fallback 同步。

## 4. 验收结果

- 定向 `go build ./...`、`go test -count=1 ./modules/business/cmdb/host/...` 与前端校验结果见 `.harness/evidence/2026-12-22-ops-cmdb-phase4-winrm/commands.json`。
- 显式范围缺口：Windows 命令执行/巡检/WebShell/文件管理、证书/Kerberos 认证与自定义 CA 不在本批；真机 WinRM 只读 lane 依赖开发机 WinRM 服务与可用账号，如不可用将登记明确 gap。
