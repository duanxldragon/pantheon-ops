# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、.pr-body-sonar2.md、共享契约语义改动（需 Base-first）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S5 SEC-004 远程执行安全验收：覆盖 CMDB 命令/批量/脚本/WebShell/文件管理/录屏/远程事件与 Deploy SSH 执行、固定模板渲染、来源 URL 校验、秘密参数与取消语义，形成验收矩阵与显式 gap。
- Out of Scope: 修改远程执行框架/共享契约；Base 改动；SEC-005 秘密治理全量扫描/凭据轮换；SEC-006 文件与录屏全矩阵；SEC-007 输入/SSRF 全量；SEC-008 审计完整性；SEC-009 负向全矩阵；SEC-010 风险接受。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 既有 CMDB command/batch/script/remote/filemanager/webshell/recording 服务、Deploy 固定模板引擎与 SSH transport/credential reference 校验、`scripts/check-security-patterns.mjs`、`.tmp/run-with-env.mjs` 按变量名注入凭据。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 复用既有 `business:cmdb:host:command-exec/file-read/file-write/webshell/recording/inspect`、`business:deploy:task:*` 等权限键；不新增角色/权限码。
- Negative / Boundary Cases: 执行前参数/目标校验；注入式模板/来源 URL/换行/路径穿越/破坏性卸载根拒绝；内联秘密拒绝、秘密参数加密且预览不回显；取消上下文不建立 SSH/执行器；证书主机密钥变化拒绝；WebShell attach origin 校验与一次性桥接；文件下载 Content-Disposition 清洗；权限/范围失败关闭。

## 5. UI 六态与交互锚点

- UI States & Prototype: 后端远程执行安全验收，不改前端组件/视觉；不新增截图证据，前端交互路径沿用既有 smoke 与后续 UX/RC1。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增/修改 i18n key；错误语义沿用既有 canonical key。
- Verification Command: `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m -run 'Test(...)' ./modules/business/cmdb ./modules/business/cmdb/command ...` 与 deploy 定向远程安全测试；`npm run check:security-patterns`（记录当前 29 项失败与 triage）。
- Open Questions: none
