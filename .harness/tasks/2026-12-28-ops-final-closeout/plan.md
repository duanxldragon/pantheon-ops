# Plan：2026-12-28-ops-final-closeout

1. 用当前 main 重建的 `live-server.exe` 在 115 真实主机复验 WebShell/录屏（默认关闭、开启录制、加密存储、授权回放、策略恢复）与 SFTP（mkdir/list/upload/download 字节一致/rename/路径穿越拒绝/清理）。
2. 运行 K8s/ArgoCD 负向脚本：非法/不可达/过期 kubeconfig、ArgoCD 不可达、无效 token 的认证调用拒绝；记录 `/api/version` 公共端点导致连接测试不验证 token 的发现。
3. 记录本地 WinRM 服务未启用（搁置），查询 SonarCloud go:S3776 清零（S0-F-01）。
4. 更新 ROADMAP/RC1/S3/S8/STATUS/总任务 manifest 与总结，写最终收尾报告；合并剩余 PR，清理所有非 main 分支与 worktree。
