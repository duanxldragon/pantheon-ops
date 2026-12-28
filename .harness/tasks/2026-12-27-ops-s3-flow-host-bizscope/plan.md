# Plan：2026-12-27-ops-s3-flow-host-bizscope

## 范围

路线图 S3 FLOW-002：主机→业务域关联闭环验收（真实后端 + 本地 MySQL/Redis）。

## 步骤

1. 运行 `verify-slice --infra local --scope service`，覆盖后端 CGO `-race` 测试、前端检查/单测/build 与真实后端 service smoke 22 用例。
2. 核对 catalog lifecycle 覆盖：创建业务域→创建 CMDB 主机→绑定主机到业务域→创建应用/服务/VM 实例引用业务域与主机→服务目录前端显示主机→API 解绑/删除清理。
3. 归档报告/日志、编写 FLOW-002 环境/结果报告与任务包，更新 STATUS/TASK_INDEX 并做聚焦校验。

## 验收

- `verify-slice --scope service` PASS；smoke 无 console error；清理失败断言为空。
