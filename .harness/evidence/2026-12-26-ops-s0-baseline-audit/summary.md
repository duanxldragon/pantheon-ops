# 2026-12-26-ops-s0-baseline-audit 总结

## 范围

路线图 S0（PLAN-001～008）只读审查。未修改产品代码、API、数据库、权限、菜单、i18n 或 Base 仓文件。

## 关键结论

- **基线**：Ops main `07d54fdb21672386c6244dd24d250cd514eddc7f`；Base main `1bbf57854b89941bfa7178285e05b07423743adb`（`pantheon-base-v0.26.8`）；Ops VERSION `0.26.8` 与 Foundation 锁定一致。
- **CI/门禁**：Ops main 四个 push run 全部 success；PR #312 必需检查全部 SUCCESS（仅非必需 Automate Solo PR 因缺 `RELEASE_GATE_TOKEN` 失败）；Base main runs 全部 success。Ops main 受分支保护（Quality Gates + Security Gates，enforce_admins=true）；**Base main 无分支保护**（S0-F-10）。
- **SonarCloud**：Ops main 分析 revision=`07d54fdb`，Quality Gate OK，仍有 3 条未解决 `go:S3776`（`cmdb/schedule/service_test.go:294` CC19、`cmdb/history/service.go:184` CC16、`cmdb/webshell/ws_bridge.go:180` CC16）；Base main 0 issue。未新增 NOSONAR/eslint-disable/阈值放宽。
- **Foundation/Overlay**：overlay 60 paths；shared drift 965/955/10/616/52；inheritance 0 findings；boundary 0 findings；52 个 overlay 业务迁移与包内副本 52/52 字节一致。
- **Harness**：实际 183 manifests（181 completed + 2 abandoned），TASK_INDEX 与之一致；STATUS 第 41 行计数过期（179/2/181）；check-task-packet 28 PASS/196 FAIL（主因 `business/*` Primary Layer 被拒）；check-evidence 107 FAIL；check-review 115 FAIL；check-method-consumption 本地 harness checkout 不一致；8 个 manifest 缺 taskDoc，1 缺 summary，4 缺 review。
- **浏览器验收（PLAN-006）**：真实 Chrome 19/19 checks PASS，0 console errors；登录/工作台 1440×900 与 390×844 无横向溢出；Ops Logo 与中英文品牌文案（正常浏览器路径）；主题/语言控件、键盘焦点、无效登录错误、登录/刷新/过期重定向/登出均通过；5 张截图 + `browser/result.json` 归档。
- **成果盘点**：CMDB Phase 1–4、模块治理、GraphStage、Deploy DAG、品牌/登录/i18n 已有实现与历史证据；本轮仅实测浏览器、边界/漂移/继承/overlay 与外部查询；未重跑业务全套测试；未验证项显式登记（WinRM 真机、ArgoCD provider、T19 cancel、深色主题、受限角色浏览器路径）。

## 证据

- 报告：`docs/reviews/roadmap-2026-12/S0-BASELINE-AUDIT.md`
- 问题清单：`docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`
- 命令记录：`.harness/evidence/2026-12-26-ops-s0-baseline-audit/commands.json`
- 浏览器：`.harness/evidence/2026-12-26-ops-s0-baseline-audit/browser/{result.json,*.png}`

## 残留与 Gate

- P0：0。
- P1 后续：S0-F-01（3×S3776）、S0-F-02（task-packet checker 规则）、S0-F-03（证据/评审严格模式历史包）、S0-F-04（STATUS/任务资料缺失与评审 gap）、S0-F-10（Base main 分支保护）。
- P2：S0-F-05～09。
- 维护者 Gate：确认基线报告与 P1/P2 清单后进入 S2；WinRM 是否继续搁置待确认。
- 无独立只读评审（已记录 gap）。
