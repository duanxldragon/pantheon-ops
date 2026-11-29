# 业务域与环境工作台

- 更新于 2026-11-28；Ops 工作树（未推送），基线 `main` `ebeeaeb9` + foundation `pantheon-base-v0.19.1`（`7f5cc804`）。
- 依赖包 `2026-11-25-ops-cmdb-asset-relation-views`（T21）已 completed，关系模型与入口复用、未重建。
- 验收口径来自 manifest：①服务目录 / CMDB / 部署同一业务域边界；②切换业务域不残留上一业务域行；③筛选路径仍保持租户隔离。

## 实现

- 后端 `business/service`：三个目录列表（应用 / 服务 / 实例）接受 `businessScopeId` 过滤；服务、实例通过所属应用下推 scope，先套数据域再按 scope 过滤，租户/数据域行为不变。
- 前端服务目录：页面级业务域筛选（URL `?businessScopeId=` 可深链），切换时清空三个查询的行/总数并回第一页；实例环境筛选词表改为读取所选业务域的环境定义，域未定义环境时回退 `dev/test/prod`。
- 前端深链消费：CMDB 主机、环境管理、部署任务读取并保留 `?businessScopeId=`；业务域详情新增“关联视图”（资产主机 / 部署任务）与“环境定义”卡片，目录统计磁贴改为带 scope 深链。
- i18n：5 种语言新增 8 个 key；补齐 filedist 权限 key 的 `permission` 分组 seed 与 zh-CN / en-US fallback（菜单契约门禁由红转绿）。

## 验证

- 真实 MySQL：`go test ./modules/business/service/ ./modules/business/filedist/` 通过。新增 `TestCatalogListsFilterByBusinessScope`（双 scope 各 1 应用/服务/实例，未过滤为 2；租户 B 用同样 scope id 得 0，验证筛选路径的租户隔离）与 `TestCatalogScopeFilterKeepsEnvironmentNarrowing`（scope + env 收窄）。
- 前端：`npm run build`（含 14 项 prebuild 契约检查）通过；`tsc -b`、ESLint（改动文件）、`audit:i18n-locales` 通过。
- 浏览器实机（Vite 5175 → 隔离后端 8090，真实 MySQL `pantheon_deploy_t13b_20261128`）：构造 scope A（41，env dev/prod）与 scope B（42，env sit/uat），各 1 应用 / 1 服务 / 2 实例。
  - 深链 41/42 在应用、服务、实例三个 tab 只显示本域行，另一域 0 泄漏；切换 scope 后旧行不残留。
  - 实例环境下拉只出现本域定义（Development / Production），选择 Production 后行数 2→1。
  - CMDB 主机 `?businessScopeId=41` 仅 2 台本域主机，历史无域主机不出现。
  - 部署任务 `?businessScopeId=41` 显示“当前按业务域 ID 41 筛选”空态；部署 API 返回行全部属于 41。
  - 业务域详情显示关联视图与环境定义（dev/prod 两行、查看全部环境入口）；空态（scope 5）与加载失败态（拦截应用列表请求）均已渲染取证。
  - 1440 与 390 两档截图见 `screens/`；仅 1 条控制台错误为失败态步骤中故意 `route.abort()` 的请求。

## 已知限制

- 实例 `environment` 仍是自由字符串，创建时未校验是否属于域环境定义；本包只统一读取侧词表。`shortcut: 创建侧校验未纳入本包，待实例创建表单收口时升级为域环境校验`。
- 业务域未定义环境时实例筛选回退 `dev/test/prod`，与历史数据兼容但不代表域契约。
- CMDB 主机页的业务域筛选位于高级筛选面板内，深链进入时面板收起，仅显示筛选计数徽标。
- 租户隔离由真实 MySQL 双租户测试覆盖；本轮浏览器实机只用单租户数据。
