package modulegovernance

import "strings"

// IntegrationDescriptor describes one concrete optional collaboration between
// two enabled modules. Integration state is independent from module activation.
type IntegrationDescriptor struct {
	ID                  string `json:"id"`
	SourceModule        string `json:"sourceModule"`
	TargetModule        string `json:"targetModule"`
	Capability          string `json:"capability"`
	Required            bool   `json:"required"`
	DefaultEnabled      bool   `json:"defaultEnabled"`
	ConfigSchemaVersion int    `json:"configSchemaVersion"`
	ConfigScope         string `json:"configScope"`
	Description         string `json:"description"`
}

// IntegrationConfig is the persisted/derived state for one integration.
type IntegrationConfig struct {
	IntegrationID       string `json:"integrationId"`
	SourceModule        string `json:"sourceModule"`
	TargetModule        string `json:"targetModule"`
	Capability          string `json:"capability"`
	Enabled             bool   `json:"enabled"`
	Required            bool   `json:"required"`
	ConfigSchemaVersion int    `json:"configSchemaVersion"`
	ConfigScope         string `json:"configScope"`
	ValidationStatus    string `json:"validationStatus"`
	LastValidationError string `json:"lastValidationError,omitempty"`
	ChangedBy           string `json:"changedBy,omitempty"`
	ChangedAt           string `json:"changedAt,omitempty"`
}

var integrations = []IntegrationDescriptor{
	{
		ID: "cmdb.bizscope.ownership", SourceModule: moduleIDCMDB, TargetModule: moduleIDBizScope,
		Capability: "host business-scope ownership", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "主机业务域归属（绑定/解绑/按业务域筛选/删除引用检查）",
	},
	{
		ID: "k8s.cmdb.remote_install", SourceModule: moduleIDK8s, TargetModule: moduleIDCMDB,
		Capability: "host validation and remote install", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "K8s install 主机校验/主机安装/远程执行",
	},
	{
		ID: "k8s.cmdb.vm_discovery", SourceModule: moduleIDK8s, TargetModule: moduleIDCMDB,
		Capability: "vm host connectivity discovery", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "Sync Center VM 适配器探测并回写主机连通性",
	},
	{
		ID: "k8s.bizscope.scope", SourceModule: moduleIDK8s, TargetModule: moduleIDBizScope,
		Capability: "cluster business-scope ownership", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "集群业务域归属校验与 Sync 血缘业务域名称解析",
	},
	{
		ID: "applications.k8s.target", SourceModule: moduleIDApplications, TargetModule: moduleIDK8s,
		Capability: "k8s workload target resolution", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "服务实例关联 K8s Workload 目标",
	},
	{
		ID: "applications.cmdb.host", SourceModule: moduleIDApplications, TargetModule: moduleIDCMDB,
		Capability: "cmdb host instance resolution", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "服务实例关联 CMDB 主机",
	},
	{
		ID: "applications.bizscope.scope", SourceModule: moduleIDApplications, TargetModule: moduleIDBizScope,
		Capability: "service business-scope and environment resolution", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "服务实例业务域/环境解析",
	},
	{
		ID: "filedist.cmdb.targets", SourceModule: moduleIDFiledist, TargetModule: moduleIDCMDB,
		Capability: "cmdb target selection", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "从 CMDB 按业务域与主机选择分发目标",
	},
	{
		ID: "observability.bizscope.filter", SourceModule: moduleIDObservability, TargetModule: moduleIDBizScope,
		Capability: "business-scope filter and association", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "可观测数据按业务域过滤/关联",
	},
	{
		ID: "observability.cmdb.host_target", SourceModule: moduleIDObservability, TargetModule: moduleIDCMDB,
		Capability: "cmdb host monitoring target", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "监控目标绑定 CMDB 主机",
	},
	{
		ID: "deploy.cmdb.hosts", SourceModule: moduleIDDeploy, TargetModule: moduleIDCMDB,
		Capability: "deploy host target resolution and writeback", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "部署目标主机解析/安装组件回写/主机指纹",
	},
	{
		ID: "deploy.bizscope.scope", SourceModule: moduleIDDeploy, TargetModule: moduleIDBizScope,
		Capability: "deploy business-scope resolution", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "部署业务域解析",
	},
	{
		ID: "deploy.applications.state", SourceModule: moduleIDDeploy, TargetModule: moduleIDApplications,
		Capability: "service instance state and reference", Required: true, DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "部署任务关联服务实例、状态回写与引用检查（强依赖，不可关闭）",
	},
	{
		ID: "cicd.argocd.reconcile", SourceModule: "business.cicd", TargetModule: "business.cicd",
		Capability: "argocd application reconciliation", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "ArgoCD 应用状态对账后台任务",
	},
}

// Integrations returns a copy of the compiled integration catalog.
func Integrations() []IntegrationDescriptor {
	out := make([]IntegrationDescriptor, len(integrations))
	copy(out, integrations)
	return out
}

// FindIntegration returns the descriptor for an integration ID.
func FindIntegration(id string) (IntegrationDescriptor, bool) {
	id = canonicalIntegrationID(id)
	for _, item := range integrations {
		if item.ID == id {
			return item, true
		}
	}
	return IntegrationDescriptor{}, false
}

var legacyIntegrationIDs = map[string]string{
	"service.k8s.target":     "applications.k8s.target",
	"service.cmdb.host":      "applications.cmdb.host",
	"service.bizscope.scope": "applications.bizscope.scope",
	"deploy.service.state":   "deploy.applications.state",
}

func canonicalIntegrationID(id string) string {
	id = strings.TrimSpace(id)
	if canonical, ok := legacyIntegrationIDs[id]; ok {
		return canonical
	}
	return id
}

// CanonicalIntegrationID maps a legacy persisted/request ID to the current
// Applications integration identity. Legacy IDs remain readable during the
// migration window, while new writes use the canonical value.
func CanonicalIntegrationID(id string) string { return canonicalIntegrationID(id) }
