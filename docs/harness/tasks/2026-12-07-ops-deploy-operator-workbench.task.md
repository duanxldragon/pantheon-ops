---
title: "从 CMDB 主机发起部署并跟踪结果"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-12-08
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
  - docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
---

# Task Packet: 2026-12-07-ops-deploy-operator-workbench

## Goal

具有业务域数据权限的部署操作者，从一台已归属业务域的 CMDB 主机出发，选择安装内容和版本，核对服务端预览，确认执行，定位失败或回到原主机核对部署结果。主流程的验收标准为同一主机和业务域零重复输入、保存草稿后零强制返回任务列表、每次启动均绑定操作者确认过的服务端执行计划。

业务主线为 **CMDB → 业务域上下文 → 安装部署 → 服务管理 → 监控**。业务域通过对象归属带入，每次交接沿用有依据的对象 ID 和数据范围。首轮交付到主机或已有服务实例的结果回看。服务管理到监控的联动在第二轮核实读取端确实消费服务、实例或监控目标标识后实施。K8s 保留独立的集群、项目或命名空间管理入口。

## Primary Layer

business/*

## Dependency Layers

Ops 业务域拥有 CMDB 入口、部署工作台及服务实例交接。平台层组件及系统域的权限、数据范围、审计和国际化按锁定的 Base 合同消费。主机 SSH 安装复用现有业务 API 和持久化模型。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `DESIGN.md`
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`
- `docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `docs/designs/OPERATIONAL_WORKBENCH_COMPONENTS_DESIGN.md`
- `docs/standards/FRONTEND-UI-DESIGN-STANDARD.md`

## Scope

### In

- 从 CMDB 主机详情发起安装。部署入口保留手动选目标的能力，旧草稿及既有服务实例深链继续可用。
- 交付三个连续界面状态：目标与版本、执行前确认、执行与结果。任务历史及软件组件、模板、凭据的维护入口继续承接各自管理操作。
- 先用可点击原型呈现正常路径、预览失效、启动结果未知和执行失败。按同一任务脚本记录改造前后的页面跳转、重复输入、操作者点击和失败定位耗时。

### Out

- 业务域和服务目录共享侧栏的展开行为交由 Base 排查。服务目录主菜单与右侧页面的层级归并单独列入 Ops 服务管理迭代。
- 监控跨模块深链、K8s 和 Argo CD 的入口调整、全局菜单重排、共享产品源码或 Base 升级、数据库迁移及新的执行器。

## Expected Files

### Create

- `.harness/evidence/2026-12-07-ops-deploy-operator-workbench/` 下的可点击原型及走查、`summary.md`、`commands.json`、`review.md`、浏览器截图与隔离 SSH 回执。

### Modify

- `frontend/src/modules/business/cmdb/host/CmdbHostDetail.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskList.tsx`、`DeployTaskPreview.tsx`、`DeployTaskDetail.tsx` 及需要调整的既有执行工作台。
- 相关业务 locale，以及 `frontend/tests/smoke/business/deploy/deploy-pages.spec.ts` 和实际受影响的 CMDB、服务旅程测试。
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md` 中工作台与资产维护列表的适用说明。若现有条款已清楚，任务包记录引用即可。

### Do Not Touch

- `foundation-release.lock.json`、Base 共享源码、系统域权限模型、已发布迁移和生产环境。

## Implementation Notes

- Minimal Complexity Rung: 复用既有路由入口、目标选择器、草稿 API、`ChangeDiff`、启动幂等、执行详情和日志。优先复用布局、状态及无障碍能力。维护列表按继承的五段式布局组织，部署工作台按目标、内容、风险和结果组织。
- 开工复核 Ops `main` 基线 `3aaecad778a8d390972fecb489b691f50dfd7126` 与 `pantheon-base-v0.20.0` 锁定提交 `f33b38d67e5aedb1784c292441579bbd1b62543d`，如已前进则在证据里记录差异。开发依赖现有业务接口，交付验收需要可访问的隔离 SSH 测试目标。

| 编号 | 开发工作                                                                                                                                                                                           | 依赖 | 完成条件                                                                                                                                 |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| T1   | 记录基线并做三张可点击原型。目标与版本优先显示主机、业务域、安装内容和版本，参数在选定内容后显示。主机入口建议提供符合现有合同的可编辑任务名。确认页主动作是确认部署，结果页显示当前状态和下一步。 | 开工 | 按普通部署角色走通原型主路径，首屏可直接决定安装目标和内容。记录主路径及三个关键中断场景的原型走查结果，用 `impeccable` 检查桌面和窄屏。 |
| T2   | `CmdbHostDetail.tsx` 增加合适的部署入口。部署界面通过现有读接口验证主机、归属和可选性。环境只从可验证的关联带入，缺失或不唯一时提示选择。                                                          | T1   | 主机和业务域只输入一次。无归属时引导从任务入口手动选择，目标失效或跨范围时给出可理解的反馈且不可启动。旧入口和深链通过回归。             |
| T3   | `DeployTaskList.tsx` 与 `DeployTaskPreview.tsx` 串起草稿、凭据、主机指纹、真实预览和确认。首次进入确认页时按既有接口保存草稿并保留持久化任务 ID。                                                  | T2   | 保存后直接进入真实预览。页面可从同一任务 ID 恢复，预览失败可原地重试。服务端校验及启动确认按下述约束通过。                               |
| T4   | `DeployTaskDetail.tsx` 复用执行工作台、步骤、日志和已有重试能力。结果页提供回原主机的入口，只在存在合法关联时链接服务实例。                                                                        | T3   | 区分提交已受理、运行中、真实终态及状态未知。能从失败摘要进入正确主机、尝试和步骤的日志，从成功结果回看同一对象。                         |
| T5   | 更新部署主路径断言及兼容用例，完成隔离 SSH、视觉和独立评审证据。用现有工作台设计补足布局规则的适用边界。                                                                                           | T4   | 同一候选的自动化、真实执行、视觉和可访问性证据可复核。记录改造前后数据、审查结论与最终验收。                                             |

### Recovery and risk controls

- 预览依赖已保存的任务。保存已确认后复用其 ID。保存请求返回未知时先查既有任务入口，只有能够确认草稿身份才恢复，无法确认时明示状态并提供查看任务历史入口，避免自动再建一条草稿。
- 草稿、目标、版本、凭据或指纹变更后废弃当前确认，重新取预览。服务端预览过期、快照冲突或权限变化后保留草稿，阻止启动并引导重新校验。风险及差异由服务端快照驱动，敏感信息沿用现有脱敏。
- 同一确认意图复用请求键。收到超时或刷新异常时，先用持久化任务 ID 读回任务状态。状态仍不明时保留原意图并提示查询，只有现有合同允许且可恢复原请求键时才可重放原请求。已受理时进入工作台等待真实结果。
- 部分失败只开放既有权限和状态允许的重试。远端结果未知沿用现有阻止复用及人工确认语义。权限变化期间的前端动作控制和后端拒绝都要验证。

### Source References

- `frontend/src/modules/business/cmdb/host/CmdbHostDetail.tsx:95`、`:364`、`:436`、`:505` 已有权限、业务域、任务、组件关联。
- `frontend/src/modules/business/deploy/task/DeployTaskList.tsx:445`、`:563`、`:698`、`:715`、`:1126` 分别对应初始化、既有实例深链、草稿、启动和当前向导。`:1211` 的任务名是必填项，既有实例入口在 `:592` 已有自动带入可编辑任务名的范例。
- `frontend/src/modules/business/deploy/task/DeployTaskPreview.tsx:33`、`:49`、`:51`、`:56` 已用请求键、刷新、过期及 `intentVersion`。`backend/modules/business/deploy/task_preview.go:118`、`:256`、`:280` 是预览和启动约束。
- `frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx:1047` 已集成步骤和执行工作台。`frontend/tests/smoke/business/deploy/deploy-pages.spec.ts:874`、`:945` 是上下文和旧主线断言。
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md:39` 对应操作顺序。`docs/standards/FRONTEND-UI-DESIGN-STANDARD.md:17` 对应管理列表布局。首轮业务工作台的验收直接引用两处合同。

### Follow-up

1. Ops 服务管理与监控。以同一服务实例为验收对象，先理清服务目录的全局子菜单与应用页内导航，再核实从部署结果到服务实例、从实例到监控的可用关联。第二轮验收要求链接落到同一实例的状态或监控结果，并正确处理无关联、无监控数据及无权限。
2. Base 共享侧栏。用业务域、服务目录两个父项复现点击和键盘展开，验证子路由直达时展开与高亮、只有一个有权子项时的行为，以及无可见子项时的呈现。根据复现结果区分共享组件行为与 Ops 菜单配置，再决定修复仓库。
3. Ops K8s 独立工作区。分别用开发者「指定命名空间内定位工作负载异常」和集群管理员「切换集群、确认权限与资源范围」两条任务做走查。开发者路径对照 KubeSphere 的项目视角，管理员路径对照 Rancher 的集群视角。Argo CD 对照应用同步状态、差异及结果反馈，用于检验发布反馈的表达。

## Verification Plan

- Ops 根目录执行 `npm run check:task-packet`、`npm run check:ui-quality-gate`、`npm run check:business-ui-contract`、`npm run check:business-overlay`、`npm run check:shared-drift` 和方法消费检查。非 trivial PR 前按继承合同完成兼容性重建及评审门禁。
- `frontend` 执行 `npm run type-check`、`npm run lint`、`npm run build`、`npm run audit:i18n-locales`、`npm run test:smoke:business:deploy`、`npm run test:smoke:business:deploy:api`、`npm run test:smoke:business:cmdb`、`npm run test:smoke:business:service`。PR 收口按仓库要求在 Windows MinGW64、`CGO_ENABLED=1` 运行完整 `go test -race ./...`。
- 使用同一候选、最小部署角色及隔离 SSH 主机走成功路径。具备权限的多目标用例演练部分失败与允许的重试，记录任务 ID、脱敏后的主机和步骤标识、终态及审计。只读或跨业务域角色验证权限反例。
- 浏览器记录主机详情、预览及执行结果，覆盖 1440×900、390×844、明暗主题，以及加载、空态、失败、无权限、过期、冲突和成功。按键盘走完整主路径，检查焦点可见、无障碍名称、200% 缩放、减少动态效果和非颜色状态表达。

### Acceptance Criteria

- A1 对已关联业务域的有效主机，从详情进入后无需重输主机或业务域，版本由操作者确认，预览阶段无需返回任务列表。记录重复输入为 0、强制回列表为 0，同时保留前后点击数和页面跳转记录。
- A2 服务端预览显示目标、模板或安装包及版本、可公开参数、执行计划和风险。无权限、过期或计划不一致时实际启动次数为 0，页面给出相应恢复动作。
- A3 模拟保存后预览报错、重复确认、启动已受理但响应丢失和页面刷新。一次确认最多启动一个执行，恢复后仍可识别同一任务及执行状态。记录 API 或审计证据，区分提交与远端完成。
- A4 隔离 SSH 成功后能回到原 CMDB 主机核对任务和已有组件结果。已有服务实例关联时核对实例链接。部分失败能从结果页进入正确尝试、步骤和日志，有权时按既有语义重试。
- A5 列表新建、编辑旧草稿、既有服务实例深链、无归属或无可用目标及受限访问都完成回归。渲染证据满足 `frontend-ui-l2` 视觉计划，关键操作在两种视口中可见且可用。

## Linkage

- Task ID: `2026-12-07-ops-deploy-operator-workbench`
- Task Manifest: `.harness/tasks/2026-12-07-ops-deploy-operator-workbench/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: none
- Evidence Directory: `.harness/evidence/2026-12-07-ops-deploy-operator-workbench/`
- Review File: `.harness/evidence/2026-12-07-ops-deploy-operator-workbench/review.md`

## Evidence Required

- `summary.md` 记录候选 SHA、基线与候选的相同旅程、对比数据及实际尚存缺口。`commands.json` 记录环境、命令和退出结果。
- 可点击原型留存三步旅程与异常分支。候选浏览器截图、可访问性检查和隔离 SSH 证据可定位到对应验收编号。
- `review.md` 记录独立实现评审，重点核对角色、上下文来源、草稿恢复、启动幂等与既有入口回归。

## Human Gates

- 原型由实现者做走查并交独立审阅，形成执行基线。维护者最后用同一候选走一遍普通操作者从 CMDB 到执行结果的主路径并查看失败恢复。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
