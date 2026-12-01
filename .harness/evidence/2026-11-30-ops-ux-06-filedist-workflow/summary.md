# UX-06 文件分发向导与批量指纹复核 — Summary

Candidate: `26b5f098` + uncommitted working tree
Foundation: `pantheon-base-v0.19.1` (`7f5cc804`)
Status: **completed (code level) — authorized create path transferred to UX-07; maintainer visual/functional gate and independent L2 review remain open**

## Behaviour verified

- 创建任务对话框把逐目标 SSH 指纹输入改为独立“目标指纹核对”区：只渲染当前页（每页 10 个）输入控件，不再为目标列表每个主机各挂一个 Form.Item；1 个目标时页面只有 1 个输入。
- 摘要行实时显示“共 N 个目标 · 已核对 X · 待填写 Y · 格式不符 Z · 状态已变化 W”，任一问题项都会禁用“创建分发任务”。
- 格式不符（`SHA256:short`）显示“格式不符”标签，点“定位首个待处理目标”后焦点落到 `filedist-fingerprint-1`，提交保持禁用。
- 主机 `state_version` 变化后重新解析，已填指纹标为“状态已变化”，出现警告 Alert 并阻止提交；恢复 `state_version` 后再次解析，指纹重新显示“已核对”，陈旧标记消失。
- 提交前 `createTaskPayload` 独立复核：缺指纹、格式不符、`stateVersion` 不一致分别抛 `fingerprintIncomplete` / `invalidFingerprint` / `fingerprintStale`，不依赖 UI 状态。
- 后端 `CreateAuthorizedTask` 在写任何任务/目标行之前校验指纹：缺失返回 `hostFingerprintRequired`，格式不符返回 `create.invalidFingerprint`；授权、冲突与目标选择校验仍优先。`TestAuthorizedDistributionRejectsUnsafeFingerprintsBeforeRows` 断言零任务、零目标行写入。
- 传输失败不再一律落到 `transferFailed`：`transferFailureKey` 把 host key 不匹配、指纹缺失、私钥解析、SSH 拨号、SFTP 会话、远端路径/文件、复制、校验、本地文件等映射为可本地化 key；取消/超时仍归 `executionInterrupted`。单测断言映射 key 不含原始诊断、主机或路径。
- 详情页失败消息对 `business.*` 翻译键做本地化，旧数据里的原始诊断直接展示而不吞掉；失败任务按钮显示“仅重试失败目标（N）”。
- 明、暗主题与 390×844 窄屏下“目标指纹核对”区布局正常，指纹行在窄屏自动换行，主机名不被截断。

## Verification results

| Check                                                          | Result                                                        |
| -------------------------------------------------------------- | ------------------------------------------------------------- |
| `go test ./modules/business/filedist/...`                      | PASS 2.232s                                                   |
| Focused vitest (`FiledistLifetime` + `fingerprint-review`)     | PASS 2 files / 30 tests, 5.95s                                |
| `npm run build`（含全部 prebuild 合同检查）                    | PASS 856ms                                                    |
| Targeted `eslint` on touched files                             | PASS, 0 findings（仓库级 4 条既有无关红灯未新增）             |
| Playwright probe (5173 + 8081, isolated DB)                    | PASS；7 张截图；除已记录 create 403 外零意外控制台错误        |
| Fixture cleanup                                                | PASS；`biz_filedist_task like 'ux06-%'` 0 行，上传文件行 0 行 |
| Method consumption                                             | PASS 1.5.0 / 7 policies                                       |
| Evidence / review / task-packet / frontmatter / overlay checks | PASS（见 commands.json）                                      |

## Rendered evidence

- `.harness/evidence/2026-11-30-ops-ux-06-filedist-workflow/browser/ux06-01-fingerprint-malformed-1440x900.png` — 格式不符 + 定位聚焦 + 禁用提交
- `.../ux06-02-fingerprint-stale-1440x900.png` — 状态变化标签 + 警告 Alert + 禁用提交
- `.../ux06-03-fingerprint-stale-narrow-390x844.png` — 390×844 下的指纹核对区与禁用按钮
- `.../ux06-04-fingerprint-dark-1440x900.png` — 暗色主题同一核对区
- `.../ux06-05-create-blocked-1440x900.png` — 创建提交被 403 permission.denied 拒绝的显式记录
- `.../ux06-05-scheduled-task-detail-1440x900.png` — “待执行”计划任务详情、计划时间、主机进度
- `.../ux06-06-retry-failed-targets-1440x900.png` — 50% 进度、1 成功/1 失败、“仅重试失败目标（1）”
- `.../browser/probe-result.json` — 步骤、截图、控制台与夹具清理记录

## Gaps

1. **P1 — 授权创建路径 fail-closed（移交 UX-07）。** 该隔离候选上 `POST /api/v1/business/filedist/tasks` 返回 403 `permission.denied`；`opsinit.go` 明确注明 current-job/source `FileDistributionAuthorizer` 未接线前保持 fail-closed。接线属 UX-07（受限角色授权合同：fail-closed 路由策略与 DataScope 在创建/启动/重试/后台恢复一致应用）。UX-06 的验收项不依赖创建成功；“向导提交并创建计划任务”未取得 PASS，详情页计划/失败态使用 SQL 夹具渲染验证，不是一次真实提交。
2. **P1 — 维护者最终视觉/功能验收** 仍是 human gate。
3. **P2 — 无独立 L2 评审**，仅实现者 findings-first 自查；按合同记录显式缺口。
4. **P3 — 事件页为空**：`GetTaskEvents` 按现有合同始终返回 `[]`，无法展示执行事件历史。
5. **P3 — >10 目标分页未走浏览器**：单测用 120 个目标验证 12 页与首个问题定位；隔离库仅 1 台在线主机，浏览器只验证了 1 输入。
6. **P3 — 未接真实 SFTP provider/隔离 SFTP 端到端**；指纹 fail-closed 行为由单测锁定，不声称 SSH PASS。
7. **P3 — 仓库级 lint 基线** 仍有 4 条既有无关问题；本次触碰文件定向 lint 为零。
