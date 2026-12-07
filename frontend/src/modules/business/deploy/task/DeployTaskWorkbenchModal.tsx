import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { TFunction } from 'i18next';
import {
  Alert,
  Button,
  Checkbox,
  Form,
  Input,
  InputNumber,
  Message,
  Radio,
  Select,
  Space,
  Tag,
  Typography,
} from '@arco-design/web-react';
import type { FormInstance } from '@arco-design/web-react/es/Form';
import { AppModal, PageLoading } from '../../../../components';
import PasswordInput from '../../../../components/patterns/forms/PasswordInput';
import type { BizScopeOptionItem } from '../../bizscope/api';
import type { HostRow } from '../../cmdb/host/api';
import type { ApplicationRow } from '../../service/api';
import type {
  DeployAction,
  DeployCredentialRow,
  DeployPackageRow,
  DeployTaskRow,
  DeployTemplateRow,
  StartDeployTaskPayload,
} from '../api';
import {
  buildDeployTemplateDefaultParameters,
  getDeployFixedTemplateCatalogEntry,
  isDeploySecretSentinel,
} from '../catalog';
import { DeployTaskPreviewPanel } from './DeployTaskPreview';
import {
  buildInitialTaskTemplateParams,
  buildTemplateParamLabel,
  readPendingStartIntent,
  readRememberedHostFingerprint,
  stringifyParamValue,
  writeRememberedHostFingerprint,
  type HostDeployContext,
} from './deployWorkbenchState';

export interface TaskFormValues {
  name: string;
  sourceKind: 'template' | 'package';
  templateId?: number;
  packageId?: number;
  action: DeployAction;
  targetType: 'host' | 'group';
  businessScopeId?: number;
  targetIds: number[];
  executorType: 'manual' | 'simulated' | 'agent' | 'ssh';
  templateParams?: Record<string, string>;
  remark?: string;
}

export interface SaveUnknownState {
  taskName: string;
  checking: boolean;
  ambiguous: boolean;
}

export interface PostDeployLinkageState {
  linkServiceEnabled: boolean;
  serviceMode: 'existing' | 'create';
  existingInstanceId?: number;
  applicationId?: number;
  newServiceName: string;
  enrollMonitoringEnabled: boolean;
  monitoringPort: number;
  monitoringMetricsPath: string;
}

export interface DeployTaskWorkbenchModalProps {
  t: TFunction;
  visible: boolean;
  editingTask: DeployTaskRow | null;
  persistedTask: DeployTaskRow | null;
  form: FormInstance<TaskFormValues>;
  onClose: () => void;
  onSaveDraftOnly: () => Promise<void>;
  onSaveAndConfirm: () => Promise<void>;
  onExecutionStarted: (startedTask: DeployTaskRow) => Promise<void>;
  onBackToConfigure: () => void;
  submitting: boolean;
  canStart: boolean;
  canUpdate: boolean;
  canListCredentials: boolean;
  canViewCredentials: boolean;
  credentials: DeployCredentialRow[];
  sourceKind: 'template' | 'package';
  setSourceKind: (kind: 'template' | 'package') => void;
  setSelectedTemplate: (template: DeployTemplateRow | null) => void;
  setSelectedPackage: (pkg: DeployPackageRow | null) => void;
  setTaskAction: (action: DeployAction) => void;
  templates: DeployTemplateRow[];
  resolveTemplatePackage: (template?: DeployTemplateRow | null) => DeployPackageRow | null;
  packages: DeployPackageRow[];
  selectedRuntimePackage: DeployPackageRow | null;
  selectedTemplate: DeployTemplateRow | null;
  runtimeParameterSchema: Record<string, unknown>;
  runtimeSecretFieldMap: Record<string, string>;
  selectedRuntimeIsNginxTemplate: boolean;
  taskAction: DeployAction;
  step: number;
  targetReady: boolean;
  targetSummary: string;
  serviceLink: { serviceId: number; serviceInstanceId: number } | null;
  hostContext: HostDeployContext;
  selectedEnvironment: string | undefined;
  onSelectEnvironment: (envCode: string | undefined) => void;
  onSwitchToManualTargets: () => void;
  saveUnknownState: SaveUnknownState | null;
  onRecheckUnknownDraft: () => Promise<void>;
  onOpenTaskHistory: () => void;
  targetType: 'host' | 'group';
  setTargetType: (type: 'host' | 'group') => void;
  setSelectedBusinessScopeId: (id: number | undefined) => void;
  setHosts: (hosts: HostRow[]) => void;
  loadScopedHosts: (businessScopeId?: number) => Promise<void>;
  scopeOptions: BizScopeOptionItem[];
  selectedBusinessScopeId: number | undefined;
  targetOptions: Array<{ id: number; label: string }>;
  executorTypeDisabled: boolean;
  targetSelector?: ReactNode;
  canLinkService?: boolean;
  canCreateService?: boolean;
  canCreateMonitoring?: boolean;
  applications?: ApplicationRow[];
  postDeployLinkage?: PostDeployLinkageState;
  onChangePostDeployLinkage?: (next: PostDeployLinkageState) => void;
}

export default function DeployTaskWorkbenchModal(props: Readonly<DeployTaskWorkbenchModalProps>) {
  if (!props.visible) {
    return null;
  }
  return <DeployTaskWorkbenchModalInner {...props} />;
}

function DeployTaskWorkbenchModalInner({
  t,
  visible,
  editingTask,
  persistedTask,
  form,
  onClose,
  onSaveDraftOnly,
  onSaveAndConfirm,
  onExecutionStarted,
  onBackToConfigure,
  submitting,
  canStart,
  canUpdate,
  canListCredentials,
  canViewCredentials,
  credentials,
  sourceKind,
  setSourceKind,
  setSelectedTemplate,
  setSelectedPackage,
  setTaskAction,
  templates,
  resolveTemplatePackage,
  packages,
  selectedRuntimePackage,
  selectedTemplate,
  runtimeParameterSchema,
  runtimeSecretFieldMap,
  selectedRuntimeIsNginxTemplate,
  taskAction,
  step,
  targetReady,
  targetSummary,
  serviceLink,
  hostContext,
  selectedEnvironment,
  onSelectEnvironment,
  onSwitchToManualTargets,
  saveUnknownState,
  onRecheckUnknownDraft,
  onOpenTaskHistory,
  targetType,
  setTargetType,
  setSelectedBusinessScopeId,
  setHosts,
  loadScopedHosts,
  scopeOptions,
  selectedBusinessScopeId,
  targetOptions,
  executorTypeDisabled,
  targetSelector,
  canLinkService = false,
  canCreateService = false,
  canCreateMonitoring = false,
  applications = [],
  postDeployLinkage,
  onChangePostDeployLinkage,
}: Readonly<DeployTaskWorkbenchModalProps>) {
  const [expandTargetEditor, setExpandTargetEditor] = useState(false);
  const [sshCredentialRefId, setSshCredentialRefId] = useState<number | undefined>();
  const [sshHostFingerprint, setSshHostFingerprint] = useState<string | null>(null);
  const [showManualFingerprint, setShowManualFingerprint] = useState(false);
  const [sshInputDirty, setSshInputDirty] = useState(false);
  const [appliedSshPayload, setAppliedSshPayload] = useState<StartDeployTaskPayload | null>(null);

  const primaryHostId =
    hostContext.host?.id ||
    (persistedTask?.targetType === 'host' && persistedTask.targetIds?.length === 1
      ? persistedTask.targetIds[0]
      : undefined);

  const persistedPendingIntent = persistedTask && step === 1
    ? readPendingStartIntent(persistedTask.id)
    : null;
  const matchingPendingIntent = persistedPendingIntent && (
    !persistedPendingIntent.taskStateVersion ||
    !persistedTask?.stateVersion ||
    persistedPendingIntent.taskStateVersion === persistedTask.stateVersion
  )
    ? persistedPendingIntent
    : null;

  const hostDefaultCredentialId =
    hostContext.host?.defaultCredentialRefId &&
    credentials.some((item) => item.id === hostContext.host?.defaultCredentialRefId)
      ? hostContext.host.defaultCredentialRefId
      : undefined;

  const effectiveSshCredentialRefId =
    sshCredentialRefId ??
    matchingPendingIntent?.payload.credentialRefId ??
    hostDefaultCredentialId ??
    (credentials.length === 1 ? credentials[0].id : undefined);
  const pinnedHostFingerprint = (hostContext.host?.sshHostFingerprint || '').trim();
  const effectiveSshHostFingerprint =
    sshHostFingerprint ??
    (matchingPendingIntent
      ? (matchingPendingIntent.payload.hostFingerprint ?? '')
      : (pinnedHostFingerprint || readRememberedHostFingerprint(primaryHostId)));

  const effectiveAppliedSshPayload: StartDeployTaskPayload | null =
    appliedSshPayload ??
    (!sshInputDirty &&
    matchingPendingIntent?.payload.credentialRefId &&
    (matchingPendingIntent.payload.hostFingerprint || matchingPendingIntent.payload.autoPinHostKey)
      ? matchingPendingIntent.payload
      : null);

  const handleBackToConfigure = () => {
    setAppliedSshPayload(null);
    setSshCredentialRefId(undefined);
    setSshHostFingerprint(null);
    setShowManualFingerprint(false);
    setSshInputDirty(false);
    onBackToConfigure();
  };

  // Debounce applying SSH credential/fingerprint changes so typing doesn't spam preview requests,
  // while immediately invalidating prior confirmation whenever inputs change.
  useEffect(() => {
    if (step !== 1 || !persistedTask || persistedTask.executorType !== 'ssh') {
      return;
    }
    if (!sshInputDirty && matchingPendingIntent) {
      return;
    }
    if (!effectiveSshCredentialRefId) {
      return;
    }
    const trimmed = effectiveSshHostFingerprint.trim();
    const timer = globalThis.setTimeout(() => {
      setAppliedSshPayload(
        trimmed
          ? { credentialRefId: effectiveSshCredentialRefId, hostFingerprint: trimmed }
          : { credentialRefId: effectiveSshCredentialRefId, autoPinHostKey: true },
      );
    }, 350);
    return () => globalThis.clearTimeout(timer);
  }, [effectiveSshCredentialRefId, effectiveSshHostFingerprint, matchingPendingIntent, persistedTask, sshInputDirty, step]);

  const stepTitles = [
    t('business.deploy.workbench.stepTargetVersion'),
    t('business.deploy.workbench.stepConfirm'),
    t('business.deploy.workbench.stepResult'),
  ];

  const isHostContextBlocked = ['loading', 'unassigned', 'ineligible', 'out-of-scope', 'forbidden', 'not-found', 'error'].includes(hostContext.status);
  const showVerifiedHostCard = hostContext.status === 'ready' && Boolean(hostContext.host);
  const showManualTargetEditor = !showVerifiedHostCard || expandTargetEditor;
  const contentSelected = Boolean(
    sourceKind === 'template'
      ? selectedTemplate
      : selectedRuntimePackage,
  );
  const parameterEntries = contentSelected ? Object.entries(runtimeParameterSchema) : [];

  const handleLoadSshPreviewNow = () => {
    if (!effectiveSshCredentialRefId) {
      Message.warning(t('business.deploy.task.credentialRefIdRequired'));
      return;
    }
    const trimmed = effectiveSshHostFingerprint.trim();
    setAppliedSshPayload(
      trimmed
        ? { credentialRefId: effectiveSshCredentialRefId, hostFingerprint: trimmed }
        : { credentialRefId: effectiveSshCredentialRefId, autoPinHostKey: true },
    );
  };

  const renderHostContextFeedback = () => {
    if (hostContext.status === 'idle') return null;
    if (hostContext.status === 'loading') {
      return (
        <div className="deploy-workbench__context-loading">
          <PageLoading />
        </div>
      );
    }
    if (hostContext.status === 'unassigned') {
      return (
        <Alert
          type="warning"
          role="alert"
          title={t('business.deploy.workbench.hostUnassignedTitle')}
          content={
            <Space direction="vertical" size={8} className="ops-full-width">
              <Typography.Text>
                {t('business.deploy.workbench.hostUnassignedDesc', {
                  hostname: hostContext.host?.hostname || `#${hostContext.hostId || ''}`,
                })}
              </Typography.Text>
              <Space wrap>
                <Button size="small" type="primary" onClick={onSwitchToManualTargets}>
                  {t('business.deploy.workbench.switchToManualTargets')}
                </Button>
                {hostContext.hostId ? (
                  <Link to={`/business/cmdb/host/${hostContext.hostId}`}>
                    <Button size="small">{t('business.deploy.result.backToHost')}</Button>
                  </Link>
                ) : null}
              </Space>
            </Space>
          }
        />
      );
    }
    if (['ineligible', 'out-of-scope', 'forbidden', 'not-found', 'error'].includes(hostContext.status)) {
      const reasonKeyMap: Record<string, string> = {
        ineligible: 'business.deploy.workbench.hostIneligibleDesc',
        'out-of-scope': 'business.deploy.workbench.hostOutOfScopeDesc',
        forbidden: 'business.deploy.workbench.hostForbiddenDesc',
        'not-found': 'business.deploy.workbench.hostNotFoundDesc',
        error: 'business.deploy.workbench.hostLoadErrorDesc',
      };
      return (
        <Alert
          type="error"
          role="alert"
          title={t('business.deploy.workbench.hostContextBlockedTitle')}
          content={
            <Space direction="vertical" size={8} className="ops-full-width">
              <Typography.Text>
                {t(reasonKeyMap[hostContext.status] || 'business.deploy.workbench.hostLoadErrorDesc', {
                  hostname: hostContext.host?.hostname || `#${hostContext.hostId || ''}`,
                  status: hostContext.host?.status
                    ? t(`business.cmdb.host.status.${hostContext.host.status}`)
                    : '-',
                })}
              </Typography.Text>
              <Space wrap>
                {hostContext.status !== 'forbidden' ? (
                  <Button size="small" onClick={onSwitchToManualTargets}>
                    {t('business.deploy.workbench.switchToManualTargets')}
                  </Button>
                ) : null}
                <Button size="small" onClick={onClose}>
                  {t('common.close')}
                </Button>
              </Space>
            </Space>
          }
        />
      );
    }

    const host = hostContext.host;
    if (!host) return null;

    return (
      <section className="deploy-workbench__context" aria-label={t('business.deploy.workbench.verifiedContext')}>
        <div className="deploy-workbench__context-head">
          <Space size={8} wrap>
            <Typography.Text className="deploy-workbench__context-title">
              {t('business.deploy.workbench.verifiedContext')}
            </Typography.Text>
            <Tag color="green" role="status">
              {t('business.deploy.workbench.verifiedTargetReady', {
                count: hostContext.resolution?.hosts.length || 1,
              })}
            </Tag>
          </Space>
          <Button
            size="mini"
            type="text"
            onClick={() => setExpandTargetEditor((prev) => !prev)}
          >
            {expandTargetEditor
              ? t('business.deploy.workbench.hideTargetEditor')
              : t('business.deploy.workbench.adjustTargets')}
          </Button>
        </div>
        <div className="deploy-workbench__context-grid">
          <div className="deploy-workbench__kv">
            <span className="deploy-workbench__kv-label">{t('business.deploy.task.host')}</span>
            <span className="deploy-workbench__kv-value">{`${host.hostname} (${host.ip})`}</span>
          </div>
          <div className="deploy-workbench__kv">
            <span className="deploy-workbench__kv-label">{t('business.deploy.task.businessScope')}</span>
            <span className="deploy-workbench__kv-value">{hostContext.businessScopeName || host.businessScopeName || '-'}</span>
          </div>
          <div className="deploy-workbench__kv">
            <span className="deploy-workbench__kv-label">{t('business.deploy.workbench.environment')}</span>
            {hostContext.environment.status === 'unique' ? (
              <span className="deploy-workbench__kv-value">
                {hostContext.environment.label || hostContext.environment.value}
              </span>
            ) : hostContext.environment.status === 'ambiguous' ? (
              <Select
                size="small"
                allowClear
                value={selectedEnvironment}
                aria-label={t('business.deploy.workbench.environmentSelect')}
                placeholder={t('business.deploy.workbench.environmentAmbiguousPlaceholder')}
                onChange={(val) => onSelectEnvironment(val || undefined)}
              >
                {hostContext.environment.options.map((opt) => (
                  <Select.Option key={opt.code} value={opt.code}>
                    {opt.name === opt.code ? opt.code : `${opt.name} (${opt.code})`}
                  </Select.Option>
                ))}
              </Select>
            ) : (
              <span className="deploy-workbench__kv-hint">
                {t('business.deploy.workbench.environmentMissingHint')}
              </span>
            )}
          </div>
        </div>
      </section>
    );
  };

  const renderConfirmSummary = () => {
    if (!persistedTask) return null;
    const scopeName =
      persistedTask.businessScopeName ||
      scopeOptions.find((item) => item.id === persistedTask.businessScopeId)?.name ||
      '-';
    const contentLabel = persistedTask.templateName
      ? `${persistedTask.templateName} ${persistedTask.templateVersion}`
      : `${persistedTask.packageName} ${persistedTask.packageVersion}`;
    const envDisplay =
      selectedEnvironment ||
      (hostContext.environment.status === 'unique'
        ? hostContext.environment.label || hostContext.environment.value
        : undefined);
    return (
      <section className="deploy-workbench__context" aria-label={t('business.deploy.workbench.draftSummary')}>
        <div className="deploy-workbench__context-head">
          <Space size={8} wrap>
            <Typography.Text className="deploy-workbench__context-title">
              {`${persistedTask.name} (#${persistedTask.id})`}
            </Typography.Text>
            <Tag color="arcoblue">{t('business.deploy.workbench.draftPersistedTag')}</Tag>
          </Space>
          <Tag>{t(`business.deploy.task.executorType.${persistedTask.executorType}`)}</Tag>
        </div>
        <div className="deploy-workbench__context-grid">
          <div className="deploy-workbench__kv">
            <span className="deploy-workbench__kv-label">{t('business.deploy.task.businessScope')}</span>
            <span className="deploy-workbench__kv-value">{scopeName}</span>
          </div>
          <div className="deploy-workbench__kv">
            <span className="deploy-workbench__kv-label">{t('business.deploy.task.targets')}</span>
            <span className="deploy-workbench__kv-value">
              {targetSummary || t('business.deploy.workbench.targetCountLabel', { count: persistedTask.targetIds?.length || 0 })}
            </span>
          </div>
          <div className="deploy-workbench__kv">
            <span className="deploy-workbench__kv-label">{t('business.deploy.workbench.installContent')}</span>
            <span className="deploy-workbench__kv-value">{contentLabel}</span>
          </div>
          {envDisplay ? (
            <div className="deploy-workbench__kv">
              <span className="deploy-workbench__kv-label">{t('business.deploy.workbench.environment')}</span>
              <span className="deploy-workbench__kv-value">{envDisplay}</span>
            </div>
          ) : null}
        </div>
      </section>
    );
  };

  return (
    <AppModal
      title={
        step === 1
          ? t('business.deploy.workbench.confirmTitle')
          : editingTask || persistedTask
            ? t('business.deploy.task.editTitle')
            : t('business.deploy.task.createTitle')
      }
      visible={visible}
      size="detail"
      footer={null}
      onCancel={submitting ? undefined : onClose}
    >
      <ol className="deploy-wizard-steps" aria-label={t('business.deploy.task.wizard.progress')}>
        {stepTitles.map((title, index) => (
          <li
            key={title}
            className={index === step ? 'is-active' : index < step ? 'is-complete' : undefined}
            aria-current={index === step ? 'step' : undefined}
          >
            <span className="deploy-wizard-steps__index" aria-hidden="true">
              {index + 1}
            </span>
            <span>{title}</span>
          </li>
        ))}
      </ol>

      <div hidden={step !== 0}>
        <Form form={form} layout="vertical">
          <Space direction="vertical" size={12} className="ops-full-width">
            {saveUnknownState ? (
              <Alert
                type="warning"
                role="alert"
                title={t('business.deploy.workbench.saveUnknownTitle')}
                content={
                  <Space direction="vertical" size={8} className="ops-full-width">
                    <Typography.Text>
                      {saveUnknownState.ambiguous
                        ? t('business.deploy.workbench.saveUnknownAmbiguous')
                        : t('business.deploy.workbench.saveUnknownDesc', { name: saveUnknownState.taskName })}
                    </Typography.Text>
                    <Space wrap>
                      <Button size="small" type="primary" loading={saveUnknownState.checking} onClick={() => void onRecheckUnknownDraft()}>
                        {t('business.deploy.workbench.recheckDraft')}
                      </Button>
                      <Button size="small" onClick={onOpenTaskHistory}>
                        {t('business.deploy.workbench.openTaskHistory')}
                      </Button>
                    </Space>
                  </Space>
                }
              />
            ) : null}

            {serviceLink ? (
              <Alert
                type="success"
                content={t('business.deploy.task.wizard.instanceLinked', { id: serviceLink.serviceInstanceId })}
              />
            ) : null}

            {renderHostContextFeedback()}

            {showManualTargetEditor ? (
              <section className="deploy-workbench__section" aria-label={t('business.deploy.workbench.targetSection')}>
                <Typography.Text className="deploy-workbench__section-title">
                  {t('business.deploy.workbench.targetSection')}
                </Typography.Text>
                <Form.Item field="targetType" label={t('business.deploy.task.targetType')} initialValue="host">
                  <Select
                    onChange={(value) => {
                      const nextType = value as 'host' | 'group';
                      setTargetType(nextType);
                      setSelectedBusinessScopeId(undefined);
                      setHosts([]);
                      form.setFieldValue('businessScopeId', undefined);
                      form.setFieldValue('targetIds', []);
                    }}
                  >
                    <Select.Option value="host">{t('business.deploy.task.targetType.host')}</Select.Option>
                    <Select.Option value="group">{t('business.deploy.task.targetType.group')}</Select.Option>
                  </Select>
                </Form.Item>
                {targetType === 'host' ? (
                  <Form.Item
                    field="businessScopeId"
                    label={t('business.deploy.task.businessScope')}
                    rules={[{ required: true }]}
                  >
                    <Select
                      allowClear
                      placeholder={t('business.deploy.task.businessScopePlaceholder')}
                      onChange={(value) => {
                        const nextScopeId = value || undefined;
                        setSelectedBusinessScopeId(nextScopeId);
                        form.setFieldValue('targetIds', []);
                        void loadScopedHosts(nextScopeId);
                      }}
                    >
                      {scopeOptions.map((item) => (
                        <Select.Option key={item.id} value={item.id}>
                          {item.name}
                        </Select.Option>
                      ))}
                    </Select>
                  </Form.Item>
                ) : null}
                {targetSelector || (
                  <Form.Item field="targetIds" label={t('business.deploy.task.targets')} rules={[{ required: true }]}>
                    <Select
                      mode="multiple"
                      disabled={targetType === 'host' && !selectedBusinessScopeId}
                      placeholder={
                        targetType === 'host' && !selectedBusinessScopeId
                          ? t('business.deploy.task.targetsPlaceholder')
                          : undefined
                      }
                    >
                      {targetOptions.map((item) => (
                        <Select.Option key={item.id} value={item.id}>
                          {item.label}
                        </Select.Option>
                      ))}
                    </Select>
                  </Form.Item>
                )}
              </section>
            ) : null}

            <section className="deploy-workbench__section" aria-label={t('business.deploy.workbench.contentSection')}>
              <Typography.Text className="deploy-workbench__section-title">
                {t('business.deploy.workbench.contentSection')}
              </Typography.Text>
              <Form.Item field="name" label={t('business.deploy.task.name')} rules={[{ required: true }]}>
                <Input />
              </Form.Item>
              <div className="deploy-workbench__row-2">
                <Form.Item field="sourceKind" label={t('business.deploy.task.source')} initialValue="template">
                  <Select
                    onChange={(value) => {
                      const nextSource = value as 'template' | 'package';
                      setSourceKind(nextSource);
                      setSelectedTemplate(null);
                      setSelectedPackage(null);
                      form.setFieldValue('templateId', undefined);
                      form.setFieldValue('packageId', undefined);
                      form.setFieldValue('templateParams', {});
                      form.setFieldValue('executorType', 'manual');
                      form.setFieldValue('action', 'install');
                      setTaskAction('install');
                    }}
                  >
                    <Select.Option value="template">{t('business.deploy.task.sourceTemplate')}</Select.Option>
                    <Select.Option value="package">{t('business.deploy.task.sourcePackage')}</Select.Option>
                  </Select>
                </Form.Item>
                {sourceKind === 'template' ? (
                  <Form.Item field="templateId" label={t('operations.deploy.template.menu')} rules={[{ required: true }]}>
                    <Select
                      showSearch
                      allowClear
                      onChange={(value) => {
                        const nextTemplate = templates.find((item) => item.id === value) || null;
                        const nextPackage = resolveTemplatePackage(nextTemplate);
                        setSelectedTemplate(nextTemplate);
                        setSelectedPackage(null);
                        form.setFieldValue('action', nextTemplate?.defaultAction || 'install');
                        form.setFieldValue('executorType', getDeployFixedTemplateCatalogEntry(nextPackage?.templateCode) ? 'ssh' : 'manual');
                        form.setFieldValue('templateParams', buildInitialTaskTemplateParams(nextTemplate?.parameterSchema || {}));
                        setTaskAction((nextTemplate?.defaultAction as DeployAction) || 'install');
                      }}
                    >
                      {templates.map((item) => (
                        <Select.Option key={item.id} value={item.id}>
                          {item.name} {item.version}
                        </Select.Option>
                      ))}
                    </Select>
                  </Form.Item>
                ) : (
                  <Form.Item field="packageId" label={t('business.deploy.task.package')} rules={[{ required: true }]}>
                    <Select
                      showSearch
                      allowClear
                      onChange={(value) => {
                        const nextPackage = packages.find((item) => item.id === value) || null;
                        setSelectedPackage(nextPackage);
                        setSelectedTemplate(null);
                        const nextTemplateEntry = getDeployFixedTemplateCatalogEntry(nextPackage?.templateCode);
                        if (nextTemplateEntry) {
                          form.setFieldValue('executorType', 'ssh');
                          form.setFieldValue('templateParams', buildInitialTaskTemplateParams(buildDeployTemplateDefaultParameters(nextTemplateEntry.code)));
                        } else {
                          form.setFieldValue('executorType', 'manual');
                          form.setFieldValue('templateParams', {});
                        }
                      }}
                    >
                      {packages.map((item) => (
                        <Select.Option key={item.id} value={item.id}>
                          {item.name} {item.version}
                        </Select.Option>
                      ))}
                    </Select>
                  </Form.Item>
                )}
              </div>

              {selectedRuntimePackage ? (
                <div className="deploy-workbench__hint-box">
                  <Space direction="vertical" size={4}>
                    <Typography.Text className="deploy-workbench__hint-title">
                      {`${selectedRuntimePackage.name} ${selectedRuntimePackage.version}`}
                    </Typography.Text>
                    <Typography.Text type="secondary">
                      {sourceKind === 'template'
                        ? t('business.deploy.task.templateSourceHint', { count: selectedTemplate?.stepCount || 0 })
                        : t('business.deploy.task.packageSourceHint')}
                    </Typography.Text>
                  </Space>
                </div>
              ) : null}

              <div className="deploy-workbench__row-2">
                <Form.Item field="action" label={t('business.deploy.task.action')} initialValue="install">
                  <Select onChange={(value) => setTaskAction(value as DeployAction)}>
                    <Select.Option value="install">{t('business.deploy.task.action.install')}</Select.Option>
                    <Select.Option value="uninstall">{t('business.deploy.task.action.uninstall')}</Select.Option>
                    <Select.Option value="upgrade">{t('business.deploy.task.action.upgrade')}</Select.Option>
                    <Select.Option value="reinstall">{t('business.deploy.task.action.reinstall')}</Select.Option>
                  </Select>
                </Form.Item>
                <Form.Item field="executorType" label={t('business.deploy.task.executorType')} initialValue="manual">
                  <Select disabled={executorTypeDisabled}>
                    <Select.Option value="manual">{t('business.deploy.task.executorType.manual')}</Select.Option>
                    <Select.Option value="simulated">{t('business.deploy.task.executorType.simulated')}</Select.Option>
                    <Select.Option value="ssh">{t('business.deploy.task.executorType.ssh')}</Select.Option>
                  </Select>
                </Form.Item>
              </div>

              {parameterEntries.length > 0 ? (
                <div className="deploy-workbench__params-panel">
                  <div className="deploy-workbench__params-hint">
                    {selectedRuntimeIsNginxTemplate
                      ? t('business.deploy.task.templateParams.nginxHint')
                      : t('business.deploy.task.templateParams.dynamicHint')}
                  </div>
                  {parameterEntries.map(([key, value]) => {
                    const secretKey = runtimeSecretFieldMap[key];
                    const activeTask = persistedTask || editingTask;
                    const persisted = activeTask?.templateParams?.[key];
                    const hasExistingSecret = Boolean(
                      secretKey && (
                        activeTask?.secretPresence?.some((item) => item.key === secretKey && item.present) ||
                        isDeploySecretSentinel(persisted) ||
                        (typeof persisted === 'string' && persisted.trim() !== '')
                      ),
                    );
                    return (
                      <Form.Item
                        key={key}
                        field={`templateParams.${key}`}
                        label={buildTemplateParamLabel(t, key)}
                        rules={taskAction === 'uninstall' || hasExistingSecret ? [] : [{ required: true }]}
                        extra={hasExistingSecret ? t('business.deploy.task.templateParams.secretKeepHint') : undefined}
                      >
                        {secretKey ? (
                          <PasswordInput autoComplete="new-password" />
                        ) : (
                          <Input placeholder={stringifyParamValue(value, '')} />
                        )}
                      </Form.Item>
                    );
                  })}
                </div>
              ) : null}

              <Form.Item field="remark" label={t('business.deploy.task.remark')}>
                <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} />
              </Form.Item>
            </section>

            {postDeployLinkage && onChangePostDeployLinkage && showVerifiedHostCard && !editingTask && !persistedTask && (
              (canLinkService && !serviceLink) || canCreateMonitoring
            ) ? (
              <section className="deploy-workbench__section" aria-label={t('business.deploy.workbench.postDeployLinkageTitle')}>
                <Typography.Text className="deploy-workbench__section-title">
                  {t('business.deploy.workbench.postDeployLinkageTitle')}
                </Typography.Text>
                <Space direction="vertical" size={10} className="ops-full-width">
                  {canLinkService && !serviceLink ? (
                    <Space direction="vertical" size={8} className="ops-full-width">
                      <Checkbox
                        checked={postDeployLinkage.linkServiceEnabled}
                        onChange={(checked) => {
                          const defaultName = selectedRuntimePackage?.name || selectedTemplate?.name || '';
                          onChangePostDeployLinkage({
                            ...postDeployLinkage,
                            linkServiceEnabled: Boolean(checked),
                            newServiceName: postDeployLinkage.newServiceName || defaultName,
                            serviceMode:
                              hostContext.linkedInstances.length > 0
                                ? postDeployLinkage.serviceMode
                                : canCreateService
                                  ? 'create'
                                  : 'existing',
                            existingInstanceId:
                              postDeployLinkage.existingInstanceId ?? hostContext.linkedInstances[0]?.id,
                            applicationId: postDeployLinkage.applicationId ?? applications[0]?.id,
                          });
                        }}
                      >
                        {t('business.deploy.workbench.linkServiceCheckbox')}
                      </Checkbox>
                      {postDeployLinkage.linkServiceEnabled ? (
                        <div className="deploy-workbench__hint-box">
                          <Space direction="vertical" size={8} className="ops-full-width">
                            <Radio.Group
                              value={postDeployLinkage.serviceMode}
                              onChange={(value) =>
                                onChangePostDeployLinkage({
                                  ...postDeployLinkage,
                                  serviceMode: value as 'existing' | 'create',
                                })
                              }
                            >
                              <Radio value="existing" disabled={hostContext.linkedInstances.length === 0}>
                                {t('business.deploy.workbench.linkServiceModeExisting')}
                              </Radio>
                              {canCreateService ? (
                                <Radio value="create" disabled={applications.length === 0}>
                                  {t('business.deploy.workbench.linkServiceModeCreate')}
                                </Radio>
                              ) : null}
                            </Radio.Group>
                            {postDeployLinkage.serviceMode === 'existing' ? (
                              <Select
                                allowClear
                                value={postDeployLinkage.existingInstanceId}
                                placeholder={t('business.deploy.workbench.linkServiceSelectInstance')}
                                onChange={(value) =>
                                  onChangePostDeployLinkage({
                                    ...postDeployLinkage,
                                    existingInstanceId: value as number | undefined,
                                  })
                                }
                              >
                                {hostContext.linkedInstances.map((inst) => (
                                  <Select.Option key={inst.id} value={inst.id}>
                                    {`${inst.serviceName || inst.serviceCode} (${inst.environment})`}
                                  </Select.Option>
                                ))}
                              </Select>
                            ) : (
                              <div className="deploy-workbench__row-2">
                                <Select
                                  value={postDeployLinkage.applicationId}
                                  placeholder={t('business.deploy.workbench.linkServiceSelectApp')}
                                  onChange={(value) =>
                                    onChangePostDeployLinkage({
                                      ...postDeployLinkage,
                                      applicationId: value as number | undefined,
                                    })
                                  }
                                >
                                  {applications.map((app) => (
                                    <Select.Option key={app.id} value={app.id}>
                                      {app.name}
                                    </Select.Option>
                                  ))}
                                </Select>
                                <Input
                                  value={postDeployLinkage.newServiceName}
                                  placeholder={t('business.deploy.workbench.linkServiceNamePlaceholder')}
                                  onChange={(value) =>
                                    onChangePostDeployLinkage({
                                      ...postDeployLinkage,
                                      newServiceName: value,
                                    })
                                  }
                                />
                              </div>
                            )}
                          </Space>
                        </div>
                      ) : null}
                    </Space>
                  ) : null}

                  {canCreateMonitoring && hostContext.host?.ip ? (
                    <Space direction="vertical" size={8} className="ops-full-width">
                      <Checkbox
                        checked={postDeployLinkage.enrollMonitoringEnabled}
                        onChange={(checked) =>
                          onChangePostDeployLinkage({
                            ...postDeployLinkage,
                            enrollMonitoringEnabled: Boolean(checked),
                          })
                        }
                      >
                        {t('business.deploy.workbench.enrollMonitoringCheckbox')}
                      </Checkbox>
                      {postDeployLinkage.enrollMonitoringEnabled ? (
                        <div className="deploy-workbench__hint-box">
                          <div className="deploy-workbench__row-2">
                            <InputNumber
                              min={1}
                              max={65535}
                              prefix={t('business.deploy.workbench.monitoringPortPrefix')}
                              value={postDeployLinkage.monitoringPort}
                              onChange={(value) =>
                                onChangePostDeployLinkage({
                                  ...postDeployLinkage,
                                  monitoringPort: Number(value || 9100),
                                })
                              }
                            />
                            <Input
                              value={postDeployLinkage.monitoringMetricsPath}
                              placeholder="/metrics"
                              onChange={(value) =>
                                onChangePostDeployLinkage({
                                  ...postDeployLinkage,
                                  monitoringMetricsPath: value,
                                })
                              }
                            />
                          </div>
                        </div>
                      ) : null}
                    </Space>
                  ) : null}
                </Space>
              </section>
            ) : null}
          </Space>

          {targetType === 'host' && !targetReady && !isHostContextBlocked ? (
            <Alert type="info" content={t('business.deploy.selection.required')} />
          ) : null}

          <div className="deploy-wizard-actions">
            <Button disabled={submitting} onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Space wrap>
              <Button
                type={!canStart ? 'primary' : undefined}
                disabled={submitting || isHostContextBlocked || Boolean(saveUnknownState) || Boolean(persistedTask && !canUpdate)}
                onClick={() => void onSaveDraftOnly()}
              >
                {persistedTask || editingTask
                  ? t('business.deploy.task.wizard.submitUpdate')
                  : t('business.deploy.workbench.saveDraftOnly')}
              </Button>
              {canStart ? (
                <Button
                  type="primary"
                  loading={submitting}
                  disabled={isHostContextBlocked || Boolean(saveUnknownState) || Boolean(persistedTask && !canUpdate)}
                  onClick={() => void onSaveAndConfirm()}
                >
                  {t('business.deploy.workbench.nextConfirm')}
                </Button>
              ) : null}
            </Space>
          </div>
        </Form>
      </div>

      {step === 1 && persistedTask ? (
        <Space direction="vertical" size={16} className="ops-full-width">
          {renderConfirmSummary()}

          {persistedTask.executorType === 'ssh' ? (
            <section className="deploy-workbench__section" aria-label={t('business.deploy.task.startSshTitle')}>
              <Typography.Text className="deploy-workbench__section-title">
                {t('business.deploy.task.startSshTitle')}
              </Typography.Text>
              <Typography.Text type="secondary">
                {t('business.deploy.task.startSshHint')}
              </Typography.Text>
              {!canListCredentials ? (
                <Alert type="warning" content={t('business.deploy.workbench.credentialPermissionMissing')} />
              ) : credentials.length === 0 ? (
                <Alert
                  type="warning"
                  content={t('business.deploy.workbench.noCredentialsInScope')}
                  action={
                    canViewCredentials ? (
                      <Link to="/business/deploy/credential">
                        <Button size="small">{t('operations.deploy.credential.menu')}</Button>
                      </Link>
                    ) : undefined
                  }
                />
              ) : null}
              <div className="deploy-workbench__field">
                <label htmlFor="workbench-ssh-credential" className="deploy-workbench__field-label">
                  {t('business.deploy.task.credentialRefId')}
                </label>
                <Select
                  id="workbench-ssh-credential"
                  value={effectiveSshCredentialRefId}
                  placeholder={t('business.deploy.task.credentialRefIdPlaceholder')}
                  aria-label={t('business.deploy.task.credentialRefId')}
                  onChange={(value) => {
                    setSshCredentialRefId(value as number | undefined);
                    setSshInputDirty(true);
                    setAppliedSshPayload(null);
                  }}
                >
                  {credentials.map((item) => (
                    <Select.Option key={item.id} value={item.id}>
                      {`${item.name}（${item.username} · ${item.authMode === 'private_key' ? t('business.deploy.task.authMode.privateKey') : t('business.deploy.task.authMode.password')}）`}
                    </Select.Option>
                  ))}
                </Select>
              </div>
              <Alert
                type={effectiveSshHostFingerprint.trim() ? 'success' : 'info'}
                content={
                  effectiveSshHostFingerprint.trim()
                    ? t('business.deploy.workbench.hostKeyPinnedNotice', { fingerprint: effectiveSshHostFingerprint.trim() })
                    : t('business.deploy.workbench.hostKeyAutoPinNotice')
                }
                action={
                  <Button size="mini" type="text" onClick={() => setShowManualFingerprint((prev) => !prev)}>
                    {showManualFingerprint
                      ? t('business.deploy.workbench.hideManualFingerprint')
                      : t('business.deploy.workbench.showManualFingerprint')}
                  </Button>
                }
              />
              {showManualFingerprint ? (
                <div className="deploy-workbench__field">
                  <label htmlFor="workbench-ssh-fingerprint" className="deploy-workbench__field-label">
                    {t('business.deploy.task.hostFingerprint')}
                  </label>
                  <Input
                    id="workbench-ssh-fingerprint"
                    value={effectiveSshHostFingerprint}
                    placeholder={t('business.deploy.task.hostFingerprintPlaceholder')}
                    onChange={(value) => {
                      setSshHostFingerprint(value);
                      setSshInputDirty(true);
                      setAppliedSshPayload(null);
                    }}
                  />
                </div>
              ) : null}
              {!effectiveAppliedSshPayload ? (
                <Alert
                  type="info"
                  content={t('business.deploy.workbench.sshPreviewPromptNoFingerprint')}
                  action={
                    <Button
                      size="small"
                      type="primary"
                      disabled={!effectiveSshCredentialRefId}
                      onClick={handleLoadSshPreviewNow}
                    >
                      {t('business.deploy.workbench.loadPreviewNow')}
                    </Button>
                  }
                />
              ) : null}
            </section>
          ) : null}

          {persistedTask.executorType !== 'ssh' || effectiveAppliedSshPayload ? (
            <DeployTaskPreviewPanel
              taskId={persistedTask.id}
              taskStateVersion={persistedTask.stateVersion}
              payload={persistedTask.executorType === 'ssh' ? (effectiveAppliedSshPayload || {}) : {}}
              canStart={canStart}
              onBack={canUpdate ? handleBackToConfigure : undefined}
              backLabel={t('business.deploy.workbench.backToConfigure')}
              confirmLabel={t('business.deploy.workbench.confirmDeploy')}
              onClose={onClose}
              onStarted={async (startedTask) => {
                if (persistedTask.executorType === 'ssh' && primaryHostId && effectiveSshHostFingerprint.trim()) {
                  writeRememberedHostFingerprint(primaryHostId, effectiveSshHostFingerprint);
                }
                await onExecutionStarted(startedTask || persistedTask);
              }}
            />
          ) : (
            <div className="deploy-wizard-actions">
              <Space wrap>
                {canUpdate ? <Button onClick={handleBackToConfigure}>{t('business.deploy.workbench.backToConfigure')}</Button> : null}
                <Button onClick={onClose}>{t('common.cancel')}</Button>
              </Space>
              <Button type="primary" disabled>
                {t('business.deploy.workbench.confirmDeploy')}
              </Button>
            </div>
          )}
        </Space>
      ) : null}
    </AppModal>
  );
}
