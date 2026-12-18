# Pantheon Ops 清库重建 + 固定部署初始化目录 + 115 全链路验收总结

Date: 2026-12-18
Repository: `pantheon-ops`
Task: `2026-12-18-ops-fresh-db-acceptance-115`
Baseline: main `f85805304f049669c8f53e7bba8d7233d889894e`, `VERSION=0.26.2`, Foundation `pantheon-base-v0.26.2` (`be15c0750a9b67f95ffe5a4588104abbfd7c285b`)
Environment: local backend `127.0.0.1:8080` + local MySQL/Redis + local frontend `127.0.0.1:5173` + runner Vite 5174 for smoke + real machine 115
Result: **PASS**（最终清库重启后验收 E2E 1/1 PASS，1.3m；数据保留；22 张渲染截图归档；共享壳层修复已在 Base 工作树落地，正式 foundation release 同步显式延期）

## 1. 清库与重启

- 停止旧前后端进程前，使用 `mysqldump --single-transaction --routines --triggers` 将旧默认库 `pantheon_ops` 备份到被 `.gitignore` 忽略的本地 `.tmp/db-backup/`（未进入仓库或证据）。
- 删除并重建空库 `pantheon_ops`（`utf8mb4` / `utf8mb4_0900_ai_ci`），重新构建后端并以前端开发模式重启。
- 后端使用版本化迁移模式（`PANTHEON_AUTO_MIGRATE=false`）从空库启动：`schema_migrations version=53 dirty=0`、`/api/v1/health` 返回 `200`，`database` / `migrations` / `redis` 均为 `ok`。
- 前端 Vite 运行在 `http://127.0.0.1:5173`，`/api` 代理到 `127.0.0.1:8080`，`/api/v1/health` 经前端代理校验返回 `200`。
- 启动过程验证空库自动初始化：admin 用户、菜单/权限/i18n、Deploy 默认目录一次完成，无需人工拼装。

## 2. 安装部署固定初始化数据（单独维护）

- 新增独立数据文件 `backend/modules/business/deploy/default_catalog_seed.json`，由后端启动时的 `SeedDefaultCatalog` 通过 `go:embed` 读取并幂等写入（事务内按 `tenant_id=0 + name + version` 判重；已存在记录跳过，不覆盖人工修改；已被人工软删除的记录视为操作者删除，不会在重启时复活）。
- 放在模块目录直接文件而不是新子目录，避免 `frontend/scripts/cleanup-generated-modules.mjs` 在 smoke runner 前后将未跟踪子目录视为生成产物清理。

固定软件组件（`biz_deploy_package` 共 7 条）：

| 组件       | 版本                         | 固定模板             | 状态 | 来源说明                                                   |
| ---------- | ---------------------------- | -------------------- | ---- | ---------------------------------------------------------- |
| Nginx      | 1.31.9                       | `nginx_systemd`      | 启用 | 仓库预置 `nginx-1.31.9.tar.gz`，默认下载地址指向 nginx.org |
| Redis      | 7.4.12                       | `redis_systemd`      | 启用 | 仓库预置 `redis-7.4.12.tar.gz`                             |
| JDK 17     | 17.0.15                      | `jdk_systemd`        | 启用 | OpenJDK 17.0.15 压缩包来源（Adoptium）                     |
| Prometheus | 3.16.0                       | `prometheus_systemd` | 启用 | 仓库预置 `prometheus-3.16.0.linux-amd64.tar.gz`            |
| MinIO      | RELEASE.2025-03-29T19-13-44Z | `minio_systemd`      | 启用 | 官方二进制下载地址（`dl.minio.org.cn` 镜像）               |
| MySQL      | 8.0.36                       | `mysql_systemd`      | 停用 | 仓库未附带二进制包，需上传离线包并补充下载地址             |
| Harbor     | 2.11.0                       | `harbor_offline`     | 启用 | Harbor 离线安装包（目标需 Docker/Compose）                 |

固定任务模板（`biz_deploy_template` 共 8 条、步骤 9 条）：

- 组件安装模板 7 条：Nginx 安装 / Redis 安装 / JDK 17 安装 / Prometheus 安装 / MinIO 安装 / MySQL 安装 / Harbor 离线安装（固定模板、绑定对应组件包与默认参数）。
- 运维巡检模板 1 条：**Linux 主机基础巡检**（编排模式、两个 script 步骤：主机与系统信息、资源使用检查；无组件依赖、只读安全，可作为真机验收任务）。

## 3. 验收脚本与全链路结果

- 新增/扩展 spec：`frontend/tests/smoke/business/acceptance/ops-acceptance-115.spec.ts`
- 配置：`frontend/playwright.acceptance.config.ts`
- 命令：`cd frontend && npm run test:smoke:business:acceptance-115`（runner 在 5174 启动临时 Vite 并对齐 `PANTHEON_WEB_BASE_URL`，要求本地后端 8080 与 `.env.local` 中 `ACCEPT_*` 目标配置）。
- 最终在清库重启后的干净数据库上执行一次：**1 passed (1.3m)**，输出见 `acceptance-run.log`，机器可读摘要见 `acceptance-summary.json`（`runId=acceptance-115-1797590174965`）。

验收覆盖与结果：

1. **健康与登录**：`/healthz` 200，admin 登录与 `/auth/me` 成功。
2. **种子目录**：校验 7 个固定组件包与 8 个模板存在、固定模式/模板代码正确、巡检模板 2 个 script 步骤、Nginx 模板默认参数与步骤绑定正确。
3. **CMDB（115 真机）**：登记 115 主机；首次真实 SSH 采集自动固定主机指纹；错误指纹采集被拒绝且 `stateVersion`/指纹未变化；再用正确指纹采集成功并写入真实 OS/内核/CPU/内存/磁盘信息；主机置为 online。
4. **CMDB 标签管理**：创建验收标签 `acceptance_tier` 后通过 `PUT` 更新为 `web`/`api`/`batch` 选项与更新说明并校验 options；为 115 主机写入 `env=prod` 与 `acceptance_tier=web`；按标签过滤主机命中该主机；另创建临时标签并 `DELETE` 后确认列表不再返回，保留主标签 `id=7`。
5. **CMDB 主机分组**：创建主机分组 `115 验收主机分组`（条件 `acceptance_tier eq web`）后通过 `PUT` 更新说明并校验成员数/聚合成员数与分组条件；分组详情成员接口包含 115 主机；主机详情的 `matchedGroups` 反向命中该分组；另创建临时分组并 `DELETE` 后确认列表不再返回，保留主分组 `id=1`。
6. **BizScope 主机绑定**：创建验收业务域 `acceptance-115`；在干净库上显式执行“绑定 → 主机/列表校验 → 解绑 → 主机 `businessScopeId=0` 且可用主机列表重新包含 115 → 重新绑定 → 已绑定列表/可用主机排除/业务域详情 `hostCount` 校验”闭环，并断言 `bound`/`unbound` 返回标记。
7. **BizScope 环境管理**：保留环境 `prod`（`115 验收生产环境`，envType `prod`，active）；验证停用后 `activeOnly` options 排除、重新启用后 options 包含；创建/删除临时环境 `acceptance-temp-delete` 验证删除流程。空库执行时捕获到“存在环境定义时服务实例环境编码必须为已定义编码”，因此保留环境使用与集群/服务实例一致的 `prod` 编码，随后清库重跑通过。
8. **BizScope 与凭据**：创建加密 SSH 凭据（响应与列表中无 secret 回显）；通过凭据采集并保存默认凭据。
9. **服务目录**：创建应用 `acceptance-115-app` / 服务 `acceptance-115-svc` / VM 实例（绑定 115 主机与业务域）。
10. **Deploy**：用种子模板“Linux 主机基础巡检”创建并执行真实 SSH 任务（关联服务实例）；预览签发 `intentVersion` 后启动，任务成功，stdout 含真实主机信息与资源指标（CPU=4、内存约 3000/3916MB、磁盘 27%）。
11. **文件分发**：本地存储上传验收文本文件、列表可检索、下载内容逐字节一致，保留文件供查看。
12. **Kubernetes**：登记真实 115 k3s 集群并同步（healthy、`v1.37.2+k3s1`、1/1 ready node）；创建并绑定命名空间 `pantheon-acceptance`，授予 impersonated subject 命名空间内 `view` RoleBinding；通过 kubectl 创建 Deployment `acceptance-demo`（1/1）、ClusterIP Service `acceptance-demo-svc` 与 Ingress `acceptance-web`；通过产品 API 读取 workloads（含未指定 namespace 的跨可读命名空间列表）、pods/events/YAML、ConfigMap、services（显式 namespace 与未指定 namespace 均通过）并同步/读取 Ingress；保留命名空间资源供 UI 查看。
13. **监控中心**：创建 115 Prometheus 数据源（`http://<target>:9090`）并验证 healthy；`/query-fields` catalog 通过；instant `up` 返回 vector 2 条；range `up` 返回 matrix 2 series；labels 66 个且含 `__name__`，metric names 476 个；创建绑定 115 主机的监控目标（node_exporter 9100）与告警规则 `115 节点不可达告警（验收）`（`up == 0`，warning，启用）。
14. **工作区菜单切换**：在 `/dashboard`（系统管理）校验侧栏只显示系统工作区菜单（工作台/访问控制/组织架构/安全审计/低代码平台/平台配置，不含 CMDB/Kubernetes/运维工作台）；点击“运维控制台”跳转 `/ops/workbench` 并验证侧栏切换为业务菜单（CMDB/业务域/服务目录/安装部署/文件分发/Kubernetes/可观测/运维工作台，不含系统菜单）；切回“系统管理”回到 `/dashboard` 且菜单恢复。
15. **UI 渲染验证**：使用同一登录会话归档 22 张 1440 桌面截图：工作区切换 2 张、CMDB 主机/分组/标签 3 张、BizScope 详情/主机绑定/环境管理 3 张、Deploy 4 张、服务实例/文件库 2 张、K8s 集群/工作负载/服务/Ingress/存储 5 张、可观测监控/数据源/告警 3 张；截图前对页面文本中的目标主机地址与凭据做 DOM 掩码。K8s 工作负载/服务/Ingress/存储页断言无 `k8s.rbac.permission_denied` 与加载失败文案。渲染检查同时确认此前修复的 Deploy `jdk_systemd`/`prometheus_systemd` 标签与告警中心空态 key 生效。

保留的验收数据（最终清库后单次运行，每类主数据 1 条）：

- `biz_deploy_package=7`、`biz_deploy_template=8`、`biz_deploy_template_step=9`
- 主机 `id=1`（`115 真机`，online/reachable，标签 `env=prod`/`acceptance_tier=web`，绑定 scope `id=1`，默认凭据 `id=1`）
- CMDB 标签 `acceptance_tier`（`id=7`，选项 `web/api/batch`，更新说明见库）、主机分组 `id=1`（`115 验收主机分组`，成员 1，更新说明见库）；临时删除标签/分组仅保留软删除历史记录
- 业务域 `id=1`、环境 `prod`（`id=1`，active，名称 `115 验收生产环境`；临时删除环境 `acceptance-temp-delete` 仅保留软删除记录）、凭据 `id=1`、应用/服务/实例 `id=1`
- 部署任务 `id=1`（模板 `id=8`，orchestrated，success）
- 文件分发文件 `id=1`（下载校验通过）
- K8s 集群 `id=1`、命名空间绑定 `id=1`、Ingress 快照 `id=1`；集群内资源 `pantheon-acceptance/{deployment acceptance-demo, service acceptance-demo-svc, ingress acceptance-web, configmap acceptance-info, rolebinding acceptance-viewer}`
- 可观测数据源 `id=1`（115 真机 Prometheus，healthy）、监控目标 `id=1`、告警规则 `id=1`

## 4. 代码改动

- 后端（Deploy）：`deploy.go` 在模块注册后调用 `SeedDefaultCatalog`；新增 `deploy_default_seed.go`、`default_catalog_seed.json`、`deploy_default_seed_test.go`。启动 seed 失败记录 warning 而不影响已存在业务；测试锁定 7/8/9 条记录、重复 seed 不重复、不覆盖人工修改、巡检模板可创建任务、Redis 模板参数校验通过、MySQL 密钥参数声明存在。
- 后端（K8s）：`backend/modules/business/k8s/service/service.go` 的 `ListWithContext` 在未指定 namespace 时先读取可读命名空间绑定并逐个命名空间查询 Service，避免 impersonated 凭据只有 namespace-scoped RBAC 时发起 cluster-wide list 触发 403；新增 `TestK8sServiceListScopesProviderRequestsToReadableNamespaces` 回归测试，锁定 provider 只收到命名空间级请求。
- 前端（共享壳层，已在 Base 工作树同步修复）：`frontend/src/core/workspace/registry.ts` 新增 `filterMenuTreeByMatchPaths` / `filterMenuTreeByWorkspace`；`useLayoutMenu.tsx` 将工作区菜单树与“全工作区可访问树”分离并返回；`AppLayout.tsx` 按当前路径所属 workspace 的 `matchPaths` 过滤侧栏/命令面板菜单，同时保留跨工作区可访问性判定；`useLayoutMenu.test.tsx` 新增 3 条工作区过滤单测。
- 前端（Deploy/i18n）：Deploy 目录默认版本对齐仓库资产：Nginx `1.31.9`、Redis `7.4.12`；5 个 Deploy locale 增加 `jdk_systemd`/`prometheus_systemd` 标签并重新生成 5 个 `frontend/src/i18n/resources/business/*.ts` fallback；`AlertCenterPanels.tsx` 修正空态 i18n key 为 `business.observability.alertRecord.empty`。
- 验收与文档：扩展 `ops-acceptance-115.spec.ts` 覆盖 CMDB 分组/标签、BizScope 主机绑定/环境管理、工作区菜单切换、K8s workload/service/ingress 页面与 22 张截图；更新 `frontend/tests/smoke/README.md`、`docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN*.md`、任务包与证据。

## 5. 验证命令与结果

- 清库与重建：`node D:/workspace/go/pantheon-platform/.tmp/reset-db.cjs`（旧库备份到 `.tmp/db-backup/`，`tables_after_reset=0`）；`go build -o .../pantheon-ops-server.exe ./cmd/server`（BUILD_OK）；隐藏启动后端并等待 `/api/v1/health` 200。
- 验收 E2E：`cd frontend && npm run test:smoke:business:acceptance-115` → **1 passed (1.3m)**（干净数据库最终运行，含标签/分组更新与临时删除、主机显式解绑/重绑闭环；此前非干净库复跑一次通过 2.8m，随后清库再次通过）。
- 后端 Go：`go test ./modules/business/k8s/service -run 'TestK8sServiceListScopesProviderRequestsToReadableNamespaces|TestK8sServiceMutationAdmissionBeforeProvider|TestK8sServiceMutationCanceledBeforeProvider' -count=1` → PASS；Deploy 种子/固定模板定向测试此前 PASS（改动后未触碰 deploy 代码）。
- 前端静态门禁：目标文件 ESLint 0；`npm run type-check` PASS；`check:i18n-hardcode`、`check:i18n-generated-scope`、`audit:i18n-locales`、`check:smoke-coverage-contract`、`check:smoke-web-base` 通过；`npx vitest run tests/unit/core/layout/useLayoutMenu.test.tsx` → 12 passed（新增工作区过滤 3 条通过）。
- Base 工作树（sibling `pantheon-base`）：同 3 个共享文件及单测修复，目标文件 ESLint 通过；`npx vitest run tests/unit/core/layout/useLayoutMenu.test.tsx` → 12 passed。
- Ops 契约：`check:business-overlay` OK（55 paths）；`check:business-boundaries` PASS；`check:shared-drift` 预期报告 3 个 `DRIFT_MODIFIED`（`AppLayout.tsx`/`useLayoutMenu.tsx`/`registry.ts`），见下节显式延期 gap。
- Harness 门禁：`check:structure`、`check:encoding`、`check:docs-frontmatter`、`check:task-packet`、`check-evidence`、`check-review --strict`、method consumption、证据泄漏扫描（目标地址/密码/Token 扫描 `leak_count=0`）。
- 运行时状态：最终后端 8080 与前端 5173 保持运行；`GET /api/v1/health` 200；`GET /business/k8s/clusters/1/services` 无 namespace 返回 200（total=1），Ingress 列表 total=1，BizScope 环境列表 total=1。

## 6. 视觉评审（Impeccable）

- 审查面：运营后台（admin/data table/workbench）— 工作区壳层、CMDB、BizScope、安装部署、服务目录、文件分发、Kubernetes、可观测中心。
- 视口：1440×900 桌面浅色工作台，共 22 张截图归档。
- 已检查关键页面：工作区系统/运维两张截图确认侧栏菜单随切换更新；CMDB 主机/分组/标签；BizScope 详情（绑定主机 + 环境定义）、主机绑定、环境管理；Deploy 组件/模板/任务/任务详情；服务实例/文件库；K8s 集群/工作负载/服务/Ingress/存储（无权限失败文案）；可观测监控目标/数据源/告警规则。
- 结论：新增页面正常呈现保留数据，中文文案无原始 i18n key，K8s 服务页在“全部命名空间”下正常显示 `acceptance-demo-svc` 且无加载/权限错误。既有观察：K8s 集群列表在 1440 宽度下部分表头/列较拥挤、Deploy 任务列表“任务动作”表头有截断；不在本次验收中做全局表格重构。

## 7. 已知限制/显式说明

- **共享壳层修复的 Base release 同步显式延期**：工作区菜单过滤属于 Base 所有共享壳层行为。已在 sibling `pantheon-base` 工作树完成同一代码修复并通过 Vitest/ESLint，并按维护者要求创建本地提交 `36607d6b8cc62815e27166badaa31285041cd8fe`；因未执行 push/发布且官方 foundation release 需要维护者发布，Ops 尚未消费新 release，当前 Ops 工作树镜像这 3 个共享文件用于运行态验收。`check:shared-drift` 因此报告 3 个 `DRIFT_MODIFIED`；待 Base 发布下一正式 release 后，通过官方 `fetch:base-release` + `rebuild:from-base` 同步并移除临时镜像。Owner: 维护者/Base release。
- **监控目标探活未执行真机端口探测**：115 node_exporter 9100 在 115 本机监听，但本机工作站到 9100 的出站访问被网络策略阻断；验收验证目标注册与 UI 展示，Prometheus 9090 数据源真实连通与查询全部通过。目标状态显示 `unknown`。
- **未执行真实组件安装**：本次不替换/重启 115 上既有 Nginx/Redis/Prometheus 服务，只执行只读巡检模板；7 个固定组件模板的参数、绑定与安全校验由单元/种子测试与 UI 列表验证。MySQL 组件因仓库不提供离线包保持停用，需维护者上传离线包/配置下载地址后再启用。
- **115 持久数据**：在 115 k3s 的 `pantheon-acceptance` 命名空间保留了 1 副本演示 Deployment、ClusterIP Service、Ingress、ConfigMap 与 RoleBinding，供 Kubernetes 页面视觉确认；不再需要时可删除该命名空间或通过页面删除集群/命名空间。
- **截图状态**：归档截图为桌面 1440 浅色；移动端/暗色/异常态未重复截图，沿用既有 UI smoke/visual 基线。
- **P2 follow-up（评审登记）**：K8s workload/ingress 读路径仍沿用既有 `GetClientset` + 应用层可读命名空间过滤（未改为 request-scoped impersonation 的逐命名空间 provider 请求）；Service 列表按命名空间查询遇到单个失效绑定时仍 fail-closed 返回错误；截图掩码仅覆盖 DOM 文本节点（当前 22 张 PNG 与证据泄漏扫描均干净）。这些不属于本次用户缺陷修复范围，记录为后续安全/视觉容器加固项。
- **本地提交/无推送 PR**：按维护者要求已在 `pantheon-base`（`36607d6b8cc62815e27166badaa31285041cd8fe`）与 `pantheon-ops` 创建本地提交；未执行 git push、PR 或合并。Base 中与本任务无关的既有后端上传配置改动（`setting_handler.go`、`upload/service.go`、`service_test.go`）仍留在工作区未提交。
