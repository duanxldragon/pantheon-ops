# 2026-12-28-ops-rc1-docs-and-empty-env-install 总结

## 范围

RC1-R10 文档缺口收口：集中运维排障手册、权限与安全手册、安装失败恢复清单 + 隔离空库 `PANTHEON_ENV=production` 安装演练；未修改产品代码/API/DB/权限/i18n/Base。

## 交付

- `docs/operations/RC1_TROUBLESHOOTING_RUNBOOK.md`：通用前置诊断、模块启停、Deploy/FileDist/CMDB 任务排障、SSH/WebShell/FileDist/WinRM（搁置）、监控/告警、K8s/ArgoCD、迁移升级恢复、单实例限制与门禁。
- `docs/operations/RC1_SECURITY_MANUAL.md`：认证/MFA/会话、188 业务权限键与 DataScope、凭据与秘密、远程执行/文件/录屏、审计、租户隔离、安全门禁现状与上线清单。
- `docs/runbooks/INSTALL_FAILURE_RECOVERY_CHECKLIST.md`：安装前检查、空环境安装步骤、按阶段失败模式矩阵与恢复动作、回滚原则与演练记录。

## 空环境 production 安装演练（`install-result.json` / `empty-env-install.log`）

- 环境：隔离临时空库 `pantheon_rc1_empty_*` + 本地 MySQL/Redis；凭据来自被忽略 `.env.local` 且证据已脱敏；演练后 `DROP DATABASE` 已确认。
- 检查 **4/4 通过**：
  1. 缺 `PANTHEON_REDIS_ADDR`（production）→ fail-fast exit 1；
  2. 缺安全 token/setting/MFA secrets → `InitSecurityConfig` 拒绝 exit 1；
  3. 完整必需 env → 迁移 + seed + `/healthz` 200（启动约 39s）；
  4. admin 首次登录 → `/api/v1/auth/login` HTTP 200 / code 200；`schema_migrations` 单行 version=61 dirty=0；`system_user` admin 存在（=1）。
- 未输出/落盘任何密码、Token、私钥或 DSN 明文。

## 结论

RC1-R10 文档缺口收口完成：集中运维/安全/安装失败恢复文档齐备且空环境 production 安装（含失败路径）真实通过。
