# 2026-12-20-ops-cmdb-phase2-risk-closure 计划

## 目标

关闭 CMDB Phase 1 审查记录中的 D-07～D-13，不修改 Base，不新增 WebShell/SFTP/远程命令/巡检能力。

## 执行切片

1. D-07：新增 `backend/modules/business/credential` 独立凭据基础设施；Deploy 兼容委托、opsinit 直接接线 CMDB；更新 overlay 声明/报告避免生成模块清理误删。
2. D-08：新增 `HostCollectionRun`、迁移 `000054`、采集运行写入和只读 API；详情页采集信息分区。
3. D-09：新增 `trust-key` 权限和专用采集路由，普通 collect 拒绝 trust 参数绕过；前端按权限启用勾选。
4. D-10：允许 assigned 直接退役并新增 retired→pending restore；前端恢复按钮。
5. D-11：新增批量标签 API（逐项结果 + state_version CAS）与列表批量标签弹窗；Group 保持动态条件模型。
6. D-12：前端权限声明清理并与后端 23 个有效键对齐。
7. D-13：CMDB canonical 错误 key 全量迁移、handler 透传、五语言资源同步与附录更新。
8. 验证与收口：真实 MySQL 测试/race、Deploy 凭据定向测试、前端 build/unit/smoke、独立只读评审、证据归档、STATUS/TASK_INDEX 同步。

## 风险控制

- 不修改 `pantheon-base`。
- 不在 CMDB 包内 import Deploy/FileDist 业务实现；`opsinit` 是唯一装配根。
- 采集运行记录不存凭据/私钥/原始连接错误；仅存稳定 error key、耗时与单个 collected_at。
- 批量操作逐项校验租户/DataScope/资源存在性/并发版本，不伪装全成功。
- 测试与证据不输出任何凭据、私钥、目标地址明文。
