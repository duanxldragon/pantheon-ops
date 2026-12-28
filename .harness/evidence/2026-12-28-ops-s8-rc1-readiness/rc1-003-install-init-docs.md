# RC1-003 安装与初始化文档核对

- 核对日期：2026-12-28
- 证据：`rc1-003-install-config-check.log`（30/30 PASS）、`rc1-003-006-docs-audit.log`（RC1-003 文档 anchors 全部命中）、`rc1-docs-audit.json`

## 文档入口

- 主安装/部署：`docs/DEPLOYMENT_GUIDE.md`（构建镜像、数据库初始化、必需环境变量、K8s 工作负载要求、健康指标追踪、发布验证、备份恢复、回滚）。
- 租户模式：`docs/DEPLOYMENT_GUIDE.md` §3.1 + `docs/migrations/COMPAT_TO_MULTI_UPGRADE.md` + `docs/TENANT_INITIALIZATION_GUIDE.md`。
- 本地开发初始化：`docs/DEV_DB_INIT_GUIDE.md`、`docker-compose.yml`、`.env.example`。
- 用户安装/故障入口：`docs/USER_MANUAL.md`（快速开始/安装步骤/故障排查）。
- 配置样例与契约：`.env.example`、`foundation-release.lock.json`。

## 本轮核对结果

- `node .tmp/s6-rel001-docs-check.mjs` 复跑：**30/30 PASS**（9 个继承文件存在 + 21 个环境变量/指南锚点匹配；凭据值未读取/未打印）。
- 静态文档审计 RC1-003：全部文件存在，`DEPLOYMENT_GUIDE` 8/8 章节锚点命中、`TENANT_INITIALIZATION_GUIDE` 4/4、`USER_MANUAL` 3/3、`.env.example` 3/3、`docker-compose.yml` 2/2。
- 继承 S6 结论：继承文档/配置 30/30、overlay 60 paths OK；7 项 Base 共享安装文档/清单漂移仅登记（Base-first，未在 Ops 修改）。

## 显式 gap

1. **空环境完整安装未在本轮实跑**：本轮为文档/配置静态核对，未从空数据库+空主机执行一遍真实镜像/K8s 安装并记录每一步失败恢复（S6 本地测试 + 文档核对不等同生产安装）。
2. **Base-first 漂移（S6 F1）**：`go.mod`/Dockerfile/指南 Go 版本不一致；`k8s/secret.yaml.example` 缺 7 个 active 必需键、DSN 旧库名；缺 `PANTHEON_ENABLE_DYNAMIC_MODULES`；backend image tag 旧；compose 库名 `pantheon_ops` 为本地 dev INFO。
3. 部署指南指向生产由部署方维护 Secret/Deployment/Ingress/备份告警配置；未提供可直接套用的生产 K8s 清单，需部署方按指南落地并验证。
4. 失败恢复章节在指南中为原则性回滚步骤；缺少按安装步骤逐项定义的失败恢复命令清单。

## 结论

安装与初始化文档入口存在且静态核对通过；**从空环境端到端安装演练未完成**，Base 共享清单漂移待 Base-first 修复。
