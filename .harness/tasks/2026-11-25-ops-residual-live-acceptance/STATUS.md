# 真实环境残余验收（多租户、受限角色、SA 轮换、Ingress、Velero、race Redis）

- Status: planned（环境阻塞）
- Updated: 2026-11-27
- Baseline: 444ce8e（报告）/ a2d69d4a（规划）；候选以开工时 main 为准
- Owner: 真实验收负责人
- Priority: P0
- Activation: core
- Dependencies: T05、T11、T12、T13、T14

## 2026-11-27 环境核实

| 项                             | 当前可用性                                                       | 结论                                     |
| ------------------------------ | ---------------------------------------------------------------- | ---------------------------------------- |
| 隔离 MySQL                     | 可用（`.env` `PANTHEON_DSN`，testmysql 每用例独立库）            | 可支持数据库相关回归                     |
| 测试 Redis                     | 本机 6379 运行中（需口令），26316 未监听                         | 完整 `-race` 的 Redis 依赖未齐           |
| 本机 Go race                   | 链接失败：Go 调用 `D:\msys64\mingw64\bin\gcc.exe` 时依赖解析失败 | 不能在本机声称 race PASS；以宿主 CI 为准 |
| 多租户 `tenant_mode=multi`     | 未配置                                                           | V4 无法执行                              |
| 低权限 SSH restart/cancel 用户 | 未提供                                                           | V7 无法执行                              |
| SA 轮换/撤销                   | 未提供                                                           | V8 无法执行                              |
| Ingress provider / Velero      | 未提供                                                           | 无法执行                                 |
| WebSocket 资源释放观察         | 未提供运行环境                                                   | 无法执行                                 |

## Next Atomic Action

环境具备一项执行一项，每项写候选绑定回执（候选 commit、二进制/数据库身份、provider 版本）。不要用推断或构建通过替代真实运行结果。

## Evidence

尚未执行。可复用的 lane：T16 既有探针、`backend` 定向测试、`.harness/evidence/2026-11-20-ops-review-live-runtime-acceptance/`。

## Known Gaps

- 上表全部运行态项保持 open；不关闭任务。
- 全新安装/升级/回滚与最终交付收口归 T17。
- `GAP-ARGOCD-ENVKEY` 仍需探针专用密钥。
