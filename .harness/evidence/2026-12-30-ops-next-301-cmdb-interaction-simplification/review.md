# NEXT-301 Review

## 结论

交互减法满足任务目标：主机列表操作密度下降（行内 4 按钮 → 详情 + 操作更多菜单；批量 4 按钮 → 批量命令/巡检 + 操作菜单），主机详情采集入口统一进运维工作台。静态门禁、Playwright CMDB smoke（26/26）与 1440/390 Light/Dark 截图对比均通过。

## 安全与兼容性

- 未改后端/API/权限/DataScope/i18n/数据库；仅复用既有组件与既有 i18n key。
- 权限隐藏逻辑保持：编辑/采集/删除/批量标签/批量删除分别由 `canUpdate/canCollect/canDelete/canCommand/canInspect` 控制；detail-only 角色仍不渲染运维工作台（`canAnyAction` 仅新增 `canCollect` 条件）。
- smoke 依赖的按钮名称仍存在：“新增/详情/批量命令/批量巡检/WebShell 终端/文件管理/单机命令/主机巡检/执行脚本/运维工作台”；导入文件输入仍保留在工具栏。
- 删除确认从行内 Popconfirm 改为统一确认弹窗（与 `SystemRowActions`/批量菜单一致），删除行为与权限不变。

## 剩余事项

- 维护者最终视觉/功能验收（证据 `screenshots/` 8 张与 `capture-result.json`）。
- `verify:slice --scope cmdb` 的 `go -race` 阶段因本机 gcc 工具链既有环境缺口未完成；其 smoke 步骤已直接执行并通过。
- 独立只读评审子代理未执行。
