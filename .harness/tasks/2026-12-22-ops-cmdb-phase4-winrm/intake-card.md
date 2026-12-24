# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/system/**; foundation-release.lock.json; 已发布迁移文件; 历史归档 evidence; 未跟踪用户任务书 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: CMDB Phase 4 第六批——Windows WinRM 配置采集：在 `HostService.Collect` 按 `host.OS=windows` 分支，使用受控 `masterzen/winrm` 客户端（默认 5985 HTTP；显式 5986 HTTPS 且始终校验证书；其他显式端口 HTTP）执行固定只读 PowerShell 清点命令（Win32_OperatingSystem/Win32_Processor/Win32_ComputerSystem/Win32_LogicalDisk），解析 OS 版本/CPU 核数/内存/磁盘并复用 `applyCollectedInfo` 与 `recordCollectionRun` 更新主机配置、连通性、状态版本与采集运行；凭据即采即弃（请求内或托管凭据，拒绝私钥认证）；错误 key `business.cmdb.collect.winrmTimeout`/`winrmAuthUnsupported` 同步五语言 locale/fallback 与错误附录；依赖登记 overlay/go.mod/go.sum；文档/证据/测试；可选开发机 Windows WinRM 做只读实测。
- Out of Scope: Windows 命令执行/巡检/WebShell/文件管理；证书认证/Kerberos/自定义 CA 界面；不修改 pantheon-base；不操作共享靶机；不提交未跟踪用户任务书。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `HostService.Collect`/`collectTimeout`/`collectCommandTimeout`、`effectiveCollectCredentialID` 与 `credentialResolver.ResolveHostCredential`、`parseSystemInfoOutput`、`applyCollectedInfo`、`recordCollectionRun`/`collectionErrorKey`、`hostStatusFromState`、`tenantcontext`；Base `common`；`github.com/masterzen/winrm`。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 复用既有主机配置采集权限与 `host.trust-key` 语义；WinRM 端点无需新增路由或权限。
- Negative / Boundary Cases: 未认证/缺权限仍由既有 `hosts/:id/collect` 路由与处理器拒绝；跨租户/DataScope 外主机在采集前由 `hostQuery` 拒绝；`private_key` 认证返回 `business.cmdb.collect.winrmAuthUnsupported`；空用户/空口令返回 `common.param_invalid`；取消的上下文在发送命令前失败；缺 OS 版本或非正资源值拒绝；HTTPS 不跳过证书校验；口令/凭据不落库、不写日志、不进入失败错误信息；只执行固定只读清点命令，不接收请求拼接脚本。

## 5. UI 六态与交互锚点

- UI States & Prototype: 复用既有主机详情“配置采集”弹窗与主机表单（OS 选择 linux/windows）——失败时展示已本地化的 `winrmTimeout`/`winrmAuthUnsupported` 等错误 key；无新增页面，五语言模块 locale 与 fallback 同步；1440/390 无回归。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: `business.cmdb.collect.winrmTimeout` 与 `business.cmdb.collect.winrmAuthUnsupported` 进入五语言模块 locale、`src/i18n/resources/business/*.ts` fallback 与 `BUSINESS_ERROR_SEMANTICS_APPENDIX.md/.en.md` §5.6；设计文档 #24 更新 Windows 主机采集说明。
- Verification Command: `npm run check:intake -- --card .harness/tasks/2026-12-22-ops-cmdb-phase4-winrm/intake-card.md --profile pantheon`；`cd backend && go build ./... && go test -count=1 ./modules/business/cmdb/host/...`；`cd frontend && npm run type-check`；`node scripts/verify-slice.mjs --infra local --scope cmdb`；harness 门禁与独立只读评审。
- Open Questions: none
