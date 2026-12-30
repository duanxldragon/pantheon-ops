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
import type { ApplicationRow } from '../../applications/api';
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
  type PendingStartIntent,
  type VerifiedEnvironmentState,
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

const BLOCKED_HOST_CONTEXT_STATUSES = new Set([
  'loading',
  'unassigned',
  'ineligible',
  'out-of-scope',
  'forbidden',
  'not-found',
  'error',
]);

const ERROR_HOST_CONTEXT_REASON_KEY: Record<string, string> = {
  ineligible: 'business.deploy.workbench.hostIneligibleDesc',
  'out-of-scope': 'business.deploy.workbench.hostOutOfScopeDesc',
  forbidden: 'business.deploy.workbench.hostForbiddenDesc',
  'not-found': 'business.deploy.workbench.hostNotFoundDesc',
  error: 'business.deploy.workbench.hostLoadErrorDesc',
};

function resolveWorkbenchModalTitle(t: TFunction, step: number, hasDraft: boolean): string {
  if (step === 1) {
    return t('business.deploy.workbench.confirmTitle');
  }
  if (hasDraft) {
    return t('business.deploy.task.editTitle');
  }
  return t('business.deploy.task.createTitle');
}

function resolveWizardStepClassName(index: number, currentStep: number): string | undefined {
  if (index === currentStep) return 'is-active';
  if (index < currentStep) return 'is-complete';
  return undefined;
}

function resolveDefaultServiceLinkMode(
  hasLinkedInstances: boolean,
  currentMode: 'existing' | 'create',
  canCreateService: boolean,
): 'existing' | 'create' {
  if (hasLinkedInstances) {
    return currentMode;
  }
  return canCreateService ? 'create' : 'existing';
}

function buildSshStartPayload(
  credentialRefId: number,
  rawFingerprint: string,
): StartDeployTaskPayload {
  const trimmed = rawFingerprint.trim();
  return trimmed ? { credentialRefId, hostFingerprint: trimmed } : { credentialRefId, autoPinHostKey: true };
}

function resolvePrimaryHostId(
  hostContext: HostDeployContext,
  persistedTask: DeployTaskRow | null,
): number | undefined {
  if (hostContext.host?.id) {
    return hostContext.host.id;
  }
  if (persistedTask?.targetType === 'host' && persistedTask.targetIds?.length === 1) {
    return persistedTask.targetIds[0];
  }
  return undefined;
}

function readMatchingPendingStartIntent(
  persistedTask: DeployTaskRow | null,
  step: number,
): PendingStartIntent | null {
  if (!persistedTask || step !== 1) {
    return null;
  }
  const intent = readPendingStartIntent(persistedTask.id);
  if (!intent) {
    return null;
  }
  const matchesVersion =
    !intent.taskStateVersion ||
    !persistedTask.stateVersion ||
    intent.taskStateVersion === persistedTask.stateVersion;
  return matchesVersion ? intent : null;
}

function resolveInitialSshFingerprint(
  sshHostFingerprint: string | null,
  matchingPendingIntent: PendingStartIntent | null,
  hostContext: HostDeployContext,
  primaryHostId: number | undefined,
): string {
  if (sshHostFingerprint !== null) {
    return sshHostFingerprint;
  }
  if (matchingPendingIntent) {
    return matchingPendingIntent.payload.hostFingerprint ?? '';
  }
  const pinned = (hostContext.host?.sshHostFingerprint || '').trim();
  return pinned || readRememberedHostFingerprint(primaryHostId);
}

function resolveEffectiveAppliedSshPayload(
  appliedSshPayload: StartDeployTaskPayload | null,
  sshInputDirty: boolean,
  matchingPendingIntent: PendingStartIntent | null,
): StartDeployTaskPayload | null {
  if (appliedSshPayload) {
    return appliedSshPayload;
  }
  const pendingPayload = matchingPendingIntent?.payload;
  const canReusePending =
    !sshInputDirty &&
    Boolean(pendingPayload?.credentialRefId) &&
    Boolean(pendingPayload?.hostFingerprint || pendingPayload?.autoPinHostKey);
  return canReusePending && pendingPayload ? pendingPayload : null;
}

function hasExistingRuntimeSecret(
  secretKey: string | undefined,
  paramKey: string,
  activeTask: DeployTaskRow | null,
): boolean {
  if (!secretKey || !activeTask) {
    return false;
  }
  const persisted = activeTask.templateParams?.[paramKey];
  const presentInMetadata = activeTask.secretPresence?.some(
    (item) => item.key === secretKey && item.present,
  );
  return Boolean(
    presentInMetadata ||
      isDeploySecretSentinel(persisted) ||
      (typeof persisted === 'string' && persisted.trim() !== ''),
  );
}

function VerifiedEnvironmentField({
  t,
  environment,
  selectedEnvironment,
  onSelectEnvironment,
}: Readonly<{
  t: TFunction;
  environment: VerifiedEnvironmentState;
  selectedEnvironment: string | undefined;
  onSelectEnvironment: (envCode: string | undefined) => void;
}>) {
  if (environment.status === 'unique') {
    return (
      <span className="deploy-workbench__kv-value">{environment.label || environment.value}</span>
    );
  }
  if (environment.status === 'ambiguous') {
    return (
      <Select
        size="small"
        allowClear
        value={selectedEnvironment}
        aria-label={t('business.deploy.workbench.environmentSelect')}
        placeholder={t('business.deploy.workbench.environmentAmbiguousPlaceholder')}
        onChange={(val) => onSelectEnvironment(val || undefined)}
      >
        {environment.options.map((opt) => (
          <Select.Option key={opt.code} value={opt.code}>
            {opt.name === opt.code ? opt.code : `${opt.name} (${opt.code})`}
          </Select.Option>
        ))}
      </Select>
    );
  }
  return (
    <span className="deploy-workbench__kv-hint">
      {t('business.deploy.workbench.environmentMissingHint')}
    </span>
  );
}

function VerifiedHostContextCard({
  t,
  hostContext,
  host,
  selectedEnvironment,
  expandTargetEditor,
  onToggleExpandTargetEditor,
  onSelectEnvironment,
}: Readonly<{
  t: TFunction;
  hostContext: HostDeployContext;
  host: HostRow;
  selectedEnvironment: string | undefined;
  expandTargetEditor: boolean;
  onToggleExpandTargetEditor: () => void;
  onSelectEnvironment: (envCode: string | undefined) => void;
}>) {
  return (
    <section
      className="deploy-workbench__context"
      aria-label={t('business.deploy.workbench.verifiedContext')}
    >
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
        <Button size="mini" type="text" onClick={onToggleExpandTargetEditor}>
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
          <span className="deploy-workbench__kv-label">
            {t('business.deploy.task.businessScope')}
          </span>
          <span className="deploy-workbench__kv-value">
            {hostContext.businessScopeName || host.businessScopeName || '-'}
          </span>
        </div>
        <div className="deploy-workbench__kv">
          <span className="deploy-workbench__kv-label">
            {t('business.deploy.workbench.environment')}
          </span>
          <VerifiedEnvironmentField
            t={t}
            environment={hostContext.environment}
            selectedEnvironment={selectedEnvironment}
            onSelectEnvironment={onSelectEnvironment}
          />
        </div>
      </div>
    </section>
  );
}

function BlockedHostContextAlert({
  t,
  hostContext,
  fallbackHostname,
  onSwitchToManualTargets,
  onClose,
}: Readonly<{
  t: TFunction;
  hostContext: HostDeployContext;
  fallbackHostname: string;
  onSwitchToManualTargets: () => void;
  onClose: () => void;
}>) {
  const reasonKey =
    ERROR_HOST_CONTEXT_REASON_KEY[hostContext.status] ||
    'business.deploy.workbench.hostLoadErrorDesc';
  const hostStatusLabel = hostContext.host?.status
    ? t(`business.cmdb.host.status.${hostContext.host.status}`)
    : '-';
  return (
    <Alert
      type="error"
      role="alert"
      title={t('business.deploy.workbench.hostContextBlockedTitle')}
      content={
        <Space direction="vertical" size={8} className="ops-full-width">
          <Typography.Text>
            {t(reasonKey, { hostname: fallbackHostname, status: hostStatusLabel })}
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

function WorkbenchHostContextBanner({
  t,
  hostContext,
  selectedEnvironment,
  expandTargetEditor,
  onToggleExpandTargetEditor,
  onSelectEnvironment,
  onSwitchToManualTargets,
  onClose,
}: Readonly<{
  t: TFunction;
  hostContext: HostDeployContext;
  selectedEnvironment: string | undefined;
  expandTargetEditor: boolean;
  onToggleExpandTargetEditor: () => void;
  onSelectEnvironment: (envCode: string | undefined) => void;
  onSwitchToManualTargets: () => void;
  onClose: () => void;
}>) {
  if (hostContext.status === 'idle') return null;
  if (hostContext.status === 'loading') {
    return (
      <div className="deploy-workbench__context-loading">
        <PageLoading />
      </div>
    );
  }
  const fallbackHostname = hostContext.host?.hostname || `#${hostContext.hostId || ''}`;
  if (hostContext.status === 'unassigned') {
    return (
      <Alert
        type="warning"
        role="alert"
        title={t('business.deploy.workbench.hostUnassignedTitle')}
        content={
          <Space direction="vertical" size={8} className="ops-full-width">
            <Typography.Text>
              {t('business.deploy.workbench.hostUnassignedDesc', { hostname: fallbackHostname })}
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
  if (hostContext.status in ERROR_HOST_CONTEXT_REASON_KEY) {
    return (
      <BlockedHostContextAlert
        t={t}
        hostContext={hostContext}
        fallbackHostname={fallbackHostname}
        onSwitchToManualTargets={onSwitchToManualTargets}
        onClose={onClose}
      />
    );
  }
  if (!hostContext.host) return null;
  return (
    <VerifiedHostContextCard
      t={t}
      hostContext={hostContext}
      host={hostContext.host}
      selectedEnvironment={selectedEnvironment}
      expandTargetEditor={expandTargetEditor}
      onToggleExpandTargetEditor={onToggleExpandTargetEditor}
      onSelectEnvironment={onSelectEnvironment}
    />
  );
}

function WorkbenchManualTargetSection({
  t,
  form,
  targetType,
  setTargetType,
  setSelectedBusinessScopeId,
  setHosts,
  loadScopedHosts,
  scopeOptions,
  selectedBusinessScopeId,
  targetOptions,
  targetSelector,
}: Readonly<{
  t: TFunction;
  form: FormInstance<TaskFormValues>;
  targetType: 'host' | 'group';
  setTargetType: (type: 'host' | 'group') => void;
  setSelectedBusinessScopeId: (id: number | undefined) => void;
  setHosts: (hosts: HostRow[]) => void;
  loadScopedHosts: (businessScopeId?: number) => Promise<void>;
  scopeOptions: BizScopeOptionItem[];
  selectedBusinessScopeId: number | undefined;
  targetOptions: Array<{ id: number; label: string }>;
  targetSelector?: ReactNode;
}>) {
  const hostScopeMissing = targetType === 'host' && !selectedBusinessScopeId;
  return (
    <section
      className="deploy-workbench__section"
      aria-label={t('business.deploy.workbench.targetSection')}
    >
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
            disabled={hostScopeMissing}
            placeholder={hostScopeMissing ? t('business.deploy.task.targetsPlaceholder') : undefined}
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
  );
}

function WorkbenchRuntimeParamsPanel({
  t,
  parameterEntries,
  runtimeSecretFieldMap,
  selectedRuntimeIsNginxTemplate,
  activeTask,
  taskAction,
}: Readonly<{
  t: TFunction;
  parameterEntries: Array<[string, unknown]>;
  runtimeSecretFieldMap: Record<string, string>;
  selectedRuntimeIsNginxTemplate: boolean;
  activeTask: DeployTaskRow | null;
  taskAction: DeployAction;
}>) {
  if (parameterEntries.length === 0) return null;
  return (
    <div className="deploy-workbench__params-panel">
      <div className="deploy-workbench__params-hint">
        {selectedRuntimeIsNginxTemplate
          ? t('business.deploy.task.templateParams.nginxHint')
          : t('business.deploy.task.templateParams.dynamicHint')}
      </div>
      {parameterEntries.map(([key, value]) => {
        const secretKey = runtimeSecretFieldMap[key];
        const hasExistingSecret = hasExistingRuntimeSecret(secretKey, key, activeTask);
        const isOptional = taskAction === 'uninstall' || hasExistingSecret;
        return (
          <Form.Item
            key={key}
            field={`templateParams.${key}`}
            label={buildTemplateParamLabel(t, key)}
            rules={isOptional ? [] : [{ required: true }]}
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
  );
}

function WorkbenchContentSection({
  t,
  form,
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
  executorTypeDisabled,
  parameterEntries,
  runtimeSecretFieldMap,
  selectedRuntimeIsNginxTemplate,
  activeTask,
  taskAction,
}: Readonly<{
  t: TFunction;
  form: FormInstance<TaskFormValues>;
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
  executorTypeDisabled: boolean;
  parameterEntries: Array<[string, unknown]>;
  runtimeSecretFieldMap: Record<string, string>;
  selectedRuntimeIsNginxTemplate: boolean;
  activeTask: DeployTaskRow | null;
  taskAction: DeployAction;
}>) {
  const handleSourceChange = (value: unknown) => {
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
  };

  const handleTemplateSelect = (value: unknown) => {
    const nextTemplate = templates.find((item) => item.id === value) || null;
    const nextPackage = resolveTemplatePackage(nextTemplate);
    const nextAction = (nextTemplate?.defaultAction as DeployAction) || 'install';
    setSelectedTemplate(nextTemplate);
    setSelectedPackage(null);
    form.setFieldValue('action', nextAction);
    form.setFieldValue(
      'executorType',
      getDeployFixedTemplateCatalogEntry(nextPackage?.templateCode) ? 'ssh' : 'manual',
    );
    form.setFieldValue(
      'templateParams',
      buildInitialTaskTemplateParams(nextTemplate?.parameterSchema || {}),
    );
    setTaskAction(nextAction);
  };

  const handlePackageSelect = (value: unknown) => {
    const nextPackage = packages.find((item) => item.id === value) || null;
    setSelectedPackage(nextPackage);
    setSelectedTemplate(null);
    const nextEntry = getDeployFixedTemplateCatalogEntry(nextPackage?.templateCode);
    form.setFieldValue('executorType', nextEntry ? 'ssh' : 'manual');
    form.setFieldValue(
      'templateParams',
      nextEntry ? buildInitialTaskTemplateParams(buildDeployTemplateDefaultParameters(nextEntry.code)) : {},
    );
  };

  return (
    <section
      className="deploy-workbench__section"
      aria-label={t('business.deploy.workbench.contentSection')}
    >
      <Typography.Text className="deploy-workbench__section-title">
        {t('business.deploy.workbench.contentSection')}
      </Typography.Text>
      <Form.Item field="name" label={t('business.deploy.task.name')} rules={[{ required: true }]}>
        <Input />
      </Form.Item>
      <div className="deploy-workbench__row-2">
        <Form.Item field="sourceKind" label={t('business.deploy.task.source')} initialValue="template">
          <Select onChange={handleSourceChange}>
            <Select.Option value="template">{t('business.deploy.task.sourceTemplate')}</Select.Option>
            <Select.Option value="package">{t('business.deploy.task.sourcePackage')}</Select.Option>
          </Select>
        </Form.Item>
        {sourceKind === 'template' ? (
          <Form.Item field="templateId" label={t('operations.deploy.template.menu')} rules={[{ required: true }]}>
            <Select showSearch allowClear onChange={handleTemplateSelect}>
              {templates.map((item) => (
                <Select.Option key={item.id} value={item.id}>
                  {item.name} {item.version}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
        ) : (
          <Form.Item field="packageId" label={t('business.deploy.task.package')} rules={[{ required: true }]}>
            <Select showSearch allowClear onChange={handlePackageSelect}>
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

      <WorkbenchRuntimeParamsPanel
        t={t}
        parameterEntries={parameterEntries}
        runtimeSecretFieldMap={runtimeSecretFieldMap}
        selectedRuntimeIsNginxTemplate={selectedRuntimeIsNginxTemplate}
        activeTask={activeTask}
        taskAction={taskAction}
      />

      <Form.Item field="remark" label={t('business.deploy.task.remark')}>
        <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} />
      </Form.Item>
    </section>
  );
}

function WorkbenchServiceLinkageFields({
  t,
  postDeployLinkage,
  onChangePostDeployLinkage,
  hostContext,
  applications,
  canCreateService,
  defaultServiceName,
}: Readonly<{
  t: TFunction;
  postDeployLinkage: PostDeployLinkageState;
  onChangePostDeployLinkage: (next: PostDeployLinkageState) => void;
  hostContext: HostDeployContext;
  applications: ApplicationRow[];
  canCreateService: boolean;
  defaultServiceName: string;
}>) {
  const linkedInstances = hostContext.linkedInstances;
  return (
    <Space direction="vertical" size={8} className="ops-full-width">
      <Checkbox
        checked={postDeployLinkage.linkServiceEnabled}
        onChange={(checked) =>
          onChangePostDeployLinkage({
            ...postDeployLinkage,
            linkServiceEnabled: Boolean(checked),
            newServiceName: postDeployLinkage.newServiceName || defaultServiceName,
            serviceMode: resolveDefaultServiceLinkMode(
              linkedInstances.length > 0,
              postDeployLinkage.serviceMode,
              canCreateService,
            ),
            existingInstanceId: postDeployLinkage.existingInstanceId ?? linkedInstances[0]?.id,
            applicationId: postDeployLinkage.applicationId ?? applications[0]?.id,
          })
        }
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
              <Radio value="existing" disabled={linkedInstances.length === 0}>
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
                {linkedInstances.map((inst) => (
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
                    onChangePostDeployLinkage({ ...postDeployLinkage, newServiceName: value })
                  }
                />
              </div>
            )}
          </Space>
        </div>
      ) : null}
    </Space>
  );
}

function WorkbenchPostDeployLinkageSection({
  t,
  postDeployLinkage,
  onChangePostDeployLinkage,
  hostContext,
  applications,
  canLinkService,
  canCreateService,
  canCreateMonitoring,
  hasExistingServiceLink,
  defaultServiceName,
}: Readonly<{
  t: TFunction;
  postDeployLinkage: PostDeployLinkageState;
  onChangePostDeployLinkage: (next: PostDeployLinkageState) => void;
  hostContext: HostDeployContext;
  applications: ApplicationRow[];
  canLinkService: boolean;
  canCreateService: boolean;
  canCreateMonitoring: boolean;
  hasExistingServiceLink: boolean;
  defaultServiceName: string;
}>) {
  const showServiceOption = canLinkService && !hasExistingServiceLink;
  const showMonitoringOption = Boolean(canCreateMonitoring && hostContext.host?.ip);
  if (!showServiceOption && !showMonitoringOption) {
    return null;
  }

  return (
    <section
      className="deploy-workbench__section"
      aria-label={t('business.deploy.workbench.postDeployLinkageTitle')}
    >
      <Typography.Text className="deploy-workbench__section-title">
        {t('business.deploy.workbench.postDeployLinkageTitle')}
      </Typography.Text>
      <Space direction="vertical" size={10} className="ops-full-width">
        {showServiceOption ? (
          <WorkbenchServiceLinkageFields
            t={t}
            postDeployLinkage={postDeployLinkage}
            onChangePostDeployLinkage={onChangePostDeployLinkage}
            hostContext={hostContext}
            applications={applications}
            canCreateService={canCreateService}
            defaultServiceName={defaultServiceName}
          />
        ) : null}

        {showMonitoringOption ? (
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
  );
}

function WorkbenchConfirmSummary({
  t,
  persistedTask,
  scopeOptions,
  targetSummary,
  selectedEnvironment,
  hostContext,
}: Readonly<{
  t: TFunction;
  persistedTask: DeployTaskRow;
  scopeOptions: BizScopeOptionItem[];
  targetSummary: string;
  selectedEnvironment: string | undefined;
  hostContext: HostDeployContext;
}>) {
  const scopeName =
    persistedTask.businessScopeName ||
    scopeOptions.find((item) => item.id === persistedTask.businessScopeId)?.name ||
    '-';
  const contentLabel = persistedTask.templateName
    ? `${persistedTask.templateName} ${persistedTask.templateVersion}`
    : `${persistedTask.packageName} ${persistedTask.packageVersion}`;
  const uniqueEnvDisplay =
    hostContext.environment.status === 'unique'
      ? hostContext.environment.label || hostContext.environment.value
      : undefined;
  const envDisplay = selectedEnvironment || uniqueEnvDisplay;

  return (
    <section
      className="deploy-workbench__context"
      aria-label={t('business.deploy.workbench.draftSummary')}
    >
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
          <span className="deploy-workbench__kv-label">
            {t('business.deploy.task.businessScope')}
          </span>
          <span className="deploy-workbench__kv-value">{scopeName}</span>
        </div>
        <div className="deploy-workbench__kv">
          <span className="deploy-workbench__kv-label">{t('business.deploy.task.targets')}</span>
          <span className="deploy-workbench__kv-value">
            {targetSummary ||
              t('business.deploy.workbench.targetCountLabel', {
                count: persistedTask.targetIds?.length || 0,
              })}
          </span>
        </div>
        <div className="deploy-workbench__kv">
          <span className="deploy-workbench__kv-label">
            {t('business.deploy.workbench.installContent')}
          </span>
          <span className="deploy-workbench__kv-value">{contentLabel}</span>
        </div>
        {envDisplay ? (
          <div className="deploy-workbench__kv">
            <span className="deploy-workbench__kv-label">
              {t('business.deploy.workbench.environment')}
            </span>
            <span className="deploy-workbench__kv-value">{envDisplay}</span>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function SshCredentialAvailabilityAlert({
  t,
  canListCredentials,
  canViewCredentials,
  credentialCount,
}: Readonly<{
  t: TFunction;
  canListCredentials: boolean;
  canViewCredentials: boolean;
  credentialCount: number;
}>) {
  if (!canListCredentials) {
    return (
      <Alert type="warning" content={t('business.deploy.workbench.credentialPermissionMissing')} />
    );
  }
  if (credentialCount === 0) {
    return (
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
    );
  }
  return null;
}

function WorkbenchSshConfirmSection({
  t,
  canListCredentials,
  canViewCredentials,
  credentials,
  effectiveSshCredentialRefId,
  effectiveSshHostFingerprint,
  showManualFingerprint,
  hasAppliedSshPayload,
  onSelectCredential,
  onToggleManualFingerprint,
  onChangeFingerprint,
  onLoadPreviewNow,
}: Readonly<{
  t: TFunction;
  canListCredentials: boolean;
  canViewCredentials: boolean;
  credentials: DeployCredentialRow[];
  effectiveSshCredentialRefId: number | undefined;
  effectiveSshHostFingerprint: string;
  showManualFingerprint: boolean;
  hasAppliedSshPayload: boolean;
  onSelectCredential: (credId: number | undefined) => void;
  onToggleManualFingerprint: () => void;
  onChangeFingerprint: (value: string) => void;
  onLoadPreviewNow: () => void;
}>) {
  const trimmedFp = effectiveSshHostFingerprint.trim();
  return (
    <section
      className="deploy-workbench__section"
      aria-label={t('business.deploy.task.startSshTitle')}
    >
      <Typography.Text className="deploy-workbench__section-title">
        {t('business.deploy.task.startSshTitle')}
      </Typography.Text>
      <Typography.Text type="secondary">{t('business.deploy.task.startSshHint')}</Typography.Text>
      <SshCredentialAvailabilityAlert
        t={t}
        canListCredentials={canListCredentials}
        canViewCredentials={canViewCredentials}
        credentialCount={credentials.length}
      />
      <div className="deploy-workbench__field">
        <label htmlFor="workbench-ssh-credential" className="deploy-workbench__field-label">
          {t('business.deploy.task.credentialRefId')}
        </label>
        <Select
          id="workbench-ssh-credential"
          value={effectiveSshCredentialRefId}
          placeholder={t('business.deploy.task.credentialRefIdPlaceholder')}
          aria-label={t('business.deploy.task.credentialRefId')}
          onChange={(value) => onSelectCredential(value as number | undefined)}
        >
          {credentials.map((item) => {
            const authLabel =
              item.authMode === 'private_key'
                ? t('business.deploy.task.authMode.privateKey')
                : t('business.deploy.task.authMode.password');
            return (
              <Select.Option key={item.id} value={item.id}>
                {`${item.name}（${item.username} · ${authLabel}）`}
              </Select.Option>
            );
          })}
        </Select>
      </div>
      <Alert
        type={trimmedFp ? 'success' : 'info'}
        content={
          trimmedFp
            ? t('business.deploy.workbench.hostKeyPinnedNotice', { fingerprint: trimmedFp })
            : t('business.deploy.workbench.hostKeyAutoPinNotice')
        }
        action={
          <Button size="mini" type="text" onClick={onToggleManualFingerprint}>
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
            onChange={onChangeFingerprint}
          />
        </div>
      ) : null}
      {!hasAppliedSshPayload ? (
        <Alert
          type="info"
          content={t('business.deploy.workbench.sshPreviewPromptNoFingerprint')}
          action={
            <Button
              size="small"
              type="primary"
              disabled={!effectiveSshCredentialRefId}
              onClick={onLoadPreviewNow}
            >
              {t('business.deploy.workbench.loadPreviewNow')}
            </Button>
          }
        />
      ) : null}
    </section>
  );
}

function WorkbenchConfirmStepPanel({
  t,
  persistedTask,
  scopeOptions,
  targetSummary,
  selectedEnvironment,
  hostContext,
  canStart,
  canUpdate,
  canListCredentials,
  canViewCredentials,
  credentials,
  primaryHostId,
  effectiveSshCredentialRefId,
  effectiveSshHostFingerprint,
  showManualFingerprint,
  effectiveAppliedSshPayload,
  onSelectCredential,
  onToggleManualFingerprint,
  onChangeFingerprint,
  onLoadPreviewNow,
  onBackToConfigure,
  onClose,
  onExecutionStarted,
}: Readonly<{
  t: TFunction;
  persistedTask: DeployTaskRow;
  scopeOptions: BizScopeOptionItem[];
  targetSummary: string;
  selectedEnvironment: string | undefined;
  hostContext: HostDeployContext;
  canStart: boolean;
  canUpdate: boolean;
  canListCredentials: boolean;
  canViewCredentials: boolean;
  credentials: DeployCredentialRow[];
  primaryHostId: number | undefined;
  effectiveSshCredentialRefId: number | undefined;
  effectiveSshHostFingerprint: string;
  showManualFingerprint: boolean;
  effectiveAppliedSshPayload: StartDeployTaskPayload | null;
  onSelectCredential: (credId: number | undefined) => void;
  onToggleManualFingerprint: () => void;
  onChangeFingerprint: (value: string) => void;
  onLoadPreviewNow: () => void;
  onBackToConfigure: () => void;
  onClose: () => void;
  onExecutionStarted: (startedTask: DeployTaskRow) => Promise<void>;
}>) {
  const isSshExecutor = persistedTask.executorType === 'ssh';
  const showPreviewPanel = !isSshExecutor || Boolean(effectiveAppliedSshPayload);
  const previewPayload = isSshExecutor ? (effectiveAppliedSshPayload || {}) : {};
  const backHandler = canUpdate ? onBackToConfigure : undefined;

  const handlePreviewStarted = async (startedTask?: DeployTaskRow) => {
    if (isSshExecutor && primaryHostId && effectiveSshHostFingerprint.trim()) {
      writeRememberedHostFingerprint(primaryHostId, effectiveSshHostFingerprint);
    }
    await onExecutionStarted(startedTask || persistedTask);
  };

  return (
    <Space direction="vertical" size={16} className="ops-full-width">
      <WorkbenchConfirmSummary
        t={t}
        persistedTask={persistedTask}
        scopeOptions={scopeOptions}
        targetSummary={targetSummary}
        selectedEnvironment={selectedEnvironment}
        hostContext={hostContext}
      />

      {isSshExecutor ? (
        <WorkbenchSshConfirmSection
          t={t}
          canListCredentials={canListCredentials}
          canViewCredentials={canViewCredentials}
          credentials={credentials}
          effectiveSshCredentialRefId={effectiveSshCredentialRefId}
          effectiveSshHostFingerprint={effectiveSshHostFingerprint}
          showManualFingerprint={showManualFingerprint}
          hasAppliedSshPayload={Boolean(effectiveAppliedSshPayload)}
          onSelectCredential={onSelectCredential}
          onToggleManualFingerprint={onToggleManualFingerprint}
          onChangeFingerprint={onChangeFingerprint}
          onLoadPreviewNow={onLoadPreviewNow}
        />
      ) : null}

      {showPreviewPanel ? (
        <DeployTaskPreviewPanel
          taskId={persistedTask.id}
          taskStateVersion={persistedTask.stateVersion}
          payload={previewPayload}
          canStart={canStart}
          onBack={backHandler}
          backLabel={t('business.deploy.workbench.backToConfigure')}
          confirmLabel={t('business.deploy.workbench.confirmDeploy')}
          onClose={onClose}
          onStarted={handlePreviewStarted}
        />
      ) : (
        <div className="deploy-wizard-actions">
          <Space wrap>
            {canUpdate ? (
              <Button onClick={onBackToConfigure}>
                {t('business.deploy.workbench.backToConfigure')}
              </Button>
            ) : null}
            <Button onClick={onClose}>{t('common.cancel')}</Button>
          </Space>
          <Button type="primary" disabled>
            {t('business.deploy.workbench.confirmDeploy')}
          </Button>
        </div>
      )}
    </Space>
  );
}

function WorkbenchSaveUnknownAlert({
  t,
  saveUnknownState,
  onRecheckUnknownDraft,
  onOpenTaskHistory,
}: Readonly<{
  t: TFunction;
  saveUnknownState: SaveUnknownState;
  onRecheckUnknownDraft: () => Promise<void>;
  onOpenTaskHistory: () => void;
}>) {
  return (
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
            <Button
              size="small"
              type="primary"
              loading={saveUnknownState.checking}
              onClick={() => void onRecheckUnknownDraft()}
            >
              {t('business.deploy.workbench.recheckDraft')}
            </Button>
            <Button size="small" onClick={onOpenTaskHistory}>
              {t('business.deploy.workbench.openTaskHistory')}
            </Button>
          </Space>
        </Space>
      }
    />
  );
}

export default function DeployTaskWorkbenchModal(props: Readonly<DeployTaskWorkbenchModalProps>) {
  if (!props.visible) {
    return null;
  }
  return <DeployTaskWorkbenchModalInner {...props} />;
}

function useWorkbenchSshPreviewState(
  options: Pick<
    DeployTaskWorkbenchModalProps,
    't' | 'step' | 'persistedTask' | 'hostContext' | 'credentials' | 'onBackToConfigure'
  >,
) {
  const { t, step, persistedTask, hostContext, credentials, onBackToConfigure } = options;
  const [sshCredentialRefId, setSshCredentialRefId] = useState<number | undefined>();
  const [sshHostFingerprint, setSshHostFingerprint] = useState<string | null>(null);
  const [showManualFingerprint, setShowManualFingerprint] = useState(false);
  const [sshInputDirty, setSshInputDirty] = useState(false);
  const [appliedSshPayload, setAppliedSshPayload] = useState<StartDeployTaskPayload | null>(null);

  const primaryHostId = resolvePrimaryHostId(hostContext, persistedTask);
  const matchingPendingIntent = readMatchingPendingStartIntent(persistedTask, step);
  const defaultCredId = hostContext.host?.defaultCredentialRefId;
  const hostDefaultCredentialId =
    defaultCredId && credentials.some((item) => item.id === defaultCredId)
      ? defaultCredId
      : undefined;
  const singleScopedCredentialId = credentials.length === 1 ? credentials[0].id : undefined;
  const effectiveSshCredentialRefId =
    sshCredentialRefId ??
    matchingPendingIntent?.payload.credentialRefId ??
    hostDefaultCredentialId ??
    singleScopedCredentialId;
  const effectiveSshHostFingerprint = resolveInitialSshFingerprint(
    sshHostFingerprint,
    matchingPendingIntent,
    hostContext,
    primaryHostId,
  );
  const effectiveAppliedSshPayload = resolveEffectiveAppliedSshPayload(
    appliedSshPayload,
    sshInputDirty,
    matchingPendingIntent,
  );

  const handleBackToConfigure = () => {
    setAppliedSshPayload(null);
    setSshCredentialRefId(undefined);
    setSshHostFingerprint(null);
    setShowManualFingerprint(false);
    setSshInputDirty(false);
    onBackToConfigure();
  };

  useEffect(() => {
    const isSshConfirmStep = step === 1 && persistedTask?.executorType === 'ssh';
    const needsApply = sshInputDirty || !matchingPendingIntent;
    if (!isSshConfirmStep || !needsApply || !effectiveSshCredentialRefId) {
      return;
    }
    const timer = globalThis.setTimeout(() => {
      setAppliedSshPayload(
        buildSshStartPayload(effectiveSshCredentialRefId, effectiveSshHostFingerprint),
      );
    }, 350);
    return () => globalThis.clearTimeout(timer);
  }, [
    effectiveSshCredentialRefId,
    effectiveSshHostFingerprint,
    matchingPendingIntent,
    persistedTask,
    sshInputDirty,
    step,
  ]);

  const handleLoadSshPreviewNow = () => {
    if (!effectiveSshCredentialRefId) {
      Message.warning(t('business.deploy.task.credentialRefIdRequired'));
      return;
    }
    setAppliedSshPayload(
      buildSshStartPayload(effectiveSshCredentialRefId, effectiveSshHostFingerprint),
    );
  };

  const handleSelectCredential = (credId: number | undefined) => {
    setSshCredentialRefId(credId);
    setSshInputDirty(true);
    setAppliedSshPayload(null);
  };

  const handleChangeFingerprint = (value: string) => {
    setSshHostFingerprint(value);
    setSshInputDirty(true);
    setAppliedSshPayload(null);
  };

  const handleToggleManualFingerprint = () => {
    setShowManualFingerprint((prev) => !prev);
  };

  return {
    primaryHostId,
    effectiveSshCredentialRefId,
    effectiveSshHostFingerprint,
    showManualFingerprint,
    effectiveAppliedSshPayload,
    handleBackToConfigure,
    handleLoadSshPreviewNow,
    handleSelectCredential,
    handleChangeFingerprint,
    handleToggleManualFingerprint,
  };
}

function resolveConfigureViewState(
  props: Readonly<DeployTaskWorkbenchModalProps>,
  activeTask: DeployTaskRow | null,
  expandTargetEditor: boolean,
) {
  const isHostContextBlocked = BLOCKED_HOST_CONTEXT_STATUSES.has(props.hostContext.status);
  const showVerifiedHostCard =
    props.hostContext.status === 'ready' && Boolean(props.hostContext.host);
  const showManualTargetEditor = !showVerifiedHostCard || expandTargetEditor;
  const activeRuntimeArtifact =
    props.sourceKind === 'template' ? props.selectedTemplate : props.selectedRuntimePackage;
  const parameterEntries = activeRuntimeArtifact
    ? Object.entries(props.runtimeParameterSchema)
    : [];
  const isPersistedReadOnly = Boolean(props.persistedTask) && !props.canUpdate;
  const saveBlocked =
    isHostContextBlocked || Boolean(props.saveUnknownState) || isPersistedReadOnly;
  const defaultServiceName =
    props.selectedRuntimePackage?.name ?? props.selectedTemplate?.name ?? '';
  const showTargetRequiredHint =
    props.targetType === 'host' && !props.targetReady && !isHostContextBlocked;
  const showPostDeployLinkage = Boolean(
    showVerifiedHostCard && !activeTask && props.postDeployLinkage && props.onChangePostDeployLinkage,
  );

  return {
    showManualTargetEditor,
    parameterEntries,
    saveBlocked,
    defaultServiceName,
    showTargetRequiredHint,
    showPostDeployLinkage,
  };
}

function WorkbenchStepsHeader({ t, step }: Readonly<{ t: TFunction; step: number }>) {
  const stepTitles = [
    t('business.deploy.workbench.stepTargetVersion'),
    t('business.deploy.workbench.stepConfirm'),
    t('business.deploy.workbench.stepResult'),
  ];
  return (
    <ol className="deploy-wizard-steps" aria-label={t('business.deploy.task.wizard.progress')}>
      {stepTitles.map((title, index) => (
        <li
          key={title}
          className={resolveWizardStepClassName(index, step)}
          aria-current={index === step ? 'step' : undefined}
        >
          <span className="deploy-wizard-steps__index" aria-hidden="true">
            {index + 1}
          </span>
          <span>{title}</span>
        </li>
      ))}
    </ol>
  );
}

interface WorkbenchConfigureActionsProps {
  t: TFunction;
  submitting: boolean;
  canStart: boolean;
  saveBlocked: boolean;
  hasActiveTask: boolean;
  onClose: () => void;
  onSaveDraftOnly: () => Promise<void>;
  onSaveAndConfirm: () => Promise<void>;
}

function WorkbenchConfigureActions({
  t,
  submitting,
  canStart,
  saveBlocked,
  hasActiveTask,
  onClose,
  onSaveDraftOnly,
  onSaveAndConfirm,
}: Readonly<WorkbenchConfigureActionsProps>) {
  const saveDraftLabelKey = hasActiveTask
    ? 'business.deploy.task.wizard.submitUpdate'
    : 'business.deploy.workbench.saveDraftOnly';
  return (
    <div className="deploy-wizard-actions">
      <Button disabled={submitting} onClick={onClose}>
        {t('common.cancel')}
      </Button>
      <Space wrap>
        <Button
          type={canStart ? undefined : 'primary'}
          disabled={submitting || saveBlocked}
          onClick={() => void onSaveDraftOnly()}
        >
          {t(saveDraftLabelKey)}
        </Button>
        {canStart ? (
          <Button
            type="primary"
            loading={submitting}
            disabled={saveBlocked}
            onClick={() => void onSaveAndConfirm()}
          >
            {t('business.deploy.workbench.nextConfirm')}
          </Button>
        ) : null}
      </Space>
    </div>
  );
}

function WorkbenchConfigureStepPanel(
  props: Readonly<DeployTaskWorkbenchModalProps & { activeTask: DeployTaskRow | null }>,
) {
  const {
    t,
    form,
    onClose,
    onSaveDraftOnly,
    onSaveAndConfirm,
    submitting,
    canStart,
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
    runtimeSecretFieldMap,
    selectedRuntimeIsNginxTemplate,
    taskAction,
    step,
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
    activeTask,
  } = props;

  const [expandTargetEditor, setExpandTargetEditor] = useState(false);
  const view = resolveConfigureViewState(props, activeTask, expandTargetEditor);

  return (
    <div hidden={step !== 0}>
      <Form form={form} layout="vertical">
        <Space direction="vertical" size={12} className="ops-full-width">
          {saveUnknownState ? (
            <WorkbenchSaveUnknownAlert
              t={t}
              saveUnknownState={saveUnknownState}
              onRecheckUnknownDraft={onRecheckUnknownDraft}
              onOpenTaskHistory={onOpenTaskHistory}
            />
          ) : null}

          {serviceLink ? (
            <Alert
              type="success"
              content={t('business.deploy.task.wizard.instanceLinked', {
                id: serviceLink.serviceInstanceId,
              })}
            />
          ) : null}

          <WorkbenchHostContextBanner
            t={t}
            hostContext={hostContext}
            selectedEnvironment={selectedEnvironment}
            expandTargetEditor={expandTargetEditor}
            onToggleExpandTargetEditor={() => setExpandTargetEditor((prev) => !prev)}
            onSelectEnvironment={onSelectEnvironment}
            onSwitchToManualTargets={onSwitchToManualTargets}
            onClose={onClose}
          />

          {view.showManualTargetEditor ? (
            <WorkbenchManualTargetSection
              t={t}
              form={form}
              targetType={targetType}
              setTargetType={setTargetType}
              setSelectedBusinessScopeId={setSelectedBusinessScopeId}
              setHosts={setHosts}
              loadScopedHosts={loadScopedHosts}
              scopeOptions={scopeOptions}
              selectedBusinessScopeId={selectedBusinessScopeId}
              targetOptions={targetOptions}
              targetSelector={targetSelector}
            />
          ) : null}

          <WorkbenchContentSection
            t={t}
            form={form}
            sourceKind={sourceKind}
            setSourceKind={setSourceKind}
            setSelectedTemplate={setSelectedTemplate}
            setSelectedPackage={setSelectedPackage}
            setTaskAction={setTaskAction}
            templates={templates}
            resolveTemplatePackage={resolveTemplatePackage}
            packages={packages}
            selectedRuntimePackage={selectedRuntimePackage}
            selectedTemplate={selectedTemplate}
            executorTypeDisabled={executorTypeDisabled}
            parameterEntries={view.parameterEntries}
            runtimeSecretFieldMap={runtimeSecretFieldMap}
            selectedRuntimeIsNginxTemplate={selectedRuntimeIsNginxTemplate}
            activeTask={activeTask}
            taskAction={taskAction}
          />

          {view.showPostDeployLinkage && postDeployLinkage && onChangePostDeployLinkage ? (
            <WorkbenchPostDeployLinkageSection
              t={t}
              postDeployLinkage={postDeployLinkage}
              onChangePostDeployLinkage={onChangePostDeployLinkage}
              hostContext={hostContext}
              applications={applications}
              canLinkService={canLinkService}
              canCreateService={canCreateService}
              canCreateMonitoring={canCreateMonitoring}
              hasExistingServiceLink={Boolean(serviceLink)}
              defaultServiceName={view.defaultServiceName}
            />
          ) : null}
        </Space>

        {view.showTargetRequiredHint ? (
          <Alert type="info" content={t('business.deploy.selection.required')} />
        ) : null}

        <WorkbenchConfigureActions
          t={t}
          submitting={submitting}
          canStart={canStart}
          saveBlocked={view.saveBlocked}
          hasActiveTask={Boolean(activeTask)}
          onClose={onClose}
          onSaveDraftOnly={onSaveDraftOnly}
          onSaveAndConfirm={onSaveAndConfirm}
        />
      </Form>
    </div>
  );
}

function DeployTaskWorkbenchModalInner(props: Readonly<DeployTaskWorkbenchModalProps>) {
  const {
    t,
    visible,
    editingTask,
    persistedTask,
    onClose,
    onExecutionStarted,
    onBackToConfigure,
    submitting,
    canStart,
    canUpdate,
    canListCredentials,
    canViewCredentials,
    credentials,
    step,
    targetSummary,
    hostContext,
    selectedEnvironment,
    scopeOptions,
  } = props;

  const sshPreview = useWorkbenchSshPreviewState({
    t,
    step,
    persistedTask,
    hostContext,
    credentials,
    onBackToConfigure,
  });
  const activeTask = persistedTask ?? editingTask;

  return (
    <AppModal
      title={resolveWorkbenchModalTitle(t, step, Boolean(activeTask))}
      visible={visible}
      size="detail"
      footer={null}
      onCancel={submitting ? undefined : onClose}
    >
      <WorkbenchStepsHeader t={t} step={step} />

      <WorkbenchConfigureStepPanel {...props} activeTask={activeTask} />

      {step === 1 && persistedTask ? (
        <WorkbenchConfirmStepPanel
          t={t}
          persistedTask={persistedTask}
          scopeOptions={scopeOptions}
          targetSummary={targetSummary}
          selectedEnvironment={selectedEnvironment}
          hostContext={hostContext}
          canStart={canStart}
          canUpdate={canUpdate}
          canListCredentials={canListCredentials}
          canViewCredentials={canViewCredentials}
          credentials={credentials}
          primaryHostId={sshPreview.primaryHostId}
          effectiveSshCredentialRefId={sshPreview.effectiveSshCredentialRefId}
          effectiveSshHostFingerprint={sshPreview.effectiveSshHostFingerprint}
          showManualFingerprint={sshPreview.showManualFingerprint}
          effectiveAppliedSshPayload={sshPreview.effectiveAppliedSshPayload}
          onSelectCredential={sshPreview.handleSelectCredential}
          onToggleManualFingerprint={sshPreview.handleToggleManualFingerprint}
          onChangeFingerprint={sshPreview.handleChangeFingerprint}
          onLoadPreviewNow={sshPreview.handleLoadSshPreviewNow}
          onBackToConfigure={sshPreview.handleBackToConfigure}
          onClose={onClose}
          onExecutionStarted={onExecutionStarted}
        />
      ) : null}
    </AppModal>
  );
}
