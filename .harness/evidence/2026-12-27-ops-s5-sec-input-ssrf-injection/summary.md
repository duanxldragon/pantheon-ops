# 2026-12-27-ops-s5-sec-input-ssrf-injection 总结

## 范围

路线图 S5 SEC-007 输入与外部调用安全验收：跨 CMDB、Deploy、Observability、ArgoCD、FileDist、Service、K8s、Module Governance 的输入校验、模板/来源、外部调用限制与拒绝路径定向测试。仅新增任务包/证据/报告/状态文档；未修改产品代码/共享契约/权限码/Base/系统域/锁文件/已发布迁移/历史证据。

## 实跑结果

- 15 包定向测试 PASS（go-test-input-ssrf.log）：11 包执行测试通过，cmdb/command、bizscope、k8s/cluster、k8s/rbac 该 pattern 无匹配测试。
- 覆盖主机/导入/目标/cron/脚本/批量校验、Deploy 模板注入/来源 URL/循环拒绝、Observability 数据源/查询/告警/Webhook/邮箱 CRLF/私网 SMTP/错误脱敏、ArgoCD 事件拒绝、FileDist 路径/分发、Service 状态事务拒绝等。

## 显式 gap

- 未连接真实 HTTP/Git/制品/K8s/ArgoCD/SMTP/Webhook 外部服务，未做全量 SSRF/DNS rebinding 专项实测。
- cmdb/command、bizscope、k8s/cluster、k8s/rbac 该 pattern 无匹配测试（部分由其他切片覆盖）。
- 无独立只读评审子代理可用，采用实现代理验收自查并记录 review gap。

## 结论

SEC-007 输入与外部调用安全定向测试通过（15 包中 11 包执行测试、4 包该 pattern 无匹配测试）；保留真实外部服务、全量 SSRF 与独立评审 gap，未发现新 P0/P1。
