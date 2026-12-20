# 独立只读评审记录：2026-12-20-ops-cmdb-phase3-batch2

- **评审者**：Independent read-only reviewer subagent（general agent，session `ses_d6cdad82dffe7JCl1PoWyCd7fr`）
- **评审方式**：只读检查代码、测试、文档、迁移与证据；未修改/创建/删除文件，未提交/推送，未执行破坏性操作。
- **初始结论**：`approved with documented P2 follow-up`（无 P0/P1 产品/安全代码缺陷；唯一 P1 为收口验证/证据当时尚待完成）。
- **评审后续处理**：实现者已闭环 F-01/F-02/F-03/F-05，并部分闭环/显式保留 F-04；最终 `verify:slice` 17/17、smoke 16/16、真实 Linux 21/21 已归档，见 `summary.md`/`commands.json`/`verify-slice-report.json`。
- **复审结论**：独立只读评审子代理复审确认 F-01/F-02/F-03/F-05 全部 closed，F-04 跨租户/DataScope 测试与 390 视口 smoke 已补充且受限角色浏览器 E2E 显式记录，最终结论 `approved`。
- **Sonar 重复率修复复审**：PR CI 首轮唯一代码门禁失败为 SonarCloud 新代码重复率 3.47%（≤3%）；将三新 handler 的解析/身份/授权审计归因/错误 key 抽取至 `cmdb/remote/handler_helpers.go` 后，同评审子代理只读复核确认校验顺序、错误映射、metadata-only Audit 归因与无泄漏边界不变，结论 `approved`（无 P0/P1/P2 问题）。

## 评审范围

- `shared/remoteaccess` 命令 Provider、limits/errors/types 与测试；`cmdb/command`、`cmdb/inspection`、`cmdb/history` 全部服务/处理器/模型/测试。
- CMDB 路由权限绑定、metadata-only Audit、requestlimits、Host 解析、菜单/权限/i18n seed、迁移 `000056` 与 overlay。
- 前端工作台/命令弹窗/巡检弹窗/API/五语言 locale 与 fallback、smoke/unit 测试。
- 文档、真实 Linux 验收摘要/log、overlay 报告与边界（Base 未改动、无 Deploy/FileDist 依赖）。

## 发现与处置

| 编号 | 级别                       | 发现                                                                                                                                             | 处置                                                                                                                                                                                                                                                   | 状态                                    |
| :--- | :------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------- |
| F-01 | P1（收口门禁，非代码缺陷） | 评审时最终 `verify:slice` 仍为修复 smoke locator 前的失败报告；evidence 缺 commands/summary/review/ui 截图；manifest 与 STATUS/TASK_INDEX 未更新 | 重跑 `verify:slice --infra local --scope cmdb` **17/17 PASS**（smoke 16/16，含新工作台/命令/巡检/历史/390 用例）；归档 `verify-slice-report.json`、`ui/*.png`、live 证据；完成 manifest/STATUS/TASK_INDEX 收口                                         | closed                                  |
| F-02 | P2                         | 巡检解析边界：缺失可用内存字段误判 100% 失败；负载 NaN/Inf/负值/缺失核数可能误判                                                                 | 记录字段缺失/非法并与 0 区分；内存 availability 缺失/非法返回 unknown；负载拒绝 NaN/Inf/负值/非正核数；新增异常输入解析测试；最终 CGO `-race` PASS                                                                                                     | closed                                  |
| F-03 | P2                         | `.business-overlay-report.json` 中 5 个 i18n fallback 文件哈希早于最终编辑                                                                       | 所有源码/文档/UI 编辑完成后重跑刷新脚本，并核对 0 missing/0 hash mismatch                                                                                                                                                                              | closed                                  |
| F-04 | P2（测试增强）             | 缺少真实 HostService 跨租户/DataScope 拒绝测试与受限角色浏览器 E2E；390 视口未覆盖新弹窗                                                         | 新增 `remote_services_isolation_test.go`（command/inspection/history 跨租户与 DataScope 拒绝、未授权不打 provider）；smoke 增加 390 工作台/命令弹窗、overflow 与截图断言；权限路由/Casbin 29 键覆盖。浏览器受限角色专项 E2E 仍作为后续测试增强显式记录 | partially-closed / documented-follow-up |
| F-05 | P2（UI/a11y）              | 命令超时输入缺少关联 aria-label 与整数精度保护                                                                                                   | 增加 `aria-label`、`step=1`、`precision=0` 与 1..300 有限值归一化；type-check/lint/smoke 通过                                                                                                                                                          | closed                                  |

## 已验证的安全与质量要点

- **权限/租户**：新 4 条路由精确绑定 `command-exec`/`inspect`/`history`；权限路由测试覆盖 29 键、方法/路径不扩张、静态兄弟路由保护；服务层统一经 `ResolveRemoteTarget` 校验租户/DataScope；真实 HostService 跨租户/DataScope 测试拒绝且不触发 provider。
- **内容不落库/不泄漏**：命令表只有元数据（无命令文本/stdout/stderr/地址/凭据）；巡检表只保存解析后检查摘要、计数与耗时；历史聚合带租户+主机过滤且排除原始 provider 命令/巡检事件；metadata-only Audit 中间件不读取/不落盘命令 body（测试 + 真实验收均验证历史/证据无标记泄漏）。
- **SSH 安全**：复用严格 SHA256 Host Key 与凭据 fail-closed；超时/取消关闭在途连接；命令/输出/并发上限与资源清理完整；真实 SSH 测试与真实 Linux 验收覆盖 UTF-8、非零退出、1.1MB 截断、凭据停用拒绝。
- **固定巡检**：只读常量脚本、五项阈值解析、非 Linux 拒绝、异常输入归类 unknown；快照读取按 host+tenant 范围。
- **边界/交付**：Base 未改动；无 Deploy/FileDist 导入；迁移源与生成副本一致；五语言 locale/fallback/后端 seed 一致；Design System/UI contract 通过；真实截图包含 1440 与 390 工作台、命令/巡检弹窗与历史。

## 显式遗留风险/缺口

- 浏览器受限角色（仅 detail/单动作权限）对新 UI 的专项 E2E 未运行；由后端路由策略/Casbin、服务跨租户/DataScope 测试、handler 身份测试和前端权限隐藏覆盖，保留为测试 follow-up。
- 共享靶机仅执行非破坏性验收；专用隔离 Linux 靶机的 Host Key 轮换/清除、SSH 停服、网络中断等破坏性/故障注入验收延期。
- 浏览器大文件下载 XHR blob 内存优化沿用 Phase 3.1 延期项。
- 批量命令/巡检、脚本市场、策略/巡检 DSL、定时任务中心、Agent、回放与 Windows WinRM 不在本批范围。

## Machine Readable

```json
{
  "taskId": "2026-12-20-ops-cmdb-phase3-batch2",
  "reviewer": "Independent read-only reviewer subagent (general agent, session ses_d6cdad82dffe7JCl1PoWyCd7fr)",
  "verdict": "approved",
  "tier": "L2",
  "reviewType": "independent-read-only-subagent-review",
  "reviewedAt": "2026-12-20",
  "findings": [
    {
      "id": "F-01",
      "severity": "P1",
      "status": "closed",
      "area": "closeout-evidence",
      "summary": "Final verify:slice/smoke evidence and manifest/STATUS/TASK_INDEX closeout were pending at initial review; final verify 17/17 and smoke 16/16 passed, evidence and statuses archived.",
      "files": [
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch2/verify-slice-report.json",
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch2/ui/",
        ".harness/tasks/2026-12-20-ops-cmdb-phase3-batch2/manifest.json"
      ]
    },
    {
      "id": "F-02",
      "severity": "P2",
      "status": "closed",
      "area": "inspection-parser",
      "summary": "Missing availability metrics and NaN/Inf/negative/missing load inputs now classify as unknown; regression tests added.",
      "files": [
        "backend/modules/business/cmdb/inspection/parser.go",
        "backend/modules/business/cmdb/inspection/parser_test.go"
      ]
    },
    {
      "id": "F-03",
      "severity": "P2",
      "status": "closed",
      "area": "overlay-report",
      "summary": "Overlay report refreshed after final source/i18n/UI edits with zero missing and zero hash mismatch.",
      "files": [".business-overlay-report.json"]
    },
    {
      "id": "F-04",
      "severity": "P2",
      "status": "partially-closed",
      "area": "test-depth",
      "summary": "Real HostService cross-tenant/DataScope test and 390 workbench/modal smoke added; restricted-role browser E2E explicitly deferred as follow-up.",
      "files": [
        "backend/modules/business/cmdb/remote_services_isolation_test.go",
        "frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts"
      ]
    },
    {
      "id": "F-05",
      "severity": "P2",
      "status": "closed",
      "area": "ui-accessibility",
      "summary": "Command timeout input now has aria-label, integer step/precision and 1..300 finite normalization.",
      "files": ["frontend/src/modules/business/cmdb/host/CmdbCommandModal.tsx"]
    }
  ],
  "verified": {
    "permissionsAndTenant": {
      "status": "closed",
      "notes": "29 CMDB keys route/Casbin tested; real HostService cross-tenant/DataScope isolation test added."
    },
    "contentNonPersistence": {
      "status": "closed",
      "notes": "Command/inspection/history DB/Audit/log/history contain metadata only; metadata-only audit body protection tested and real Linux history checked."
    },
    "sshSafetyAndCleanup": {
      "status": "closed",
      "notes": "Strict host-key/credential fail-closed, bounded command/output/concurrency, timeout/cancel connection close verified by race tests and real Linux acceptance."
    },
    "inspectionBaseline": {
      "status": "closed",
      "notes": "Fixed read-only Linux baseline, malformed-input unknown handling, non-Linux rejection, run snapshot scope verified."
    },
    "uiAndI18n": {
      "status": "closed",
      "notes": "5 locales/fallback complete; smoke 16/16 including 1440 and 390 workbench/command/inspection/history screenshots; UI contract/contrast gates pass."
    },
    "boundaries": {
      "status": "closed",
      "notes": "pantheon-base untouched; no Deploy/FileDist imports; migration 000056 source/generated synchronized."
    }
  },
  "knownGaps": [
    "Restricted-role browser E2E for new workbench/modals remains a documented follow-up; covered by route/Casbin, handler identity, real HostService isolation tests and frontend permission hiding.",
    "Destructive/fault-injection acceptance on dedicated isolated Linux host deferred.",
    "Browser large-file download XHR blob memory optimization deferred.",
    "Batch commands/inspections, script marketplace/DSL, scheduler, Agent, replay, Windows WinRM out of scope."
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-20-ops-cmdb-phase3-batch2/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-20-ops-cmdb-phase3-batch2.task.md",
    "evidence": ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch2/commands.json",
    "reviewFile": ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch2/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-20-ops-cmdb-phase3-batch2/plan.md",
      ".harness/tasks/2026-12-20-ops-cmdb-phase3-batch2/EXECUTION_QUEUE.md"
    ]
  }
}
```
