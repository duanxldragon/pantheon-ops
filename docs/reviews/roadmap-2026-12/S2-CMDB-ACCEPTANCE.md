---
title: S2 CMDB Phase 4 验收波次报告（CMDB-001～016/018）
doc_type: Acceptance
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s2-cmdb-acceptance/intake-card.md
---

# S2 CMDB Phase 4 验收波次报告

- 基线：Ops main `07d54fdb21672386c6244dd24d250cd514eddc7f`
- 验收矩阵：`.harness/evidence/2026-12-27-ops-s2-cmdb-acceptance/acceptance-matrix.md`
- 任务包：`docs/harness/tasks/2026-12-27-ops-s2-cmdb-acceptance.task.md`
- 证据目录：`.harness/evidence/2026-12-27-ops-s2-cmdb-acceptance/`
- 关联问题清单：`docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`

## 结论摘要

本轮对 CMDB Phase 4 执行验收波次：当前 HEAD 的 CMDB 后端测试（15/15 包，45 个测试文件、221 个测试函数）与 credential/secrets（2/2 包）全部通过；`verify-slice --infra local --scope cmdb` 17/17 步通过，包括前端 type-check/lint/i18n audit/605 单元测试/build、后端 CMDB CGO `-race`、以及真实后端 Playwright CMDB smoke 26/26 通过（含受限角色只读与 1440/390 响应式）。未发现新的产品 P0/P1 缺陷。

本轮同时使用当前 HEAD 重建后端二进制，在 Docker `pantheon-cmdb-isolated-ssh:latest` 隔离 Linux SSH 靶机实跑 4 条真机 lane：schedule 41/41、batch 15/15、agent 41/41、destructive 21/21 全部 PASS。显式缺口：Windows WinRM 真机维持搁置；多实例定时任务并行竞争/崩溃故障注入、真实远程 SFTP/WebShell 会话、录屏真实回放浏览器路径/保留清理、全 API 越权无副作用矩阵未在本轮实跑（SFTP/WebShell/录屏有历史证据）。CMDB-018 冻结评审需维护者基于验收矩阵签署（P0=0；P1 遗留 S0-F-01 3 条 S3776 代码异味已由独立任务重构，待提交后复扫确认；真机未验能力需列为冻结限制/风险接受）。

## 本轮执行

| 步骤 | 命令/方式                                                                                                                                       | 结果                                                                                                                                                                                                                                                                                                                                                        |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `go test -count=1 ./modules/business/cmdb/...`（本地 MySQL/Redis，`.env.local` 只注入环境变量）                                                 | 15/15 包 PASS；日志 `cmdb-go-test.log`                                                                                                                                                                                                                                                                                                                      |
| 2    | `go test -count=1 ./modules/business/credential/... ./modules/business/secrets/...`                                                             | 2/2 包 PASS；日志 `cmdb-support-test.log`                                                                                                                                                                                                                                                                                                                   |
| 3    | `node scripts/verify-slice.mjs --infra local --scope cmdb`                                                                                      | 首次因缺少 Playwright Chromium Headless Shell 1260 在 smoke 步骤失败（24 浏览器用例无法启动，2 API 用例通过；保留报告 `verify-slice-cmdb-attempt1-missing-browser.json`）→ 安装 Playwright 1260 后复跑 **PASS 17/17 步**（含 `backend:go-test-race`、前端 605 unit tests、smoke 26/26）；报告 `verify-slice-cmdb-report.json`、日志 `verify-slice-cmdb.log` |
| 4    | 当前 HEAD 重建后端 (`go build -o ../.tmp/s2-live-server.exe ./cmd/server`)，Docker 隔离 Linux 靶机 lane：schedule / batch / agent / destructive | 全部 PASS：schedule 41/41、batch 15/15、agent 41/41、destructive 21/21；摘要 `isolated-linux-*-summary.json`、日志 `isolated-linux-*.log`；已清理容器/测试数据                                                                                                                                                                                              |
| 5    | 验收矩阵逐项映射 CMDB-001～018                                                                                                                  | 见 `acceptance-matrix.md`                                                                                                                                                                                                                                                                                                                                   |

## 验收结果概览

- **完全通过（本轮自动化+smoke/单测+真实隔离 Linux lane）**：CMDB-001（资产生命周期）、CMDB-002（采集链路，含真机采集/历史 metadata-only）、CMDB-003（分组/关系/归属）、CMDB-004（凭据/密钥基础安全）、CMDB-005（SSH Host Key 信任/轮换/SSH 故障/超时/并发，destructive lane 21/21）、CMDB-008（单机命令真机基线/超时/并发/历史脱敏）、CMDB-009（批量命令真机双主机部分失败/超时/巡检，batch lane 15/15）、CMDB-010（巡检与 DSL）、CMDB-011（脚本市场）、CMDB-012（定时任务真机 CRUD/执行/参数注入/历史/清理，schedule lane 41/41；多实例故障注入除外）、CMDB-013（Agent 生命周期，含真实上报/轮换/启停与受限角色 smoke，agent lane 41/41）、CMDB-017（本轮未发现产品缺陷）。
- **部分通过 + 显式 gap**：
  - CMDB-006 SFTP：单测与历史 SFTP/大文件证据通过；真实远程 SFTP 链路本轮未重跑。
  - CMDB-007 WebShell：单测与历史 webshell/recording 证据通过；真实 WebShell 会话/断线重连/撤权退役本轮未重跑。
  - CMDB-012 定时任务：多实例并行租约竞争/fencing/崩溃故障注入未在本轮实测（单实例真机 lane 已通过）。不宣称 exactly-once。
  - CMDB-014 录屏安全：单测通过；真实 WebShell 录制/replay 浏览器与保留清理执行未在本轮实跑；历史 12-22 recording 证据现存。
  - CMDB-016 多租户/DataScope：跨租户与 DataScope 单测、受限角色 smoke 通过；全 API 越权无副作用系统矩阵留 S5 SEC-003/009。
- **未验证**：CMDB-015 Windows WinRM 真机（单测通过；按维护者要求搁置，需确认 RC1 限制）；CMDB-018 冻结评审（待维护者签署）。

## 缺陷清单（CMDB-017）

- 本轮无产品代码缺陷可登记。首次 verify-slice 失败为本地工具环境缺口（Playwright 浏览器版本 1260 未安装），已安装匹配版本并复跑全通过；不作为产品缺陷。
- 既有 P1 代码异味 S0-F-01（`cmdb/schedule/service_test.go:294`、`cmdb/history/service.go:184`、`cmdb/webshell/ws_bridge.go:180` 3 条 `go:S3776`）仍为独立修复任务，不因本轮验收通过而关闭。

## 冻结评审输入（CMDB-018）

- 建议冻结范围：CMDB Phase 1–4 主体（资产/分组标签/BizScope 归属/采集/凭据/SSH/SFTP/WebShell/单机命令/批量命令/巡检 DSL/脚本市场/定时任务/Agent/录屏/WinRM 配置采集）@ `07d54fdb`（实际冻结 SHA 以维护者批准时 HEAD 为准）。
- 已验证能力：上述完全通过 + 部分通过单测/smoke/历史真机证据（详见验收矩阵）。
- 未验证能力/限制：Windows WinRM 真机；真实远程 SFTP/WebShell 会话；多实例定时任务并行竞争/故障注入；录屏真实浏览器回放/保留清理；全量越权无副作用矩阵。
- 风险接受人/签署：待维护者指定并签署；冻结后仅安全修复与正确性缺陷进入 CMDB 维护，不再常规扩张功能。

## 下一步

1. 维护者确认 CMDB-015 WinRM 搁置与 CMDB-018 冻结范围/风险接受。
2. 若批准继续，进入 S3 核心业务闭环（FLOW-001 验收环境 → FLOW-002～008 主机监控闭环 → FLOW-009～014 K8s → FLOW-015～020 Deploy → FLOW-021～022 告警）。
3. P1 治理项（S0-F-01 3×S3776 已重构待复扫、S0-F-02～04、S0-F-10、ARCH-F-01/02）按独立任务跟踪。
