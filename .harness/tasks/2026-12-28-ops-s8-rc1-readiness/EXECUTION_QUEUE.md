# Execution Queue：2026-12-28-ops-s8-rc1-readiness

图例：`[x]` 已完成；`[ ]` 未开始；`[~]` 进行中。状态词仅用 harness 允许值。

- [x] RC1-001 功能范围冻结草案：纳入模块/支持场景/排除场景/外部依赖已列；待维护者确认（`rc1-001-scope-freeze.md`）。
- [x] RC1-002 环境矩阵：OS/MySQL/Redis/浏览器/K8s/外部监控日志链路/依赖版本与未验证限制已列（`rc1-002-environment-matrix.md`）。
- [x] RC1-003 安装与初始化文档：继承文档/配置 30/30 PASS；docs audit anchors 命中；空环境端到端安装未实跑、Base-first 漂移 7 项保留 gap（`rc1-003-install-init-docs.md`、`rc1-003-install-config-check.log`）。
- [x] RC1-004 运维手册：RUNBOOK/USER_MANUAL/DATABASE_TUNING 等 anchors 命中；集中模块/任务/远程/部署/监控/集群排障手册缺口登记（`rc1-004-runbook-audit.md`）。
- [x] RC1-005 权限与安全说明：188 权限键矩阵、live 角色矩阵、S5 风险登记索引已核对；`check:security-patterns` 29 fresh findings open、正式风险签署未完成（`rc1-005-security-permission-audit.md`）。
- [x] RC1-006 升级与恢复手册：版本/备份恢复/租户迁移/000031 专项 runbook 与 S6 本地演练索引已核对；实际新 release 升级、生产规模备份/binlog/密钥恢复 gap 保留（`rc1-006-upgrade-recovery-audit.md`）。
- [x] RC1-007 自动化测试总报告：Unit/Component/Contract/Integration/E2E/Security/Resilience/Browser 分类汇总与最新证据边界已列（`rc1-007-test-summary.md`）。
- [x] RC1-008 真实环境验收报告：2026-12-03 live acceptance（旧 Base v0.19.1）与当前本地验证边界汇总；当前候选真实环境全量复验未完成（`rc1-008-real-env-summary.md`）。
- [x] RC1-009 已知问题和风险接受：RC1-R01～R12 含级别/影响/规避/负责人/计划版本；均未签署接受（`rc1-009-known-risks.md`）。
- [x] RC1-010 独立代码与架构评审材料：材料包/重点复核清单/触发记录已产出；独立评审 **NOT EXECUTED**（`rc1-010-independent-review-package.md`）。
- [x] RC1-011 发布候选构建：候选事实 JSON/日志产出（Base lock、HEAD、迁移清单、frontend dist/后端二进制校验值）；工作树未提交/非发布 tag（`rc1-011-candidate-build.json`）。
- [x] RC1-012 准入签署：结论 **BLOCKED / NOT APPROVED**，P1/安全/独立评审/维护者签署等条件未满足；维护者签署位待填（`rc1-012-admission-decision.md`）。
- [x] harness 校验：intake/task-packet/evidence/review/render-task-index/frontmatter 通过；未修改产品代码或 Base。

## 风险与 gap

- RC1 准入被 S3 搁置项、S0/S1 P1 治理项、S5 R-01 安全门禁红、独立评审未执行、维护者签署未完成阻断；不得对外宣称 RC1 已通过。
- 历史真实环境证据基于旧 Base v0.19.1，当前候选未重跑真实 K8s/OBS/ArgoCD/SSH 环境。
- 当前候选构建基于未提交工作树/非 tag；最终 RC1 需从冻结干净提交重建。
