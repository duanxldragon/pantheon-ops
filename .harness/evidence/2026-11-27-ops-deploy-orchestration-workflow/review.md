# 复核记录 — T13B 安装部署编排页面与操作流程

## 性质声明

本包是**浏览器流程取证**，不是产品代码变更：产品侧只改了 `frontend/tests/smoke/business/deploy/template-experience.spec.ts`，页面组件、接口与执行语义均未改动。复核方式是逐条把结论回退到 Playwright 断言、截图和 `commands.json` 的命令；不能回溯的降级为 `knownGaps`。

**独立复核缺口**：本复核由实施者自己完成，不构成独立复核；按 L2 高风险包要求，最终视觉/功能验收仍是维护者人工门禁。

## 发现与处置（本轮内）

| 编号    | 级别 | 内容                                                                                                                                          | 处置                                                                                                    |
| ------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| T13B-R1 | P2   | spec 原先在 `beforeEach` 与用例内各登录一次；`login.max_active_sessions_per_user=1` 会吊销第一次会话，业务请求返回 403/错误信封，四个用例全红 | 改为单个 `login` fixture（`auto: true`）完成 API 登录并注入浏览器 cookie；用例内全部改用 `page.request` |
| T13B-R2 | P2   | 390px 回滚截图拍到侧栏滑出过渡中间帧，回滚卡片被抽屉遮挡                                                                                      | 截图前轮询 sider 边界直到 `x + width <= 0`，并断言 `.app-shell--mobile-open` 不存在                     |
| T13B-R3 | P3   | 预览/业务域失败用例会留下 `net::ERR_FAILED` 控制台噪声，无证据                                                                                | 断言控制台错误只匹配该噪声，并落盘 `screenshots/*-console-errors.json`                                  |

## 逐条可回溯性

| 结论                           | 依据                                                                                                                                   |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| 键盘重排后顺序为 第二步/第一步 | 用例内 `toHaveValue` 断言 + `screenshots/template-step-reorder-{1440,390}.png`                                                         |
| 保存后刷新顺序与 API 一致      | 列表 API 回读并按 `sort` 排序断言 `['第二步','第一步']`（commands[0]）                                                                 |
| 预览计划顺序与保存顺序一致     | `.deploy-preview-plan .arco-collapse-item-header` 为 2 项且依次含 第二步/第一步 + `template-preview-order-{1440,390}.png`              |
| 业务域加载失败可重试           | 路由 abort 后出现 `业务域加载失败` 告警，点击 `重试` 后告警消失（commands[0]）                                                         |
| 预览失败可重试                 | abort 后显示 `预览加载失败，请重试`，`刷新预览` 后计划可见且确认按钮启用 + `template-preview-error-1440.png`                           |
| 回滚父子互跳                   | 真实 manual task 执行成功→POST rollback→父详情 `回滚任务`/`#child`→子详情 `回滚自任务`/`#parent` + 两张回滚截图                        |
| 控制台噪声仅限故意 abort       | `screenshots/scope-console-errors.json`、`screenshots/preview-console-errors.json` 均为单条 `Failed to load resource: net::ERR_FAILED` |

## 未复核项（显式）

- 未做独立复核；维护者视觉验收未进行。
- 未覆盖真实后端 5xx/超时导致的预览失败（当前用请求 abort 模拟）。
- 未安装 `pageerror` 监听；只在两个 abort 用例记录 console 错误，另外两个用例断言 console 错误为空。
- 全量 smoke 套件未重跑；只跑本 spec 与 smoke coverage/web-base 契约。

## Machine Readable

```json
{
  "taskId": "2026-11-27-ops-deploy-orchestration-workflow",
  "verdict": "approved",
  "findings": [
    "P2 fixed: double login revoked the first session under max_active_sessions_per_user=1; replaced with a single auto login fixture.",
    "P2 fixed: 390px rollback screenshot captured the sidebar slide-out transition; now waits for the sider to be fully off-canvas.",
    "P3 fixed: deliberate abort console noise is asserted and captured as JSON evidence."
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-27-ops-deploy-orchestration-workflow/manifest.json",
    "evidence": ".harness/evidence/2026-11-27-ops-deploy-orchestration-workflow/commands.json",
    "reviewFile": ".harness/evidence/2026-11-27-ops-deploy-orchestration-workflow/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-27-ops-business-audit-replan/EXECUTION_QUEUE.md"
    ]
  },
  "notes": "Self-review only; independent review and maintainer visual acceptance remain open. Evidence covers 1440/390 reorder, preview, error and rollback states from an isolated backend/database."
}
```
