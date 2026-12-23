# 2026-12-22-ops-mg-p0-adr 总结

## 交付

- `docs/architecture/module-governance/ADR-001-module-activation.md`
- `docs/architecture/module-governance/ADR-002-module-integration.md`
- `docs/architecture/module-governance/ADR-003-composition-root.md`
- `docs/architecture/module-governance/ADR-004-settings-and-scope.md`
- `docs/architecture/module-governance/recommended-sequence-and-risks.md`

## 关键结论

1. 模块启停：8 个可启停候选模块（cmdb/bizscope/k8s/service/deploy/filedist/observability/cicd），6 类内部支撑不进入用户 Catalog；desired/runtime 分离；首期重启生效；默认全部启用；停用不删表/数据/源码。
2. 模块集成：13 个集成（含任务书示例 5 个 + P0 证据补充 8 个），`deploy.service.state` 为 required 强依赖，其余为可选集成；关闭后历史只读、不自动清理、返回 `integration_disabled`、不 panic。
3. 组合根：轻量 Adapter 包装现有 `Init*`，不造通用 DI/插件容器；Migrate 与 Start 分离；失败逆序 Stop；统一 parent context；修复 P0-6 发现的未注册 hook/Background/无条件启动缺口；新治理路径候选 `backend/modules/business/modulegovernance` + 前端同名模块。
4. 设置与作用域：Base Business Runtime Settings 只读无写入/版本契约，不复用存模块启停/集成；采用 Ops 专用表（候选 `biz_ops_module_state`/`biz_ops_module_integration`，迁移 `000061+`）；普通运行参数优先 Base 契约；密钥走 Credential/Secrets；模块启停实例级作用域；重启生效 + 配置版本。
5. P0 验收门槛 10 项全部有对应产物；风险清单 14 项；5 项待维护者 P0 审查裁定。

## 边界

- 未修改任何业务代码、迁移、overlay 生成文件或 Base 文件。

## 验证

- 文档交叉引用核对与 harness 门禁见 `commands.json`；harness 门禁待复跑。
