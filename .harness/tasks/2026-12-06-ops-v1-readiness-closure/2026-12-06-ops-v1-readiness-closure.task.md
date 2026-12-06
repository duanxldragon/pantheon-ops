# Task Packet: 2026-12-06-ops-v1-readiness-closure

- **Task ID**: `2026-12-06-ops-v1-readiness-closure`
- **Status**: `completed`
- **Delivery Tier**: `L2`
- **Primary Layer**: `business/*`
- **Locked Foundation**: `pantheon-base-v0.20.0` (`f33b38d67e5aedb1784c292441579bbd1b62543d`)

## Goal

闭环 115 真机全链路业务评估暴露的全部 P1/P2/P3 缺陷（FileDist 大文件 4MB 分片上传与并发 SFTP 提速、Prometheus 离线包目录兼容、多包编排 DAG、错误码语义、K8s 首页仪表板摘要、i18n 裸键与文案、Namespace 动作分组），并彻底完成 ArgoCD 4 阶段 GitOps 流水线 + 4 层 SVG 拓扑流程图、Deploy 任务实时 DAG 流程图及 K8s 47 节点血缘图可视化升级。

## Deliverables

- `backend/modules/business/filedist/chunk_upload.go` & `chunk_upload_test.go`
- `backend/modules/business/filedist/sftp_client.go`, `filedist_handler.go`, `permission_routes.go`
- `backend/modules/business/deploy/deploy_fixed_templates.go`, `deploy_service.go`, `deploy_handler.go`
- `backend/modules/business/k8s/cluster/cluster_handler.go`, `workload/workload_handler.go`, `workload/workload_service.go`, `rbac/handler.go`
- `frontend/src/modules/business/cicd/argocd/ArgoCDResourceFlowGraph.tsx` & `ArgoCDAppDetailDrawer.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx` & `template/TemplateDagCanvas.tsx`
- `frontend/src/modules/business/k8s/sync/K8sSyncCenter.tsx` & `cluster/ClusterDetail.tsx`
- `frontend/src/modules/business/cmdb/{host/CmdbHostDetail,label/CmdbLabelSchemaList}.tsx`, `observability/MonitoringCenter.tsx`, `filedist/{api.ts,FileLibraryPage.tsx,filedist.css}`
- Five-locale business i18n updates (`zh-CN`, `en-US`, `ja-JP`, `ko-KR`, `fr-FR`) & unit tests
