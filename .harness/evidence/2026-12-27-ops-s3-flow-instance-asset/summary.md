# 2026-12-27-ops-s3-flow-instance-asset 总结

## 范围

路线图 S3 FLOW-004：Service 实例与 CMDB 资产关联验收（真实后端 + 本地 MySQL/Redis）。未修改产品代码/API/DB/权限/i18n/Base。

## 实跑结果

- 复用同一次 `verify-slice --infra local --scope service`：**17/17 步 PASS**，真实后端 Playwright service smoke **22/22 PASS（3.3m）**。
- catalog lifecycle 覆盖：VM 实例创建携带 `targetType=vm, hostId, desiredVersion` → 实例列表页面显示 `${token}-host`/`主机 #hostId` → API 清理（失败断言为空）；console errors 为空。
- 同批用例覆盖实例重绑显式完整目标/版本、过期版本更新保留输入与用户版本输入。

## 结论

FLOW-004 通过，未发现产品缺陷。

## 残留

- 完整目标校验/越权拒绝矩阵留 FLOW-005 与 S5 SEC-003。
- 无独立只读评审（已记录 gap）。
