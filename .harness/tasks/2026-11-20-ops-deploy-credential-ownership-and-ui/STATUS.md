# 部署凭据资源授权与管理页面

- Status: completed
- Updated: 2026-11-27
- Baseline: main `cb880eea`（规划基线 a2d69d4a，foundation `pantheon-base-v0.18.9`）
- Owner: 部署凭据负责人
- Priority: P1
- Activation: core
- Dependencies: T03（completed）、T04（completed）

## Next Atomic Action

无。V5 与 1440/390px 视觉验收已完成；凭据级 tenant 隔离转 T19 V4。

## Evidence

- 后端：凭据按业务域归属，列表/更新/删除走数据范围；启动/预览要求凭据与任务同域；在用凭据拒绝删除；`scope=0` 为管理员平台级。
- 迁移：`000042_deploy_credential_scope` 幂等加列与索引，历史行保留 0。
- 前端：`business/deploy/credential/DeployCredentialList` 页面 + 菜单/路由/权限 + 五语言文案。
- 命令与结果：`.harness/evidence/2026-11-20-ops-deploy-credential-ownership-and-ui/commands.json`
- 结论与 gap：同目录 `summary.md`、`review.md`（verdict: changes requested）。

## Known Gaps

1. [closed 2026-11-27] V5 真实 SSH 凭据使用/轮换已在 115.190.251.143 执行（`v5-live/summary.md`）。
2. [closed 2026-11-27] 1440px/390px 列表/创建错误/创建成功/编辑截图见 `visual/`；明暗主题未单独截图。
3. [delegated] `tenant_id` 仍为 0，凭据级租户隔离由 T19 V4 验证（T14 负责扩展表租户归属）。
4. `businessOverlayComponentRegistry.ts` 仅追加页面注册，作为业务 overlay 扩展点记录在 manifest expectedFiles。
