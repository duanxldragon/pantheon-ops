# 2026-12-19-ops-cmdb-115-e2e-acceptance 总结

## 结果

按用户要求完成 115 真机 E2E 与冒烟验收。**PASS**。

## 执行过程

1. 通过真实 API 查询 115 主机；删除时首次触发 `cmdbhost.active_service_reference`，先删除其活动 service instance，再成功删除旧 115 主机（id=1）。
2. 首轮删除后重跑遇到两处环境/夹具问题并处理：
   - 一次初始 SSH 采集瞬时 `cmdbhost.ssh_connect_failed`；同参数直接复采成功（真实采集约 0.9s，OS/CPU/内存/磁盘/指纹成功）。
   - BizScope 临时环境 `acceptance-temp-delete` 因软删除残留与唯一键 `uk_biz_business_environment_scope_code` 冲突导致创建 500；清理该测试夹具行，并将 acceptance spec 临时环境 code 改为带 runId 后缀以避免后续验收重跑冲突（未改 bizscope 产品代码，作为观察项记录）。
3. 在 `ops-acceptance-115.spec.ts` 补充实时断言：
   - Host 列表关键字 + `connectivityState=reachable` 过滤 + `sortBy=hostname&sortOrder=asc` 白名单排序包含 115；
   - 非法排序字段 `sortBy=id;drop` 被拒绝；
   - 针对 115 的 CSV `import/preview` 返回 total=1/update=1/create=0/failed=0/applied=false 且预览后 `stateVersion` 不变；
   - 标签赋值携带 `expectedStateVersion` 递增版本，旧版本 stale 更新被拒绝；
   - 动态分组 `groupId` 过滤包含 115。
4. 删除旧主机后重新登记真实 115 主机，最终全链路 E2E **1 passed (57.4s)**：真实 SSH 采集/自动固定指纹/错误指纹拒绝/固定指纹复采、标签与分组、BizScope 绑定与环境、Service/Deploy 真 SSH/FileDist/真实 k3s/排障/Prometheus/告警、UI 菜单切换与 22 张脱敏截图。
5. CMDB Playwright 冒烟 **13/13 passed (54.1s)**。

## 保留数据与证据

- `acceptance-summary.json`（verdict PASS，target 脱敏为 `<target-host>`，hostId=48、label/group/scope/environment/credential/service/instance/task/file/cluster/datasource/target/alertRule 均保留）。
- `ui/` 下 22 张脱敏截图（目标地址与凭据在截图前掩码）。
- commands.json 记录真实命令、首轮失败/重试与夹具清理说明；无目标地址/密码/私钥明文。

## 已知限制

- 未修改 Base 或 BizScope 产品代码；BizScope 软删除+唯一键观察项留待独立任务处理。
- 未 push main、未创建/合并 PR。
