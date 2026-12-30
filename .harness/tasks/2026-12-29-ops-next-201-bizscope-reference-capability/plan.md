# Plan: 2026-12-29-ops-next-201-bizscope-reference-capability

1. 定义 `BizScopeReferenceReader` 只读契约，并由 Applications、Kubernetes、Deploy owner module 实现。
2. 移除 BizScope 对三张跨模块私有表的直接查询；组合根统一注入 capability，缺失 capability 时拒绝删除。
3. 补充契约断言、BizScope fail-closed/软删除回归测试，并运行 Go、边界、治理和 diff 门禁。
