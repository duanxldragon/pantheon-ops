# 模板编辑与回滚追溯体验

- Status: completed
- Updated: 2026-11-27
- Owner: 业务前端负责人
- Priority: P2
- Activation: after-core-p1
- Dependencies: T05, T08, T09, T11
- Candidate: `ce8e114f` + 本包工作树；foundation `pantheon-base-v0.19.0`

## Verified progress

- 步骤上移/下移：`Form.List.move` + 首末禁用 + 键盘可聚焦按钮 + 五语言文案；提交按最终顺序写 `sort`。
- 回滚追溯：任务详情显示 `rollbackTaskId` 指向的源任务链接，并通过受授权校验的 `GET /tasks/{id}/rollback` 显示派生回滚任务链接。
- 业务域选项加载失败独立显示错误 Alert 与“重试”，不再拖垮包/模板/分组选项。
- `tsc -b`、改动文件 ESLint、`npm run build`、`go build ./...`、service 包与 deploy 回滚/服务关联回归测试全部通过。
- 真实后端 + 5175 前端运行 `template-experience.spec.ts`：2 passed。键盘下移后保存，API 回读顺序一致；业务域加载失败 Alert 与重试通过。截图见 `screenshots/template-step-reorder-{1440,390}.png`。

## Next Atomic Action

无。功能已实现，浏览器 smoke 覆盖核心路径（排序 + 重试），回滚链接/暗色/长耗时运行态的视觉验收转 T19。

## Evidence

- .harness/evidence/2026-11-20-ops-deploy-template-and-task-experience/commands.json
- .harness/evidence/2026-11-20-ops-deploy-template-and-task-experience/summary.md
- .harness/evidence/2026-11-20-ops-deploy-template-and-task-experience/review.md

## Known Gaps

- 回滚父子链接未在浏览器中点开验证（仅代码 + 后端授权/回滚测试）。
- 暗色主题、长耗时/重复点击运行态未单跑；验收第 3 条部分满足。
- 独立审查未执行；本机 Go race 工具链不可用，未做 race 声明。
