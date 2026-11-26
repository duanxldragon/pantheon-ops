# 安装包、模板与执行器能力一致性

- Status: planned
- Updated: 2026-11-25
- Baseline: be762441
- Owner: 安装部署负责人
- Priority: P1
- Activation: core
- Dependencies: 无（协同 2026-11-20-ops-review-delivery-and-closeout、2026-11-20-ops-deploy-template-and-task-experience）

## Source

2026-11-25 站在用户主路径复核新增。事实依据：固定模板含 Nginx/MySQL/Redis/MinIO/Harbor/JDK/Prometheus；files/amd64 仅有 JDK、Nginx、Redis、Prometheus、node_exporter、VictoriaMetrics。deploy_service.go validExecutorType 接受 agent，但 dispatchStartedTask 对非 SSH 直接返回。k8s/helm/helm.go 包注释声明仅为数据库快照。

## Next Atomic Action

S1：核实当前候选，确认与协同包无重复实现后开工。

## Work Breakdown

- [ ] S1 一致性检查脚本：读取 deploy_fixed_templates.go 的模板与包名约定，对照 files/amd64，缺包且无“需自备包”标记则失败；新增 npm 脚本并给缺包反例的单元测试
- [ ] S2 模板元数据：为 MySQL/MinIO/Harbor 等无预置包的模板增加“需自备包”显式标记，UI 选择包时提示，不让用户走到执行阶段才失败
- [ ] S3 Agent 执行器：validExecutorType 去掉 agent（或保留但创建期拒绝并返回明确错误键），前端 executorType 联合类型与选项同步收敛；补创建/更新/导入三条入口的回归测试，注意 deploy_service.go 的更新与导入路径也要覆盖
- [ ] S4 存量数据：已存在 executor_type=agent 的任务行不得被误改，只读展示并标注不可执行；补迁移或读取兼容测试
- [ ] S5 Helm 口径：k8s Helm 页面与 BUSINESS_DEPLOY/K8S 设计文档明示“登记快照，不执行安装”，与 helm.go 包注释一致
- [ ] S6 登记延后项：nginx_systemd 等需 fresh-install 环境的验证明确挂到 T17，不在本包重复
- [ ] S7 证据：go test deploy/helm；check-boundaries --strict；脚本反例输出

## Evidence

已执行（同日，be762441，本机 Windows）：go test -count=1 ./modules/business/{service,bizscope,cmdb}/... 全部 ok；deploy 的 ServiceLink|ServiceRetire|ServiceReference|Retire 定向测试 ok。仅证明后端既有合同，不含前端入口与浏览器证据。

## Known Gaps

前端入口、浏览器与渲染证据尚未产生。
