# T20 摘要 — 服务实例到部署的前端入口与完整分页

- 状态：in-progress（前端代码级闭合；浏览器 smoke 与渲染证据未执行）
- 候选：`b61bcd0d` + 本包工作树（同一工作树还含 T05 凭据范围改动）；foundation `pantheon-base-v0.18.9`
- 来源发现：DEP-002

## 事实更正（开工核实）

- 计划中的 `ServiceInstanceList.tsx`（`pageSize: 100`、`pagination={false}`）**未在任何注册表登记**，实际入口是 `ServiceCatalog` 的“服务实例”tab（`/business/service-catalog/instances`），该 tab 早已使用服务端分页（既有 smoke 覆盖 125 条、第 6 页编辑）。因此 S3 的“去掉 100 条硬上限”无对象可改，改为补齐该 tab 的筛选与部署入口。
- 分页上限方案选择 **(a)**：前端 `pageSize` 不超过 100，保持 service 包 `normalizePage` 现状，不改共享分页行为，不引入行为变更测试。

## 已交付

### S2 前端 API 类型

- `service/api.ts`：`getServiceInstanceList` 参数补 `environment` / `targetType` / `status`；`ServiceInstanceRow` 补后端已返回的 `applicationId` / `applicationCode` / `businessScopeId`。
- `deploy/api.ts`：`DeployTaskRow` 补 `serviceId` / `serviceInstanceId` / `serviceName` / `serviceInstanceName`（后端 DTO 早已返回）；`DeployTaskPayload` 补可选的 `serviceId` / `serviceInstanceId`（`CreateTaskRequest` 早已接受）。

### S3 实例列表筛选与分页

- 实例 tab 增加环境、目标类型、状态三个筛选（`allowClear`），筛选变化重置到第 1 页；`CatalogTabPanel` 新增 `filters` / `filtersActive`，清空全部同时清筛选。
- 从 URL `?serviceId=` 进入时把实例查询初始化为该服务的实例，供任务详情回链使用。
- 服务端分页保持不变；未新增前端关键字搜索（后端 `InstanceQuery` 无关键字，需连表服务名，本包不做）。

### S4 实例行“部署”入口

- 实例行新增“部署”操作，仅在拥有 `business:deploy:task:create` 时显示；点击导航到 `/business/deploy/tasks?createFor=service-instance&serviceId=…&serviceInstanceId=…&businessScopeId=…&hostId=…&serviceName=…`。
- `DeployTaskList` 消费一次性创建意图：打开既有创建弹窗（未复制表单、未抽取 1556 行组件），绑定服务/实例，预填业务域与目标主机意图，生成默认任务名，然后清除意图参数。
- 创建提交时把 `serviceId` / `serviceInstanceId` 一并写入 payload；后端已有的任务-实例关联生效。
- 目标仍需操作员点“解析目标”确认后再提交：预填的是主机意图，不伪造 `scopeVersion` / `targetSelection`。

### S5 回链

- 任务详情概览新增“所属服务”“服务实例”两项；所属服务是可点击链接，跳到 `/business/service-catalog/instances?serviceId=…`。
- 实例 → 任务的入口即 S4 的部署动作；实例“最近任务/终态”视图未做（实例详情页不存在，见 gap）。

### S6 i18n

- 新增 9 个 key（部署动作、三个筛选标签、实例启停状态、实例部署默认名、所属服务、服务实例），补齐 zh-CN / en-US / fr-FR / ja-JP / ko-KR；deploy 模块 `locales/*.json` 同步三个 task key。

## 验证

- `tsc -b` 通过（exit 0）。
- 改动文件 ESLint 0 error 0 warning。
- `npm run build` 通过，含全部 prebuild 门禁（菜单契约、i18n 硬编码、i18n 生成作用域、UI 契约、SearchToolbar 契约、important 预算、页面准入、smoke 覆盖契约、导入路径大小写）。
- locale JSON 解析通过。

## 未关闭项

1. 无浏览器 smoke：`test:smoke:business:service` / `:deploy` 需要后端 + 种子库，本会话未提供；“实例→预览→启动→终态/日志”主路径未端到端验证。
2. 无 1440px / 390px 渲染证据，loading/empty/error/forbidden/submitting 状态未截图。
3. 部署任务无 `environment` 字段（后端 schema 无此列），计划中的“预填环境”无法实现；只预填业务域与主机意图。这是契约缺口，不在前端伪造。
4. 实例详情页不存在：`/business/service-catalog/instances` 是列表，无 `:id` 详情路由，因此“实例详情展示最近任务与终态”未实现，只做到列表行发起部署 + 任务详情回链。
5. 后端 `deploy` 整包在默认 10 分钟超时下仍失败（既有 gap，与本包无关，见 STATUS.md）。
