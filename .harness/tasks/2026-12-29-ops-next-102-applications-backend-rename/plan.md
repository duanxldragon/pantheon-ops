# NEXT-102 Plan

1. 物理移动 `backend/modules/business/service` 到 `backend/modules/business/applications`，仅改变 Go 包身份与导入路径。
2. 在 opsinit/deploy 中切换导入别名和初始化函数名；保留错误 key、权限 key、API group、表名与 seed 兼容逻辑。
3. 运行格式化和受影响业务包测试，记录失败项与回滚点。
