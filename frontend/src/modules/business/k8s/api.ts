import { apiRequest } from '@duanxldragon/pantheon-base-ui';

// --- Cluster ---

export interface K8sClusterRow {
  id: number;
  code: string;
  name: string;
  environment: string;
  businessScopeId: number;
  businessScopeName: string;
  deptId: number;
  apiServer: string;
  version: string;
  status: string;
  totalNodes: number;
  readyNodes: number;
  totalPods: number;
  runningPods: number;
  cpuCapacity: number;
  cpuAllocatable: number;
  memoryCapacity: number;
  memoryAllocatable: number;
  lastSyncedAt: string;
  remark?: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
}

export interface K8sClusterListQuery {
  keyword?: string;
  environment?: string;
  status?: string;
  businessScopeId?: number;
  page?: number;
  pageSize?: number;
}

export interface K8sClusterListResp {
  items: K8sClusterRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface K8sClusterPayload {
  code: string;
  name: string;
  environment: string;
  businessScopeId?: number;
  kubeconfig: string;
  remark?: string;
}

export interface K8sNodeRow {
  name: string;
  status: string;
  internalIp: string;
  os: string;
  kubeletVersion: string;
  cpuCapacity: string;
  memoryCapacity: string;
  podCapacity: number;
  allocatablePods: number;
}

export interface K8sNodeListResp {
  items: K8sNodeRow[];
  total: number;
}

export function getK8sClusterList(params?: K8sClusterListQuery) {
  return apiRequest<K8sClusterListResp>({
    url: '/business/k8s/clusters',
    method: 'get',
    params,
  });
}

export function getK8sClusterDetail(id: number, signal?: AbortSignal) {
  return apiRequest<K8sClusterRow>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(id))}`,
    method: 'get',
    signal,
    skipErrorMessage: true,
  });
}

export function createK8sCluster(data: K8sClusterPayload) {
  return apiRequest<K8sClusterRow>({
    url: '/business/k8s/clusters',
    method: 'post',
    data,
  });
}

export function updateK8sCluster(id: number, data: Partial<K8sClusterPayload>) {
  return apiRequest<K8sClusterRow>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(id))}`,
    method: 'put',
    data,
  });
}

export function deleteK8sCluster(id: number) {
  return apiRequest<{ deleted: boolean }>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(id))}`,
    method: 'delete',
  });
}

export function syncK8sCluster(id: number) {
  return apiRequest<K8sClusterRow>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(id))}/sync`,
    method: 'post',
  });
}

export function getK8sClusterNodes(id: number) {
  return apiRequest<K8sNodeListResp>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(id))}/nodes`,
    method: 'get',
    skipErrorMessage: true,
  });
}

// --- Namespace ---

export interface K8sNamespaceRow {
  name: string;
  status: string;
  labels: Record<string, string>;
  creationTimestamp: string;
}

export interface K8sNamespaceListResp {
  items: K8sNamespaceRow[];
  total: number;
}

export function getK8sNamespaces(clusterId: number, skipErrorMessage = false) {
  return apiRequest<K8sNamespaceListResp>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/namespaces`,
    method: 'get',
    skipErrorMessage,
  });
}

export interface K8sNamespaceCreatePayload {
  name: string;
  businessScopeId: number;
  environment: string;
  allowedActions: string[];
  labels?: Record<string, string>;
}

export function createK8sNamespace(clusterId: number, data: K8sNamespaceCreatePayload) {
  return apiRequest<K8sNamespaceRow>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/namespaces`,
    method: 'post',
    data,
  });
}

export function deleteK8sNamespace(clusterId: number, name: string) {
  return apiRequest<{ deleted: boolean }>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/namespaces/${encodeURIComponent(name)}`,
    method: 'delete',
  });
}

// --- Workload ---

export interface K8sWorkloadRow {
  kind: string;
  name: string;
  namespace: string;
  replicas: number;
  readyReplicas: number;
  images: string[];
  status: string;
  age: string;
}

export interface K8sWorkloadListResp {
  items: K8sWorkloadRow[];
  total: number;
  // Provider continuation token. Empty means the list is complete; in the
  // mixed-kind view the backend always clears it, so the count is page-sized.
  continueToken?: string;
}

export interface K8sWorkloadListQuery {
  clusterId: number;
  namespace?: string;
  kind?: string;
  limit?: number;
  continue?: string;
}

export interface K8sPodRow {
  name: string;
  status: string;
  nodeName: string;
  restarts: number;
  createdAt: string;
}

export interface K8sPodListResp {
  items: K8sPodRow[];
  total: number;
  continueToken?: string;
}

export interface K8sEventRow {
  type: string;
  reason: string;
  message: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
  source: string;
  object: string;
}

export interface K8sEventListResp {
  items: K8sEventRow[];
  total: number;
}

export function getK8sWorkloadList(params: K8sWorkloadListQuery) {
  return apiRequest<K8sWorkloadListResp>({
    url: '/business/k8s/workloads',
    method: 'get',
    params,
  });
}

export function getK8sWorkloadPods(
  clusterId: number,
  namespace: string,
  kind: string,
  name: string,
  limit?: number,
  continueToken?: string,
) {
  return apiRequest<K8sPodListResp>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/workloads/${encodeURIComponent(namespace)}/${encodeURIComponent(kind)}/${encodeURIComponent(name)}/pods`,
    method: 'get',
    params: { limit, continue: continueToken },
  });
}

export function getK8sWorkloadEvents(clusterId: number, namespace: string, kind: string, name: string) {
  return apiRequest<K8sEventListResp>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/workloads/${encodeURIComponent(namespace)}/${encodeURIComponent(kind)}/${encodeURIComponent(name)}/events`,
    method: 'get',
  });
}

export function scaleK8sWorkload(clusterId: number, namespace: string, kind: string, name: string, replicas: number) {
  return apiRequest<{ scaled: boolean }>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/workloads/${encodeURIComponent(namespace)}/${encodeURIComponent(kind)}/${encodeURIComponent(name)}/scale`,
    method: 'post',
    data: { replicas },
  });
}

export function restartK8sWorkload(clusterId: number, namespace: string, kind: string, name: string) {
  return apiRequest<{ restarted: boolean }>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/workloads/${encodeURIComponent(namespace)}/${encodeURIComponent(kind)}/${encodeURIComponent(name)}/restart`,
    method: 'post',
  });
}

export interface K8sWorkloadYAMLResp {
  kind: string;
  namespace: string;
  name: string;
  resourceVersion: string;
  yaml: string;
}

export function getK8sWorkloadYAML(clusterId: number, namespace: string, kind: string, name: string) {
  return apiRequest<K8sWorkloadYAMLResp>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/workloads/${encodeURIComponent(namespace)}/${encodeURIComponent(kind)}/${encodeURIComponent(name)}/yaml`,
    method: 'get',
  });
}

export function updateK8sWorkloadYAML(
  clusterId: number,
  namespace: string,
  kind: string,
  name: string,
  data: { yaml: string; resourceVersion?: string },
) {
  return apiRequest<K8sWorkloadYAMLResp>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/workloads/${encodeURIComponent(namespace)}/${encodeURIComponent(kind)}/${encodeURIComponent(name)}/yaml`,
    method: 'put',
    data,
  });
}

// --- Release ---

export interface K8sReleaseRow {
  id: number;
  name: string;
  clusterId: number;
  namespace: string;
  workloadType: string;
  workloadName: string;
  containerName: string;
  imageBefore: string;
  imageAfter: string;
  strategy: string;
  status: string;
  idempotencyKey: string;
  previousReleaseId: number;
  attempt: number;
  targetGeneration: number;
  targetRevision: string;
  observedGeneration: number;
  observedRevision: string;
  desiredReplicas: number;
  updatedReplicas: number;
  availableReplicas: number;
  readyReplicas: number;
  conditionSummary: string;
  errorMessage: string;
  startedAt: string;
  finishedAt: string;
  lastReconciledAt: string;
  createdBy: string;
  createdAt: string;
}

export interface K8sReleaseListQuery {
  clusterId?: number;
  namespace?: string;
  workloadType?: string;
  workloadName?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}

export interface K8sReleaseListResp {
  items: K8sReleaseRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface K8sReleasePayload {
  name: string;
  clusterId: number;
  namespace: string;
  workloadType: string;
  workloadName: string;
  containerName?: string;
  image: string;
  strategy?: string;
  idempotencyKey?: string;
  expectedPreviewHash?: string;
}

export interface K8sReleasePreview {
  clusterId: number;
  namespace: string;
  workloadType: string;
  workloadName: string;
  containerName: string;
  imageBefore: string;
  imageAfter: string;
  imageUnchanged: boolean;
  desiredReplicas: number;
  updatedReplicas: number;
  availableReplicas: number;
  readyReplicas: number;
  generation: number;
  revision: string;
  conditionSummary: string;
  warnings: string[];
  previewHash: string;
}

export function getK8sReleaseList(params?: K8sReleaseListQuery) {
  return apiRequest<K8sReleaseListResp>({
    url: '/business/k8s/releases',
    method: 'get',
    params,
  });
}

export function previewK8sRelease(data: K8sReleasePayload) {
  return apiRequest<K8sReleasePreview>({
    url: '/business/k8s/releases/preview',
    method: 'post',
    data,
  });
}

export function createK8sRelease(data: K8sReleasePayload) {
  return apiRequest<K8sReleaseRow>({
    url: '/business/k8s/releases',
    method: 'post',
    data,
  });
}

export function rollbackK8sRelease(id: number, idempotencyKey?: string) {
  return apiRequest<K8sReleaseRow>({
    url: `/business/k8s/releases/${id}/rollback`,
    method: 'post',
    data: { idempotencyKey },
  });
}

export function reconcileK8sRelease(id: number) {
  return apiRequest<K8sReleaseRow>({
    url: `/business/k8s/releases/${id}/reconcile`,
    method: 'post',
  });
}

// --- ConfigMap ---

export interface K8sConfigMapRow {
  name: string;
  namespace: string;
  keyCount: number;
}

export interface K8sConfigMapListResp {
  items: K8sConfigMapRow[];
  total: number;
  continueToken?: string;
}

export function getK8sConfigMaps(clusterId: number, namespace?: string, limit?: number, continueToken?: string) {
  return apiRequest<K8sConfigMapListResp>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/configmaps`,
    method: 'get',
    params: { namespace, limit, continue: continueToken },
    skipErrorMessage: true,
  });
}

export function createK8sConfigMap(clusterId: number, namespace: string, data: { name: string; data: Record<string, string> }) {
  return apiRequest<K8sConfigMapRow>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/configmaps`,
    method: 'post',
    params: { namespace },
    data,
  });
}

export interface K8sConfigMapDetail {
  name: string;
  namespace: string;
  data: Record<string, string>;
  resourceVersion: string;
}

export function getK8sConfigMapDetail(clusterId: number, namespace: string, name: string) {
  return apiRequest<K8sConfigMapDetail>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/configmaps/${encodeURIComponent(name)}`,
    method: 'get',
    params: { namespace },
  });
}

export function updateK8sConfigMap(
  clusterId: number,
  namespace: string,
  name: string,
  data: { data: Record<string, string>; resourceVersion?: string },
) {
  return apiRequest<K8sConfigMapRow>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/configmaps/${encodeURIComponent(name)}`,
    method: 'put',
    params: { namespace },
    data,
  });
}

export function deleteK8sConfigMap(clusterId: number, namespace: string, name: string) {
  return apiRequest<{ deleted: boolean }>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/configmaps/${encodeURIComponent(name)}`,
    method: 'delete',
    params: { namespace },
  });
}

// --- Secret ---

export interface K8sSecretRow {
  name: string;
  namespace: string;
  type: string;
  keyCount: number;
}

export interface K8sSecretListResp {
  items: K8sSecretRow[];
  total: number;
  continueToken?: string;
}

export function getK8sSecrets(clusterId: number, namespace?: string, limit?: number, continueToken?: string) {
  return apiRequest<K8sSecretListResp>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/secrets`,
    method: 'get',
    params: { namespace, limit, continue: continueToken },
    skipErrorMessage: true,
  });
}

export function createK8sSecret(clusterId: number, namespace: string, data: { name: string; type: string; data: Record<string, string> }) {
  return apiRequest<K8sSecretRow>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/secrets`,
    method: 'post',
    params: { namespace },
    data,
  });
}

export interface K8sSecretDetail {
  name: string;
  namespace: string;
  type: string;
  keys: string[];
  resourceVersion: string;
}

export function getK8sSecretDetail(clusterId: number, namespace: string, name: string) {
  return apiRequest<K8sSecretDetail>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/secrets/${encodeURIComponent(name)}`,
    method: 'get',
    params: { namespace },
  });
}

export function updateK8sSecret(
  clusterId: number,
  namespace: string,
  name: string,
  data: { type?: string; data: Record<string, string>; resourceVersion?: string },
) {
  return apiRequest<K8sSecretRow>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/secrets/${encodeURIComponent(name)}`,
    method: 'put',
    params: { namespace },
    data,
  });
}

export function deleteK8sSecret(clusterId: number, namespace: string, name: string) {
  return apiRequest<{ deleted: boolean }>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/secrets/${encodeURIComponent(name)}`,
    method: 'delete',
    params: { namespace },
  });
}

// --- Service ---

export interface K8sServicePort {
  name?: string;
  port: number;
  targetPort: number | string;
  nodePort?: number;
  protocol: string;
}

export interface K8sServiceRow {
  uid: string;
  resourceVersion: string;
  name: string;
  namespace: string;
  type: string;
  clusterIP: string;
  ports: K8sServicePort[];
  selector: Record<string, string> | null;
  loadBalancerIP?: string;
}

export function getK8sServiceList(clusterId: number, params?: { namespace?: string; name?: string }) {
  return apiRequest<{ items: K8sServiceRow[]; total: number }>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/services`,
    method: 'get',
    params,
  });
}

export function createK8sService(clusterId: number, namespace: string, data: { name: string; type: string; ports: K8sServicePort[]; selector: Record<string, string> }, options?: { skipErrorMessage?: boolean }) {
  return apiRequest<K8sServiceRow>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/services`,
    method: 'post',
    params: { namespace },
    data,
    skipErrorMessage: options?.skipErrorMessage,
  });
}

export function updateK8sService(clusterId: number, namespace: string, name: string, data: {
  type: string;
  ports: K8sServicePort[];
  selector: Record<string, string>;
  resourceVersion: string;
  uid: string;
}, options?: { skipErrorMessage?: boolean }) {
  return apiRequest<K8sServiceRow>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/services/${encodeURIComponent(name)}`,
    method: 'put',
    params: { namespace },
    data,
    skipErrorMessage: options?.skipErrorMessage,
  });
}

export function deleteK8sService(clusterId: number, namespace: string, name: string, identity: {
  resourceVersion: string;
  uid: string;
}) {
  return apiRequest<void>({
    url: `/business/k8s/clusters/${encodeURIComponent(String(clusterId))}/services/${encodeURIComponent(name)}`,
    method: 'delete',
    params: { namespace, ...identity },
  });
}

// --- Ingress ---

export interface K8sIngressRulePath {
  path: string;
  pathType: string;
  serviceName: string;
  servicePort: number;
}

export interface K8sIngressRule {
  host: string;
  paths: K8sIngressRulePath[];
}

export interface K8sIngressTLS {
  hosts: string[];
  secretName: string;
}

export interface K8sIngressRow {
  id: number;
  name: string;
  namespace: string;
  clusterId: number;
  clusterName?: string;
  ingressClass?: string;
  rules: K8sIngressRule[];
  tls?: K8sIngressTLS[];
  annotations?: Record<string, string>;
  status: string;
  loadBalancerIp?: string;
  hosts: string[];
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface K8sIngressListQuery {
  clusterId: number;
  namespace?: string;
  name?: string;
  host?: string;
}

export interface K8sIngressListResp {
  items: K8sIngressRow[];
  total: number;
}

export function getK8sIngressList(params: K8sIngressListQuery) {
  return apiRequest<K8sIngressListResp>({
    url: '/business/k8s/ingresses',
    method: 'get',
    params,
  });
}

export function syncK8sIngress(id: number) {
  return apiRequest<{ synced: boolean }>({
    url: `/business/k8s/ingresses/${id}/sync`,
    method: 'post',
  });
}

export interface K8sIngressSyncResult {
  synced: number;
  namespaces: string[];
}

/** Collects Ingress snapshots for a cluster, optionally narrowed to one namespace. */
export function syncK8sIngresses(clusterId: number, namespace?: string) {
  return apiRequest<K8sIngressSyncResult>({
    url: '/business/k8s/ingresses/sync',
    method: 'post',
    data: { clusterId, namespace: namespace || undefined },
  });
}

export interface K8sIngressDetail extends K8sIngressRow {
  resourceVersion?: string;
}

export interface K8sIngressCreatePayload {
  clusterId: number;
  namespace: string;
  name: string;
  ingressClass?: string;
  rules: K8sIngressRule[];
  tls?: K8sIngressTLS[];
  annotations?: Record<string, string>;
}

export interface K8sIngressUpdatePayload {
  ingressClass?: string;
  rules: K8sIngressRule[];
  tls?: K8sIngressTLS[];
  annotations?: Record<string, string>;
  resourceVersion?: string;
}

export function getK8sIngressDetail(id: number) {
  return apiRequest<K8sIngressDetail>({
    url: `/business/k8s/ingresses/${id}`,
    method: 'get',
  });
}

export function createK8sIngress(data: K8sIngressCreatePayload) {
  return apiRequest<K8sIngressDetail>({
    url: '/business/k8s/ingresses',
    method: 'post',
    data,
  });
}

export function updateK8sIngress(id: number, data: K8sIngressUpdatePayload) {
  return apiRequest<K8sIngressDetail>({
    url: `/business/k8s/ingresses/${id}`,
    method: 'put',
    data,
  });
}

export function deleteK8sIngress(id: number, resourceVersion?: string) {
  return apiRequest<{ deleted: boolean }>({
    url: `/business/k8s/ingresses/${id}`,
    method: 'delete',
    params: resourceVersion ? { resourceVersion } : undefined,
  });
}

// --- Storage (PV/PVC/StorageClass) ---

export interface K8sPVRow {
  id: number;
  name: string;
  clusterId: number;
  clusterName?: string;
  capacity: string;
  storageClass?: string;
  accessModes: string[];
  reclaimPolicy: string;
  status: string;
  claimRef?: string;
  volumeMode?: string;
  createdAt: string;
  updatedAt: string;
}

export interface K8sPVListQuery {
  clusterId: number;
  storageClass?: string;
  status?: string;
  name?: string;
}

export interface K8sPVCRow {
  id: number;
  name: string;
  namespace: string;
  clusterId: number;
  clusterName?: string;
  pvName?: string;
  storageClass?: string;
  requestStorage: string;
  accessModes: string[];
  volumeMode?: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface K8sPVCListQuery {
  clusterId: number;
  namespace?: string;
  storageClass?: string;
  status?: string;
  name?: string;
}

export interface K8sStorageClassRow {
  id: number;
  name: string;
  clusterId: number;
  clusterName?: string;
  provisioner: string;
  reclaimPolicy: string;
  volumeBindingMode: string;
  allowVolumeExpansion: boolean;
  isDefault: boolean;
}

export interface K8sStorageClassListQuery {
  clusterId: number;
  name?: string;
}

export interface K8sStorageListResp<T> {
  items: T[];
  total: number;
}

export function getK8sPVList(params: K8sPVListQuery) {
  return apiRequest<K8sStorageListResp<K8sPVRow>>({
    url: '/business/k8s/storage/pvs',
    method: 'get',
    params,
  });
}

export function syncK8sPVs(clusterId: number) {
  return apiRequest<{ synced: number }>({
    url: '/business/k8s/storage/pvs/sync',
    method: 'post',
    data: { clusterId },
  });
}

export function deleteK8sPV(id: number) {
  return apiRequest<{ deleted: boolean }>({
    url: `/business/k8s/storage/pvs/${id}`,
    method: 'delete',
  });
}

export function getK8sPVCList(params: K8sPVCListQuery) {
  return apiRequest<K8sStorageListResp<K8sPVCRow>>({
    url: '/business/k8s/storage/pvcs',
    method: 'get',
    params,
  });
}

export function syncK8sPVCs(clusterId: number) {
  return apiRequest<{ synced: number }>({
    url: '/business/k8s/storage/pvcs/sync',
    method: 'post',
    data: { clusterId },
  });
}

export interface K8sPVCCreatePayload {
  clusterId: number;
  namespace: string;
  name: string;
  storageClass?: string;
  requestStorage: string;
  accessModes: string[];
  volumeMode?: string;
}

export function createK8sPVC(data: K8sPVCCreatePayload) {
  return apiRequest<K8sPVCRow>({
    url: '/business/k8s/storage/pvcs',
    method: 'post',
    data,
  });
}

export function deleteK8sPVC(id: number, resourceVersion?: string) {
  return apiRequest<{ deleted: boolean }>({
    url: `/business/k8s/storage/pvcs/${id}`,
    method: 'delete',
    params: resourceVersion ? { resourceVersion } : undefined,
  });
}

export function getK8sStorageClassList(params: K8sStorageClassListQuery) {
  return apiRequest<K8sStorageListResp<K8sStorageClassRow>>({
    url: '/business/k8s/storage/storage-classes',
    method: 'get',
    params,
  });
}

export function syncK8sStorageClasses(clusterId: number) {
  return apiRequest<{ synced: number }>({
    url: '/business/k8s/storage/storage-classes/sync',
    method: 'post',
    data: { clusterId },
  });
}

// --- Velero Backup ---

export interface K8sBackupRow {
  id: number;
  name: string;
  clusterId: number;
  backupType: string;
  includedNamespaces?: string[];
  excludedNamespaces?: string[];
  labelSelector?: string;
  includePvs: boolean;
  ttl: number;
  status: string;
  phase?: string;
  startTime?: string;
  completionTime?: string;
  expiration?: string;
  errors: number;
  warnings: number;
  backupSize?: number;
  storageLocation?: string;
  volumeSnapshotsCount: number;
  createdAt: string;
  createdBy: string;
}

export interface K8sBackupListResp {
  items: K8sBackupRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface K8sScheduleRow {
  id: number;
  name: string;
  clusterId: number;
  cronExpression: string;
  enabled: boolean;
  backupTemplate?: Record<string, unknown>;
  lastBackupTime?: string;
  nextBackupTime?: string;
  lastBackupStatus?: string;
  phase?: string;
  createdAt: string;
  createdBy: string;
}

export interface K8sScheduleListResp {
  items: K8sScheduleRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface K8sRestoreRow {
  id: number;
  name: string;
  clusterId: number;
  backupName: string;
  restorePvs: boolean;
  status: string;
  phase?: string;
  startTime?: string;
  completionTime?: string;
  errors: number;
  warnings: number;
  createdAt: string;
  createdBy: string;
}

export interface K8sRestoreListResp {
  items: K8sRestoreRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface K8sStorageLocationRow {
  id: number;
  name: string;
  clusterId?: number;
  provider: string;
  bucket: string;
  region?: string;
  endpoint?: string;
  isDefault: boolean;
  phase?: string;
  message?: string;
  createdAt: string;
  updatedAt: string;
}

export interface K8sVeleroSyncResult {
  clusterId: number;
  backups: number;
  schedules: number;
  restores: number;
  locations: number;
}

export interface K8sVeleroStatus {
  installed: boolean;
  version?: string;
  namespace?: string;
  runningPods: number;
  storageLocations: number;
}

export function getK8sBackupList(params: { clusterId: number; status?: string; backupType?: string; page?: number; pageSize?: number }) {
  return apiRequest<K8sBackupListResp>({ url: '/business/k8s/backup/backups', method: 'get', params });
}

export function createK8sBackup(data: { name: string; clusterId: number; backupType: string; includedNamespaces?: string[]; labelSelector?: string; includePvs: boolean; ttl: number; storageLocation?: string }) {
  return apiRequest<K8sBackupRow>({ url: '/business/k8s/backup/backups', method: 'post', data });
}

export function deleteK8sBackup(id: number) {
  return apiRequest<{ deleted: boolean }>({ url: `/business/k8s/backup/backups/${id}`, method: 'delete' });
}

export function getK8sScheduleList(params: { clusterId: number; page?: number; pageSize?: number }) {
  return apiRequest<K8sScheduleListResp>({ url: '/business/k8s/backup/schedules', method: 'get', params });
}

export function createK8sSchedule(data: { name: string; clusterId: number; cronExpression: string; enabled: boolean; backupTemplate: Record<string, unknown> }) {
  return apiRequest<K8sScheduleRow>({ url: '/business/k8s/backup/schedules', method: 'post', data });
}

export function updateK8sSchedule(
  id: number,
  data: { name: string; clusterId: number; cronExpression: string; enabled: boolean; backupTemplate: Record<string, unknown> },
) {
  return apiRequest<{ updated: boolean }>({ url: `/business/k8s/backup/schedules/${id}`, method: 'put', data });
}

export function deleteK8sSchedule(id: number) {
  return apiRequest<{ deleted: boolean }>({ url: `/business/k8s/backup/schedules/${id}`, method: 'delete' });
}

export function pauseK8sSchedule(id: number) {
  return apiRequest<{ paused: boolean }>({ url: `/business/k8s/backup/schedules/${id}/pause`, method: 'post' });
}

export function resumeK8sSchedule(id: number) {
  return apiRequest<{ resumed: boolean }>({ url: `/business/k8s/backup/schedules/${id}/resume`, method: 'post' });
}

export function getK8sRestoreList(params: { clusterId: number; status?: string; page?: number; pageSize?: number }) {
  return apiRequest<K8sRestoreListResp>({ url: '/business/k8s/backup/restores', method: 'get', params });
}

export function createK8sRestore(data: { name: string; clusterId: number; backupName: string; restorePvs: boolean }) {
  return apiRequest<K8sRestoreRow>({ url: '/business/k8s/backup/restores', method: 'post', data });
}

export function deleteK8sRestore(id: number) {
  return apiRequest<{ deleted: boolean }>({ url: `/business/k8s/backup/restores/${id}`, method: 'delete' });
}

export function getK8sVeleroStatus(clusterId: number) {
  return apiRequest<K8sVeleroStatus>({ url: '/business/k8s/backup/velero/status', method: 'get', params: { clusterId } });
}

export function getK8sStorageLocationList(clusterId?: number) {
  return apiRequest<K8sStorageLocationRow[]>({
    url: '/business/k8s/backup/locations',
    method: 'get',
    params: clusterId ? { clusterId } : undefined,
  });
}

export function createK8sStorageLocation(data: { name: string; clusterId?: number; provider: string; bucket: string; region?: string; endpoint?: string; accessKeyId?: string; secretAccessKey?: string; isDefault: boolean }) {
  return apiRequest<K8sStorageLocationRow>({ url: '/business/k8s/backup/locations', method: 'post', data });
}

export function syncK8sBackupResources(clusterId: number) {
  // Importing a large cluster touches every CRD, so the request budget is
  // wider than the default 10s used by list endpoints.
  return apiRequest<K8sVeleroSyncResult>({
    url: '/business/k8s/backup/sync',
    method: 'post',
    params: { clusterId },
    timeout: 60_000,
  });
}

export function deleteK8sStorageLocation(id: number) {
  return apiRequest<{ deleted: boolean }>({ url: `/business/k8s/backup/locations/${id}`, method: 'delete' });
}

// --- Helm Releases ---

export interface K8sHelmReleaseRow {
  id: number;
  name: string;
  namespace: string;
  clusterId: number;
  chartName: string;
  chartVersion: string;
  appVersion?: string;
  revision: number;
  status: string;
  values?: string;
  notes?: string;
  updatedAt?: string;
  createdAt?: string;
}

export interface K8sHelmRevisionRow {
  revision: number;
  status: string;
  chart?: string;
  appVersion?: string;
  description?: string;
  updated?: string;
}

export interface K8sHelmDryRunResp {
  name: string;
  namespace: string;
  chartName: string;
  chartVersion?: string;
  manifest?: string;
  notes?: string;
  warnings?: string[];
  status?: string;
}

export function getK8sHelmReleases(params: { clusterId?: number; namespace?: string; name?: string }) {
  return apiRequest<{ items: K8sHelmReleaseRow[]; total: number }>({
    url: '/business/k8s/helm/releases',
    method: 'get',
    params,
  });
}

export function dryRunK8sHelmRelease(data: {
  clusterId: number;
  namespace: string;
  name: string;
  chartName: string;
  chartVersion?: string;
  repoUrl?: string;
  values?: string;
}) {
  return apiRequest<K8sHelmDryRunResp>({
    url: '/business/k8s/helm/releases/dry-run',
    method: 'post',
    data,
  });
}

export function installK8sHelmRelease(data: {
  clusterId: number;
  namespace: string;
  name: string;
  chartName: string;
  chartVersion?: string;
  repoUrl?: string;
  values?: string;
}) {
  return apiRequest<K8sHelmReleaseRow>({
    url: '/business/k8s/helm/releases',
    method: 'post',
    data,
  });
}

export function upgradeK8sHelmReleaseById(
  id: number,
  data: { chartVersion?: string; values?: string; reuseValues?: boolean },
) {
  return apiRequest<K8sHelmReleaseRow>({
    url: `/business/k8s/helm/releases/${id}/upgrade`,
    method: 'put',
    data,
  });
}

export function rollbackK8sHelmRelease(id: number, revision: number) {
  return apiRequest<{ rolledBack?: boolean; revision?: number }>({
    url: `/business/k8s/helm/releases/${id}/rollback`,
    method: 'post',
    data: { revision },
  });
}

export function uninstallK8sHelmRelease(id: number) {
  return apiRequest<{ uninstalled?: boolean }>({
    url: `/business/k8s/helm/releases/${id}/uninstall`,
    method: 'post',
  });
}

export function syncK8sHelmReleases(clusterId: number, namespace?: string) {
  return apiRequest<{ synced: number }>({
    url: '/business/k8s/helm/releases/sync',
    method: 'post',
    data: { clusterId, namespace: namespace || undefined },
  });
}

export function getK8sHelmReleaseHistory(id: number) {
  return apiRequest<{ items: K8sHelmRevisionRow[]; total?: number }>({
    url: `/business/k8s/helm/releases/${id}/history`,
    method: 'get',
  });
}

// --- Cluster Installs (Canonical /business/k8s/installs) ---

export interface K8sInstallStep {
  name: string;
  status: string;
  message?: string;
  startedAt?: string;
  finishedAt?: string;
}

export interface K8sInstallRow {
  id: number;
  name: string;
  k8sVersion: string;
  installMode?: string;
  status: string;
  progress: number;
  currentStep?: string;
  message?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface K8sInstallLogsResp {
  id: number;
  status: string;
  progress: number;
  steps?: K8sInstallStep[];
  logs?: string;
  message?: string;
}

export function getK8sInstallList(params?: { status?: string; page?: number; pageSize?: number }) {
  return apiRequest<{ items: K8sInstallRow[]; total: number }>({
    url: '/business/k8s/installs',
    method: 'get',
    params,
  });
}

export function createK8sInstall(data: {
  name: string;
  k8sVersion: string;
  installMode?: string;
  masterNodes: string[];
  workerNodes?: string[];
  podCidr?: string;
  serviceCidr?: string;
}) {
  return apiRequest<K8sInstallRow>({
    url: '/business/k8s/installs',
    method: 'post',
    data,
  });
}

export function getK8sInstallLogs(id: number) {
  return apiRequest<K8sInstallLogsResp>({
    url: `/business/k8s/installs/${id}/logs`,
    method: 'get',
  });
}

export function retryK8sInstall(id: number) {
  return apiRequest<K8sInstallRow>({
    url: `/business/k8s/installs/${id}/retry`,
    method: 'post',
  });
}

export function cancelK8sInstall(id: number) {
  return apiRequest<K8sInstallRow>({
    url: `/business/k8s/installs/${id}/cancel`,
    method: 'post',
  });
}

// --- K8s RBAC Authorization & OIDC (Stage 1/2/4) ---

export interface K8sRbacRoleTemplate {
  name: string;
  code?: string;
  clusterRoleName?: string;
  displayName?: string;
  scope?: string;
  allowedScopes?: string[];
  rank?: number;
  description?: string;
  nonClusterAdmin?: boolean;
  rulesSummary?: string[];
}

export interface K8sTenantClusterGrantRow {
  id: number;
  tenantId?: number;
  businessScopeId?: number;
  businessScopeName?: string;
  clusterId: number;
  clusterName?: string;
  allowedNamespaces?: string[];
  maxRoleTemplate?: string;
  allowedRoleTemplates?: string[];
  enabled?: boolean;
  grantedBy?: string;
  status?: string;
  remark?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type K8sRbacGrantStatus =
  | 'Pending'
  | 'Active'
  | 'Updating'
  | 'Revoking'
  | 'Revoked'
  | 'Failed'
  | 'Drifted';

export interface K8sRbacGrantRow {
  id: number;
  tenantId?: number;
  clusterId: number;
  clusterName?: string;
  userId?: number;
  username?: string;
  k8sSubjectName?: string;
  k8sBindingName?: string;
  subjectName?: string;
  roleTemplate: string;
  scopeType?: string;
  namespace?: string;
  namespaces?: string[];
  status: string;
  approvalStatus?: string;
  approvedBy?: string;
  approvedAt?: string;
  expiresAt?: string;
  grantedBy?: string;
  revokedBy?: string;
  revokeReason?: string;
  remark?: string;
  reason?: string;
  lastError?: string;
  retryCount?: number;
  lastSyncedAt?: string;
  lastReconciledAt?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface K8sRbacDriftRow {
  id: number;
  grantId?: number;
  clusterId: number;
  clusterName?: string;
  driftType?: string;
  bindingKind?: string;
  bindingName?: string;
  subjectName?: string;
  roleRefName?: string;
  details?: string;
  resourceKind?: string;
  resourceName?: string;
  namespace?: string;
  severity?: string;
  status: string;
  summary?: string;
  detectedAt?: string;
}

export interface K8sOidcConfig {
  clusterId: number;
  issuerUrl: string;
  clientId: string;
  usernameClaim?: string;
  usernamePrefix?: string;
  groupsClaim?: string;
  groupsPrefix?: string;
  tokenTtlSeconds?: number;
  caData?: string;
  enabled?: boolean;
}

export interface K8sOidcProbeResp {
  reachable?: boolean;
  apiServerCompatible?: boolean;
  compatible?: boolean;
  issuer?: string;
  issuerUrl?: string;
  authorizationEndpoint?: string;
  tokenEndpoint?: string;
  jwksUri?: string;
  message?: string;
  recommendedFlags?: string[];
  warnings?: string[];
  probedAt?: string;
}

export interface K8sOidcKubeconfigResp {
  kubeconfig: string;
  summary?: {
    clusterName?: string;
    apiServerUrl?: string;
    namespace?: string;
    oidcSubject?: string;
    oidcGroups?: string[];
    username?: string;
    nonPrivileged?: boolean;
  };
}

export function getK8sRbacTemplates() {
  return apiRequest<{ items?: K8sRbacRoleTemplate[] } | K8sRbacRoleTemplate[]>({
    url: '/business/k8s/rbac/templates',
    method: 'get',
  });
}

export function getK8sTenantClusterGrants(params?: { clusterId?: number; businessScopeId?: number }) {
  return apiRequest<{ items: K8sTenantClusterGrantRow[]; total?: number }>({
    url: '/business/k8s/rbac/tenant-grants',
    method: 'get',
    params,
  });
}

export function createK8sTenantClusterGrant(data: {
  clusterId: number;
  targetTenantId?: number;
  allowedNamespaces?: string[];
  maxRoleTemplate: string;
  enabled?: boolean;
  remark?: string;
}) {
  return apiRequest<K8sTenantClusterGrantRow>({
    url: '/business/k8s/rbac/tenant-grants',
    method: 'post',
    data,
  });
}

export function deleteK8sTenantClusterGrant(id: number) {
  return apiRequest<{ deleted: boolean }>({
    url: `/business/k8s/rbac/tenant-grants/${id}`,
    method: 'delete',
  });
}

export function getK8sRbacGrants(params?: { clusterId?: number; status?: string; roleTemplate?: string; page?: number; pageSize?: number }) {
  return apiRequest<{ items: K8sRbacGrantRow[]; total?: number }>({
    url: '/business/k8s/rbac/grants',
    method: 'get',
    params,
  });
}

export function createK8sRbacGrant(data: {
  clusterId: number;
  userId: number;
  username?: string;
  scopeType: string;
  namespace?: string;
  roleTemplate: string;
  expiresAt?: string;
  autoApprove?: boolean;
  remark?: string;
}) {
  return apiRequest<K8sRbacGrantRow>({
    url: '/business/k8s/rbac/grants',
    method: 'post',
    data,
  });
}

export function approveK8sRbacGrant(id: number) {
  return apiRequest<K8sRbacGrantRow>({
    url: `/business/k8s/rbac/grants/${id}/approve`,
    method: 'post',
  });
}

export function revokeK8sRbacGrant(id: number, reason?: string) {
  return apiRequest<K8sRbacGrantRow>({
    url: `/business/k8s/rbac/grants/${id}/revoke`,
    method: 'post',
    data: { reason: reason || '' },
  });
}

export function retryK8sRbacGrant(id: number) {
  return apiRequest<K8sRbacGrantRow>({
    url: `/business/k8s/rbac/grants/${id}/retry`,
    method: 'post',
  });
}

export function reconcileK8sRbacGrants(clusterId?: number) {
  return apiRequest<{ reconciled?: number }>({
    url: '/business/k8s/rbac/grants/reconcile',
    method: 'post',
    data: clusterId ? { clusterId } : {},
  });
}

export function getK8sRbacDrifts(params?: { clusterId?: number; status?: string }) {
  return apiRequest<{ items: K8sRbacDriftRow[]; total?: number }>({
    url: '/business/k8s/rbac/drifts',
    method: 'get',
    params,
  });
}

export function acknowledgeK8sRbacDrift(id: number) {
  return apiRequest<{ acknowledged?: boolean }>({
    url: `/business/k8s/rbac/drifts/${id}/acknowledge`,
    method: 'post',
  });
}

export function getK8sOidcConfig(clusterId: number) {
  return apiRequest<K8sOidcConfig>({
    url: `/business/k8s/rbac/oidc/config/${encodeURIComponent(String(clusterId))}`,
    method: 'get',
    skipErrorMessage: true,
  });
}

export function saveK8sOidcConfig(data: K8sOidcConfig) {
  return apiRequest<K8sOidcConfig>({
    url: '/business/k8s/rbac/oidc/config',
    method: 'put',
    data,
  });
}

export function probeK8sOidc(data: { clusterId: number; config?: K8sOidcConfig; apiServerUrl?: string }) {
  return apiRequest<K8sOidcProbeResp>({
    url: '/business/k8s/rbac/oidc/probe',
    method: 'post',
    data,
  });
}

export function generateK8sOidcKubeconfig(data: {
  clusterId: number;
  clusterName?: string;
  apiServerUrl?: string;
  caDataBase64?: string;
  namespace?: string;
}) {
  return apiRequest<K8sOidcKubeconfigResp>({
    url: '/business/k8s/rbac/oidc/kubeconfig',
    method: 'post',
    data,
  });
}

// --- K8s Unified Sync Center (Stage 3/5) ---

export interface K8sSyncHealthResp {
  totalSources: number;
  healthySources: number;
  unreachableSources: number;
  openDrifts: number;
  criticalOpenDrifts: number;
  resourcesByLifecycle?: Record<string, number>;
  recentFailedTasks?: number;
}

export interface K8sSyncSourceRow {
  id: number;
  name: string;
  sourceType: string;
  targetRefId?: number;
  clusterId?: number;
  clusterName?: string;
  endpoint?: string;
  syncIntervalSec?: number;
  intervalSeconds?: number;
  enabled: boolean;
  status?: string;
  healthStatus?: string;
  lastSyncAt?: string;
  lastSyncedAt?: string;
  lastError?: string;
}

export interface K8sSyncTaskRow {
  id: number;
  sourceId: number;
  sourceName?: string;
  status: string;
  discoveredCount?: number;
  driftedCount?: number;
  durationMs?: number;
  errorMessage?: string;
  startedAt?: string;
  finishedAt?: string;
}

export type K8sSyncLifecycleState =
  | 'Discovered'
  | 'Managed'
  | 'Drifted'
  | 'Unreachable'
  | 'Deleted';

export interface K8sSyncResourceRow {
  id: number;
  sourceId?: number;
  clusterId?: number;
  clusterName?: string;
  kind?: string;
  name?: string;
  resourceKind?: string;
  resourceName?: string;
  namespace?: string;
  lifecycleState: string;
  businessScopeId?: number;
  businessScopeName?: string;
  owner?: string;
  ownerTeam?: string;
  appName?: string;
  lastSeenAt?: string;
}

export interface K8sSyncDriftRow {
  id: number;
  resourceId?: number;
  clusterId?: number;
  resourceKind?: string;
  resourceName?: string;
  namespace?: string;
  fieldPath?: string;
  expectedValue?: string;
  observedValue?: string;
  severity?: string;
  status: string;
  diffSummary?: string;
  detectedAt?: string;
}

export interface K8sSyncLineageNode {
  id: string;
  kind: string;
  name: string;
  namespace?: string;
  lifecycleState?: string;
  metadata?: Record<string, string>;
}

export interface K8sSyncLineageEdge {
  from: string;
  to: string;
  relation?: string;
}

export interface K8sSyncLineageResp {
  nodes: K8sSyncLineageNode[];
  edges: K8sSyncLineageEdge[];
}

export function getK8sSyncHealth() {
  return apiRequest<K8sSyncHealthResp>({
    url: '/business/k8s/sync/health',
    method: 'get',
    skipErrorMessage: true,
  });
}

export function getK8sSyncSources(params?: { clusterId?: number; sourceType?: string }) {
  return apiRequest<{ items: K8sSyncSourceRow[]; total?: number }>({
    url: '/business/k8s/sync/sources',
    method: 'get',
    params,
  });
}

export function createK8sSyncSource(data: {
  name: string;
  sourceType: string;
  targetRefId?: number;
  syncIntervalSec?: number;
  enabled?: boolean;
}) {
  return apiRequest<K8sSyncSourceRow>({
    url: '/business/k8s/sync/sources',
    method: 'post',
    data,
  });
}

export function deleteK8sSyncSource(id: number) {
  return apiRequest<{ deleted: boolean }>({
    url: `/business/k8s/sync/sources/${id}`,
    method: 'delete',
  });
}

export function triggerK8sSyncSource(id: number) {
  return apiRequest<K8sSyncTaskRow>({
    url: `/business/k8s/sync/sources/${id}/trigger`,
    method: 'post',
  });
}

export function getK8sSyncTasks(params?: { sourceId?: number; status?: string; page?: number; pageSize?: number }) {
  return apiRequest<{ items: K8sSyncTaskRow[]; total?: number }>({
    url: '/business/k8s/sync/tasks',
    method: 'get',
    params,
  });
}

export function getK8sSyncResources(params?: {
  sourceId?: number;
  clusterId?: number;
  resourceKind?: string;
  namespace?: string;
  lifecycleState?: string;
  businessScopeId?: number;
}) {
  return apiRequest<{ items: K8sSyncResourceRow[]; total?: number }>({
    url: '/business/k8s/sync/resources',
    method: 'get',
    params,
  });
}

export function updateK8sSyncResourceOwnership(
  id: number,
  data: { businessScopeId?: number; owner?: string; appName?: string },
) {
  return apiRequest<K8sSyncResourceRow>({
    url: `/business/k8s/sync/resources/${id}/ownership`,
    method: 'put',
    data,
  });
}

export function getK8sSyncDrifts(params?: { clusterId?: number; status?: string; severity?: string }) {
  return apiRequest<{ items: K8sSyncDriftRow[]; total?: number }>({
    url: '/business/k8s/sync/drifts',
    method: 'get',
    params,
  });
}

export function acknowledgeK8sSyncDrift(id: number) {
  return apiRequest<{ acknowledged?: boolean }>({
    url: `/business/k8s/sync/drifts/${id}/acknowledge`,
    method: 'post',
  });
}

export function resolveK8sSyncDrift(id: number) {
  return apiRequest<{ resolved?: boolean }>({
    url: `/business/k8s/sync/drifts/${id}/resolve`,
    method: 'post',
  });
}

export function getK8sSyncLineage(params?: {
  businessScopeId?: number;
  clusterId?: number;
  appName?: string;
  deploymentName?: string;
}) {
  return apiRequest<K8sSyncLineageResp>({
    url: '/business/k8s/sync/lineage',
    method: 'get',
    params,
  });
}
