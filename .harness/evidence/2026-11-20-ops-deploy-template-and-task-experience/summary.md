# T13 摘要 — 模板编辑与回滚追溯体验

- 状态：in-progress（代码级增量与浏览器证据已完成；回滚链接点开、暗色及长耗时运行态仍开放）
- 候选：`ce8e114f011b2492c755c6bb0b3993827b7fb4d6` + 本包工作树
- 基线：`pantheon-base-v0.19.0`（`cc2fe737`）
- 来源发现：DEP-005、DEP-006、DEP-007、R-15、前端长耗时操作

## 已交付（本轮）

### DEP-005 步骤排序

- `DeployTemplateList` 的 `Form.List` 增加上移/下移按钮，直接调用 `move(from, to)`；首/末项禁用，按钮可键盘聚焦并带 `aria-label`。
- 提交仍按最终列表位置写入 `sort: index + 1`，因此保存/重载/执行顺序与编辑顺序一致。
- 五语言新增 `business.deploy.template.moveStepUp` / `moveStepDown`。

### DEP-006/007 回滚父子追溯

- 任务详情新增两条受同资源授权约束的关系入口：
  - 当前任务带 `rollbackTaskId` 时显示“回滚自任务”并链接到源任务详情；
  - 成功/失败任务通过 `GET /business/deploy/tasks/{id}/rollback`（服务端 `loadVisibleTask` 校验）解析派生回滚任务，存在时显示“回滚任务”链接。
- 请求失败只隐藏链接，不影响详情主体；路由切换后旧解析结果按 taskId 丢弃，避免串任务。

### R-15 业务域加载失败可恢复

- `DeployTaskList` 的选项加载把业务域从 `Promise.all` 中拆出；失败时显示错误 Alert 与“重试”按钮，重试只重读业务域，不清空已加载的包/模板/分组。

### 旧模板与结构化参数

- 未改动既有 `parameterSchemaJson` 高级 JSON 与结构化参数互转逻辑；本轮只增加排序入口，避免回归。

## 验证

| 命令                                                  | 结果                   |
| ----------------------------------------------------- | ---------------------- |
| `node node_modules/typescript/bin/tsc -b`（frontend） | exit 0                 |
| `eslint`（4 个改动文件）                              | 0 error / 0 warning    |
| `npm run build`（frontend，含 prebuild 契约检查）     | exit 0，vite 构建成功  |
| `go build ./...`（backend，工作树整体）               | exit 0                 |
| `go test -count=1 ./modules/business/service/...`     | ok 29.264s             |
| `go test -run 'TestServiceLink                        | TestServiceTransaction | TestServiceRetire | …' ./modules/business/deploy/` | ok 301.568s |

## 浏览器证据（2026-11-27）

`tests/smoke/business/deploy/template-experience.spec.ts` 在真实后端 + 5175 前端上通过：

- 编辑两步骤模板，用键盘 Enter 触发“下移步骤”，输入框顺序由 `第一步/第二步` 变为 `第二步/第一步`，保存后重新查询 API 的 `sort` 顺序一致；截图 `screenshots/template-step-reorder-1440.png`、`template-step-reorder-390.png`。
- 拦截业务域选项请求持续失败，任务页显示“业务域加载失败”Alert；点击“重试”后 Alert 消失（StrictMode 双挂载下仍正确）。

## 未关闭项

1. 回滚父子链接只有代码 + 后端授权/回滚测试证据，未在浏览器中点开验证；暗色主题与长耗时/重复提交运行态未单跑。
2. 结构化参数与高级 JSON 的往返保留未知字段沿用既有实现，本轮未新增专门反例。
3. 未取得独立审查；review.md 为同候选实现者自审，独立审查仍是开放人工门禁。
