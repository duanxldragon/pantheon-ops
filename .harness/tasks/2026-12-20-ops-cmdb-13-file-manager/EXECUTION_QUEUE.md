# EXECUTION_QUEUE

- [x] 新增 backend/modules/business/cmdb/filemanager：列表/下载/raw-body 上传/创建目录/重命名/删除 API，逐入口租户/DataScope/主机资源权限校验
- [ ] 路径规范化、RealPath 根内校验、符号链接逃逸防护、临时文件原子提交、默认冲突拒绝与显式 overwrite、非空目录/符号链接删除拒绝
- [ ] 路由注册精确 Base requestlimits 策略（body 上限/超时），绑定 file-read / file-write 权限，记录元数据事件
- [ ] 新增前端 CmdbFileManagerModal：目录表格/路径导航/刷新、上传下载进度与取消、覆盖/删除确认、重命名/新建目录，按权限隐藏写操作
- [ ] 自动化测试与静态检查
- [ ] 真实本地栈 / Linux 验收证据（按可用环境记录 gap）
- [ ] 独立只读评审与任务证据收口
