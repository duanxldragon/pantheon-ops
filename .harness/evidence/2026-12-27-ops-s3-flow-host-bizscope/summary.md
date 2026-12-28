# 2026-12-27-ops-s3-flow-host-bizscope 总结

## 范围

路线图 S3 FLOW-002：主机→业务域关联闭环验收（真实后端 + 本地 MySQL/Redis）。未修改产品代码/API/DB/权限/i18n/Base。

## 实跑结果

- `node scripts/verify-slice.mjs --infra local --scope service`：**PASS 17/17 步**（根检查 9、前端 type-check/lint/i18n audit/605 单测/build、后端 `go-test-race`、后端构建、真实后端 Playwright service smoke **22/22 PASS，3.3m**）。
- catalog lifecycle 真实后端用例覆盖：业务域创建 → CMDB 主机创建 → 主机绑定业务域 → 应用/服务/VM 实例创建 → 浏览器显示应用/服务/主机 → API 解绑/删除清理且清理失败断言为空；console errors 为空。
- 单测覆盖 `TestBizScopeBindHostsRespectsDataScope`、`TestBizScopeTenantCannotReadOrWriteAnotherTenant` 等 DataScope/租户隔离。

## 结论

FLOW-002 通过，未发现产品缺陷。同一次 service 验证覆盖 FLOW-003/004 的基础链路，后续分别归档。

## 残留

- 受限角色绑定 403 无副作用完整矩阵留 S5 SEC-003。
- 无独立只读评审（已记录 gap）。
