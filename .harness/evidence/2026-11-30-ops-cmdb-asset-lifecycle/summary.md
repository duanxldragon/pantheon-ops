# CMDB 资产生命周期与邻接关系 — Summary

## Candidate

- `pantheon-ops`, baseline `26b5f098` + uncommitted working tree; foundation `pantheon-base-v0.19.1` (`7f5cc804`).
- Maintainer decision: asset provenance scope is manual + CSV import only.

## Contract

- **来源**：`source_type=manual|import`；人工创建为 manual，CSV 导入新建为 import；重复导入不覆盖既有来源；迁移 000048 给旧行默认 manual。
- **最近观测**：沿用 `connectivity_observed_at`，不复制第二个时间戳。
- **可靠性**：`unreachable` → 失联；`reachable` 且 10 分钟内观测 → 在线；超过 10 分钟 → 观测过期；`unknown`/无时间 → 未观测。生命周期状态保持独立。
- **邻接**：详情继续展示服务实例与最近 5 条部署任务，不做全屏拓扑或关系推断。

## Changes

- `backend/pkg/database/migrations/000048_cmdb_asset_lifecycle.{up,down}.sql`：带 `information_schema` 守卫的列增删。
- `host_model.go` / `host_dto.go` / `host_state.go` / `host_service.go` / `host_import_export.go`：来源字段、常量、兼容归一化与导入标记。
- `frontend/.../api.ts`：补充 connectivity/source 字段类型。
- 新增 `frontend/.../reliability.ts` 与其单测；列表新增来源/可靠性列，详情新增可靠性指标、来源与最近观测。

## Verification

| Check                                                  | Result                               |
| ------------------------------------------------------ | ------------------------------------ |
| `go build ./...`                                       | pass                                 |
| `go test -count=1 ./modules/business/cmdb/...` (MySQL) | pass（cmdb/group/host/label）        |
| 000048 手工 up/down（临时库）                          | pass（默认 manual；down 后列计数 0） |
| `tsc -b`                                               | pass                                 |
| `hostReliability` 单测                                 | 4/4 pass                             |
| eslint                                                 | pass                                 |
| `vite build`                                           | pass                                 |

## Gaps

- 未采集桌面/窄屏渲染截图，留待统一真机验收。
- 无独立 L2 评审。
