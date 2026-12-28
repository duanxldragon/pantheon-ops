# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、.pr-body-sonar2.md、共享契约语义改动（需 Base-first）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S5 SEC-006 文件与录屏访问控制验收：实跑 CMDB 文件管理/WebShell/录屏/下载、FileDist 存储与分发访问/路径校验/租约、Deploy 下载双权限与脱敏的定向 Go 测试，形成验收矩阵与显式 gap。
- Out of Scope: 修改文件/录屏/下载共享框架、权限码或产品代码；Base/系统域改动；SEC-007～SEC-010 其余安全条目。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: CMDB filemanager/webshell/recording/remote 服务与测试、FileDist 存储/分发/租约与受限角色下载测试、Deploy 下载双权限与脱敏测试、.tmp/run-with-env.mjs 按变量名注入凭据。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 复用既有 business:cmdb:file:_、business:cmdb:host:webshell/recording、business:filedist:_、business:deploy:task:download 与相关读权限；不新增权限码。
- Negative / Boundary Cases: 文件/录屏主机路由失败关闭与不可见主机拒绝；WebShell Attach Origin 校验与一次性桥接；下载文件名 Content-Disposition 清洗；存储路径穿越与越界上传拒绝；分发撤销与租约过期；下载需双权限且脱敏；损坏/旧重复秘密下载失败关闭。

## 5. UI 六态与交互锚点

- UI States & Prototype: 后端文件与录屏访问控制验收，不改前端组件/视觉；不新增截图证据，前端交互路径沿用既有 smoke 与后续 UX/RC1。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增/修改 i18n key；错误语义沿用既有 canonical key。
- Verification Command: node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m -run 'Test(FileManager|ContentDisposition|Webshell|CreateSession|Attach|Recording|RemoteAudit|RemoteRequestLimits|Download|ChunkUpload|UploadFile|SelectAuthorizedStorage|FileDist|NormalizeLocalStoragePath|CreateStorageRejectsTraversal|ResolveWithinRoot|SanitizeUploadFileName|UploadPathStaysInsideRoot|FileOwnerVisibility|QueuedDistributionRevocation|RestrictedRoleCanDownload|StorageSecrets|S3StorageService|AtomicSFTPUpload|UploadContextRemoteDir|DistributionClaimStaleTerminal)' ./modules/business/cmdb ./modules/business/cmdb/filemanager ./modules/business/cmdb/webshell ./modules/business/cmdb/recording ./modules/business/cmdb/remote ./modules/business/filedist ./modules/business/deploy
- Open Questions: none
