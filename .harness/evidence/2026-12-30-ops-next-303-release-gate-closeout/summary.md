# NEXT-303 Summary

NEXT-303 已完成所有本地与 CI 可执行的上线前收口验证并关闭任务队列；三项纯外部/人工项经维护者 2026-12-30 指令确认以受控边界移交，不伪造已执行事实：

1. **真实生产硬件 G2/G3 压测/恢复**：本地隔离 RC1-R08（binlog PITR、密钥恢复、合成容量、重启持久化）已完成；真实生产硬件基线待硬件就位后执行。
2. **RC1-012 正式人工手写签名**：当前有维护者两次明确对话授权批准记录（approved for RC1 pilot with documented controlled limitations），非手写签名。
3. **CI `RELEASE_GATE_TOKEN` Secret**：受平台凭据安全策略限制，代理不能把个人会话 token 写入仓库 Secret。维护者本人执行 `gh secret set RELEASE_GATE_TOKEN` 填入专用 PAT 即可完成（仅影响 PR auto-merge，不影响 `Quality Gates`/`Security Gates` 或手动合并）。

另：NEXT-302 triage 中原“登记 Base-first”但未建单的项已正式建 `pantheon-base#615`（共享 10 路由审计标题）、`pantheon-base#616`（审计 checker 小写 handler/helper 追踪）、`pantheon-base#617`（4 条系统域权限 warning），并回填至 triage 证据文档。
