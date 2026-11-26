# CMDB 主机与服务实例、业务域关联视图

- Status: planned
- Updated: 2026-11-25
- Baseline: be762441
- Owner: CMDB 与业务域负责人
- Priority: P1
- Activation: core
- Dependencies: 无（协同 2026-11-20-ops-service-deploy-business-closure）

## Source

2026-11-25 站在用户主路径复核新增。事实依据：cmdb 仅有 host/group/label 三类模型；CmdbHostDetail.tsx 与 BizScopeDetail.tsx 中无 service/instance 引用；bizscope 仅 2 个测试文件；ServiceInstance.HostID 为裸外键。

## Next Atomic Action

S1：核实当前候选，确认与协同包无重复实现后开工。

## Work Breakdown

- [ ] S1 后端读取接口：按 hostId 列出承载的服务实例（带数据范围，复用 service 包 instanceQuery 与 HasActiveHostReferences），按 businessScopeId 汇总应用/服务/实例计数；新路由登记权限路由矩阵与 seed
- [ ] S2 一致性：实例的 environment 与所属业务域环境的对应关系，复用 service 侧准入，不在 cmdb 再写一份规则；不一致时返回明确错误键
- [ ] S3 bizscope 测试：跨租户、跨业务域引用、环境绑定改名/删除时的引用保护、并发删除；当前只有 2 个测试文件，先补这些反例再动功能
- [ ] S4 主机详情：CmdbHostDetail 增加“关联服务实例/最近部署”只读区块，无权限时整块隐藏而不是空白
- [ ] S5 业务域详情：BizScopeDetail 增加应用/服务/实例统计与跳转
- [ ] S6 受限角色：数据范围之外的实例/主机不出现在关联视图，也不出现在计数里；补接口级与 smoke 级用例
- [ ] S7 证据：go test bizscope/cmdb/service；test:smoke:business:cmdb；1440px/390px 渲染证据

## Evidence

已执行（同日，be762441，本机 Windows）：go test -count=1 ./modules/business/{service,bizscope,cmdb}/... 全部 ok；deploy 的 ServiceLink|ServiceRetire|ServiceReference|Retire 定向测试 ok。仅证明后端既有合同，不含前端入口与浏览器证据。

## Known Gaps

前端入口、浏览器与渲染证据尚未产生。

## 2026-11-25 Base 对齐

页面须遵循 pantheon-base 的 `BUSINESS_RESOURCE_LIST_PATTERN` 与 `BUSINESS_LIFECYCLE_DETAIL_PATTERN`。现状：`ServiceInstanceList` 只用 PageContainer+Card+AppTable，无 PageHeader/FilterPanel/分页，偏离模板。
