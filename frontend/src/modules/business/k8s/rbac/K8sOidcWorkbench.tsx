import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  Message,
  Select,
  Space,
  Switch,
} from '@arco-design/web-react';
import { IconCheckCircle, IconDownload, IconSave, IconThunderbolt } from '@arco-design/web-react/icon';
import { PageEmpty, PageLoading } from '../../../../components';
import CodeEditor from '../../../../components/operational/CodeEditor';
import { usePermission } from '../../../../hooks/usePermission';
import StatusBadge from '../../shared/StatusBadge';
import {
  generateK8sOidcKubeconfig,
  getK8sClusterList,
  getK8sNamespaces,
  getK8sOidcConfig,
  probeK8sOidc,
  saveK8sOidcConfig,
  type K8sClusterRow,
  type K8sNamespaceRow,
  type K8sOidcConfig,
  type K8sOidcKubeconfigResp,
  type K8sOidcProbeResp,
} from '../api';
import '../../shared/ops-shared.css';

export interface K8sOidcWorkbenchProps {
  readonly clusters?: K8sClusterRow[];
  readonly canManage?: boolean;
  readonly initialClusterId?: number;
  readonly onClusterChange?: (clusterId: number | undefined) => void;
}

const CANONICAL_OIDC_CONTRACT = {
  usernameClaim: 'sub',
  usernamePrefix: 'pantheon:',
  groupsClaim: 'groups',
  groupsPrefix: '',
} as const;

function downloadText(content: string, fileName: string) {
  if (globalThis.document === undefined || typeof Blob === 'undefined') return;
  const blob = new Blob([content], { type: 'text/yaml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function loadOidcClusterList(): Promise<K8sClusterRow[]> {
  try {
    const res = await getK8sClusterList({ page: 1, pageSize: 100 });
    return res.items ?? [];
  } catch {
    return [];
  }
}

async function loadClusterNamespacesSafe(clusterId: number): Promise<K8sNamespaceRow[]> {
  try {
    const res = await getK8sNamespaces(clusterId, true);
    return res.items ?? [];
  } catch {
    return [];
  }
}

async function loadClusterOidcFormValues(clusterId: number): Promise<K8sOidcConfig> {
  try {
    const cfg = await getK8sOidcConfig(clusterId);
    return {
      clusterId,
      issuerUrl: cfg.issuerUrl || '',
      clientId: cfg.clientId || '',
      usernameClaim: cfg.usernameClaim || CANONICAL_OIDC_CONTRACT.usernameClaim,
      usernamePrefix: cfg.usernamePrefix || CANONICAL_OIDC_CONTRACT.usernamePrefix,
      groupsClaim: cfg.groupsClaim || CANONICAL_OIDC_CONTRACT.groupsClaim,
      groupsPrefix: cfg.groupsPrefix ?? CANONICAL_OIDC_CONTRACT.groupsPrefix,
      enabled: cfg.enabled ?? false,
    };
  } catch {
    return {
      clusterId,
      issuerUrl: '',
      clientId: 'pantheon-kubectl',
      ...CANONICAL_OIDC_CONTRACT,
      enabled: false,
    };
  }
}

function OidcContextToolbar({
  clusters,
  clusterId,
  namespaces,
  namespace,
  canProbeOidc,
  canExportKubeconfig,
  probing,
  generating,
  onSelectCluster,
  onSelectNamespace,
  onProbe,
  onGenerate,
}: Readonly<{
  clusters: K8sClusterRow[];
  clusterId: number | undefined;
  namespaces: K8sNamespaceRow[];
  namespace: string;
  canProbeOidc: boolean;
  canExportKubeconfig: boolean;
  probing: boolean;
  generating: boolean;
  onSelectCluster: (val: number | undefined) => void;
  onSelectNamespace: (val: string) => void;
  onProbe: () => void;
  onGenerate: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <div className="ops-context-bar">
      <div className="ops-context-bar__selectors">
        <div className="ops-context-bar__field">
          <span className="ops-context-bar__label">{t('business.k8s.rbac.field.cluster')}</span>
          <Select
            value={clusterId}
            placeholder={t('business.k8s.rbac.field.cluster')}
            onChange={onSelectCluster}
            className="ops-select-md"
          >
            {clusters.map((cluster) => (
              <Select.Option key={cluster.id} value={cluster.id}>{cluster.name}</Select.Option>
            ))}
          </Select>
        </div>
        <div className="ops-context-bar__field">
          <span className="ops-context-bar__label">{t('business.k8s.oidc.defaultNamespace')}</span>
          <Select
            allowCreate
            showSearch
            value={namespace}
            onChange={(val) => onSelectNamespace(String(val || 'default'))}
            placeholder={t('business.k8s.oidc.defaultNamespace')}
            className="ops-select-180"
          >
            {namespaces.length === 0 ? <Select.Option value="default">default</Select.Option> : null}
            {namespaces.map((ns) => (
              <Select.Option key={ns.name} value={ns.name}>{ns.name}</Select.Option>
            ))}
          </Select>
        </div>
      </div>
      <div className="ops-context-bar__extra">
        {canProbeOidc ? (
          <Button icon={<IconThunderbolt />} loading={probing} disabled={!clusterId} onClick={onProbe}>
            {t('business.k8s.oidc.probe')}
          </Button>
        ) : null}
        {canExportKubeconfig ? (
          <Button type="primary" loading={generating} disabled={!clusterId} onClick={onGenerate}>
            {t('business.k8s.oidc.generateKubeconfig')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function OidcProbeResultCard({ probeResult }: Readonly<{ probeResult: K8sOidcProbeResp }>) {
  const { t } = useTranslation();
  const isCompatible = Boolean(probeResult.apiServerCompatible ?? probeResult.compatible);
  const resolvedIssuer = probeResult.issuer || probeResult.issuerUrl || '-';
  const warnings = probeResult.warnings ?? [];
  const recommendedFlags = probeResult.recommendedFlags ?? [];

  return (
    <Card
      className="page-panel"
      size="small"
      title={
        <Space>
          <IconCheckCircle />
          <span>{t('business.k8s.oidc.probeResultTitle')}</span>
          <StatusBadge
            tone={isCompatible ? 'success' : 'danger'}
            label={isCompatible ? t('business.k8s.oidc.compatible') : t('business.k8s.oidc.incompatible')}
          />
        </Space>
      }
    >
      <Space direction="vertical" size={12} className="system-page-template">
        {probeResult.message ? (
          <Alert type={isCompatible ? 'success' : 'warning'} content={probeResult.message} />
        ) : null}
        {warnings.length > 0 ? (
          <Alert type="warning" content={warnings.join('; ')} />
        ) : null}
        <Descriptions
          column={1}
          data={[
            { label: t('business.k8s.oidc.issuerUrl'), value: resolvedIssuer },
            { label: t('business.k8s.oidc.authorizationEndpoint'), value: probeResult.authorizationEndpoint || '-' },
            { label: t('business.k8s.oidc.tokenEndpoint'), value: probeResult.tokenEndpoint || '-' },
            { label: t('business.k8s.oidc.jwksUri'), value: probeResult.jwksUri || '-' },
          ]}
        />
        {recommendedFlags.length > 0 ? (
          <CodeEditor
            language="text"
            readOnly
            value={recommendedFlags.join('\n')}
            height={140}
            showCopy
            ariaLabel={t('business.k8s.oidc.recommendedFlags')}
          />
        ) : null}
      </Space>
    </Card>
  );
}

function OidcKubeconfigCard({
  kubeconfig,
  clusterCode,
}: Readonly<{
  kubeconfig: string;
  clusterCode?: string;
}>) {
  const { t } = useTranslation();
  return (
    <Card
      className="page-panel"
      size="small"
      title={t('business.k8s.oidc.kubeconfigTitle')}
      extra={
        <Button
          size="small"
          icon={<IconDownload />}
          onClick={() => downloadText(kubeconfig, `${clusterCode || 'cluster'}-oidc-kubeconfig.yaml`)}
        >
          {t('business.k8s.oidc.downloadKubeconfig')}
        </Button>
      }
    >
      <CodeEditor
        language="yaml"
        readOnly
        value={kubeconfig}
        height={320}
        showCopy
        ariaLabel={t('business.k8s.oidc.kubeconfigTitle')}
      />
    </Card>
  );
}

export default function K8sOidcWorkbench({
  clusters: propClusters,
  canManage: propCanManage,
  initialClusterId,
  onClusterChange,
}: K8sOidcWorkbenchProps) {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const canUpdateOidc = propCanManage ?? hasPerm('business:k8s:oidc:update');
  const canProbeOidc = propCanManage || hasPerm('business:k8s:oidc:view') || hasPerm('business:k8s:oidc:update');
  const canExportKubeconfig = propCanManage || hasPerm('business:k8s:oidc:export') || hasPerm('business:k8s:oidc:view');

  const [fetchedClusters, setFetchedClusters] = useState<K8sClusterRow[]>([]);
  const [loadingClusters, setLoadingClusters] = useState(false);
  const clusters = propClusters ?? fetchedClusters;

  const [selectedClusterId, setSelectedClusterId] = useState<number | undefined>(
    () => initialClusterId ?? clusters[0]?.id,
  );
  const clusterId = selectedClusterId ?? initialClusterId ?? clusters[0]?.id;

  useEffect(() => {
    if (initialClusterId && initialClusterId > 0) {
      queueMicrotask(() => {
        setSelectedClusterId(initialClusterId);
      });
    }
  }, [initialClusterId]);
  const [namespaces, setNamespaces] = useState<K8sNamespaceRow[]>([]);
  const [namespace, setNamespace] = useState('default');
  const [saving, setSaving] = useState(false);
  const [probing, setProbing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [probeResult, setProbeResult] = useState<K8sOidcProbeResp | null>(null);
  const [kubeconfigResp, setKubeconfigResp] = useState<K8sOidcKubeconfigResp | null>(null);
  const [form] = Form.useForm<K8sOidcConfig>();

  useEffect(() => {
    if (propClusters) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setLoadingClusters(true);
      void loadOidcClusterList().then((items) => {
        if (!active) return;
        setFetchedClusters(items);
        setLoadingClusters(false);
      });
    });
    return () => {
      active = false;
    };
  }, [propClusters]);

  const selectedCluster = clusters.find((c) => c.id === clusterId);

  useEffect(() => {
    if (!clusterId) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setProbeResult(null);
      setKubeconfigResp(null);
    });
    void loadClusterNamespacesSafe(clusterId).then((items) => {
      if (active) setNamespaces(items);
    });
    void loadClusterOidcFormValues(clusterId).then((values) => {
      if (active) form.setFieldsValue(values);
    });
    return () => {
      active = false;
    };
  }, [clusterId, form]);

  const readConfigValues = useCallback(async (): Promise<K8sOidcConfig> => {
    const values = await form.validate();
    return {
      clusterId: clusterId!,
      issuerUrl: values.issuerUrl,
      clientId: values.clientId,
      usernameClaim: CANONICAL_OIDC_CONTRACT.usernameClaim,
      usernamePrefix: CANONICAL_OIDC_CONTRACT.usernamePrefix,
      groupsClaim: values.groupsClaim || CANONICAL_OIDC_CONTRACT.groupsClaim,
      groupsPrefix: CANONICAL_OIDC_CONTRACT.groupsPrefix,
      enabled: Boolean(values.enabled),
    };
  }, [clusterId, form]);

  const handleSave = useCallback(async () => {
    if (!clusterId || !canUpdateOidc) return;
    setSaving(true);
    try {
      const config = await readConfigValues();
      await saveK8sOidcConfig(config);
      Message.success(t('common.saveSuccess'));
    } catch {
      Message.error(t('common.saveFailed'));
    } finally {
      setSaving(false);
    }
  }, [canUpdateOidc, clusterId, readConfigValues, t]);

  // Strictly read-only probe: never silently mutates persisted OIDC configuration.
  const handleProbe = useCallback(async () => {
    if (!clusterId || !canProbeOidc) return;
    setProbing(true);
    try {
      const result = await probeK8sOidc({ clusterId });
      setProbeResult(result);
    } catch {
      Message.error(t('business.k8s.oidc.probeFailed'));
    } finally {
      setProbing(false);
    }
  }, [canProbeOidc, clusterId, t]);

  const handleGenerate = useCallback(async () => {
    if (!clusterId || !canExportKubeconfig) return;
    setGenerating(true);
    try {
      const result = await generateK8sOidcKubeconfig({
        clusterId,
        namespace: namespace.trim() || 'default',
      });
      setKubeconfigResp(result);
      Message.success(t('business.k8s.oidc.kubeconfigReady'));
    } catch {
      Message.error(t('business.k8s.oidc.kubeconfigFailed'));
    } finally {
      setGenerating(false);
    }
  }, [canExportKubeconfig, clusterId, namespace, t]);

  if (loadingClusters) {
    return <PageLoading />;
  }

  if (clusters.length === 0) {
    return <PageEmpty description={t('business.k8s.cluster.empty')} />;
  }

  return (
    <Space direction="vertical" size={16} className="system-page-template">
      <OidcContextToolbar
        clusters={clusters}
        clusterId={clusterId}
        namespaces={namespaces}
        namespace={namespace}
        canProbeOidc={canProbeOidc}
        canExportKubeconfig={canExportKubeconfig}
        probing={probing}
        generating={generating}
        onSelectCluster={(val) => {
          setSelectedClusterId(val);
          onClusterChange?.(val);
        }}
        onSelectNamespace={setNamespace}
        onProbe={() => void handleProbe()}
        onGenerate={() => void handleGenerate()}
      />

      <Card className="page-panel" size="small" title={t('business.k8s.oidc.configTitle')}>
        <Form form={form} layout="vertical">
          <Form.Item field="issuerUrl" label={t('business.k8s.oidc.issuerUrl')} rules={[{ required: true, message: t('common.required') }]}>
            <Input disabled={!canUpdateOidc} placeholder="https://idp.example.com/realms/pantheon" />
          </Form.Item>
          <Form.Item field="clientId" label={t('business.k8s.oidc.clientId')} rules={[{ required: true, message: t('common.required') }]}>
            <Input disabled={!canUpdateOidc} placeholder="pantheon-kubectl" />
          </Form.Item>
          <Space wrap size={12}>
            <Form.Item field="usernameClaim" label={t('business.k8s.oidc.usernameClaim')}>
              <Input disabled />
            </Form.Item>
            <Form.Item field="usernamePrefix" label={t('business.k8s.oidc.usernamePrefix')}>
              <Input disabled />
            </Form.Item>
            <Form.Item field="groupsClaim" label={t('business.k8s.oidc.groupsClaim')}>
              <Input disabled={!canUpdateOidc} />
            </Form.Item>
            <Form.Item field="groupsPrefix" label={t('business.k8s.oidc.groupsPrefix')}>
              <Input disabled />
            </Form.Item>
          </Space>
          <Form.Item field="enabled" label={t('common.enabled')} triggerPropName="checked">
            <Switch disabled={!canUpdateOidc} />
          </Form.Item>
          {canUpdateOidc ? (
            <Button type="primary" icon={<IconSave />} loading={saving} onClick={() => void handleSave()}>
              {t('common.save')}
            </Button>
          ) : null}
        </Form>
      </Card>

      {probeResult ? <OidcProbeResultCard probeResult={probeResult} /> : null}

      {kubeconfigResp ? (
        <OidcKubeconfigCard
          kubeconfig={kubeconfigResp.kubeconfig}
          clusterCode={selectedCluster?.code}
        />
      ) : null}
    </Space>
  );
}
