# 2026-12-20-ops-cmdb-13-file-manager 计划

## 目标

基于 CMDB-11 RemoteFileProvider 在主机详情页交付单主机文件管理：目录浏览/导航/刷新、流式上传下载、mkdir/重命名/删除、服务端路径/符号链接安全、权限审计与前端进度/二次确认。

## 切片

1. 新增 backend/modules/business/cmdb/filemanager：列表/下载/raw-body 上传/创建目录/重命名/删除 API，逐入口租户/DataScope/主机资源权限校验。
2. 路径规范化、RealPath 根内校验、符号链接逃逸防护、临时文件原子提交、默认冲突拒绝与显式 overwrite、非空目录/符号链接删除拒绝。
3. 路由注册精确 Base requestlimits 策略（body 上限/超时），绑定 file-read / file-write 权限，记录元数据事件。
4. 新增前端 CmdbFileManagerModal：目录表格/路径导航/刷新、上传下载进度与取消、覆盖/删除确认、重命名/新建目录，按权限隐藏写操作。

## 风险控制

- Base 只提供通用 requestlimits/鉴权/租户/DataScope/Audit，不迁入 SSH/SFTP/WebShell。
- 凭据只在后端解析；Host Key 严格匹配；所有日志/事件/响应不含凭据、私钥、终端或文件内容。
- 路径规范化 + RealPath 根内校验 + 符号链接逃逸防护；上传临时文件原子提交并清理。
- 每个切片独立测试/证据；真实 Linux 破坏性测试仅允许专用靶机。
