# Review — 服务实例到部署的前端入口与完整分页

## 结论

`approved with documented P2 follow-up`（仅限本次前端增量；包内浏览器 smoke 与渲染证据仍是显式 gap，未以 completed 收口）。

## Findings

1. **P1 fixed — 计划前提与代码不符。**
   计划要求“去掉 `ServiceInstanceList` 的 `pageSize=100` 与 `pagination={false}`”，但该组件未在 `businessOverlayComponentRegistry` 登记，实际页面是 `ServiceCatalog` 的实例 tab，且早已服务端分页。若按计划原文修改，会改到一个死文件上。已改为对真实页面补筛选与部署入口，并在 summary 记录更正。

2. **P1 fixed — 实例到部署没有入口。**
   实例行原本只有编辑/同步/删除。新增“部署”动作，按 `business:deploy:task:create` 权限显示，通过一次性路由意图复用既有创建弹窗，避免复制 1556 行 `DeployTaskList` 的表单；创建 payload 带上 `serviceId` / `serviceInstanceId`，后端既有字段生效。

3. **P1 accepted-gap — 目标主机只预填意图，不预解析。**
   提交要求 `targetSelection` + `scopeVersion` 与业务域一致，预解析需要调用目标解析接口并承担并发/过期语义。本增量把主机作为 `initialHostIds` 种入选择器，由操作员点“解析目标”确认；没有伪造服务端校验结果。

4. **P2 fixed — 任务详情看不到所属服务/实例。**
   后端 `TaskResponse` 早已返回 `serviceId` / `serviceInstanceId` / `serviceName` / `serviceInstanceName`，前端类型缺失导致不可见。已补类型并在概览展示，所属服务可跳到该服务的实例列表。

5. **P2 accepted-gap — 部署任务无 environment 字段。**
   `CreateTaskRequest` / 任务表都没有环境列，计划中的“预填环境”无法落地；不新增迁移，只记录契约缺口。

6. **P2 accepted-gap — 无实例详情页。**
   实例只有列表路由，没有 `:id` 详情，因此“实例详情回显最近任务与终态”无法实现；当前是列表行发起部署 + 任务详情回链。若要完整闭环需要新页面与 `serviceInstanceId` 过滤的详情读取，属新增范围。

7. **P2 fixed — i18n 缺失。**
   新增 9 个 key 覆盖五语言；deploy 模块 `locales/*.json` 同步三个 task key。`check:i18n-hardcode` 与生成作用域门禁在 build 中通过。

8. **P2 open — 无浏览器证据。**
   本会话没有后端 + 种子库，`test:smoke:business:service` / `:deploy` 未运行，也没有 1440px/390px 截图。计划验收项“101+ 实例可达、从实例发起部署主路径、受限角色隐藏入口”中，前两项只由既有 smoke（125 条、第 6 页）与本次代码路径支撑，未在新候选上重跑。

## 验证要点

- `tsc -b` exit 0；改动文件 ESLint 0 error 0 warning；`npm run build` 连同全部 prebuild 契约门禁通过；五个 locale JSON 解析通过。
- 未触碰 `backend/modules/system/**`、`frontend/src/core/**`、`frontend/src/api/request.ts`、`foundation-release.lock.json`。

## Machine Readable

```json
{
  "taskId": "2026-11-25-ops-service-instance-deploy-entry",
  "reviewer": "primary agent self-review (no independent review on this candidate)",
  "verdict": "approved with documented P2 follow-up",
  "decision": "approved with documented P2 follow-up",
  "scope": "frontend: service-instance filters, instance-to-deploy entry via route intent, task-to-instance traceability, i18n",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-25-ops-service-instance-deploy-entry/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-11-25-ops-service-instance-deploy-entry.task.md",
    "evidence": ".harness/evidence/2026-11-25-ops-service-instance-deploy-entry/commands.json",
    "reviewFile": ".harness/evidence/2026-11-25-ops-service-instance-deploy-entry/review.md",
    "changeRef": "none",
    "planRefs": [".harness/tasks/2026-11-20-ops-review-remediation/plan.md"]
  },
  "findings": [
    {
      "id": "T20-R1",
      "severity": "P1",
      "status": "fixed",
      "summary": "planned ServiceInstanceList target is unregistered; real page already paginates server-side",
      "verification": "registry grep + existing service smoke (125 rows, page 6) + build"
    },
    {
      "id": "T20-R2",
      "severity": "P1",
      "status": "fixed",
      "summary": "no entry from a service instance to a deploy task",
      "verification": "tsc -b + eslint + npm run build; browser path not exercised"
    },
    {
      "id": "T20-R3",
      "severity": "P1",
      "status": "accepted-gap",
      "summary": "target host is seeded as intent only; operator must resolve before submit",
      "verification": "code review of DeployTargetSelector contract"
    },
    {
      "id": "T20-R4",
      "severity": "P2",
      "status": "fixed",
      "summary": "task detail could not show or link the owning service/instance",
      "verification": "DeployTaskRow type matches backend TaskResponse; build"
    },
    {
      "id": "T20-R5",
      "severity": "P2",
      "status": "accepted-gap",
      "summary": "deploy task has no environment field, so environment cannot be prefilled",
      "verification": "CreateTaskRequest and deploy task model inspection"
    },
    {
      "id": "T20-R6",
      "severity": "P2",
      "status": "accepted-gap",
      "summary": "no service-instance detail route, so recent tasks/terminal state on an instance is not implemented",
      "verification": "router and registry inspection"
    },
    {
      "id": "T20-R7",
      "severity": "P2",
      "status": "fixed",
      "summary": "missing i18n keys for the new filters, entry and traceability labels",
      "verification": "check:i18n-hardcode and check:i18n-generated-scope passed in npm run build"
    },
    {
      "id": "T20-R8",
      "severity": "P2",
      "status": "open",
      "summary": "no browser smoke or rendered evidence on this candidate",
      "verification": "not run - no backend/seeded DB in this session"
    }
  ]
}
```
