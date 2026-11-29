# T13B 安装部署编排页面与操作流程

- 更新于 2026-11-28
- 状态：completed；依赖和验收见 [manifest](./manifest.json)。
- 结果：四个浏览器 smoke 用例在隔离环境 4/4 通过——键盘重排保存后预览顺序一致、业务域加载失败重试、预览失败刷新恢复、回滚父子互相跳转；1440/390 排序/预览/错误/回滚截图与两份控制台捕获见 [evidence](../../evidence/2026-11-27-ops-deploy-orchestration-workflow/summary.md)。
- 产品代码未改：仅修正 smoke spec 的单登录会话问题与 390px 截图时机。
- 剩余：独立复核与维护者最终视觉验收（人工门禁）；真实后端 5xx/超时失败路径未单独覆盖。
- 上游：[父任务](../2026-11-20-ops-deploy-template-and-task-experience/manifest.json)，契约依赖 [T13A](../2026-11-27-ops-deploy-orchestration-contract/manifest.json)。
