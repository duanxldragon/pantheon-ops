# NEXT-202 Summary

ARCH-F-04 已完成能力化：OpsInit dashboard provider 不再直接读取 `biz_observability_alert_event`、`biz_k8s_cluster`、`biz_deploy_task`、`biz_filedist_task`、`biz_argocd_application`。五类计数分别由 Observability、Kubernetes、Deploy、FileDist、ArgoCD owner module 提供，组合根统一注入并保留既有 dashboard 输出合同。
