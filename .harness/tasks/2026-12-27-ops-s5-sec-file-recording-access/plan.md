# Plan：2026-12-27-ops-s5-sec-file-recording-access

## 目标

按路线图 S5 SEC-006 验收文件与录屏访问控制：实跑 CMDB 文件管理/WebShell/录屏/下载、FileDist 存储与分发、Deploy 下载定向测试，产出矩阵、证据、显式 gap 与评审。

## 步骤

1. 运行 CMDB filemanager/webshell/recording/remote、FileDist 与 Deploy 下载定向访问控制测试并归档日志。
2. 核对文件名清洗、路径穿越、主机路由失败关闭、DataScope/租户隔离、下载双权限与脱敏覆盖。
3. 编写 SEC-006 矩阵、总结、评审、任务包与报告。
4. 更新路线图、父任务、STATUS、TASK_INDEX 并运行聚焦校验。

## 验收

- 文件、录屏、WebShell、FileDist 与 Deploy 下载的关键访问控制路径有实跑测试证据，未覆盖外部环境与浏览器流式路径显式登记。
- 未触碰禁止边界与凭据卫生；任务包/证据/评审通过聚焦校验。
