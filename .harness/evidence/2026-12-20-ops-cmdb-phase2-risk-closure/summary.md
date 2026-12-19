# 2026-12-20-ops-cmdb-phase2-risk-closure 收口总结

## 范围

针对 `docs/reviews/cmdb/CMDB-01-CURRENT-STATE-REVIEW.md` 保留的 D-07～D-13 风险逐项收口；基线 `main=1a56ce0e`，不修改 `pantheon-base`，不引入 WebShell/SFTP/远程命令/巡检中心。

## 收口结果

- **D-07 独立凭据基础设施**：新增 `backend/modules/business/credential`（`Ref` 存储模型、AES-256-GCM 加解密、Scope/DataScope 可见性、CRUD 生命周期、`ResolveHostCredential`）；`opsinit` 直接注入 CMDB 并显式调用 `credential.Service.Migrate()` 拥有表迁移，CMDB 包不再经 Deploy 服务解析凭据；Deploy 保留原 API 并委托同一基础设施，保留 `biz_deploy_credential_ref` 表名与既有错误 key 以兼容升级。
- **D-08 采集运行模型**：新增 `CollectionRun` 与迁移 `000054_cmdb_host_collection_run`（`cmdb/migrations` 与 `pkg/database/migrations` 同步），记录状态/稳定 error key/耗时/actor/信任新密钥标记/单个 `collected_at`；`Collect` 成功、失败（含结果持久化失败）路径均落记录；新增 `GET /hosts/:id/collection-runs`（复用 `host:detail`）；详情页新增采集信息卡（Loading/Empty/Error、耗时、错误翻译、信任密钥标记），采集失败后显式刷新运行历史。
- **D-09 trustNewHostKey 权限/审计**：新增 `business:cmdb:host:trust-key` 权限与 `POST /hosts/:id/collect/trust-host-key` 专用路由、独立审计标题；普通 `/collect` 对 `trustNewHostKey=true` fail-closed 返回 `business.cmdb.collect.trustHostKeyPermissionRequired`；前端按 canonical `business.cmdb.collect.sshHostKeyMismatch` 识别指纹不匹配并按权限启用勾选/调用专用路由；seeds/权限路由/前端权限清单同步（有效权限 22→23）。
- **D-10 生命周期**：`assigned` 主机可直接 `retire`（仍检查有效服务引用）；新增 `restore`（兼容 `unretire`）retired→pending，清空连接状态/观测时间并检查有效服务引用；前端退役状态显示恢复操作。
- **D-11 批量标签**：新增 `POST /hosts/batch/labels`，逐项校验租户/DataScope/资源存在、标签合法性、`state_version` CAS，返回逐项 `success/stateVersion/errorKey`；前端列表批量操作栏新增批量标签弹窗与部分失败结果展示。Group 按既有设计保持动态条件分组（无持久成员表），批量标签变化实时影响分组匹配，不引入远程批量命令。
- **D-12 前端权限声明**：移除前端未 seed 的 `host:list/group:list/label:list`，对齐后端 23 个有效权限键（新增 trust-key）。
- **D-13 canonical 错误 key**：CMDB Host/Group/Label 业务错误全量迁移为 `business.cmdb.*` lowerCamelCase，`failHostError`/`failGroupError`/`failLabelError` 显式透传 canonical key 并对非业务错误回落 `request.failed`（复审发现并修复 group/label helper 自递归缺陷，补 fallback 单测），导入/导出逐行错误 key 同步，前端移除 `cmdbhost.` 旧前缀判断，五语言 JSON/TS 资源与后端 seed 同步，中英文 `BUSINESS_ERROR_SEMANTICS_APPENDIX` 增加 Phase 2 canonical 清单。

## 边界与安全

- 未修改 `pantheon-base`；CMDB 包无 Deploy/FileDist import；`opsinit/cmdb_credential_adapter.go` 仅依赖独立 `credential` 包。
- 采集运行记录不保存凭据、私钥、原始连接错误或目标地址；批量标签返回稳定 error key；前端截图已脱敏（使用随机测试 IP/主机名，无凭据）。
- `business-overlay.json` 与 `.business-overlay-report.json` 已包含 `backend/modules/business/credential` 目录，避免 smoke 生成模块清理误删新基础设施。

## 验证摘要

- 后端：`go test -count=1 ./modules/business/cmdb/... ./modules/business/credential/...` PASS；MinGW64 CGO `-race` 同范围 PASS；Deploy 凭据/Scope/Tenant 定向回归 PASS（真实 MySQL）；`golangci-lint run --new-from-rev=main` 变更包 0 issues；`go build ./cmd/server` PASS。
- 前端：type-check PASS、eslint 0、CMDB Vitest 4 文件 11 用例 PASS（含 trust-key 路由选择与 canonical mismatch 识别）、全量 unit 80 文件 546 用例 PASS、`npm run build`（含全部 prebuild 门禁）PASS。
- 运行时：重新构建并启动本地真实后端 8080 + MySQL/Redis + Vite 5173，`npm run test:smoke:business:cmdb` **14 passed (1.1m)**；截图归档 `ui/`（含 phase2 采集/恢复详情、列表、详情路由、移动端）。
- Harness：目标任务 task-packet/evidence/review/TASK_INDEX、docs-frontmatter/encoding/structure/business-overlay 通过；独立只读评审两轮（首轮 changes requested → 修复 P0/P1/P2 后复审）结论见 `review.md`。

## 已知缺口

- 本地完整 `deploy` 包测试因 Windows 单机 MySQL 测试库耗时超过 10 分钟超时，本次以凭据/Scope/Tenant 定向回归 + PR CI 完整 Backend Tests 覆盖。
- 未重复连接外部 115 真机执行 SSH 验收（沿用 2026-12-19 证据）；本次 UI/API 风险收口用本地真实后端/MySQL/Playwright 验证。
- D-07 保留旧表名 `biz_deploy_credential_ref`；D-11 分组保持动态条件模型，通过批量标签 API 调整成员；无新增阻塞风险。
