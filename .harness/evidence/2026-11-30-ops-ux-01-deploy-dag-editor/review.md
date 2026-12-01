# UX-01 Review (findings-first)

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-ux-01-deploy-dag-editor",
  "verdict": "approved with documented P2 follow-up",
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-ux-01-deploy-dag-editor.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-ux-01-deploy-dag-editor/manifest.json",
    "evidence": ".harness/evidence/2026-11-30-ops-ux-01-deploy-dag-editor/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-ux-01-deploy-dag-editor/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md",
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md"
    ]
  },
  "findings": [
    {
      "id": "UX01-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "未取得独立 L2 评审，记录为显式评审缺口；实现者只做了 findings-first 自查与浏览器证据复核。"
    },
    {
      "id": "UX01-SPACE-KEY",
      "status": "fixed",
      "severity": "P3",
      "summary": "删除步骤后浏览器探针捕获 React duplicate-key 警告：Arco Space 用 child.key ?? index 生成 Fragment key，Form.List 删除后出现 key 空洞（[0,1,3]）与未加 key 的“添加步骤”按钮索引（3）碰撞。给按钮补 key=\"add-step\" 后警告消失；该缺陷是既有编辑器在删除操作下才暴露的潜在问题。"
    },
    {
      "id": "UX01-LINT-EXPORT",
      "status": "fixed",
      "severity": "P3",
      "summary": "把 analyzeTemplateDag 从组件文件导出触发 react-refresh/only-export-components（本任务新增的 lint 红灯）。已抽到 template/dag.ts，单元测试改从该模块导入；lint 回到既有 4 条无关基线。"
    },
    {
      "id": "UX01-KEYBOARD",
      "status": "open",
      "severity": "P3",
      "summary": "节点图内定位/删除依赖按钮均为常规 Arco Button，可 Tab 聚焦到步骤卡片并用“定位”按钮跳转；未单独脚本化全键盘遍历与焦点顺序。"
    },
    {
      "id": "UX01-EXEC-PREVIEW",
      "status": "open",
      "severity": "P3",
      "summary": "执行顺序按后端 topoOrder 同序实现并有单测锁定；未从编辑后模板真实创建并执行任务以比对任务预览顺序。"
    },
    {
      "id": "UX01-FIXTURE",
      "status": "accepted-gap",
      "severity": "P3",
      "summary": "浏览器证据使用隔离库中由真实 API 创建的四步 script 模板，断言保存/回读依赖、排序与删除，结束后 API + SQL 硬删除夹具；不覆盖真实主机执行。"
    },
    {
      "id": "UX01-LINT-BASELINE",
      "status": "open",
      "severity": "P3",
      "summary": "npm run lint 仍有既有无关红灯：DeployTaskList 两处 fast-refresh 导出、ServiceCatalog effect setState、AlertCenter ref warning；本任务未新增。"
    },
    {
      "id": "UX01-MAINTAINER-GATE",
      "status": "open",
      "severity": "P1",
      "summary": "维护者最终视觉与功能验收仍是 human gate；四张截图（1440 分支、1440 环错误、390 窄屏、暗色分支）已保存供验收。"
    }
  ]
}
```

## Findings

1. **P1 — 维护者验收未完成。** 四张渲染证据覆盖分支图、环错误、窄屏与暗色主题，但最终视觉/功能判断由维护者按实际候选执行。
2. **P2 — 无独立 L2 评审。** 本任务为 L2；当前只完成实现者自查与浏览器探针验证，按适用合同记录明确评审缺口。
3. **已修复 — React duplicate key（P3）。** Arco `Space` 的 `key = child.key || index` 在 Form.List 删除后与未加 key 的添加按钮发生 key 碰撞（探针捕获 4 条 `Encountered two children with the same key`，值 `3`/`4`）。给添加按钮显式 `key="add-step"` 后探针零意外控制台错误。
4. **已修复 — lint 导出规则（P3）。** 抽离纯函数到 `template/dag.ts`，组件与单测各自导入，`react-refresh/only-export-components` 红灯消除。
5. **P3 缺口 — 键盘遍历与执行预览未脚本化。** 控件可聚焦，执行顺序由单测与后端同序算法锁定，但未做全键盘序列与真实任务执行比对。

## 证据交叉检查

- 后端保存即拒环：`TestBuildTemplateAggregateRejectsCycleWithStepCode` PASS（0.055s 定向；整包 0.105s）。
- 前端规则单测 4/4：分层顺序、旧线性顺序、环定位、重复/自依赖/未知/空码集合。
- 浏览器探针：分支依赖新增→保存回读、重排→sort 持久化、删除→3 步持久化、注入环→本地化“循环依赖”、保存零 PUT。
- 明暗与窄屏截图均来自同一候选工作树。
