# KUB-02-01 模块依赖与所有权审计报告

## 结论摘要

- 模块目录（catalog）共 14 项，对外可见模块 0 个，内部支撑（不可关闭）0 个；集成声明 14 项。
- 8 个核心业务模块扫描中，跨模块直接 SQL `.Table()` 引用外来业务私表总数 = **0**。
- K8s（business/k8s）**零硬依赖**（RequiredModules=[]），CMDB 与 BizScope 仅声明为 OptionalModules；其非测试 Go 文件**不直接 import 任何兄弟业务域包**（cmdb/deploy/applications/observability/bizscope/filedist/modulegovernance），跨模块能力全部经 `business/capability` 契约层。
- 对比项：`deploy` 对 `applications` 的引用仅通过 `service.Reader` 接口与 DTO（`SetServiceReader(service.Reader)`），与 catalog 中 `deploy.RequiredModules=[applications, cmdb]` 的声明一致，不直读 `biz_service_*` 私表。

## 各模块依赖与表归属矩阵

| 模块             | 兄弟业务包 import | 非 system Table 数 | 外来业务私表引用 | 声明的 RequiredModules | 声明的 OptionalModules | Provides 能力端口 |
| ---------------- | ----------------- | ------------------ | ---------------- | ---------------------- | ---------------------- | ----------------- |
| cmdb             | 无                | 3                  | 0                | 无                     | 无                     | 无                |
| k8s              | 无                | 2                  | 0                | 无                     | 无                     | 无                |
| deploy           | applications(3)   | 2                  | 0                | 无                     | 无                     | 无                |
| applications     | 无                | 0                  | 0                | 无                     | 无                     | 无                |
| observability    | 无                | 0                  | 0                | 无                     | 无                     | 无                |
| bizscope         | 无                | 0                  | 0                | 无                     | 无                     | 无                |
| filedist         | 无                | 0                  | 0                | 无                     | 无                     | 无                |
| modulegovernance | 无                | 0                  | 0                | 无                     | 无                     | 无                |

## K8s 替代端口与禁用可选模块时的保护点

1. **主机远程安装（CMDB 可选集成）**：`install.go` 通过 `bizcap.HostLookupReader` 接口获取主机信息（不读 CMDB 表）；执行前校验 `s.hostLookup != nil && s.hostIntegrationEnabled()`（集成开关 `k8s.cmdb.remote_install`）。当 CMDB 停用或集成关闭时远程安装安全阻断，不影响已导入集群的列表、详情与命名空间内资源管理。
2. **BizScope 关联（业务域可选集成）**：K8s 通过 `bizcap.BizScopeReferenceReader` / `BizScopeReader` 端口读取业务域引用，不直读 BizScope 私表。
3. **K8s 对外能力端口**：`k8s.NewTargetReader` 提供 `bizcap.K8sTargetReader`（`Provides: ["k8s.target.reader"]`），消费者经 capability 契约调用，不依赖内部表。
4. **组合根与迁移归属**：组合根统一在 `opsinit` / `InitK8sModule` 注入端口；`k8s/migrations/` 下 4 个 SQL 文件（000051/000052 up/down）仅涉及 K8s 自有对象，外来业务表引用为 0；业务表经各自 service 的 `AutoMigrate` 归属本模块模型。

详细机器可读数据见同目录 `ownership-audit.json`；静态边界与最小组合启停合同由 `backend/modules/business/modulegovernance/k8s_ownership_test.go` 持续守护。
