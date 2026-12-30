# 2026-12-29-ops-residual-closeout 总结

## 范围

路线图与 RC1 残余项收口（`business/*` + 版本化迁移）：

- FLOW-013/F6 未构造场景（OutOfSync、Pod 未就绪、资源漂移、Namespace 缺失）与 ArgoCD `TestConnection` 认证端点修复。
- FLOW-021/F7 告警结构化资源外键、显式分组、独立 close 接口与 AlertCenter 前端五语言。
- MOD-007 多副本：AlertEvaluator MySQL 单行 CAS leader 租约、FileDist standby/TransferEngine 可重启。
- 全角色浏览器 403 矩阵、RC1-R08 本地隔离演练（binlog PITR / 密钥恢复 / 合成容量与 HTTP 基线）。
- 迁移 `000062`（源位于 `backend/modules/business/observability/migrations/`，经 `business-overlay.json` 复制到共享迁移链）、RC1-011 候选事实刷新、S3/S4/S6/S7/S8/S9/ROADMAP/RC1 风险与准入记录/STATUS 更新。

## 实跑结果

- **FLOW-013/F6**（`.tmp/flow-f6-full-rerun2`，隔离临时库后端 + 真实集群）：16 checks + cleanup PASS — OutOfSync→Synced、Pod not-ready、patch live 后 refresh 漂移（diff 2 项）、缺失 namespace sync Failed 可定位；无效 token 连接测试返回 `cicd.argocd.server_test_failed`、认证创建调用返回 `cicd.argocd.app_create_failed`；有效 token 连接/绑定通过；临时 Gitea 仓库已清理（`flow-f6-full-result.json`）。
- **F7 告警**（`.tmp/f7-alert-live-rerun`）：全 PASS — 结构化 resourceType/resourceId/resourceName、显式 groupKey、Pod 默认 `rule:2:pod:f7-pod-0`、ack→close、closed 终态 409 `observability.alert_event_closed`、close 幂等（`f7-alert-live-result.json`）。
- **MOD-007 多副本**（`.tmp/mod007-multi-replica-rerun`）：全 PASS — 双副本健康、模块目录 8 项一致、后台任务均注册（各 10 项）、共享期望配置对 replica B 可见、告警评估单 leader 单 firing 事件（`mod007-multi-replica-result.json`）。
- **全角色浏览器 403 矩阵**（`.tmp/role-matrix-rerun4`）：5 角色 × 54 页面 = 270 页面单元格 0 mismatch / 0 page error（admin 54/0、r09-viewer 50/4、r09-operator 35/19、r09-system-viewer 16/38、r09-guest 1/53）；32 个代表 API 403 单元格 0 failed（`role-matrix-browser-result.json`、`role-matrix-browser.log`）。
- **RC1-R08 本地隔离演练**（`.tmp/rc1-r08-rerun`）：PASS — MySQL 8.0.36 binlog ROW，`binlog.000021` 区间回放 PITR；密钥恢复 live restart（错误密钥 fail-closed `argocd.ciphertext_tampered`、恢复原密钥连接成功）；合成容量 3000 hosts / 300 services / 600 instances / 3000 alertEvents + 4 条 HTTP 基线（各 80 请求、并发 8、0 errors）；重启后 3000 hosts 持久化（`rc1-r08-drill-result.json`、`rc1-r08-drill.log`）。本地隔离合成容量，不代表真实生产硬件规模。
- **后端定向测试**：`argocd`、`filedist`、`observability`、`opsinit`、`pkg/database`（含 000062 up/down/重放迁移链）全部 PASS（对应 `go-*-test.log`）。
- **后端 CGO race（分阶段完成全包覆盖）**：`PATH=D:\msys64\mingw64\bin`、`CGO_ENABLED=1` 并加载 `.env.local`。单次全量调用在本机 Windows/MySQL 资源竞争下两次未完整通过，原始日志保留：首轮默认并行 4 包失败（`go-race-full-attempt1-parallel.log`：`auth/login`、`business/deploy`、`system/i18n` 触发 10m 包超时，`observability` 超时性断言失败），79 包通过；二次 `-p 4 -timeout 40m` 尝试在 `business/deploy` 触发 40m 包级超时后中止（`go-race-full-attempt2-p4.log`），已执行的 64 包通过。随后 4 个失败包逐一串行 `-race` 复跑全通过：`observability` 117.433s、`auth/login` 425.204s、`business/deploy` 1205.483s、`system/i18n` 782.195s（`go-race-retry-*.log`）；其余 16 个 `pkg/*` 包以 `-race -p 2 -timeout 20m` 分组运行全通过（EXIT=0，934.5s；`go-race-pkg-rest.log`）。归档日志汇总覆盖 99/99 个含测试包均有 `-race` `ok` 记录、0 剩余失败、未见 `DATA RACE`；未将单次全量调用表述为通过。
- **前端**：`tsc -b`、`vitest run tests/unit/business/observability`（3 文件/6 测试）、`npm run lint`、`npm run build`（dist 207 files，aggregate sha256 `bb360982ab54d1c95a5fa3eba07fb88e32e3273573f1e2360079074c3dc5c61d`）全部 PASS。
- **迁移与边界门禁**：`000062` 全部语句守护表/列/索引存在性（head 表不存在时 no-op、AutoMigrate 已加列时跳过、可 down 重放）；`business-overlay`（62 declared paths）PASS；`check-inheritance-contract --strict` 0 finding / 0 warning。
- **RC1-011 候选事实**：Base `pantheon-base-v0.26.10`（`ffda334d1a9283b2b2f3c3342f2a0531b893cd58`）、Ops `0.26.10`（基于提交前 HEAD `bf00e3b2` + 本轮未提交工作树）、迁移 59 up/59 down/1 preflight（latest `000062_observability_alert_resource_group_close_lease.up.sql`）、dist 207 files、candidate binary sha256 `fd434870...0d71`。

## 显式保留 gap

- 真实生产硬件规模容量/性能/恢复基线（RC1-R08 生产上线前 Gate，G2/G3）。
- RC1 正式人工签署（RC1-012 为维护者委托授权记录，非人工签名）。
- WinRM 真机验收搁置（维护者授权，RC1 范围排除）。
- CI 外部 `RELEASE_GATE_TOKEN` Secret 配置（仅影响 PR auto-merge 自动合并门槛）。
- 前端 AlertCenter F7 已补齐 16 张真实浏览器截图（列表/详情/关闭态/409 冲突 × 1440/390 × Light/Dark），见 `screenshots/` 与 `screenshots/capture-result.json`：4 组 `listOverflow=0`、`detailOverflow=0`，仅预期 409 Conflict 网络日志，409 中文错误 toast 断言通过（由 NEXT-001 `2026-12-29-ops-next-001-baseline-closeout` 收口归档）。
- `check-method-consumption` 因本地 harness checkout 从 receipt `33cebf6` 前进到 `8bf1f6c`（仅非策略文件变更）需以 `--allow-descendant` 验证通过，receipt pin 未擅自更新。
