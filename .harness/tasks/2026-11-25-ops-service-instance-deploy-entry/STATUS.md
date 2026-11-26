# 服务实例到部署的前端入口与完整分页

- Status: in-progress（前端代码级闭合；浏览器 smoke 与渲染证据未执行）
- Updated: 2026-11-26
- Baseline: be762441；2026-11-26 迁移到 0.19.0 基线（`origin/main` `5a1166c5`，foundation `cc2fe737`）
- Owner: 服务部署闭环负责人
- Priority: P0
- Activation: core
- Dependencies: 无（协同 2026-11-20-ops-service-deploy-business-closure、2026-11-20-ops-deploy-credential-ownership-and-ui）

## Source

2026-11-25 站在用户主路径复核新增。事实依据：评审时 frontend/src/modules/business/deploy 下 serviceId/serviceInstanceId 零引用；ServiceInstanceList.tsx 以 getServiceInstanceList({page:1,pageSize:100}) 加载且 pagination={false}，仅有“同步”操作。后端 service_link.go、ApplyServiceInstanceState 已就绪并有测试。

## Next Atomic Action

S7：在有后端与种子库的环境跑 `test:smoke:business:service` / `:deploy`，补 101+ 实例分页、实例→部署主路径与受限角色隐藏入口的浏览器证据，并产出 1440px/390px 渲染截图。

## Work Breakdown

- [x] S1 后端：TaskQuery 增加 serviceId/serviceInstanceId 过滤并下推到 SQL（deploy_dto.go、deploy_service.go ListTasks，导出复用同一过滤），service 包 InstanceQuery 增加 environment 过滤；补带数据范围的反例测试（越范围调用方得到空结果，不泄露存在性）。状态：已在真实 MySQL 8.0.36 上验证，见下方 S1 验证记录；deploy 整包仍有超时缺口
- [x] S2 前端 API：`getServiceInstanceList` 参数补 `environment`/`targetType`/`status`，`ServiceInstanceRow` 补 `applicationId`/`applicationCode`/`businessScopeId`；`DeployTaskRow` 补 `serviceId`/`serviceInstanceId`/`serviceName`/`serviceInstanceName`，`DeployTaskPayload` 补可选 service 关联字段（后端 DTO 早已返回/接受）
- [x] S3 实例列表：核实后 `ServiceInstanceList.tsx` 未注册，真实页面是 `ServiceCatalog` 实例 tab（已有服务端分页）。补环境/目标类型/状态三个筛选与 `?serviceId=` 初始过滤，保留 reconcile；分页上限选择方案 **(a)**（前端 pageSize 不超 100，保持 service 包 normalizePage 现状）。未加关键字搜索（后端 InstanceQuery 无该字段）
- [x] S4 部署入口：实例行“部署”按 `business:deploy:task:create` 显示，导航到 `/business/deploy/tasks?createFor=service-instance&…`；`DeployTaskList` 消费一次性意图打开既有创建弹窗，预填业务域与目标主机意图、默认任务名并写入 service 关联。**未抽取组件**（用路由意图复用，diff 更小）；主机需操作员点“解析目标”确认，未伪造 targetSelection
- [~] S5 回链：任务详情展示所属服务/实例，所属服务可跳转到该服务的实例列表；实例→任务由 S4 提供。**实例详情页不存在**（只有列表路由），实例侧“最近任务与终态”未实现
- [~] S6 异常路径：五语言 i18n 已补（9 个新 key，含 deploy 模块 locales 三个 task key）；stale 目标、实例并发删除/下线、无权限直调接口的可恢复提示**未实现**
- [ ] S7 测试与证据：smoke 用例与 1440px/390px 渲染证据**未做**（本会话无后端/种子库）。已产出 `tsc -b`、改动文件 ESLint、`npm run build`（含全部 prebuild 门禁）与 locale JSON 解析证据，见 `.harness/evidence/2026-11-25-ops-service-instance-deploy-entry/`

## Evidence

已执行（同日，be762441，本机 Windows）：go test -count=1 ./modules/business/{service,bizscope,cmdb}/... 全部 ok；deploy 的 ServiceLink|ServiceRetire|ServiceReference|Retire 定向测试 ok。仅证明后端既有合同，不含前端入口与浏览器证据。

## 2026-11-25 S1 进度

- 已改：deploy TaskQuery 增加 ServiceID/ServiceInstanceID 并在 ListTasks 下推 SQL（可见性过滤仍在其后执行，过滤只会缩小结果）；service InstanceQuery 增加 Environment（trim 后精确匹配）。
- 已写测试：deploy/task_service_filter_test.go（按实例/服务/组合/不一致/未知/分页总数/导出/越范围调用方不泄露）、service/instance_list_filter_test.go（环境过滤与精确总数）。
- 已验证：gofmt 干净、go vet 与 go build ./modules/business/... 通过；RED 阶段确认过，实现前测试因 TaskQuery 无该字段而编译失败。

## 2026-11-25 S1 验证记录（真实 MySQL 8.0.36，2026-11-25，本机 Windows）

环境：用户重新初始化后的本机 MySQL；`PANTHEON_TEST_DSN` 指向 `pantheon_test` 前缀，测试助手为每个用例建随机库并在结束后删除，不触碰 `pantheon_base`、`pantheon_ops`。口令只经环境变量传入，未写入任何文件。

- 新增测试 通过：`TestListInstancesFiltersByEnvironmentWithExactTotal`（service）、`TestListTasksFiltersByServiceAndInstanceWithinDataScope`（deploy，12 个子用例）。实现前曾确认编译失败（RED）。
- 邻近回归 通过：service、bizscope、cmdb、cmdb/group、cmdb/host、cmdb/label 六个包整包通过。
- deploy 中直接调用 `ListTasks`/`ExportTasks`/`DashboardSummary` 的 9 个测试全部通过（含新增 1 个，约 10.7 秒）。其余测试仅经 helper 间接调用，且本次改动只增加两个默认不触发的可选 WHERE。
- gofmt 干净，go vet 与 go build ./modules/business/... 通过。

## 2026-11-26 前端增量

- 已改：`service/api.ts`、`deploy/api.ts`、`ServiceCatalog.tsx`（实例筛选 + 部署入口 + `?serviceId=` 初始过滤）、`DeployTaskList.tsx`（一次性创建意图 + service 关联 + `initialHostIds`）、`DeployTaskDetail.tsx`（所属服务/实例 + 链接）、五语言 i18n 资源与 deploy `locales/*.json`。
- 已验证：`./node_modules/.bin/tsc -b` exit 0；改动文件 ESLint 0 error 0 warning；`cmd //c "npm run build"` exit 0（全部 prebuild 契约门禁通过，vite build 1.04s）；五个 locale JSON 解析通过。
- 未验证：Playwright smoke、浏览器渲染、真实“实例→预览→启动→终态”链路。

## Known Gaps

- 前端：无浏览器 smoke 与 1440px/390px 渲染证据；S6 异常提示与实例详情回链未做。
- 契约：部署任务无 `environment` 列，环境无法预填；实例无 `:id` 详情路由。
- **deploy 整包：默认超时下无法通过，放宽超时后通过**：-timeout 900s 与 700s 两次均 panic: test timed out，原因是整包耗时超过上限，不是某个测试卡死（超时位置每次不同，已完成测试全部 PASS）。以 -timeout 3000s 重跑（2026-11-25 12:09:02–12:27:58，本机 Windows，真实 MySQL 8.0.36）结果：`ok ... 1131.719s`，251 PASS / 0 FAIL / 2 SKIP，共 681 次测试运行，与包内 253 个测试一致。
- 2 个 SKIP 是 TestDeployLiveVMExecution、TestDeployLiveVMCancellation：需要真实 SSH 目标，本机未提供，**未验证**，不能算入通过。
- 整包耗时约 19 分钟，超过 go test 默认 10 分钟超时。任何沿用默认超时的 CI 或本地命令仍会失败；本包不改测试性能，只记录。是否由本次改动引入未做基线对比，但本次改动只增加两个默认不触发的可选 WHERE 条件，且全部 251 个测试通过。
- 两次强杀各留下 1 个孤儿测试库（pantheon_test_ 前缀），已确认后删除；pantheon_base、pantheon_ops 未受影响，整包复跑后无新增孤儿库。
- 前端入口、浏览器与渲染证据尚未产生。
- 更正：原计划写“后端已支持环境/关键字筛选”不成立，InstanceQuery 原先只有 serviceId/targetType/status；环境过滤已补，关键字筛选需连表服务名，本包不做，S3 只做环境/目标类型/状态筛选。
