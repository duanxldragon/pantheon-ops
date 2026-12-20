# 2026-12-20-ops-cmdb-phase3-batch2 执行计划

## 目标

交付 CMDB Phase 3 第二批（CMDB-14 单机命令执行、CMDB-15 主机巡检、CMDB-16 运维历史与主机工作台整合），复用既有远程访问安全底座，不修改 `pantheon-base`。

## 阶段 0 现状审查结论

- `shared/remoteaccess` 已有严格 SHA256 Host Key 校验、凭据 fail-closed、`dialSSHConn` 连接截止时间、事件 sink、并发/大小上限与 Shell/SFTP Provider；缺少非交互命令 Provider。
- CMDB Host 详情已有 WebShell/文件管理弹窗与 `ResolveRemoteTarget` 租户/DataScope 授权；`remote.Recorder` 记录 metadata-only 事件；迁移编号最大为 `000055`。
- 现有权限路由/seed、metadata-only Audit、requestlimits 与五语言 locale/fallback 模式可直接复用。
- 第一批明确排除 CMDB-14/15/16；本批只做单机、固定基线巡检与主机级历史，不做批量/脚本市场/定时中心/Agent/回放。

## 垂直切片

1. **CMDB-14 单机命令执行**：Remoteaccess `CommandProvider`（非交互 exec、严格凭据/Host Key、超时/取消/并发/输出上限、metadata-only 事件）+ CMDB `command` 服务/模型/API；持久化仅记录结果元数据，不保存命令文本或输出。权限 `business:cmdb:host:command-exec`。
2. **CMDB-15 主机巡检**：CMDB `inspection` 固定只读 Linux 基线 `linux-baseline-v1`（系统、负载、内存、磁盘、systemd 五项检查），单次 SSH exec 执行常量只读脚本并解析；保存巡检 Run 快照与逐项结果；权限 `business:cmdb:host:inspect` 发起、`business:cmdb:host:history` 读取详情。
3. **CMDB-16 主机工作台与运维历史**：CMDB `history` 聚合 command/inspection/collection/remote 四类元数据并受主机授权/权限保护；主机详情增加“运维工作台”卡片（远程运维动作入口 + 最近运维历史 + 巡检详情弹窗）；五语言 i18n、权限 seed/声明、迁移 `000056`。
4. **集成验收**：CGO `-race` 定向测试、前端 type-check/lint/unit/build、隔离栈 `verify:slice --scope cmdb` 与渲染截图、真实 Linux 非破坏性命令/巡检验收、独立只读评审与 harness/overlay/drift/boundary 门禁。

## 安全与边界

- 不把 SSH/SFTP/命令执行/巡检/CMDB 业务放入 Base；CMDB 不依赖 Deploy/FileDist 业务实现。
- 命令文本与输出不落库、不进日志/审计、不返回历史接口；历史仅返回稳定元数据（操作、结果、退出码、字节数、截断、耗时、时间）。
- 所有新路由注册 Base metadata-only Audit 与 requestlimits；凭据/Host Key/超时/并发失败 fail-closed。
- 真实 Linux 验收仅使用现有共享靶机的非破坏性只读命令/巡检；破坏性/故障注入继续显式延期。

## 验证命令

- `npm run verify:slice -- --infra local --scope cmdb`
- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 ./modules/business/shared/remoteaccess ./modules/business/cmdb/...`
- `cd frontend && npm run type-check && npm run lint && npm run test:unit && npm run build`
- 真实 Linux 非破坏性验收脚本（命令执行 + 巡检，不含凭据/目标地址输出）
- Harness/overlay/drift/boundary/encoding/task packet/evidence/review 门禁
