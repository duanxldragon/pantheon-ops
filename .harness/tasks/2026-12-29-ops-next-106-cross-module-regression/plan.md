# Plan: 2026-12-29-ops-next-106-cross-module-regression

1. 增加 capability/Reader 编译期契约测试，覆盖 CMDB、BizScope、Applications、Deploy、Kubernetes 的 owner/consumer 关系。
2. 运行业务模块私表边界、跨层边界和模块治理静态门禁，确认 Observability/FileDist 的受控 setter/reader wiring 不回退。
3. 仅在门禁发现回归时修复最小边界问题；否则不扩展产品行为。
