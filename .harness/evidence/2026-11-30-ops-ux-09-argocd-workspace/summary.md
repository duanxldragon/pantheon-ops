# UX-09 ArgoCD 登记与 Application 工作台 — summary

- 候选：`26b5f098` + 未提交工作树（与本轮 UX-01/02/04/05/06/13 批次一致）。
- 日期：2026-11-30。分级 L2 / P1。任务包：`docs/harness/tasks/2026-11-30-ops-ux-09-argocd-workspace.task.md`。

## 交付内容

### 工作台（前端，`ArgoCDList.tsx` + `api.ts`，本日早前会话落码，本会话收口验证）

- 服务端 / 仓库 / 应用三个 Tab 共用工作台页：统计卡、`AppTable` 列表、新建/编辑 `AppModal` 表单、删除 Popconfirm、加载/空态/错误五态。
- 服务端：新建（名称、endpoint、访问令牌、CA 证书束）、连接测试、编辑（令牌与 CA 留空保留、CA 三态清除开关）、删除。
- 仓库：新建/编辑/删除，列表行标「本地登记」标签——仓库登记是本地注册表操作，不宣称远端已生效。
- 应用：列表展示来源/目标/状态/健康/最近错误/最近同步；同步、刷新、回滚（预填 revision）、同步历史弹窗（Succeeded/Failed 行 + message）、编辑（明确「保存只更新本地登记」提示）。
- 凭据语义：编辑时空令牌/空密码 = 保留存量（后端 `AuthToken != ""`/`Password != ""` 才覆盖），表单编辑态不回显明文。

### 后端同步失败持久化修复（`argocd_service.go`，本会话）

- 缺陷：`SyncApplication` 在事务前调用 `newClient()`；SSRF 预检（如 DNS 解析失败）返回错误时直接退出，既不创建同步历史也不更新应用行——UI 停留在旧的 `Synced/Healthy`，违反「远端成功以相应动作证据为准」。
- 修复：client 构造失败归为「请求未发出」的确定性拒绝，与 `errSyncRequestRejected` 同路径落库——同步历史置 `Failed`（带 `finished_at`、message=`cicd.argocd.app_sync_failed`），应用行置 `Error` + `last_error`，`sync_status`/`health_status` 归 `Unknown`；原始 endpoint 错误仍原样返回给 handler（保留 `cicd.argocd_invalid_endpoint` 信号）。
- 回归测试 `TestSyncPreflightFailurePersistence`：newClient 失败 → response nil、error 保持、history Failed、行 `Error`/last_error/Unknown 组合断言（真实 MySQL）。
- 现有语义保持：传输失败/5xx 仍留 `Progressing`+Running history（远端结果未知，不得宣称失败）；4xx 拒绝仍为 `Error`。

### UI 合同修复

- `Input.Password` × 2 → 共享 `components/patterns/forms/PasswordInput`（password toggle contract 2 findings → 0），与 UX-04 部署秘密参数批次同一模式。

## 验证（详见 commands.json）

- 隔离 MySQL 33321：`go test -count=1 ./modules/business/cicd/argocd/` **ok 12.199s**；`go build`/`vet`/`gofmt` 干净；`golangci-lint --new-from-rev=HEAD` 0 issues。
- 前端：`tsc -b`、eslint 0、`npm run build`（合同检查 0 findings）。
- 仓库门禁：encoding 0/4962、boundaries、business-overlay（53 paths）、ui-quality-gate strict 0、gorm-sql-literal 全 PASS。
- 浏览器探针（隔离后端 8081 + Vite 5173 + 真实 admin 登录，无真实 provider，`UX09 PROBE PASS`）：
  - UI 全旅程：服务端新建→连接测试诚实失败→编辑保留语义（令牌/CA 空值 + 保留提示）；仓库新建→「本地登记」标签；SQL 夹具应用→同步历史弹窗→编辑持久化→回滚预填。
  - **同步失败呈现（本轮修复的核心证据）**：对不可达 provider 点同步 → toast 操作失败，行状态 `Error`、健康 `Unknown`、「最近错误」列渲染本地化「同步请求失败；结果待远端观测确认」（DB 实测 `Error / Unknown / cicd.argocd.app_sync_failed`）。
  - **远端优先删除语义**：无 provider 时 UI 删除应用被诚实拒绝（toast + 行保留）；仓库/服务端（本地登记操作）删除成功。
  - 12 张截图：1440×900 明色 9 张、390×844 窄屏、暗色主题；0 意外控制台错误；夹具清理后 DB 残留 0。

## 显式 gap

- 无独立 L2 评审（findings-first 自评审见 review.md；与本轮已收口批次同一评审缺口）。
- 维护者视觉/功能终验开放（human gate）。
- 最小授权角色矩阵未实测：探针以 admin 全权限执行；权限合同 `business:cicd:argocd:list/view/create/delete` 已在 `permission_routes.go` 注册，受限角色行为转运行/发布验收包。
- 真实 ArgoCD provider 动作（远端 sync/delete 实际成功路径）按范围定义由 T12/provider 验收包承接；本包只证明「不宣称未发生的成功」。
- 键盘逐步骤遍历未单独脚本化（探针含 Escape 关闭历史弹窗一条）。
