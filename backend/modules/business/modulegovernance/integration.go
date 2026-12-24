package modulegovernance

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
		ID: "cmdb.bizscope.ownership", SourceModule: "business.cmdb", TargetModule: "business.bizscope",
		Capability: "host business-scope ownership", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "主机业务域归属（绑定/解绑/按业务域筛选/删除引用检查）",
	},
	{
		ID: "k8s.cmdb.remote_install", SourceModule: "business.k8s", TargetModule: "business.cmdb",
		Capability: "host validation and remote install", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "K8s install 主机校验/主机安装/远程执行",
	},
	{
		ID: "k8s.cmdb.vm_discovery", SourceModule: "business.k8s", TargetModule: "business.cmdb",
		Capability: "vm host connectivity discovery", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "Sync Center VM 适配器探测并回写主机连通性",
	},
	{
		ID: "k8s.bizscope.scope", SourceModule: "business.k8s", TargetModule: "business.bizscope",
		Capability: "cluster business-scope ownership", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "集群业务域归属校验与 Sync 血缘业务域名称解析",
	},
	{
		ID: "service.k8s.target", SourceModule: "business.service", TargetModule: "business.k8s",
		Capability: "k8s workload target resolution", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "服务实例关联 K8s Workload 目标",
	},
	{
		ID: "service.cmdb.host", SourceModule: "business.service", TargetModule: "business.cmdb",
		Capability: "cmdb host instance resolution", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "服务实例关联 CMDB 主机",
	},
	{
		ID: "service.bizscope.scope", SourceModule: "business.service", TargetModule: "business.bizscope",
		Capability: "service business-scope and environment resolution", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "服务实例业务域/环境解析",
	},
	{
		ID: "filedist.cmdb.targets", SourceModule: "business.filedist", TargetModule: "business.cmdb",
		Capability: "cmdb target selection", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "从 CMDB 按业务域与主机选择分发目标",
	},
	{
		ID: "observability.bizscope.filter", SourceModule: "business.observability", TargetModule: "business.bizscope",
		Capability: "business-scope filter and association", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "可观测数据按业务域过滤/关联",
	},
	{
		ID: "observability.cmdb.host_target", SourceModule: "business.observability", TargetModule: "business.cmdb",
		Capability: "cmdb host monitoring target", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "监控目标绑定 CMDB 主机",
	},
	{
		ID: "deploy.cmdb.hosts", SourceModule: "business.deploy", TargetModule: "business.cmdb",
		Capability: "deploy host target resolution and writeback", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "部署目标主机解析/安装组件回写/主机指纹",
	},
	{
		ID: "deploy.bizscope.scope", SourceModule: "business.deploy", TargetModule: "business.bizscope",
		Capability: "deploy business-scope resolution", DefaultEnabled: true, ConfigSchemaVersion: 1, ConfigScope: ScopeInstance,
		Description: "部署业务域解析",
	},
	{
		ID: "deploy.service.state", SourceModule: "business.deploy", TargetModule: "business.service",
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
	for _, item := range integrations {
		if item.ID == id {
			return item, true
		}
	}
	return IntegrationDescriptor{}, false
}
