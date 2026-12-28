# RC1-002 RC1 环境矩阵（候选）

- 冻结日期：2026-12-28
- 状态：候选矩阵，未在全部组合上执行真实环境验收
- 证据来源：`docs/DEPLOYMENT_GUIDE.md`、S6 报告、2026-12-03 live acceptance summary、S7 verify-slice 报告（本轮）、local shell facts

## 支持矩阵

| 维度                     | 支持/已验证范围                                                                                      | 当前验证证据                                                                       | 未验证/限制                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 操作系统（服务端）       | Linux（部署指南 1.26.x 构建镜像，非 root 运行）；开发/验证本机为 Windows Git Bash + 本地 MySQL/Redis | S6/S7 本机隔离验证；live acceptance 隔离 Linux/靶机                                | 未提供各 Linux 发行版/内核/RHEL/Ubuntu 版本矩阵；无真实生产镜像构建（Docker daemon 不可用）     |
| 操作系统（浏览器客户端） | Chromium（Playwright）桌面 1440×900、移动 390×844                                                    | S7 `s7-verify-slice.log`/截图；live acceptance 34 张桌面/暗色/390 截图             | 未跑 Firefox/Safari/Edge 与 Windows/macOS 真机浏览器兼容矩阵；移动仅视口模拟                    |
| 数据库                   | MySQL 8.0+（本地验证 8.0.36）；`compat` 与 `multi` 租户模式                                          | S6 scratch 迁移/备份恢复；S2/S5 多租户测试；S7 service 真实后端 smoke              | 未验证 MySQL 8.4/RDS/Aurora/Percona 差异；未做生产规模/高并发                                   |
| Redis                    | Redis 7.0+（本地隔离实例）                                                                           | S6 Redis/metrics 10 tests/2 pkgs；live acceptance 本机隔离 Redis                   | 未实跑网络分区/集群/哨兵/主从切换；真实断连未演练                                               |
| K8s                      | 集群 API 兼容（live acceptance：k3s v1.37.2+k3s1）；工作负载/Events/Velero/ArgoCD                    | live acceptance 真实 115 k3s、Velero 备份恢复、ArgoCD sync/rollback                | 未验证 EKS/GKE/AKS/OpenShift、多集群并发、不同 K8s 版本；Velero/MinIO 由环境提供                |
| 外部监控/日志/链路       | Prometheus、VictoriaMetrics、Loki、Tempo（兼容 API/数据源配置）                                      | live acceptance 四类 provider healthy + 真实查询/告警/webhook                      | 未验证全部版本/认证模式/TLS 证书/集群部署拓扑；S3 搁置项未完成                                  |
| 外部集成                 | SSH/SFTP、ArgoCD、Webhook、可选 S3/MinIO；Email/SMTP 代码测试                                        | live acceptance SSH/SFTP、ArgoCD、Velero/MinIO、webhook；S5 SEC 测试               | SMTP 真实投递、外部 KMS、S3 所有后端、WinRM 未验收                                              |
| Base Foundation          | `pantheon-base-v0.26.8`（commit `1bbf57854b89941bfa7178285e05b07423743adb`）                         | `foundation-release.lock.json`；S6 overlay/shared drift                            | 未执行到下一个 foundation release 的实际升级；Base 安装清单 7 项漂移待 Base-first 修复（S6 F1） |
| Go 工具链                | 构建期 Go 1.26.x（go.mod 1.26.12、Dockerfile 1.26.11、指南 1.26.10 漂移）                            | S6 静态核对；本机 Go 1.26.11                                                       | 版本漂移未在 Ops 修改，需 Base 修正后随 release 同步                                            |
| Node/前端构建            | Node 24.14.0；Vite/TypeScript 构建与 lint                                                            | S7 verify-slice `type-check`/`lint`/unit/build；live acceptance smoke              | 无生产静态资源托管/CDN/反代矩阵验证                                                             |
| 浏览器主题/语言          | 5 语言资源（zh-CN/en-US/ja-JP/ko-KR/fr-FR）；亮/暗色、主题色（indigo/emerald/violet/slate）          | S7 zh/en 桌面移动亮暗截图；S0 live 暗色截图；i18n audit/generated scope            | 未逐页验证全部 5 语言和 4 主题色；极长文案/字体放大/读屏未单独验收                              |
| 权限角色                 | admin；live 三角色（viewer/operator/restricted）；S7 受限角色 overview 浏览器反例                    | live acceptance 角色矩阵；S7 `ops-workbench-overview.spec.ts`；S5 权限合同/Go 测试 | 未执行全部角色逐页逐端点 403 浏览器矩阵（S5 R-05）                                              |
| Docker / 编排            | 本地 docker-compose 仅 MySQL/Redis（dev）；生产由部署方维护                                          | 指南与 S6 核对                                                                     | 本机 Docker daemon 不可用；未做完整 compose/K8s 安装端到端                                      |

## 结论

- 环境矩阵已列为候选基线；**未覆盖的组合不得宣称已验证**，应在 RC1 试点前由维护者确认试点环境矩阵并补齐缺口或书面接受限制。

## 2026-12-28 最终状态

S3 搁置项已补齐验收（15 PASS / 3 PARTIAL）；115 真实 k3s/Argo CD/Prometheus/Loki/Tempo 与 SSH/SFTP/WebShell/录屏已实测；WinRM 按维护者决定搁置并列入排除。残余限制见 S9-FINAL-CLOSEOUT.md。