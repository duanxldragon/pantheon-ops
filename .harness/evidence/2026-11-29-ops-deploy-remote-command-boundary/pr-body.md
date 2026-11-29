## 变更摘要

- 改动层级：business/*
- 改动模块：business/deploy（命令边界、对账、可见性、执行器）、business/{bizscope,cmdb,k8s,service,filedist,observability}（租户上下文）、前端 service/deploy 页面、overlay 与门禁脚本
- 目标问题：本 PR 收完整条交付线——T20 服务实例部署入口、T21 CMDB 关联、T22 安装资产/固定模板/执行器一致性，以及 T19 转出的 `T19-REMOTE-CHILD`：远端命令越过派发边界后，取消/超时/进程重启会让同一主机看起来"干净"，新任务可立即复用。附带补齐受限角色主机级可见性、agent 执行器拒绝与能力边界租户上下文
- 预期影响：远端未知态的主机在人工确认前拒绝新任务/删除；`mark-result` 增加 `remoteAttemptId` 绑定与确认审计；deploy 对账改 30s 周期；服务实例可深链查看详情与最近部署；接口新增可选字段（向后兼容），无权限键新增

相关任务包：`2026-11-25-ops-service-instance-deploy-entry`（T20）、`2026-11-27-ops-deploy-orchestration-contract` / `-workflow`（T13A/T13B）、`2026-11-25-ops-install-assets-executor-consistency`（T22）；本次新增的收口包见下。

## Harness 链路

- Task ID：2026-11-29-ops-deploy-remote-command-boundary
- Task Manifest：.harness/tasks/2026-11-29-ops-deploy-remote-command-boundary/manifest.json
- Evidence：.harness/evidence/2026-11-29-ops-deploy-remote-command-boundary/commands.json
- Verification evidence：.harness/evidence/2026-11-29-ops-deploy-remote-command-boundary/summary.md
- Review Artifact：.harness/evidence/2026-11-29-ops-deploy-remote-command-boundary/review.md
- OpenSpec change：none
- Trivial change：no
- Quality Profile：permission-policy
- Ratchet Decision：registry-only
- GitHub Signal：repo-quality-gate

## Harness adoption markers

> 保留本区块的英文 marker，供治理脚本做机械检查。

- task id: 2026-11-29-ops-deploy-remote-command-boundary
- task manifest: .harness/tasks/2026-11-29-ops-deploy-remote-command-boundary/manifest.json
- evidence: .harness/evidence/2026-11-29-ops-deploy-remote-command-boundary/commands.json
- boundaries: `node scripts/harness/check-boundaries.mjs --strict` 0 findings
- backend response contract: DTO 仅新增可选 `remoteAttemptId`，既有字段与错误分类不变
- backend DTO contract: `node scripts/harness/check-backend-dto-contract.mjs` 未新增字段通道，沿用既有 DTO 形状
- permission contract: 复用既有 `business:deploy:task:*` 与 `business:service:list`，未新增权限键
- audit coverage: 新增事件 `host.remote_stopped_confirmed`，其余路由审计策略不变
- visual evidence: 服务实例详情抽屉与部署确认入口在隔离运行态人工验收；未生成明暗双主题截图（记录为 gap）
- inheritance contract: `node scripts/harness/check-inheritance-contract.mjs --root .. --strict` 未新增 ops 侧底座副本
- base drift: 无；未改 `pantheon-base` 跟踪文件
- Base/ops inheritance: 仅 business/* 与前端业务页面；共享平台/系统域未动
- Base version checked: `foundation-release.lock.json` releaseVersion / baseCommit = pantheon-base-v0.19.1 / `891df683`
- generic drift: handled in `pantheon-base` first (yes / no / not-applicable) = not-applicable
- pseudo-drift: excluded as line-count or formatting noise without contract break (yes / no) = yes
- business-only: yes

## 边界说明

- [x] 本次改动仅涉及 `business/*`
- [ ] 本次改动涉及 Base 重建，已说明 Base-first 边界和 business overlay 兼容性

> 未跨层：`platform/system/*`、共享 UI 规范与 base 生成器均未修改。发现共享缺口时的处理路径仍是回 `pantheon-base` 走正式 release。

## 验证记录

- [x] `npm run check:business-overlay && npm run test:business-overlay`
- [x] `npm run check:gorm-sql-literal`
- [ ] `go test ./...`（本地整包 deploy 超过默认 10 分钟，部署侧以定向用例 + 托管 Backend Tests 为准）
- [x] `cd frontend && npm run lint && npm run type-check && npm run build`
- [ ] 业务 smoke 或明确 runtime gap（本 PR 未跑浏览器 smoke，运行态走隔离库人工验收）
- [ ] GitHub required checks 通过
- [ ] Copilot review 已请求，或已说明当前仓库/账号不可用

补充说明：

`TestRemoteCommandGuardBlocksReuseUntilConfirmed` 在真实 MySQL 上 3/3 PASS（timeout / cancel / worker-lost）；deploy 定向 8 个用例与 service/cmdb/bizscope 真实库套件全部 PASS；前端单测 12/12；`npm run build` 含 prebuild 全契约检查通过；`golangci-lint --new-from-rev=HEAD` 0 issues。

显式 gap：远端进程仍未被 kill（只做"未知即阻止 + 人工确认"）；未在真实远端主机重放"取消 → 未知态 → 确认解除"；无独立高风险复核；deploy 整包本地超时。

## 审核留痕

- Copilot review：unavailable
- CodeQL 结果：以 GitHub Security Gates 为准
- GitHub checks 结果：见本 PR 的 checks
- Auto-merge：not-enabled
- Duplication Gate 结果：见 Duplication Gate check
- 是否高风险改动：yes
- Residual risk / follow-up：远端回收能力、真实 SSH 运行态、独立评审、T12 Argo CD provider 授权边界，均记录在 evidence summary 的显式 gap 中

## 检查清单

- [x] 已明确本次改动归属 `business/*` 或 clean Base rebuild adapter
- [x] 通用平台/系统域问题已在 Base-first 边界处理
- [x] 前端新增展示文案已使用 i18n
- [x] 菜单、权限、接口、审计和 seed/smoke 在范围内同步
- [ ] UI 改动已有渲染证据或明确 runtime gap
- [x] 已确认不会泄露敏感配置、账号密码或 Token
