# Ops 部署模板工作台与 Foundation v0.22.0

`v0.22.0` 暂存树由 `e443f385621e0308f852bd9301b60dcb0e3f9471` 的官方四件资产及现有业务 overlay 重建。18 个业务 UI 文件与开发工作树逐字节一致。共享漂移检查比较 902 个文件，892 个一致，10 个为声明的装配扩展。重建测试 61/61。 [Base 正式发行](https://github.com/duanxldragon/pantheon-base/releases/tag/pantheon-base-v0.22.0)

Windows CGO 全量 `-race` 使用独立时区为 UTC 的 MySQL，84 个测试包通过，11 个包无测试，零竞态报告。测试的 1,066 份后端文件与正式重建树逐字节一致，汇总 SHA-256 为 `362d6fc26e03ef8349dbe660718dac92565d0bc3988e7b59aeb8a97e547d5bd0`。

工作台在 1440×900、1280×900 和 390×844 检查了画布、步骤配置、窄屏暗色及错误重试。模板编辑者缺少组件目录权限时仍可保存说明、重命名并重排步骤，真实 API 回读保留原组件和完整 JSON 参数。只读角色的写入返回业务码 `403`。 [独立复核](review.md)

同一候选的最终 `verify:slice` 通过 17/17 步，含 529 项前端单测、生产构建、部署 API 5/5 和页面 19/19。首次超时的只读凭据页在该轮用时 4.7 秒，门限为 30 秒。工作台专项通过 11/11。200% 等效布局中可到达步骤配置，检查时启用了减少动态效果偏好。 [验证记录](commands.json)

桌面画布和步骤配置可并排使用。390px 步骤配置排在画布下方。 [桌面画布](screenshots/template-canvas-1440.png) · [1280px 编辑](screenshots/template-inspector-1280.png) · [390px 暗色](screenshots/template-inspector-dark-390.png) · [放大布局](screenshots/template-200-percent-reduced-motion.png)

维护者终验与 Ops 基线切换待确认。Ops 候选的 GitHub 质量门禁与 SonarCloud 分析需要关联后续候选提交。

## Closeout (2026-12-15)

- Disposition: `abandoned` (superseded).
- Basis: v0.22.0 模板工作台与基线切换已由更新的拖拽画布和 Foundation v0.24.1 消费任务覆盖；基线已推进到 v0.24.1，旧任务剩余终验/切换事项不再单独验收。
- Superseded by: `2026-12-14-ops-deploy-template-drag-canvas`, `2026-12-15-ops-v0241-graphstage-fit`.
- Evidence: historical implementation, verification, and review artifacts above remain preserved; this closeout only updates task lifecycle disposition.
