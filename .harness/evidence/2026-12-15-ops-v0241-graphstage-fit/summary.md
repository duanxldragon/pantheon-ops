# 2026-12-15-ops-v0241-graphstage-fit — 实施总结

## 结果

- 消费官方 `pantheon-base-v0.24.1`（tag `pantheon-base-v0.24.1`，base commit `6c73800a36b45eae245bb7ed85d2cc8eed0b2aef`，release line `release/0.24`）：
  - `foundation-release.lock.json` 锁定官方资产：bundle SHA-256 `f30862c5eb57ab0d682c878482278dad1fb0996139dcd338b92f32f93b292476`，`repo.tar` SHA-256 `7872bf94c413d0331420ad39e9eb6483cf09dca2664dff5be5b206d530cd1b68`。
  - `rebuild:from-base` 基于官方 release 重建 Ops overlay（Base commit `6c73800a`），同步 `VERSION` 至 `0.24.1`、共享 `GraphStage.tsx`、layout CSS 与运行时 business i18n 资源，并刷新 `.business-overlay-report.json`。
  - `docs/PROJECT_INHERITANCE.md` 继承锚点更新为 `pantheon-base-v0.24.1`（`6c73800a36b45eae245bb7ed85d2cc8eed0b2aef`）。
- 移除模板编辑器对 v0.24.0 GraphStage fitView 缺陷的临时 workaround：
  - `DeployTemplateList.tsx` 不再给 `<GraphStage>` 传边集合 `key` 重挂载；`DeployGraphBoundary` 仍保留 `templateGraphResetKey` 仅用于错误边界恢复。
  - 直接依赖 Base v0.24.1 的 `padding: '5%'` 与节点位置签名自动 fit，保留用户 pan/zoom 状态，避免每次连线重置整图视口。
- 更新真实后端 Playwright 覆盖：
  - `template-experience.spec.ts` 删除“缩小画布最多 4 次”的 workaround，改为 `expect.poll(handlesInsideCanvas)` 等待 fit 动画后直接断言所有 source/target handles 位于画布内，再执行拖拽连线、按钮/键盘删边、成环阻止保存与删除环。
  - 拖拽/键盘/重复空步骤编码定位用例全部保持通过。
- 刷新模板画布视觉证据：1440×900 / 1280×900 / 390×844 浅/深色与 720×450（200% 等效）共 15 张，确认节点四周有 5% 边距且最右侧 source handle 在画布内可见。

## 验证结果

- `npm run fetch:base-release -- --release pantheon-base-v0.24.1`：通过。
- `npm run rebuild:from-base -- --target .tmp/clean-base-overlay`：通过（Base commit `6c73800a`，declared/generated Ops files 5157）。
- `npm run check:shared-drift`：通过（909 shared files compared / 899 identical / 10 allowlisted drift / 36 derived migrations verified）。
- `npm run check:business-overlay`：通过（54 declared paths）；`npm run test:business-overlay`：61/61 通过。
- 前端 `type-check`、`lint`、`build`：通过。
- `VITEST_MAX_WORKERS=4 npm run test:unit`：76 文件 / 532 用例通过。
- `npm run test:smoke:business:deploy:api`：5/5 通过。
- deploy pages + credential pages：19/19 通过。
- `template-experience.spec.ts`：10/10 通过（含无需缩小画布的拖拽连线/删边/错误定位用例）。
- Base release 结果：`pantheon-base-v0.24.1` GitHub Release 已发布 4 个官方资产（bundle、bundle.sha256、repo.tar、repo.tar.sha256），`Release Gate Summary` 成功。

## 视觉证据

- `browser/template-drag-light-1440.png`、`browser/template-drag-light-1280.png`、`browser/template-drag-light-390.png`
- `browser/template-drag-dark-1440.png`、`browser/template-drag-dark-1280.png`、`browser/template-drag-dark-390.png`
- `browser/template-drag-zoom200-720.png`
- `browser/template-canvas-light-1440.png`、`browser/template-inspector-light-1280.png`、`browser/template-canvas-light-390.png`、`browser/template-inspector-light-390.png`、`browser/template-inspector-dark-390.png`
- `browser/template-error-390.png`、`browser/template-readonly-390.png`、`browser/template-editor-no-packages-390.png`

## 已知 gap / 后续

1. 维护者最终视觉/功能验收尚未执行（manifest 保持 `in-progress`）。
2. 200% 缩放仍以 720×450 CSS 视口等价验证；reduced-motion 校验主题/属性与截图，React Flow 自身动画归 Base 控制。
3. `opsinit` in-flight 工作在本地验证期间继续临时停放在 `.tmp/opsinit-overlay-backup`，提交后恢复原位置。

## Closeout (2026-12-15)

- Disposition: `completed`.
- Basis: pantheon-base-v0.24.1 官方资产已消费、GraphStage remount workaround 已移除、Playwright 与视觉证据通过；维护者确认接受。
- Evidence: historical implementation, verification, and review artifacts above remain preserved; this closeout only updates task lifecycle disposition.
