# Plan：2026-12-27-ops-s3-flow-bizscope-service

## 范围

路线图 S3 FLOW-003：业务域→应用→Service 关联闭环验收。

## 步骤

1. 复用 FLOW-002 同一次 `verify-slice --infra local --scope service` 结果（17/17 步 PASS，真实后端 service smoke 22/22）。
2. 核对 catalog lifecycle 中 application.businessScopeId 绑定业务域、service.applicationId 挂在应用下、实例创建与页面服务列表显示、API 清理。
3. 归档报告/日志、编写本任务包与报告，更新 STATUS/TASK_INDEX 并做聚焦校验。

## 验收

- `verify-slice --scope service` PASS；smoke 22/22 无 console error；清理失败断言为空。
