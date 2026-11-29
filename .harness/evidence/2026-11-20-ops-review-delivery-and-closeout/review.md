# Review — 试点交付包、安装回滚与审查收口

- 任务：`2026-11-20-ops-review-delivery-and-closeout`
- 评审方式：执行者自审（无独立评审人；L2 登记 review gap）
- 日期：2026-11-28
- 候选：`855969f3`（113 dirty），基线 `875331ba`

## Findings

### F1 — 镜像内前端静态资源没有任何进程托管（P1，foundation 上游）

`server` 对 `/`、`/index.html`、`/assets/*` 全部 404；Go 路由中没有静态/SPA handler。Dockerfile 只把
`dist/` 复制进镜像，却只启动 `/app/server`。`docs/DEPLOYMENT_GUIDE.md` 的“单体后端与前端静态资源镜像”
表述与实现不符。**不阻塞 API/DB 交付演练**，但生产上线必须由 nginx/网关托管 `dist/`。
处置：写入交付包 `INSTALL.md` §7；修复归 Base（platform/部署面），本任务不改 `backend/internal`。

### F2 — Dockerfile 版本注入路径错误（P2，foundation 上游）

`-X pantheon-base/pkg/version.Version=...` 与实际模块路径不一致；实测错误路径二进制无注入值、正确路径有。
按 Dockerfile 构建的镜像版本会显示 `dev`，违反发布验证第 1 条。处置：本包用正确路径构建并记录；Base-first 上游修复。

### F3 — deploy reconciler 启动早于建表（P3，非致命）

新库启动日志两次 `Table 'biz_deploy_task_attempt' doesn't exist`；bootstrap 随后建表，健康与业务正常，
启动完成后表存在。记录为噪声，建议后续把 reconciler 启动延后到 bootstrap 完成。

### 演练侧发现

- 仅回退二进制在已升级 schema 上**不可行**（migration 45 无 down 文件），必须走“恢复备份 + 旧二进制”；
  本次已实测两条路径，`INSTALL.md` 回滚章节与之一致。
- 接口错误采用统一信封（HTTP 200 + `code != 200`）；演练脚本按 `code` 判定，避免把业务错误当成功。

## 对照验收标准

1. **四类演练实际执行且有版本/包哈希/数据核对，依赖和离线约束显式** — 满足。
   - 新安装：健康三项 ok，种子 15/258/5/1，主机行 API+DB 一致，88 表/50 biz 表。
   - 升级：43→45，86→88 表，250→258 菜单，40→50 biz 表，升级前数据保留、升级后写入成功。
   - 故障恢复：DB 断开 exit 1 → 恢复 DB → 健康 200、数据完整。
   - 回滚：旧二进制在 45 上失败；恢复备份后回 43、健康 200、数据回到备份时点。
   - 哈希：`server`/`dist`/`SHA256SUMS`/tarball 全部记录；依赖下限与离线未拉取项已写明。
2. **全部安全/核心缺口完成验证，已启用扩展条件验收，P2 延期有 owner/继任/风险与维护者决策** — 部分满足。
   - 本次交付面新增 F1（P1，Base 上游，owner：platform/部署面）、F2（P2，Base 上游，owner：Base 发布）、
     F3（P3 启动噪声）。F1 未修复，仅以部署约定 + 显式 gap 收口，需维护者决定是否在 Base 修复前接受外部静态托管方案。
   - Velero BSL/真实 provider 等既有 gap 仍按原证据开放，不并入本次通过项。
3. **维护者功能/视觉验收记录与 review 绑定同候选** — **未取得**。本任务只到“交付演练完成”；
   维护者终验与生产发布保持开放，不得据此宣称产品验收通过。

## 变更风险评估

- 本次未修改产品代码；仅新增证据、任务状态与 QA 计划说明。风险集中在“声称范围”：演练使用本机
  Docker Desktop 与本地镜像替代固定 tag，未覆盖镜像层与生产网络/存储/权限模型，已在 summary 标注。
- 交付包与日志位于 gitignored `.tmp/`，未提交二进制；evidence 记录路径与哈希，可在同机复核。

## 遗留

- F1/F2 需 Base 修复或维护者批准替代方案；F3 可并入后续 Base 启动顺序优化。
- 生产镜像构建、固定 tag 实拉、生产发布/迁移窗口未执行。
- 无独立评审人；L2 review gap。
- 维护者功能/视觉终验未取得。

## Machine Readable

```json
{
  "taskId": "2026-11-20-ops-review-delivery-and-closeout",
  "verdict": "approved with documented P2 follow-up",
  "reviewerType": "implementer-self-review",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-20-ops-review-delivery-and-closeout/manifest.json",
    "evidence": ".harness/evidence/2026-11-20-ops-review-delivery-and-closeout/commands.json",
    "reviewFile": ".harness/evidence/2026-11-20-ops-review-delivery-and-closeout/review.md",
    "changeRef": "none",
    "planRefs": [".harness/tasks/2026-11-20-ops-review-remediation/plan.md"]
  },
  "candidate": {
    "commit": "855969f3",
    "workingTreeDirty": true,
    "foundation": "pantheon-base-v0.19.1"
  },
  "findings": [
    {
      "id": "DCO-F1",
      "status": "open",
      "severity": "high",
      "layer": "foundation-upstream",
      "summary": "Server does not serve the bundled frontend dist; /, /index.html, /assets/* return 404. Deployment guide claims a combined backend+static image. INSTALL.md requires an external static host; Fix belongs to Base."
    },
    {
      "id": "DCO-F2",
      "status": "open",
      "severity": "medium",
      "layer": "foundation-upstream",
      "summary": "Dockerfile version ldflags use pantheon-base/pkg/version instead of the real module path; image version stays dev. Package built with the correct path."
    },
    {
      "id": "DCO-F3",
      "status": "open",
      "severity": "low",
      "layer": "business/*",
      "summary": "Deploy reconciler can log biz_deploy_task_attempt missing before bootstrap creates it; startup still succeeds and the table exists afterwards."
    },
    {
      "id": "DCO-DRILLS",
      "status": "verified",
      "severity": "info",
      "summary": "Fresh install, baseline-to-candidate upgrade, DB failure recovery, and backup-based rollback all executed with version and hash evidence; binary-only rollback correctly fails on the upgraded schema."
    }
  ],
  "residualRisks": [
    "maintainer functional/visual acceptance not obtained",
    "production image build and pinned image tags not exercised offline",
    "production release/migration window not executed",
    "no independent reviewer (L2 self-review gap)"
  ]
}
```
