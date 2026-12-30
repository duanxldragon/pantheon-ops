# Plan: 2026-12-30-ops-next-301-cmdb-interaction-simplification

1. 审阅主机列表 `CmdbHostList`、主机详情 `CmdbHostDetail`、运维工作台 `CmdbHostWorkbench` 的按钮密度、弹窗嵌套与权限门控，确认既有 smoke 选择器和受限角色断言。
2. 主机列表行操作复用 `SystemRowActions`（`maxInlineActions={1}`）：行内只展示“详情”，编辑/采集配置/删除进入行尾“操作”菜单并保留权限隐藏与删除确认。
3. 主机列表批量操作保留“批量命令/批量巡检”行内按钮，把批量标签与批量删除收进批量“操作”菜单，选择为空/提交中禁用。
4. 主机详情页头移除独立“采集配置”按钮，统一收进 `CmdbHostWorkbench`（仅具备采集权限且 Linux 主机可见），工作台其他入口与历史不变。
5. 更新 `BUSINESS_CMDB_MODULE_DESIGN.md` 交互说明。
6. 运行前端 type-check、UI/search-toolbar/architecture 门禁；在全部代码任务完成后统一运行 `verify:slice --scope cmdb`、Playwright smoke 与 1440/390 Light/Dark 截图，归档证据并更新队列、STATUS、任务索引。
