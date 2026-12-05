package workload

// WorkloadListQuery filters Kubernetes workloads for a cluster.
//
//nolint:revive // retained as the public workload query contract.
type WorkloadListQuery struct {
	ClusterID     uint64 `form:"clusterId" json:"clusterId" binding:"required"`
	Namespace     string `form:"namespace" json:"namespace"`
	Kind          string `form:"kind" json:"kind"`
	Limit         int64  `form:"limit" json:"limit"`
	ContinueToken string `form:"continue" json:"continue"`
}

// WorkloadItem summarizes a Kubernetes workload.
//
//nolint:revive // retained as the public workload item contract.
type WorkloadItem struct {
	Kind            string   `json:"kind"`
	Name            string   `json:"name"`
	Namespace       string   `json:"namespace"`
	Replicas        int32    `json:"replicas"`
	ReadyReplicas   int32    `json:"readyReplicas"`
	Images          []string `json:"images"`
	Status          string   `json:"status"`
	Age             string   `json:"age"`
	ResourceVersion string   `json:"resourceVersion"`
}

// WorkloadListResponse contains Kubernetes workload summaries.
//
//nolint:revive // retained as the public workload response contract.
type WorkloadListResponse struct {
	Items         []WorkloadItem `json:"items"`
	Total         int            `json:"total"`
	ContinueToken string         `json:"continueToken"`
}

// PodItem summarizes a Kubernetes pod.
type PodItem struct {
	Name       string   `json:"name"`
	Status     string   `json:"status"`
	NodeName   string   `json:"nodeName"`
	Restarts   int32    `json:"restarts"`
	CreatedAt  string   `json:"createdAt"`
	Containers []string `json:"containers,omitempty"`
}

// PodListResponse contains Kubernetes pod summaries.
type PodListResponse struct {
	Items         []PodItem `json:"items"`
	Total         int       `json:"total"`
	ContinueToken string    `json:"continueToken"`
}

// EventItem summarizes a Kubernetes event attached to a workload.
type EventItem struct {
	Type      string `json:"type"`
	Reason    string `json:"reason"`
	Message   string `json:"message"`
	Count     int32  `json:"count"`
	FirstSeen string `json:"firstSeen"`
	LastSeen  string `json:"lastSeen"`
	Source    string `json:"source"`
	Object    string `json:"object"`
}

// EventListResponse contains Kubernetes event summaries for one workload.
type EventListResponse struct {
	Items []EventItem `json:"items"`
	Total int         `json:"total"`
}

// ScaleRequest requests a new workload replica count.
type ScaleRequest struct {
	// Replicas is a pointer so an explicit 0 (scale-to-zero) survives the
	// required validator: for a non-pointer int32, 0 is indistinguishable from
	// "missing" and the validator rejects it as param_invalid.
	Replicas        *int32 `json:"replicas" binding:"required,min=0"`
	ResourceVersion string `json:"resourceVersion"`
}

// WorkloadYAMLResponse returns the full editable YAML manifest of a workload.
//
//nolint:revive // retained as the public workload YAML DTO name.
type WorkloadYAMLResponse struct {
	Kind            string `json:"kind"`
	Namespace       string `json:"namespace"`
	Name            string `json:"name"`
	ResourceVersion string `json:"resourceVersion"`
	YAML            string `json:"yaml"`
}

// UpdateWorkloadYAMLRequest applies an updated YAML manifest to a workload.
type UpdateWorkloadYAMLRequest struct {
	YAML            string `json:"yaml" binding:"required"`
	ResourceVersion string `json:"resourceVersion"`
}
