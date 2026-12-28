# 2026-12-28-ops-final-closeout 总结

## 范围

路线图最终收尾：CMDB 真机链路复验、FLOW-013 负向补证、WinRM 搁置、Sonar 清零确认、S0/S1/ARCH/RC1/BASE-M 收口文档与最终报告；未改产品代码（除已合并 PR #318/#319）。

## 实跑结果

- **CMDB-006 SFTP 真机复验**（当前 main 重建 `live-server.exe`，115 真实 SSH）：11/11 PASS — mkdir/list、上传 4152 字节、下载字节一致、attachment/nosniff 头、rename、路径穿越拒绝 `business.cmdb.file.invalidPath`、目录清理、临时凭据恢复/删除（`cmdb-sftp-summary.json`）。
- **CMDB-007 WebShell + CMDB-014 录屏真机复验**：16/16 PASS — 策略默认关闭、关闭时会话不落录屏、启用后真实 WebShell 录制完成、列表/详情仅元数据、保留期过期时间、授权加密回放 asciicast-v2、策略恢复、临时凭据清理（`cmdb-recording-webshell-summary.json`）。
- **FLOW-013/F6 负向补证**：非法 kubeconfig `k8s.kubeconfig_invalid`；不可达集群 `k8s.cluster.create_failed`；过期/无效 token kubeconfig 拒绝；ArgoCD 不可达连接测试 `cicd.argocd.server_test_failed`；无效 token 认证写调用拒绝 `cicd.argocd.app_create_failed`（`flow-f6-negative.json`）。发现：ArgoCD `/api/version` 为公共端点，连接测试不验证 token 有效性（认证调用仍 fail-closed），登记为 P2 follow-up。
- **WinRM**：本机 WinRM 服务 Stopped/Manual、5985/5986 未监听；按维护者授权搁置（`winrm-local-probe.txt`）。
- **S0-F-01**：SonarCloud `go:S3776 resolved=false total=0`（`sonar-s3776-check.json`）。

## 路线图收口状态

- S0/S1：S0-F-01（S3776 复扫 0）、S0-F-02（task packet 187 files 0 error；harness 通配 layer 修复 #17）、S0-F-03（evidence strict 263 files 0 error；review strict 251 files 0 error）、S0-F-04（taskDoc/STATUS/evidence linkage 修复）、S0-F-10（Base main 分支保护已恢复 Quality/Security Gates）、ARCH-F-01/02（PR #318 能力化解耦）全部关闭。
- S2：CMDB-006/007/014 真机链路复验通过；CMDB-015 WinRM 按维护者决定搁置并列入 RC1 排除；CMDB-018 冻结评审按维护者决定接受。
- S3：FLOW-005～022 15 PASS / 3 PARTIAL；F2/F3 已由 PR #319 修复，F4/F5 由 PR #319 补深链与状态呈现入口，F6 负向补证，F7 结构化资源关联/分组/close 作为受控限制登记。
- S4–S8：全部完成；RC1-R10 文档与空环境安装演练由 PR #317 关闭；RC1 其余风险/签署按维护者委托收口记录在 `rc1-012-admission-decision.md` 与最终报告。
- BASE-M-001～006：001/005 由 v0.26.8 消费与 i18n bridge 任务覆盖，002/003/004 本轮 Base CI 与回归保持绿（无新增通用缺陷），006 Base 分支保护已恢复。

## 分支与合并

- pantheon-ops：PR #316（S0–S8 归档/S3 验收/安全 baseline/state 修复）、#317（RC1-R10 文档）、#318（ARCH-F-01/02）、#319（F2/F3/F4/F5）、#315（dependabot，已关闭/清理分支）处理完毕；`main` 为唯一分支。
- pantheon-base：#608（安装漂移修复）、#609（文档/证据链接修复）已合并；`main` 为唯一分支。
- pantheon-harness：#17（通配 layer key + 视觉协议路径）已合并；`main` 为唯一分支。
- 本地 worktree `pantheon-ops-arch` 已移除，三仓工作树干净且仅剩 `main`。
