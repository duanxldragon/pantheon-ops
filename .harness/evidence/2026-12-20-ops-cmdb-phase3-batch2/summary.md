# 2026-12-20-ops-cmdb-phase3-batch2 收口总结

## 范围与边界

按维护者选择交付 CMDB Phase 3 第二批整体（CMDB-14 单机命令执行、CMDB-15 固定只读 Linux 主机巡检、CMDB-16 统一运维历史与主机工作台整合）。全部改动位于 `pantheon-ops` 业务域：`backend/modules/business/shared/remoteaccess`、`backend/modules/business/cmdb` 与前端业务 overlay；未修改 `pantheon-base`、`backend/modules/system`，CMDB 不依赖 Deploy/FileDist 业务实现。范围外（批量/脚本市场/DSL/定时中心/Agent/回放/Windows WinRM、浏览器大文件下载优化、专用隔离靶机破坏性/故障注入验收）显式延期。

## 实现摘要

- **共享命令能力**：`shared/remoteaccess/command.go` 新增最小 `CommandProvider`（默认 `SSHCommandProvider`），复用严格 SHA256 Host Key、凭据 fail-closed、`dialSSHConn`、超时/取消、连接关闭与 EventSink；新增命令长度（8 KiB）、超时（默认 30s，最大 5m）、输出上限（默认 1 MiB，stdout/stderr 合计封顶并记录总输出字节与截断标记）、并发（全局 8 / 用户 2 / 主机 2）限制；事件仅元数据。
- **CMDB-14 单机命令**：`cmdb/command` 新增 `POST /hosts/:id/commands`、请求校验、预写 `running` 元数据行（失败则不执行）与最终元数据更新；响应只向授权的当前请求返回 `stdout/stderr/exitCode/truncated/outputBytes/durationMs`，非零退出以 `result=failed` + 退出码返回；表 `biz_cmdb_host_command_execution` 不保存命令文本/输出/凭据/地址。
- **CMDB-15 主机巡检**：`cmdb/inspection` 新增固定只读 Linux 基线 `linux-baseline-v1`（system/load/memory/disk/systemd 五项），单次固定常量脚本执行，阈值与解析在服务内；异常/缺失/NaN/Inf/负值输入返回 `unknown`；非 Linux 主机拒绝且不建立 SSH 连接；`POST /hosts/:id/inspections` 与 `GET /hosts/:id/inspections/:runId` 按主机/租户边界读取，表 `biz_cmdb_host_inspection_run` 保存结果、计数、耗时与检查项快照（不含原始输出/凭据/地址）。
- **CMDB-16 历史与工作台**：`cmdb/history` 新增 `GET /hosts/:id/operations/history?limit=&category=`，授权后聚合 command/inspection/collection/remote 四类元数据（带租户+主机过滤，排除原始 provider 事件；历史不返回命令文本/输出/文件内容），limit 1..100、category 白名单。主机详情新增“运维工作台”卡片：按权限显示 WebShell/文件管理/单机命令/主机巡检入口与最近历史（loading/empty/error/forbidden/success），命令/巡检弹窗与历史巡检只读详情复用 Base Design System、AppModal/AppTable/Status/Alert 与五语言 i18n；WebShell/文件管理入口从页头迁入工作台，避免重复入口。
- **权限/审计/配置/迁移**：新增 `business:cmdb:host:command-exec`、`business:cmdb:host:inspect`、`business:cmdb:host:history`，同步菜单 seed、权限路由精确绑定、前端 permissions、五语言 locale/fallback、后端 zh-CN/en-US seed。四条新路由注册 Base `requestlimits`（命令/巡检 POST 64 KiB、超时覆盖命令最大时长 + 5s；历史 GET 60s）与 metadata-only Audit；授权处理器写入租户/操作者 `SafeMetadata` 归因。迁移 `000056_cmdb_host_operations`（源 + 生成副本）创建两张元数据表；`business-overlay.json` 与 overlay 报告同步。
- **文档/证据**：新增 `docs/reviews/cmdb/CMDB-PHASE3-SECOND-BATCH-DESIGN.md`，更新中英文 CMDB 设计与错误语义附录、任务包/manifest/intake/plan/queue。

## 验证证据

- **后端**：`CGO_ENABLED=1 go test -race -count=1 -p 1 -timeout 600s ./modules/business/shared/remoteaccess ./modules/business/cmdb/...` 全部 PASS（真实 MySQL 测试环境；含命令并发/凭据/Host Key/超时/取消/截断/真实测试 SSH 往返、巡检解析/阈值/异常输入/快照/跨主机租户、历史聚合/排序/过滤/租户隔离、真实 HostService 跨租户/DataScope 拒绝、权限路由 29 键、requestlimits 与 metadata-only Audit 不读取命令 body）。`go build ./...` 与 `golangci-lint` 0 issues。
- **前端**：`npm run type-check`、`npm run lint`、`npm run test:unit`（83 files / 558 tests）、`npm run build` + prebuild 契约门禁通过；新增 `hostWorkbench.test.ts` 与 5 locale/fallback 新 key 完整（`audit:i18n-locales` 无缺失/空值）。
- **隔离栈真实后端**：`node scripts/verify-slice.mjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-batch2.json` **17/17 steps PASS**；真实后端 Playwright CMDB smoke **16/16 passed**，新增工作台用例覆盖命令/巡检凭据失败闭环、历史展示/巡检详情、390 移动视口；截图归档 `ui/`。
- **真实 Linux 非破坏性验收（OpenSSH，共享靶机）**：`node .tmp/live-acceptance-batch2.mjs` **21/21 checks PASS**，`LIVE_ACCEPTANCE_BATCH2_OK`：
  - 未认证 command/inspection/history 拒绝；凭据停用后命令/巡检返回 `business.cmdb.remote.credentialInactive`；
  - 命令真实 UTF-8 输出成功、`exit 7` 记录非零退出、1.1 MB 输出截断（stdout 保留 1 MiB、总输出字节 1.1 MB）；
  - 固定五项巡检完成（共享主机 3 pass / 2 warn / 0 fail / 0 unknown，overall=warn）、巡检详情可读、未知 runId 404；
  - 运维历史聚合命令/巡检记录且不包含命令标记/命令文本；临时凭据/主机/scope 清理并恢复原主机凭据引用。
  - 证据 `live-acceptance-summary.json` 已脱敏归入 `ui/` 同级目录，不含目标地址、密码、Token 或私钥。
- **独立评审**：只读评审子代理首轮结论 `approved with documented P2 follow-up`，无 P0/P1 代码缺陷；实现者修复/记录 P2 项并归档最终验证后，同子代理只读复审确认最终结论 **`approved`**（无剩余 P0/P1/P2 代码或证据缺陷，仅显式记录后续测试/延期项）。

## 修复与复查记录

- 独立评审 P2 F-02：修复巡检内存缺失可用字段误判为 100% 失败、负载 NaN/Inf/负值/缺失核数未归类 unknown；新增异常输入解析测试。
- 独立评审 P2 F-05：命令超时输入增加 aria-label、整数精度/步长与 1..300 归一化。
- 独立评审 P2 F-04：新增真实 `HostService` 跨租户/DataScope 隔离测试覆盖 command/inspection/history；权限路由/Casbin 覆盖 29 键；浏览器受限角色专项 E2E 记录为 follow-up。
- 独立评审 P2 F-03：最终所有源码/文档/证据编辑后刷新 `.business-overlay-report.json` 并核对哈希。
- 独立评审 P1 F-01：最终 `verify:slice` 17/17 全绿与证据/UI 截图、manifest/STATUS/TASK_INDEX 收口完成。
- PR CI 首轮 SonarCloud 质量为唯一红项：新代码重复率 3.47%（要求 ≤3%，159 行新重复），来自三个新 handler 与既有 handler 的 host 解析/身份提取/错误映射模板。将 host 解析、身份提取、授权审计归因与错误 key 提取抽取为 `cmdb/remote/handler_helpers.go`，三个新 handler 改调公共 helper（校验顺序、错误 key/响应码、metadata-only Audit 归因与成功路径不变）；定向 CGO `-race`（command/inspection/history/remote）与 `go build ./...`、修改/新增包 `golangci-lint` 0 issues 通过，并请独立只读评审子代理复核该重构（结论 `approved`）；重构后最终 `verify:slice --infra local --scope cmdb` **17/17 steps PASS**（smoke 16 passed），报告已归档。

## 已知缺口与残留风险

- 真实 Linux 验收仅共享靶机非破坏性范围；专用隔离 Linux 靶机的破坏性/故障注入验收（Host Key 轮换/清除、SSH 停服、网络中断、长时间等待/大输出边界并发）未执行，显式延期。
- 浏览器大文件下载 XHR blob 内存优化仍未实施（沿用 Phase 3.1 延期项）。
- 浏览器受限角色（仅 detail / 单动作权限）对新命令/巡检/历史 UI 的端到端 E2E 未单独运行；由后端路由策略/Casbin 与真实 HostService 跨租户隔离测试 + 组件权限判断覆盖，记录为后续测试增强。
- 批量命令/批量巡检/脚本市场/命令策略 DSL/自定义巡检 DSL/定时任务中心/Agent/堡垒机回放/Windows WinRM 均不在本批范围。
- 共享靶机真实巡检为 3 pass/2 warn（systemd 与内存/磁盘项告警），证明 warn 聚合路径在真实主机有效。
