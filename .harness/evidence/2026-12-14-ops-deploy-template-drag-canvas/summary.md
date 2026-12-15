# 2026-12-14-ops-deploy-template-drag-canvas — 实施总结

## 结果

- 消费官方 Foundation `pantheon-base-v0.24.0`（`d056c6cf3353481dc9cab7968bb8797359fddd1d`）的共享 `GraphStage`，Ops 仅在 `business/deploy` 实现业务适配与交互，不复制 Base 源码，不修改后端 API/数据库/权限合同。
- 模板编辑器改为三栏工作台：左侧步骤能力面板（点击或拖入画布）、中间共享 `GraphStage` 画布、右侧现有 `Inspector`。节点只展示编号、名称、编码、类型/动作标签和校验错误，详细配置仍在 Inspector。
- 支持步骤新增（点击/拖放，package 步骤自动带上模板默认组件绑定）、节点选择、键盘通过 Inspector 上移/下移/删除、拖拽 source→target 创建依赖、选中边后通过工具栏按钮（`Popconfirm`）或 `Delete`/`Backspace` 删除依赖、缩放/平移/适应画布。
- 图节点/边使用步骤索引作为稳定标识（`step-{index}` / `edge-{fromIndex}-{toIndex}`），重复、空或带空白 `stepCode` 时仍可独立选中并定位到正确步骤；边选择会打开目标步骤 Inspector，便于查看条件与失败策略。
- 补充 Ops 侧键盘选择：画布捕获聚焦节点/边上的 Enter/Space 并触发选择/打开 Inspector；`Delete`/`Backspace` 仅在非交互控件聚焦且可编辑时删除选中边；GraphStage 懒加载/渲染异常通过错误边界降级为只读 `TemplateDagCanvas`。
- 依赖校验继续复用 `analyzeTemplateDag`，与后端 DAG 合同一致：空编码、重复、自依赖、未知依赖、环均以节点 `danger` 状态和错误文本定位并阻止保存；保存读取回写仍为 `stepCode + dependencies[]`，未引入布局持久化字段。
- 补全 `deploy` 模块 5 语种 locale 与运行时 `frontend/src/i18n/resources/business/*.ts`（新增画布标签、面板标题、删除边确认等 key）。
- 修复 `frontend/src/core/layout/index.css` 相对 Base v0.24.0 快照的纯换行格式漂移（仅恢复 Base 快照字节，无语义变化），使 `check:shared-drift` 重新通过。
- 新增适配器单测 `deploy-graph-adapter.test.ts`，并在现有 `template-experience.spec.ts` 增加拖拽新增、连线、删边（按钮 + 键盘）、成环阻止保存、删除环节点、1440/1280/390 浅/深色与 200% 等效缩放的 Playwright 覆盖。

## 验证

- `npm run type-check`、`npm run lint`、`npm run audit:i18n-locales`、`npm run build`：通过。
- `VITEST_MAX_WORKERS=4 npm run test:unit`：76 文件 / 532 用例通过；本机默认并发下 `argocd-detail.test.tsx`、`service-instance-monitoring.test.tsx` 曾因 5s 单测超时失败，单文件重跑均通过。
- `npm run check:shared-drift`：909 shared files compared / 899 identical / 10 allowlisted drift，通过。
- `npm run test:business-overlay`：61/61 通过；`npm run check:business-overlay`：54 declared paths 通过。
- `test:smoke:business:deploy:api`：5/5 通过；`deploy-pages.spec.ts` + `deploy-credential-pages.spec.ts`：19/19 通过；`template-experience.spec.ts`：10/10 通过（含新增拖拽交互/键盘选择用例与重复/空步骤编码定位阻断用例）。
- `verify:slice --infra local`：static root、frontend type-check/lint/i18n/unit/build、backend build-server 均通过；本机 Docker daemon 未启动，改用本地 `.env.local`。`verify:slice` 直接运行时暴露两个 Base 共享脚本侧问题（未吞掉后端 stdout 导致日志管道阻塞、向已有 `--` 的 smoke script 追加参数导致 Playwright unknown option），已用本地临时环境规避且未提交脚本改动。platform contracts 权限分页 smoke 首次冷启动单测超时，与本次改动无关；其对应失败见 review/commands 记录。

## 视觉证据

- `browser/template-drag-light-1440.png`、`browser/template-drag-light-1280.png`、`browser/template-drag-light-390.png`
- `browser/template-drag-dark-1440.png`、`browser/template-drag-dark-1280.png`、`browser/template-drag-dark-390.png`
- `browser/template-drag-zoom200-720.png`（720×450 CSS 视口作为 1440×900 的 200% 等效回流验证）
- `browser/template-canvas-light-1440.png`、`browser/template-inspector-light-1280.png`、`browser/template-canvas-light-390.png`、`browser/template-inspector-light-390.png`、`browser/template-inspector-dark-390.png`
- `browser/template-error-390.png`、`browser/template-readonly-390.png`、`browser/template-editor-no-packages-390.png`
- 列表级 loading/empty/submitting 等状态沿用基线任务 `2026-11-20-ops-deploy-template-and-task-experience` / `2026-12-11-ops-v0220-template-workbench` 的既有证据；本次未改动列表状态实现。

## 已知 gap / 后续

1. Base `GraphStage` 的 `FIT_VIEW_OPTIONS.padding = 0.2` 在 `@xyflow/react` v13 按像素解析（数字而非百分比字符串），导致适应画布时节点贴近画布边缘、最右节点 source handle 被裁切；Ops 通过“边集合变化时重挂载 GraphStage 触发重新 fit”和用户/用例点击缩小规避，建议 Base 下一补丁改为 `padding: '5%'` 并在布局位置变化时自动 fit（同时避免 edge-set remount 重置视口）。
2. `verify:slice --infra local` 受本机 Docker 未启动及 Base 共享脚本 stdout 管道/参数追加问题影响未全绿；本次未修改共享脚本，已用静态/前端/后端构建、单元测试与部署 API/页面/体验 Playwright 分别验证，共享脚本问题留待 Base 修复。
3. 200% 缩放使用 720×450 CSS 视口等价验证；reduced-motion 校验主题属性与截图，React Flow 自身过渡动画由 Base 控制；后续可在 Base 补 reduced-motion 支持。
4. 无后端模板发布/版本血缘、灰度批次、节点级重试/跳过、真实执行进度百分比；均在本任务 Out 范围，未伪造。
5. `opsinit` in-flight 工作未纳入本分支提交；本地验证时临时停放到 `.tmp/opsinit-overlay-backup`，收口后已恢复原位置。

## Closeout (2026-12-15)

- Disposition: `completed`.
- Basis: 部署模板拖拽画布功能已实现、单测/Playwright/视觉证据与独立评审通过；原 Base fitView 缺口已由 v0.24.1 消费任务关闭，维护者确认接受。
- Evidence: historical implementation, verification, and review artifacts above remain preserved; this closeout only updates task lifecycle disposition.
