# 可观测与告警工作台 — Evidence

- 任务：`2026-11-27-ops-observability-workbench`
- 仓库：pantheon-ops，candidate `855969f3`，foundation `pantheon-base-v0.19.1`（工作树未提交）
- 日期：2026-11-28

## 复核结论

- 前端可观测模块声明 20 个权限键，`seed.go` 种子 20 个，`audit_policy.go` 路由绑定 20 个，三者一一对应；路由入口 `index.ts` 的 4 个页面权限键均已种子且绑定。
- 发现并修正一处前端错键：`MetricSourceList` 删除按钮原先判断未种子也未绑定的 `business:observability:list`，改为后端 DELETE `/targets/:id` 实际绑定的 `business:observability:metric_source:delete`。
- 核心链路（数据源 → 规则 → 事件 → 通知）已在**真实 MySQL** 上跑通：stub Prometheus 兼容 HTTP provider 返回 `up=1` 时写入 firing 事件并投递 webhook，`up=0` 时写入 resolved 事件并再次投递；事件与通知日志带 tenant 11，compat tenant 0 读不到。
- 浏览器渲染证据：隔离前端 5175 + 后端 8090 上，监控/告警/日志/链路四页桌面截图与 390px 移动截图、二级菜单点击落页均通过。

## 改动

- `backend/modules/business/observability/alert_evaluator_chain_test.go`（新增）：真实 MySQL + stub provider 的评估链测试，覆盖 firing/resolved、通知日志、租户隔离。
- `frontend/src/modules/business/observability/MetricSourceList.tsx`：删除按钮权限键改为 `metric_source:delete`。
- `frontend/tests/smoke/business/observability-filedist-pages.spec.ts`：两处测试夹具修正——(1) 数据源 URL 由 `127.0.0.1:1` 改为文档地址 `203.0.113.10:9090`，否则被数据源 SSRF 校验（私网 + 非可观测端口）拒绝；(2) 第二次登录后把新会话装回浏览器，否则第二次登录使 beforeEach 会话的业务授权失效，页面读接口返回 `permission.denied`。

## 验证

- `go test ./modules/business/observability/ -count=1`（`PANTHEON_TEST_DSN` + `PANTHEON_REDIS_ADDR=127.0.0.1:26316`）：`ok ... 49.242s`。
- `tsc -b`、目标文件 `eslint`：通过。
- `npm run build`：通过（含 `check:menu-contract`）。
- Playwright（`PANTHEON_EXTERNAL_WEB_SERVER=1`，`PANTHEON_WEB_BASE_URL=http://127.0.0.1:5175`，`PANTHEON_API_BASE_URL=http://127.0.0.1:8090/api/v1`）：
  - `observability-filedist-pages.spec.ts:25` 生命周期：通过。
  - 移动端四页无横向溢出：通过。
  - 文件分发上传/删除：通过。
  - `observability-menu.spec.ts` 二级菜单落页：通过。
  - `115.190.251.143 experiment host ...`：失败，隔离库无该 CMDB 主机夹具，与本包改动无关。
  - 截图见 `screens/`（monitoring/alerts/logs/traces × desktop/mobile）。

## 未验证 / gap

- 仅验证 prometheus 类型经 stub HTTP provider 的真实 provider 代码路径；victoriametrics / loki / tempo 未接真实外部实例，未并入通过项。
- `AlertRecordList.tsx`、`AlertManagement.tsx` 为未挂路由、未被引用的孤儿组件；事件/渠道入口实际在 `AlertCenter.tsx` 的标签页内。
- 浏览器 smoke 跑在一次性的 `pantheon_deploy_t13b_20261128` 隔离库上；截图中可见修复前失败运行遗留的 `127.0.0.1:1` target 行，通过运行的 `finally` 会清理自己创建的数据，历史残留未清理。
- 实验主机测试（115.190.251.143）依赖 CMDB 夹具，本环境缺失，未验证。
- 无独立评审人；L2 review gap 见 `review.md`；最终视觉/功能验收留维护者。
- 改动未提交、未推送（会话统一收口）。
