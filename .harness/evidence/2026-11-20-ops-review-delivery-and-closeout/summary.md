# 试点交付包、安装回滚与审查收口 — 执行摘要

- 任务：`2026-11-20-ops-review-delivery-and-closeout`
- 候选：`855969f3`（工作树 113 个未提交改动），foundation `pantheon-base-v0.19.1`
- 基线（升级前）：`875331ba`（origin/main，clean worktree）
- 执行日期：2026-11-28
- 环境：本机 Docker Desktop（server 29.8.0）隔离 compose 项目；MySQL 8.4.11、Redis 8.10.1
- 结论：**四类演练全部实际执行**；交付包已生成并校验。发现 3 个交付面缺口（2 个 foundation 上游、1 个非致命启动噪声），以及维护者终验仍开放。

## 1. 交付包

路径（gitignored，不提交二进制）：

```text
.tmp/delivery-20261128/candidate/                     包目录（server/dist/compose/.env.example/INSTALL.md/PACKAGE.json/SHA256SUMS）
.tmp/delivery-20261128/pantheon-ops-0.19.1-855969f3-dirty-linux-amd64.tar.gz
```

| 项                       | 值                                                                                                                                                                                                             |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 候选版本                 | `0.19.1-855969f3-dirty`（Go 日志实际输出）                                                                                                                                                                     |
| 源码                     | pantheon-ops `855969f3` + 113 dirty                                                                                                                                                                            |
| foundation               | `pantheon-base-v0.19.1` / `7f5cc804`                                                                                                                                                                           |
| `server` SHA256          | `4d53313ce5f4ae5d862312248cda4ea63d072c09e42fb4596abab2bae5a2c008`                                                                                                                                             |
| `dist/index.html` SHA256 | `86bf4599524952b9f9ed618165f479b2cb6591bfc2540d8f71cb48909c630423`                                                                                                                                             |
| 包内 `SHA256SUMS`        | 169 项，`sha256sum -c` 通过                                                                                                                                                                                    |
| tarball                  | 25,727,502 B，SHA256 `96e2e16398518a07fd0a4754e969c8100fef70fba8fe703d00622e5a7eb56d85`                                                                                                                        |
| 构建                     | `CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-w -s -X github.com/duanxldragon/pantheon-base/backend/pkg/version.Version=0.19.1-855969f3-dirty" ./cmd/server`；`frontend: npm run build` |
| 基线包                   | `.tmp/delivery-20261128/baseline/`，server SHA256 `38d61634668aa87d7174b000fb8a88d839cbe2ed750561ad688dc9d010a87522`，版本 `0.19.1-875331ba`                                                                   |

包内 `INSTALL.md` 记录安装、升级、故障恢复、回滚步骤，以及依赖下限与离线限制。`PACKAGE.json` 记录源码身份、构建命令与各工件哈希。

## 2. 四类演练结果

### 2.1 全新安装 — PASS

- 隔离项目 `opsdeliv-fresh`（MySQL 33307 / Redis 36381 / app 18080），生产模式、版本化迁移。
- `/api/v1/health` 200，`database`/`migrations`/`redis` 全 ok；日志 `version=0.19.1-855969f3-dirty`。
- 登录 admin 成功；`/system/profile`、`/system/menu/tree`、`/system/permission/list`、`/system/user/list` 均 200。
- 种子：15 个根菜单、258 行 `system_menu`、5 条 `casbin_rule`、1 个用户。
- 通过 API 创建 CMDB 主机 `deliv-fresh-host`（id=1），列表回读一致；DB 直接核对同行存在。
- DB：88 张表、50 张 `biz_*`、`schema_migrations` 版本 45（dirty=0）。

### 2.2 升级（`875331ba` → 候选）— PASS

- 隔离项目 `opsdeliv-upgrade`（MySQL 33308 / Redis 36382 / app 18081）；先启动基线包，日志 `version=0.19.1-875331ba`。
- 基线状态：86 张表、250 行菜单、40 张 `biz_*`、`schema_migrations` 版本 43；API 创建 `deliv-upgrade-host`（id=1）；`mysqldump` 备份 72,224 B。
- 替换为候选二进制后启动：健康 200（三项依赖 ok），日志 `version=0.19.1-855969f3-dirty`。
- 迁移前进：`schema_migrations` 43 → 45（dirty=0）；表 86 → 88；菜单 250 → 258；`biz_*` 40 → 50。
- 数据核对：`deliv-upgrade-host` 仍在（登录、列表、DB 三处一致）；升级后新增 `deliv-post-upgrade-host`（id=2）成功，证明新版本写入可用。

### 2.3 故障恢复 — PASS（预期失败 → 恢复）

- 停止 MySQL 后启动应用：进程 exit 1，日志 `failed to connect database error="dial tcp: lookup mysql ... no such host"`，健康不可达（HTTP 000）。
- 恢复 MySQL（healthy）后重启应用：健康 200，登录/列表正常，升级前主机构建数据完整。
- 结论：DB 不可用时 fail-fast、不进入半启动状态；依赖恢复后无需手工修复即可恢复服务。

### 2.4 回滚 — PASS（按“恢复备份”路径执行）

- 先验证“仅回退二进制”不可行：在已升级 schema 上启动基线二进制，exit 1，日志
  `database migration failed error="migration failed: no migration found for version 45: read down for version 45 migrations: file does not exist"`。
- 正确路径：停应用 → 丢弃当前库、重建空库 → 恢复升级前 `mysqldump` → 启动基线二进制。
- 结果：健康 200，日志 `version=0.19.1-875331ba`，`schema_migrations` 回到 43；`deliv-upgrade-host` 存在，
  升级后新增的 `deliv-post-upgrade-host` 按备份时点消失（预期）。回滚数据点行为与 INSTALL.md 一致。

## 3. 发现（findings-first）

### F1 — 前端静态资源不被 server 托管（P1，foundation 上游）

- `docker-compose.yml` 之外的运行方式（包内 `server`，即 Dockerfile 的最终进程）对 `/`、`/index.html`、`/assets/*` 均返回 404；
  Go 代码中不存在 SPA/静态文件路由。镜像只把 `dist/` 复制进容器，没有进程提供它。
- `docs/DEPLOYMENT_GUIDE.md` 声称“单体后端与前端静态资源镜像”，与实际行为不符。
- 处置：交付包 `INSTALL.md` 明确要求外部静态服务器托管 `dist/`；修复属 platform/共享部署面，登记为 Base 上游缺口，
  不在 Ops 修改 `backend/internal`/`main.go`。

### F2 — Dockerfile 版本注入路径错误（P2，foundation 上游）

- Dockerfile 使用 `-X pantheon-base/pkg/version.Version`，实际模块路径为
  `github.com/duanxldragon/pantheon-base/backend/pkg/version.Version`。实测：错误路径构建的二进制不含注入值，正确路径含注入值。
- 影响：按 Dockerfile 构建的镜像日志/OTel `service.version` 停留 `dev`，与发布 tag 不符（发布验证第 1 条会失败）。
- 处置：本交付包使用正确路径构建并记录；Dockerfile 属 Base 跟踪文件，按 Base-first 登记上游修复。

### F3 — 启动早期 deploy reconciler 建表顺序噪声（P3，非致命）

- 新库启动日志出现两次 `Table 'biz_deploy_task_attempt' doesn't exist`，随后 bootstrap 建表成功；
  健康、登录、deploy 相关接口均正常，表在启动完成后存在。
- 处置：记录为启动噪声，不阻塞交付；后续可把 reconciler 启动延后到 bootstrap 完成之后。

### 已显式记录的既有 gap（不因本次演练关闭）

- 真实 Velero/K3s provider、存储位置 BSL CRD 未实现（沿用本批复审结论）。
- 生产镜像未在本机构建（离线无法拉取 `node:24-alpine`/`golang:1.26.11-alpine`/`alpine:3.19`）；
  演练直接运行静态二进制，镜像层差异与 `docker-compose.yml` 固定 tag（`mysql:8.0`/`redis:7-alpine`）未实拉。
- 维护者功能/视觉终验、生产发布窗口与正式 DB 迁移未执行，保持开放。

## 4. 验证命令与证据

详见 [commands.json](./commands.json)；容器日志快照位于 `.tmp/delivery-20261128/logs/`（gitignored）。
必需门禁：`npm run check:task-packet`、`check-evidence`、`check-review`、`check:business-overlay` 均已运行，见 commands。

## 5. 结论与剩余风险

- 安装/升级/故障恢复/回滚四类演练在候选与基线之间真实执行，版本、包哈希与数据核对齐全；依赖与离线限制已写明。
- 交付面仍有 F1/F2 两个 foundation 上游缺口和 F3 启动噪声；外部静态托管要求已写入 `INSTALL.md`。
- 维护者最终功能/视觉验收未取得；生产发布与迁移保持开放。任务按“演练完成 + 显式 gap + 人工终验开放”收口。
