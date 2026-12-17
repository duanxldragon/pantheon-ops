# Pantheon Ops 本地开发环境 + 115 真机从 CMDB 开始功能验证总结

Date: 2026-12-17
Repository: `pantheon-ops`
Task: `2026-12-17-ops-live-runtime-verification-115`
Candidate: main `f9d7bc0eea9b1f1273e774bd598cf6893fd2fe68`, `VERSION=0.26.1`, Foundation `pantheon-base-v0.26.1` (`bb295111d4b20337fbd1b4d4376b6f95978bb8a8`)
Environment: local dev backend `127.0.0.1:8080` + local MySQL/Redis + local Vite/smoke runner + real machine 115 as SSH target
Result: **PASS**（10/10 live API cases PASS；cleanup 11 actions / 0 gaps；CMDB UI 10/10 PASS；rendered evidence 1/1 PASS；reusable K8s live 1/1 PASS；reusable Observability Prometheus live 1/1 PASS；observability/service/k8s/deploy-api smoke 全部 PASS）

## 1. 验证范围与约束

- 从 CMDB 开始验证 pantheon-ops 业务功能，使用本地开发栈与 115 真机 SSH 目标，不修改任何产品源码/API/权限/菜单/i18n/数据库迁移/契约。
- 凭据统一从 `.env.local` 读取；证据与截图不包含密码、Token、SSH 目标 IP 或私钥路径；截图前对页面文本中的 IPv4 做了掩码。
- 测试数据使用唯一 `live115-*` / `k8s-live-*` 标识创建并在结束时全部清理；不删除/修改既有非本任务数据。
- 真机 K8s 与 Prometheus 验证已固化为仓库内 Playwright live smoke specs（`frontend/tests/smoke/business/k8s/k8s-live.spec.ts`、`frontend/tests/smoke/business/observability-live.spec.ts`）及公共环境读取 helper（`frontend/tests/smoke/helpers/live-env.ts`），后续可重复执行；不再使用临时 Python 探测脚本。

## 2. 本地环境与 115 预检

- 后端 `/healthz` HTTP 200 / `status=ok`；admin 登录 HTTP 200 / code 200，返回 access、refresh、csrf 三个 cookie（CSRF 长度 64）。
- CMDB 已登记 115 目标主机（id `1`，hostname `火山开发服务器`，linux，Ubuntu 24.04 LTS，4 核 / 3.8 GB 内存 / 40 GB 磁盘）可被列表与详情查询。
- 115 真机 SSH 连通成功：`Linux 6.8.0-138-generic x86_64`；远端存在 `/usr/bin/curl`、`k3s` 服务 `active`、`/usr/local/bin/kubectl`；Node Exporter 端口/路径配置存在。
- 本地 `.env.local` 已配置被忽略的本地 kubeconfig 路径与 API server 地址供 opt-in K8s live spec 使用；内容不进入证据、测试断言错误文本或提交。可访问的 115 k3s API 与 kubectl 已实测可用。

## 3. CMDB 及下游真实链路（live-result.json，10/10 PASS）

| #   | 用例                                                             | 结果 | 关键证据                                                                                                                                                                                                                                     |
| --- | ---------------------------------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `preflight` 本地后端/登录/CMDB/115 SSH 预检                      | PASS | health 200；login code 200；3 cookies；SSH 115 ok；目标主机已存在且 id=1                                                                                                                                                                     |
| 2   | `cmdb-collect-wrong-fingerprint` 错误指纹拒绝且无副作用          | PASS | HTTP 200 / envelope code 500 `cmdbhost.ssh_host_key_mismatch`；`stateVersion` 14→14；连通性/指纹未变；无密码回显                                                                                                                             |
| 3   | `cmdb-collect-real-115` 正确指纹真实 SSH 采集                    | PASS | code 200；Ubuntu 24.04 LTS；4 cores / 3.8 GB / 40 GB；connectivity `reachable`；指纹匹配；`stateVersion` 14→15；无密码回显                                                                                                                   |
| 4   | `cmdb-host-crud-and-group` 主机 CRUD + 标签组                    | PASS | 创建/列表/更新/详情/删除与标签条件组创建/成员/更新/删除全部 code 200；标签匹配主机出现在组成员                                                                                                                                               |
| 5   | `bizscope-credential-collect` BizScope + 加密凭据 + 凭据采集     | PASS | 绑定 115 主机到测试 scope 成功；凭据响应仅元数据、无 secret 字段/回显；`saveDefaultCredential=true` 凭据采集 code 200、默认凭据 ID 匹配、指纹匹配、无密码回显                                                                                |
| 6   | `service-catalog-115-instance` 应用/服务/VM 实例                 | PASS | 在测试 scope 下创建应用、服务（runtimeType=vm）与实例（targetType=vm, hostId=1, environment=prod, desiredVersion=1.0.0）；列表/详情 200                                                                                                      |
| 7   | `deploy-ssh-real-115-install` 真实 SSH 部署任务                  | PASS | 包与 SSH 任务创建、预览（targetCount=1、intentVersion 签发）与启动均 200；任务 `success`，主机执行 `success`，stdout 含无害 `echo live115-...-install-ok` 标记；trace phases `start/connect/step_start/script/step_success/writeback/result` |
| 8   | `deploy-ssh-real-115-uninstall-cleanup` host-only uninstall 清理 | PASS | 在 115 真机执行无害 `echo ...-uninstall-ok` 成功，主机临时 installed component 被移除（残留组件列表为空）                                                                                                                                    |
| 9   | `filedist-local-upload-download-delete` 文件分发本地存储         | PASS | 上传 73 bytes 文本至 local-default storage；列表可检索；下载 HTTP 200 内容完全一致；删除 code 200                                                                                                                                            |
| 10  | `observability-datasource-test-query` 可观测数据源               | PASS | 现有 Prometheus datasource 列表与 `/test` 返回 code 200 / healthy=true；PromQL `up`（relative 15m，limit 100）返回 code 200 / status success / resultType vector / 2 条 `up=1` 指标                                                          |

## 4. 清理与残留复核

- 清理动作 11 项全部成功（uninstall/install task、package、service instance、service、application、unbind 115 主机、deploy credential、bizscope、host group、fake host；上传文件在用例内已删除），cleanup gaps = 0。
- 115 目标主机残留：`businessScopeId=0`、`defaultCredentialRefId=0`、`installedComponents=[]`、`status=pending`、`lifecycleState=pending`、`connectivityState=reachable`。
- 无 `live115-*` 命名的主机/业务域/任务/文件残留；既有无关本地数据未删除（既有 bizscope 总数 30 为本地历史数据，不在本次任务范围）。
- 首次测试中 host-only uninstall 因 115 主机当时未处于 online 状态返回 `business.deploy.task.targetStatusMismatch`，以及 service-linked uninstall 触发 `business.service.state_invalid`（已停止实例不可再次 stop/uninstall）；最终采用 host-only uninstall 验证成功，并将首次尝试说明为接口状态前置条件观察，不作为产品阻断缺陷。
- 可复用 K8s live spec 每次在 finally 删除临时 namespace（等待删除完成）、cluster 与 BizScope；连续执行完成后的额外复核显示 115 上 `k8s-live-*` namespace 残留 0、临时 `live-verify*` RoleBinding 残留 0，未创建任何 Pantheon 管理的 ClusterRoleBinding。最终通过运行的 summary 记录 `namespaceDeleted=true`、`clusterDeleted=true`、`scopeDeleted=true`。

## 5. UI Smoke 与渲染证据

- `npm run test:smoke:business:cmdb`：**10 passed (43.8s)**，覆盖 CMDB 主机列表/详情/关系/分组/业务域绑定解绑/标签管理/移动端视口/业务 API 生命周期；0 console error；0 裸 i18n key。
- 自定义 Playwright 渲染验证（临时 spec，运行后已移除）：**1 passed (10.8s)**，通过真实 admin 登录加载 CMDB 主机列表与真实 115 主机详情，断言无裸 i18n key、无 console error、移动端无横向滚动；渲染前对 DOM 文本中的 IPv4 掩码。证据文件：
  - `ui/cmdb-host-list-1440-light.png`
  - `ui/cmdb-host-115-detail-1440-light.png`
  - `ui/cmdb-host-115-detail-1440-dark.png`
  - `ui/cmdb-host-115-detail-390-light.png`
- 关联业务 smoke 套件（本地 dev backend + runner 托管 Vite + fixture 清理）：
  - `test:smoke:business:observability`：**5 passed (42.2s，最终复跑；首次 5 passed / 42.4s)**（监控/日志/可观测性及 filedist 页面）
  - `test:smoke:business:service`：**22 passed (3.4m)**（服务目录 22 项）
  - `test:smoke:business:k8s`：**20 passed (2.3m，最终复跑；首次 20 passed / 1.4m)**（K8s/ArgoCD UI 20 项）
  - `test:smoke:business:deploy:api`：**5 passed (6.7s)**（部署 API 5 项）
- Impeccable 视觉检查摘要：操作型 CMDB 后台页面密而不乱、表格/筛选/操作层级清晰、语义状态与对比度正常；桌面 1440 Light/Dark 与移动 390 Light 均无横向溢出、无文本截断/重叠报警；截图仅覆盖已存在的正常/实际数据状态，loading/empty/error/forbidden 等状态本任务未新增状态探针，依赖既有 smoke 覆盖结论，记录为未重复验证项。

## 6. 可复用 Live Smoke Specs：真实 K8s 集群 + Prometheus 监控

### 6.1 真实 K8s live spec（`frontend/tests/smoke/business/k8s/k8s-live.spec.ts`）

- 命令：`cd frontend && npm run test:smoke:business:k8s:live`（opt-in：未配置 kubeconfig path/base64 时由 Playwright `test.skip` 跳过，不产生副作用）。
- 配置入口：`.env.local` 或进程环境中的 kubeconfig 路径（`PANTHEON_LIVE_K8S_KUBECONFIG_PATH` / `ACCEPT_K8S_KUBECONFIG_PATH`，或 base64 形式 `PANTHEON_LIVE_K8S_KUBECONFIG_BASE64`）与 API server 重写地址（`PANTHEON_LIVE_K8S_API_SERVER` / `ACCEPT_K8S_API_SERVER`）。helper 仅在内存中重写 kubeconfig 的全部 server 字段，不输出 kubeconfig 内容；base64-only 模式在 Playwright 输出目录临时物化 kubeconfig 并在 finally 删除；kubectl 错误文本经脱敏（mask kubeconfig 路径/API server/IPv4）；测试断言创建集群响应不包含 `client-key-data` / `certificate-authority-data` / `client-certificate-data`。
- 结果：**1 passed (16.2s；测试耗时 15.3s)**；Playwright 原始测试 summary 已归档为 `raw-k8s-live-summary.json`（`runId=k8s-live-1797469845898`），与清理复核合并规范化为 `live-smoke-summary.json`。
- 覆盖链路：admin 登录 + `/auth/me` → 创建唯一临时 BizScope 与带 `businessScopeId` 的真实 cluster → 同步 cluster 并校验凭证元数据 active、节点/Pod 统计与版本 → 读取真实 nodes（Ready、kubeletVersion、OS） → 创建带 ownership/scope/environment 的临时 namespace（含 allowedActions） → 在临时 namespace 内用 kubectl 创建临时 RoleBinding 授予服务端派生 impersonated subject 只读 `view` 权限 → 创建临时 Deployment（rollout status 成功）与 ClusterIP Service → 通过产品 API 读取并断言：
  - workloads：`total=1`、Deployment readyReplicas≥1；
  - pods：`total=1`；
  - events：`total=6`；
  - workload YAML：含 `apiVersion`，长度 1926 bytes；
  - ConfigMap：产品 API 创建成功（2 个 key），list 与 detail 均可读取且 detail 值一致；
  - Service：list 与 detail 均返回创建的 ClusterIP Service（1 个 port）。
- 真实数据：cluster `healthy`、version `v1.37.2+k3s1`、1 node / 1 ready node、24 pods / 21 running pods；凭证版本 1 / active。
- 清理：删除临时 namespace（产品 API delete 后 kubectl wait 删除完成）→ 删除 cluster 并断言列表不可见 → 删除 BizScope（校验 envelope code 200 / deleted=true）；`finally` 兜底清理并删除可能生成的临时 kubeconfig 文件。summary 记录三项 cleanup 全部 true，清理后复核 `k8s-live-*` namespace 残留 0、`live-verify*` RoleBinding 残留 0、临时 kubeconfig 残留 0。

### 6.2 真实 Prometheus live spec（`frontend/tests/smoke/business/observability-live.spec.ts`）

- 命令：`cd frontend && npm run test:smoke:business:observability:live`（显式 live smoke，要求本地后端可达；自动发现健康 Prometheus datasource，若未找到则 `test.skip`）。
- 配置入口：自动发现既有健康 Prometheus datasource（或用 `PANTHEON_LIVE_OBSERVABILITY_DATASOURCE_ID` / `ACCEPT_OBSERVABILITY_DATASOURCE_ID` 指定 id）；不输出 datasource URL 或 auth token。
- 结果：**1 passed (4.1s；测试耗时 3.1s)**；Playwright 原始测试 summary 已归档为 `raw-observability-live-summary.json`（`runId=obs-live-1797469823205`），与清理复核合并规范化为 `live-smoke-summary.json`。
- 覆盖链路与真实结果：datasource id=1（name `测试监控`，type `prometheus`，status `healthy`）；`/test` 返回 `healthy=true`；`/query-fields` catalog `sourceKind=prometheus`、`fieldCount=1`、`resultModes=["table"]`；instant query `up`（relative 15m，limit 100）返回 `status=success`、`resultType=vector`、2 条结果；range query `up`（15m，step 60s）返回 `status=success`、`resultType=matrix`、2 条 series、单 series 最多 16 点；`/labels` 返回 66 个 label 且包含 `__name__`；`/label-values?label=__name__` 返回 476 个 metric name。

### 6.3 新增测试资产与验证边界

- 新增/修改均为测试与证据文件：`frontend/tests/smoke/business/k8s/k8s-live.spec.ts`、`frontend/tests/smoke/business/observability-live.spec.ts`、`frontend/tests/smoke/helpers/live-env.ts`、`frontend/package.json`（新增两个 `test:smoke:business:*:live` scripts）、`frontend/tests/smoke/README.md`（补充 smoke coverage matrix/entry map）；无 `frontend/src/**` 或 `backend/**` 产品源码改动。
- 静态与契约检查：`cd frontend && npx eslint tests/smoke/business/k8s/k8s-live.spec.ts tests/smoke/business/observability-live.spec.ts tests/smoke/helpers/live-env.ts` 通过（0 输出）；`cd frontend && npm run type-check`（`tsc -b`）通过；`npm run check:smoke-coverage-contract`（50 smoke specs / 32 script entries）、`npm run check:smoke-web-base`（118 files）通过。

## 7. 未覆盖/显式说明

- K8s live spec 要求本地已安装 `kubectl`（用于临时 Deployment/Service 与临时 namespace RoleBinding fixture）；产品 API 当前不提供临时 workload 创建，因此 workload/Pods/Events/YAML 的真实读取通过 kubectl 创建临时 workload 后经产品 API 读取验证；临时资源全部清理。
- 真实 K8s 读取依赖 ownership binding：cluster 必须带非 0 `businessScopeId`，且 namespace binding 与 cluster scope/environment 一致；cluster `BusinessScopeID=0` 时产品 API 按设计返回空可读命名空间/空列表。临时 namespace 无法反向绑定既有 `kube-system` 等既有 namespace，因此本次验证在临时 namespace 进行，未修改既有 namespace 绑定。
- 真实 K8s Service 读取路径运行观察：服务端为 K8s 请求注入 impersonation identity（`pantheon:t0:u1`）；无任何 K8s RBAC 绑定时 service list 返回 403 `k8s.rbac.permission_denied`（此时 configmap/workload 等 handler 未携带 request identity 的路径仍可读）。live spec 通过产品权限路径的等效做法——在临时 namespace 内创建只读 `view` RoleBinding 给该 impersonated subject 后发现 service list/detail 正常；测试不修改产品权限实现，该上下文/权限一致性差异作为运行观察记录，不在本“无产品源码改动”任务内修复。
- `ACCEPT_PROMETHEUS_URL` / `ACCEPT_LOKI_URL` / `ACCEPT_TEMPO_URL` / `ACCEPT_ARGOCD_URL` 仍为空；Observability 使用本地既有健康 Prometheus datasource（id=1）完成真实连接测试、catalog、instant/range query、labels/label-values 验证。
- 本轮 CMDB + 下游业务链路（SSH install/uninstall/FileDist 等）证据由本地开发环境上的真机验证产生；可重复执行的仓库内覆盖为既有 CMDB UI/API smoke 与新增 K8s/Observability live specs（后者为 opt-in 真机 live）。测试数据与真机残留已复核清理。
- 本任务只新增任务/证据文件、测试 specs/helper、`frontend/package.json` live scripts 与 `frontend/tests/smoke/README.md` 覆盖矩阵/入口说明，无产品源码改动；没有向 115 写入持久文件或修改持久配置，仅执行无害 `echo` 标记、只读探测及可清理临时命名空间内资源。
- 截图证据限制：PNG 二进制/元数据中无 ASCII IPv4 字符串，截图为预期视口尺寸（列表 1440×900；详情 Light/Dark 1440×2526；移动端 390×3029）；IP 掩码通过截图前 DOM 文本替换实现，像素级 OCR 未独立复核，记录为已知限制。
- 已知非阻断观察：`deploy` 的 service-instance 联动 uninstall 在实例 `observedState=stopped` 时返回 `business.service.state_invalid`，需按状态机先启动/选择合适动作；host-only uninstall 正常。该状态机约束与当前设计一致，记录为验证观察。

## 8. 结论

本地开发环境 + 115 真机从 CMDB 开始的业务功能验证通过：CMDB 真实 SSH 采集与指纹安全、主机 CRUD/分组、BizScope/凭据、Service Catalog、Deploy 真实 SSH 任务、FileDist 与 Observability 查询均实测成功；真实 K8s 集群注册/同步/命名空间绑定与 workload/Pods/Events/YAML/ConfigMap/Service 读取、真实 Prometheus datasource/Range/Instant/Labels 查询已固化为可复用 Playwright live smoke 并通过；UI smoke 与渲染证据齐全，测试数据与真机残留清理干净。**最终判断：PASS（有显式未覆盖说明，无阻断缺陷）。**
