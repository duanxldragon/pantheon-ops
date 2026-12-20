# 2026-12-20-ops-v0265-foundation-consume 计划

1. fetch 官方 pantheon-base-v0.26.5 资产并校验 SHA-256。
2. rebuild 到 .tmp/clean-base-overlay，运行 overlay/shared-drift 检查。
3. 将 clean tree 同步到 Ops，更新 lock/VERSION/继承文档并验证。
4. 归档证据与独立评审。
