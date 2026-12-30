# NEXT-105 Review

导航目录由 `business.navigation` 纯装配层持有，避免把共享目录错误绑定到某一个可停用业务模块。seed 在所有业务模块完成自身菜单 seed 后运行，创建/更新 `Resource Management` 与 `Application Delivery` M 节点，并将既有 CMDB、Kubernetes、Applications、Deploy、ArgoCD 页面挂接到对应目录。

实现保持既有页面路径、菜单 ID、角色授权和页面/动作权限；重复执行不会产生重复目录或重复 admin 绑定。目录可见性按直接可见非 F 子项刷新，空目录被隐藏；具体角色的祖先补全继续复用系统菜单服务。

已通过导航包测试、前端严格 UI 门禁、overlay 合同和类型检查。全业务测试的唯一失败是本机 Redis `127.0.0.1:26316` 未启动，已登记为环境缺口。未启动浏览器，因此不声称已完成截图视觉验收；该项保留给 NEXT-107。
