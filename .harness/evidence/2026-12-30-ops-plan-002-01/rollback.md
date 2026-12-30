# 002-01 Rollback 说明

- 本任务为纯增量代码（新接口契约、新 Service 方法、新只读 HTTP 路由及新错误 key 文案），无数据库 schema/迁移变更、无旧路由行为变更。
- 回退方式：`git revert` 本任务合并提交，重新执行 `node frontend/scripts/export-i18n-builtin-snapshot.mjs` 即可完全恢复原状态；即使不重新导出快照，新增的 `business.bizscope.environment.ambiguous` key 只是静态词典中多一条未被旧代码引用的翻译，无副作用。
- 新路由仅做 GET 只读查询，无存量写入数据需要回滚清理；隔离验证临时库均已在脚本结束时 DROP。
