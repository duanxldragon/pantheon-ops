# Plan：2026-12-27-ops-s3-flow-instance-asset

## 范围

路线图 S3 FLOW-004：Service 实例与 CMDB 资产关联验收。

## 步骤

1. 复用 FLOW-002 同一次 `verify-slice --infra local --scope service` 结果（17/17 步 PASS，真实后端 service smoke 22/22）。
2. 核对 catalog lifecycle 中 VM 实例创建 `targetType=vm, hostId`、实例列表显示 `${token}-host`/`主机 #hostId`、API 删除清理；核对实例重绑显式完整目标/版本与过期版本保留输入 smoke 用例。
3. 归档报告/日志、编写本任务包与报告，更新 STATUS/TASK_INDEX 并做聚焦校验。

## 验收

- `verify-slice --scope service` PASS；smoke 22/22 无 console error；清理失败断言为空。
