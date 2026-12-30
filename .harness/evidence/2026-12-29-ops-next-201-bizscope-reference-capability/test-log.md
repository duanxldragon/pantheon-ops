# NEXT-201 验证日志

日期：2026-12-29

| 检查                                                                                                                                                                                        | 结果                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `check-intake-card`                                                                                                                                                                         | PASS，Open Questions: none                                                                |
| `go test ./modules/business/bizscope ./modules/business/applications ./modules/business/k8s ./modules/business/deploy ./modules/business/opsinit ./modules/business`（工作目录 `backend/`） | PASS                                                                                      |
| `go test ./modules/business/...`（工作目录 `backend/`）                                                                                                                                     | 代码包编译与相关包通过；唯一失败为既有 observability Redis 测试，`127.0.0.1:26316` 未启动 |
| `npm run check:business-boundaries`                                                                                                                                                         | PASS                                                                                      |
| `npm run check:boundaries -- --strict`                                                                                                                                                      | PASS，0 findings                                                                          |
| `npm run test:module-governance`                                                                                                                                                            | PASS，8/8                                                                                 |
| `git diff --check`                                                                                                                                                                          | PASS                                                                                      |

## 回归覆盖

- BizScope 软删除引用仍不阻塞删除。
- Applications/K8s/Deploy 的 owner-side reference checks 通过 capability 暴露。
- BizScope 缺少完整三类引用 capability 时拒绝删除，避免模块停用后遗留引用悬空。
- request tenant context 由各 owner service 的 `tenant.Scoper` 继承。
