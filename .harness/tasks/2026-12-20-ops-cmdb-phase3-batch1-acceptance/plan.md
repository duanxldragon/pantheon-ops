# 2026-12-20-ops-cmdb-phase3-batch1-acceptance 计划

## 目标

对 CMDB-11/12/13 进行端到端集成验收：模块边界、权限/租户/资源授权、异常清理、路径安全、大文件传输、真实 Linux SSH/WebShell/SFTP 证据（或明确专用靶机缺口），不满足真实环境证据不得标记第一批完成。

## 切片

1. 运行后端完整 race 测试、前端 type-check/lint/unit/build、overlay/边界/继承/harness 门禁。
2. 启动真实本地后端 + Vite + Playwright CMDB smoke，验证主机详情 WebShell/文件管理入口与错误/权限/空态，并归档截图。
3. 按可用隔离 Linux 目标执行真实 SSH/Host Key/WebShell UTF-8/resize/断开清理/SFTP 上传下载/符号链接与路径穿越验收；破坏性测试仅允许专用靶机。
4. 独立只读评审与任务证据/状态/索引收口。

## 风险控制

- Base 只提供通用 requestlimits/鉴权/租户/DataScope/Audit，不迁入 SSH/SFTP/WebShell。
- 凭据只在后端解析；Host Key 严格匹配；所有日志/事件/响应不含凭据、私钥、终端或文件内容。
- 路径规范化 + RealPath 根内校验 + 符号链接逃逸防护；上传临时文件原子提交并清理。
- 每个切片独立测试/证据；真实 Linux 破坏性测试仅允许专用靶机。
