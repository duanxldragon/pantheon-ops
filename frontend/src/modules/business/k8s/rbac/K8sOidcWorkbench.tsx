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
  Tag,
} from '@arco-design/web-react';
import { IconCheckCircle, IconDownload, IconSave, IconThunderbolt } from '@arco-design/web-react/icon';
import { PageEmpty } from '../../../../components';
import CodeEditor from '../../../../components/operational/CodeEditor';
import {
  generateK8sOidcKubeconfig,
  getK8sOidcConfig,
  probeK8sOidc,
  saveK8sOidcConfig,
  type K8sClusterRow,
  type K8sOidcConfig,
  type K8sOidcKubeconfigResp,
  type K8sOidcProbeResp,
} from '../api';

export interface K8sOidcWorkbenchProps {
  readonly clusters: K8sClusterRow[];
  readonly canManage?: boolean;
}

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

export default function K8sOidcWorkbench({ clusters, canManage = false }: K8sOidcWorkbenchProps) {
  const { t } = useTranslation();
  const [selectedClusterId, setSelectedClusterId] = useState<number | undefined>(() => clusters[0]?.id);
  const clusterId = selectedClusterId ?? clusters[0]?.id;
  const [namespace, setNamespace] = useState('default');
  const [saving, setSaving] = useState(false);
  const [probing, setProbing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [probeResult, setProbeResult] = useState<K8sOidcProbeResp | null>(null);
  const [kubeconfigResp, setKubeconfigResp] = useState<K8sOidcKubeconfigResp | null>(null);
  const [form] = Form.useForm<K8sOidcConfig>();

  const selectedCluster = clusters.find((c) => c.id === clusterId);

  useEffect(() => {
    if (!clusterId) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setProbeResult(null);
      setKubeconfigResp(null);
    });
    void getK8sOidcConfig(clusterId)
      .then((cfg) => {
        if (!active) return;
        form.setFieldsValue({
          clusterId,
          issuerUrl: cfg.issuerUrl || '',
          clientId: cfg.clientId || '',
          usernameClaim: cfg.usernameClaim || 'email',
          usernamePrefix: cfg.usernamePrefix || 'oidc:',
          groupsClaim: cfg.groupsClaim || 'groups',
          groupsPrefix: cfg.groupsPrefix || 'oidc:',
          enabled: cfg.enabled ?? false,
        });
      })
      .catch(() => {
        if (!active) return;
        form.setFieldsValue({
          clusterId,
          issuerUrl: '',
          clientId: 'pantheon-kubectl',
          usernameClaim: 'email',
          usernamePrefix: 'oidc:',
          groupsClaim: 'groups',
          groupsPrefix: 'oidc:',
          enabled: false,
        });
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
      usernameClaim: values.usernameClaim || 'email',
      usernamePrefix: values.usernamePrefix || 'oidc:',
      groupsClaim: values.groupsClaim || 'groups',
      groupsPrefix: values.groupsPrefix || 'oidc:',
      enabled: Boolean(values.enabled),
    };
  }, [clusterId, form]);

  const handleSave = useCallback(async () => {
    if (!clusterId) return;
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
  }, [clusterId, readConfigValues, t]);

  const handleProbe = useCallback(async () => {
    if (!clusterId) return;
    setProbing(true);
    try {
      const config = await readConfigValues();
      const result = await probeK8sOidc({
        config,
        apiServerUrl: selectedCluster?.apiServer,
      });
      setProbeResult(result);
    } catch {
      Message.error(t('business.k8s.oidc.probeFailed'));
    } finally {
      setProbing(false);
    }
  }, [clusterId, readConfigValues, selectedCluster, t]);

  const handleGenerate = useCallback(async () => {
    if (!clusterId) return;
    setGenerating(true);
    try {
      const result = await generateK8sOidcKubeconfig({
        clusterId,
        clusterName: selectedCluster?.name,
        apiServerUrl: selectedCluster?.apiServer,
        namespace: namespace.trim() || 'default',
      });
      setKubeconfigResp(result);
      Message.success(t('business.k8s.oidc.kubeconfigReady'));
    } catch {
      Message.error(t('business.k8s.oidc.kubeconfigFailed'));
    } finally {
      setGenerating(false);
    }
  }, [clusterId, namespace, selectedCluster, t]);

  if (clusters.length === 0) {
    return <PageEmpty description={t('business.k8s.cluster.empty')} />;
  }

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Space wrap size={12}>
        <Select
          value={clusterId}
          placeholder={t('business.k8s.rbac.field.cluster')}
          onChange={(val) => setSelectedClusterId(val)}
          style={{ width: 220 }}
        >
          {clusters.map((cluster) => (
            <Select.Option key={cluster.id} value={cluster.id}>{cluster.name}</Select.Option>
          ))}
        </Select>
        <Input
          value={namespace}
          onChange={setNamespace}
          placeholder={t('business.k8s.oidc.defaultNamespace')}
          style={{ width: 180 }}
        />
        <Button icon={<IconThunderbolt />} loading={probing} disabled={!clusterId} onClick={() => void handleProbe()}>
          {t('business.k8s.oidc.probe')}
        </Button>
        <Button type="primary" loading={generating} disabled={!clusterId} onClick={() => void handleGenerate()}>
          {t('business.k8s.oidc.generateKubeconfig')}
        </Button>
      </Space>

      <Card size="small" title={t('business.k8s.oidc.configTitle')}>
        <Form form={form} layout="vertical">
          <Form.Item field="issuerUrl" label={t('business.k8s.oidc.issuerUrl')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder="https://idp.example.com/realms/pantheon" />
          </Form.Item>
          <Form.Item field="clientId" label={t('business.k8s.oidc.clientId')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder="pantheon-kubectl" />
          </Form.Item>
          <Space wrap size={12}>
            <Form.Item field="usernameClaim" label={t('business.k8s.oidc.usernameClaim')}>
              <Input style={{ width: 180 }} />
            </Form.Item>
            <Form.Item field="usernamePrefix" label={t('business.k8s.oidc.usernamePrefix')}>
              <Input style={{ width: 140 }} />
            </Form.Item>
            <Form.Item field="groupsClaim" label={t('business.k8s.oidc.groupsClaim')}>
              <Input style={{ width: 180 }} />
            </Form.Item>
            <Form.Item field="groupsPrefix" label={t('business.k8s.oidc.groupsPrefix')}>
              <Input style={{ width: 140 }} />
            </Form.Item>
          </Space>
          <Form.Item field="enabled" label={t('common.enabled')} triggerPropName="checked">
            <Switch />
          </Form.Item>
          {canManage ? (
            <Button type="primary" icon={<IconSave />} loading={saving} onClick={() => void handleSave()}>
              {t('common.save')}
            </Button>
          ) : null}
        </Form>
      </Card>

      {probeResult ? (
        <Card
          size="small"
          title={
            <Space>
              <IconCheckCircle />
              <span>{t('business.k8s.oidc.probeResultTitle')}</span>
              <Tag color={probeResult.compatible ? 'green' : 'red'}>
                {probeResult.compatible ? t('business.k8s.oidc.compatible') : t('business.k8s.oidc.incompatible')}
              </Tag>
            </Space>
          }
        >
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            {probeResult.message ? <Alert type={probeResult.compatible ? 'success' : 'warning'} content={probeResult.message} /> : null}
            <Descriptions
              column={1}
              data={[
                { label: t('business.k8s.oidc.issuerUrl'), value: probeResult.issuerUrl || '-' },
                { label: t('business.k8s.oidc.authorizationEndpoint'), value: probeResult.authorizationEndpoint || '-' },
                { label: t('business.k8s.oidc.tokenEndpoint'), value: probeResult.tokenEndpoint || '-' },
                { label: t('business.k8s.oidc.jwksUri'), value: probeResult.jwksUri || '-' },
              ]}
            />
            {probeResult.recommendedFlags && probeResult.recommendedFlags.length > 0 ? (
              <CodeEditor
                language="text"
                readOnly
                value={probeResult.recommendedFlags.join('\n')}
                height={140}
                showCopy
                ariaLabel={t('business.k8s.oidc.recommendedFlags')}
              />
            ) : null}
          </Space>
        </Card>
      ) : null}

      {kubeconfigResp ? (
        <Card
          size="small"
          title={t('business.k8s.oidc.kubeconfigTitle')}
          extra={
            <Button
              size="small"
              icon={<IconDownload />}
              onClick={() => downloadText(kubeconfigResp.kubeconfig, `${selectedCluster?.code || 'cluster'}-oidc-kubeconfig.yaml`)}
            >
              {t('business.k8s.oidc.downloadKubeconfig')}
            </Button>
          }
        >
          <CodeEditor
            language="yaml"
            readOnly
            value={kubeconfigResp.kubeconfig}
            height={320}
            showCopy
            ariaLabel={t('business.k8s.oidc.kubeconfigTitle')}
          />
        </Card>
      ) : null}
    </Space>
  );
}
