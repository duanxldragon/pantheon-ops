# CMDB 工作流与资产关系

- 更新于 2026-11-28；Ops 工作树（未推送），基线 `main` `ebeeaeb9` + foundation `pantheon-base-v0.19.1`（`7f5cc804`）。
- 依赖包 `2026-11-25-ops-cmdb-asset-relation-views`（T21）已 completed；成员关系与匹配分组复用既有读取路径，未重建关系模型。

## 实现

- 后端 `business/cmdb/host`：`HostListQuery` 新增 `labelKey` / `labelValue`，列表用 `JSON_CONTAINS(label_values, ?)` 过滤；仅给 value 不给 key 时不收窄（标签语义必须带 key）。过滤叠加在租户与数据域查询之上。
- 前端主机列表：读取 `?labelKey=` / `?labelValue=` 深链并作为查询条件；命中时在工具栏下方显示可关闭的“标签：key=value”过滤标签，计入“有筛选”状态，清空筛选同时移除。
- 前端标签管理：每行新增“关联主机”入口，跳转 `/business/cmdb/host?labelKey=<key>`；无 `business:cmdb:host:view` 时不显示。
- 分组 → 成员的读取沿用 T21 已实现的分组列表 / 成员抽屉，未新增入口。

## 验证

- 后端真实 MySQL（`.local/test-dsn.sh`）：`go test ./modules/business/cmdb/...` 全绿。
  - `TestListHostsFiltersByLabel`：按 key 得 2 台、key+value 得 1 台、缺失 key 得 0、只给 value 不收窄。
  - `TestHostMatchedGroupsAndLabelFilterStayTenantScoped`：两个租户同条件分组 + 同标签主机，各自列表只返回本租户主机，`matchedGroups` 只含本租户分组。
  - `TestGetMembersStaysTenantScoped`：租户 A 读本租户组得本租户主机；读租户 B 组返回 `cmdbgroup.not_found`。
- 授权矩阵（隔离后端 8090 + 真实 MySQL，受限角色 `cmdb_readonly_probe` 仅含 `business:cmdb:group:view/detail` 与 `business:cmdb:host:view`）：
  - `GET /business/cmdb/groups` → 200，`GET /groups/1/members` → 200，`GET /hosts?labelKey=env&labelValue=prod` → 200。
  - `POST /groups`、`PUT /groups/1`、`DELETE /groups/1`、`PUT /hosts/38` → 业务 code 403 `permission.denied`（关系不可改）。
- 浏览器实机（Vite 5175 → 后端 8090，真实 MySQL `pantheon_deploy_t13b_20261128`，Playwright 11 项断言全过）：
  - 标签管理行出现“关联主机”，点击进入 `/business/cmdb/host?labelKey=env`；主机表仅 1 行 `ux-host-a2`，工具栏显示“标签：env”。
  - 分组“成员”抽屉列出 `env=prod` 主机 `ux-host-a2`（成员关系在真实数据上可复现）。
  - 受限角色页面：成员/列表可读，新建/编辑/删除按钮均不渲染（create=0, edit=0, delete=0；主机页 edit=0）。
  - 390px 主机标签筛选无横向溢出（0px）。
- 前端：`npm run build`（含 prebuild 契约门禁）、`tsc -b`、ESLint（改动文件）、`audit:i18n-locales`（五语言 4733 key，missing/extra/empty=0）全部通过。
- 截图：`screens/cmdb-label-list-1440.png`、`cmdb-host-label-filter-1440.png`、`cmdb-host-label-filter-390.png`、`cmdb-group-members-1440.png`、`cmdb-group-restricted-1440.png`、`cmdb-host-restricted-1440.png`。

## 已知限制

- 标签入口按 key 深链，不预置 value；用户在主机页看到该 key 的全部主机。`shortcut: 标签页只做按 key 跳转，需要按枚举值精确筛选时在主机页工具栏扩展 value 选择`。
- 标签过滤标签展示在工具栏下方而非高级筛选面板内；清空筛选与关闭标签都会移除。
- 授权矩阵用隔离库中临时角色/用户验证，未在该库做清理（一次性隔离库）。
- 租户隔离由真实 MySQL 用例覆盖；浏览器实机为单租户数据。
- 无独立评审人，按 L2 契约登记 review gap。
