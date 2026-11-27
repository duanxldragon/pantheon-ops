# 模板编辑与回滚追溯体验

- Status: in-progress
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

## Next Atomic Action

启动真实后端与前端，补齐 1440px/390px、暗色、键盘走查与步骤保存/重载的浏览器 smoke 和截图，再提交独立审查。

## Evidence

- .harness/evidence/2026-11-20-ops-deploy-template-and-task-experience/commands.json
- .harness/evidence/2026-11-20-ops-deploy-template-and-task-experience/summary.md
- .harness/evidence/2026-11-20-ops-deploy-template-and-task-experience/review.md

## Known Gaps

- 无 rendered evidence（截图/浏览器 smoke），验收第 3 条仍未满足。
- 长耗时/重复点击运行态未单跑。
- 独立审查未执行；本机 Go race 工具链不可用，未做 race 声明。
