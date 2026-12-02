# Pantheon Ops 浏览器证据索引

基线后端 SHA-256 `5B35D467D148BAAE74EB1B9974D8572DA992E75A68E0541774DFB0E488472BF1`，实现候选后端 SHA-256 `C4319B3B0AE0AFE4E43625F69E6564AB7D07BEF84424718F6306CF151C6F6246`。前端基线 checkout 是 cad21479，改造后为同 checkout 加本次产品 diff。Chromium 158.0.8127.18，隔离管理员、简体中文，合成缺失对象 999999。主题/尺寸为桌面浅色/暗色 1440×900、手机浅色/暗色 390×844、中间浅色 768×1024。

| 回执                                   | 覆盖                                                                        |
| -------------------------------------- | --------------------------------------------------------------------------- |
| [route-sweep.json](route-sweep.json)   | 37 条路由 × 五模式。记录截图文件名、加载后短等候时的布局和 HTTP 请求。      |
| [stale-before.json](stale-before.json) | 3 条深链 × 五模式，等待结果组件出现再截图。                                 |
| [stale-after.json](stale-after.json)   | 3 条深链 × 五模式，记录主对象 HTTP 和应用码、toast 数、布局与键盘返回结果。 |

原始截图、服务日志和回放工件仅在本地隔离目录 `.tmp/ops-global-ux`。仓库保留回执和已抽查、脱敏的代表性截图。可用随附 Playwright 回归及隔离运行命令复测。 [实现回执](../../../.harness/evidence/2026-12-02-ops-ux-stale-detail/summary.md)

## 代表渲染与复验

- [手机浅色改造前后](detail-before-after.png)
- [文件分发桌面暗色](filedist-desktop-dark.png) · [集群中间宽度](k8s-intermediate.png) · [业务域手机暗色](bizscope-narrow-dark.png)
- [集群仅详情权限 403](k8s-detail-view-only.png) · [业务域仅详情权限 403](bizscope-detail-view-only.png)

受限路径通过 Playwright 继承真实登录壳体，替换身份查询和个人中心响应中的权限，并模拟业务详情 403。两张受限场景截图来自本地 CI 模式的 K8s smoke 复测。实际数据范围用 Gin、MySQL 集成测试核验。文件分发正向 smoke 完成上传、任务详情、列表及清理。隔离管理员、Vite 与 API 环境变量和回执见[实现证据](../../../.harness/evidence/2026-12-02-ops-ux-stale-detail/commands.json)。
