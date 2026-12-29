# 评审记录：2026-12-29-ops-residual-closeout

## 评审状态

- 评审方式：实现代理验收清单 + 证据/边界/门禁复核（L2 残余收口；外部人工签署与生产硬件条件保留 gap）。
- 评审对象：F6/F7/ArgoCD/MOD-007/RC1-R08/全角色 403 矩阵实现与 live 证据、迁移 `000062` 源/目标与重放链、前端 F7 变更与五语言、RC1 候选事实与收口文档。
- 评审范围：证据真实性/脱敏、迁移幂等与 down 重放、错误语义与终态幂等、多副本单 leader 行为、未验证/外部条件诚实登记、边界（仅 `business/*` + 迁移声明）。

## 核查结论

1. **FLOW-013/F6 与 ArgoCD**：四异常场景均通过真实隔离栈构造（OutOfSync、Pod not-ready、资源漂移、缺失 namespace），错误信息可定位；ArgoCD `TestConnection` 改用认证端点 `/api/v1/applications` 后无效 token 被拒（`cicd.argocd.server_test_failed`），认证写调用继续 fail-closed（`cicd.argocd.app_create_failed`），有效 token 集群绑定通过。
2. **F7 告警结构化关联**：迁移 `000062` 源位于 `backend/modules/business/observability/migrations/` 并经 `business-overlay.json` 声明复制到共享迁移链（`backend/pkg/database/migrations/`），全部语句守护表/列/索引存在性，head 表缺失时 no-op，down 可逆并可重放；`pkg/database` 迁移链测试 PASS。规则/事件结构化资源、显式 groupKey、Pod 默认分组、ack→close、closed 终态 409 `observability.alert_event_closed` 与 close 幂等由 Go 测试与 live 验证共同覆盖；AlertCenter 前端与五语言 locale/fallback 同步，vitest/tsc/lint/build 通过。
3. **MOD-007 多副本**：AlertEvaluator 采用单行租约 + MySQL 条件 UPDATE CAS 抢占/续期，follower 不评估并从数据库重载规则；FileDist 第二副本以 standby 健康启动并在 leader 失效后接管，TransferEngine 支持切换后重启；双副本 live 验证单 firing 事件、模块目录一致、共享配置对两副本可见。其它后台任务仍按既有语义运行，真实生产多副本长稳/故障切换压测保留上线前 Gate。
4. **全角色浏览器 403 矩阵**：5 角色 × 54 页面 = 270 页面单元格 0 mismatch / 0 page error，32 个代表 API 403 单元格 0 failed；未新增页面/菜单/权限码。
5. **RC1-R08 本地演练**：binlog PITR、错误密钥 fail-closed/恢复密钥成功、合成容量 3000 hosts/300 services/600 instances/3000 alertEvents 与 4 条 HTTP 基线 0 errors、重启持久化均 PASS；明确该结果为本地隔离合成容量，不代表真实生产硬件规模。
6. **候选事实与文档**：RC1-011 刷新为 Base `pantheon-base-v0.26.10` / 迁移 59 up/59 down/1 preflight / dist 207 files / 二进制 sha256；S3/S4/S6/S7/S8/S9/ROADMAP/RC1 风险与准入记录/STATUS 追加 2026-12-29 更新，保留历史快照。环境无新增凭据落盘。
7. **边界**：仅修改 `business/*` 业务域、业务版本化迁移（通过 overlay 声明）、业务前端/i18n/tests、业务文档与 `.harness` 证据/任务包/STATUS；未触碰 `pantheon-base`、`backend/modules/system/**`、历史归档 evidence 与 `.env.local`。`check-inheritance-contract --strict` 0 finding / 0 warning；`business-overlay` PASS。

## Findings

| 编号 | 级别 | 说明                                                                                                                                                                                                    | 处置                                                                            |
| ---- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| F1   | P2   | 真实生产硬件规模容量/性能/恢复基线（G2/G3）未在预发/生产规模环境执行；RC1-R08 仅为本地隔离合成演练                                                                                                      | accepted — 生产上线前 Gate，S6/RC1 文档已登记                                   |
| F2   | P2   | 正式人工签署与独立评审人签名不可由代理产生；RC1-012 为维护者委托授权记录                                                                                                                                | accepted — 保留签署 gap，不伪造签名                                             |
| F3   | P3   | WinRM 真机验收按维护者授权搁置并列入 RC1 范围排除                                                                                                                                                       | accepted — 不宣称已验证                                                         |
| F4   | P3   | CI 外部 `RELEASE_GATE_TOKEN` Secret 未配置，仅影响 PR auto-merge 自动合并门槛                                                                                                                           | accepted — 外部 CI 配置 gap 已登记                                              |
| F5   | P3   | AlertCenter F7 未产出新增独立视觉截图；最终视觉验收归维护者                                                                                                                                             | accepted — 以 type-check/lint/vitest/build 与浏览器矩阵说明，不宣称人工视觉验收 |
| F6   | P3   | 单次全量 `go test -race ./...` 在本机 Windows/MySQL 资源竞争下两次未完整通过（attempt1 4 包失败、attempt2 `deploy` 40m 超时）；最终以 4 包串行复跑 + 其余 16 个 `pkg/*` 包分组执行覆盖 99/99 个含测试包 | accepted — 原始失败日志与分组/单包通过日志均归档，明确未宣称单次全量通过        |

无未解决 P0/P1；本地可执行验证（定向测试、CGO `-race` 分阶段全包覆盖、前端门禁、迁移链、overlay/inheritance 门禁）全部通过。CGO `-race` 覆盖结论为：归档日志中 99/99 个含测试包均有 `-race` 通过记录、0 剩余失败、未见 `DATA RACE`；两次单次全量尝试的失败原始日志保留，不表述为单次全量通过。`check-method-consumption` 因本地 harness checkout 前进了非策略提交，使用 `--allow-descendant` 验证策略哈希一致（receipt pin 未更新）。

## Machine Readable

```json
{
  "taskId": "2026-12-29-ops-residual-closeout",
  "reviewer": "implementer acceptance checklist and evidence/boundary compliance audit",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "residual-closeout-acceptance-verification",
  "reviewedAt": "2026-12-29",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-29-ops-residual-closeout/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-29-ops-residual-closeout.task.md",
    "evidence": ".harness/evidence/2026-12-29-ops-residual-closeout/commands.json",
    "reviewFile": ".harness/evidence/2026-12-29-ops-residual-closeout/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-29-ops-residual-closeout/plan.md",
      ".harness/tasks/2026-12-29-ops-residual-closeout/EXECUTION_QUEUE.md"
    ]
  },
  "findings": [
    {
      "id": "F1",
      "severity": "P2",
      "status": "accepted",
      "area": "production-scale-capacity-recovery",
      "issue": "Real production hardware capacity/performance/recovery baseline (RC1-R08 G2/G3) not executed; local synthetic drill only.",
      "files": [
        "docs/reviews/roadmap-2026-12/S6-REL-DELIVERY-READINESS.md",
        ".harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-009-known-risks.md"
      ]
    },
    {
      "id": "F2",
      "severity": "P2",
      "status": "accepted",
      "area": "governance/human-signoff",
      "issue": "Formal human signoff and independent reviewer signature cannot be produced by the agent; RC1-012 records maintainer-delegated authorization only.",
      "files": [
        ".harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-012-admission-decision.md"
      ]
    },
    {
      "id": "F3",
      "severity": "P3",
      "status": "accepted",
      "area": "winrm/real-machine",
      "issue": "WinRM real-machine validation shelved per maintainer authorization as an RC1 exclusion.",
      "files": ["docs/reviews/roadmap-2026-12/S9-FINAL-CLOSEOUT.md"]
    },
    {
      "id": "F4",
      "severity": "P3",
      "status": "accepted",
      "area": "ci/external-secret",
      "issue": "External CI RELEASE_GATE_TOKEN secret is not configured; affects PR auto-merge only.",
      "files": [".github/workflows/pr-automation.yml"]
    },
    {
      "id": "F5",
      "severity": "P3",
      "status": "accepted",
      "area": "ui/visual-evidence",
      "issue": "No new standalone screenshots for AlertCenter F7 changes; final visual acceptance belongs to maintainer.",
      "files": ["frontend/src/modules/business/observability/AlertCenter.tsx"]
    },
    {
      "id": "F6",
      "severity": "P3",
      "status": "accepted",
      "area": "verification/race-execution",
      "issue": "Single full-suite go test -race ./... invocation did not complete on the local Windows/MySQL host (attempt1 4 package failures, attempt2 deploy 40m timeout); all 99 test-bearing packages passed under CGO -race via serial retry and grouped execution instead.",
      "files": [
        ".harness/evidence/2026-12-29-ops-residual-closeout/summary.md",
        ".harness/evidence/2026-12-29-ops-residual-closeout/commands.json"
      ]
    }
  ]
}
```
