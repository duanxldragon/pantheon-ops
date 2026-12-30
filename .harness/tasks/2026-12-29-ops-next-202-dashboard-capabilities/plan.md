# Plan: 2026-12-29-ops-next-202-dashboard-capabilities

1. 在 Observability、Kubernetes、Deploy、FileDist、ArgoCD owner module 中提供 dashboard 只读聚合能力，并沿用各自 tenant scoping。
2. 移除 OpsInit dashboard provider 对业务私有表和 `Table(...)` 的直接读取，改由 composition root 注入 owner capabilities。
3. 保留既有 dashboard 输出合同和错误兼容行为，补充针对真实 owner 表的回归测试，运行 Go、边界、治理和 diff 门禁。
