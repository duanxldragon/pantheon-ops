import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Divider,
  Form,
  Input,
  InputNumber,
  Message,
  Pagination,
  Popconfirm,
  Progress,
  Select,
  Space,
  Steps,
  Tag,
  Typography,
} from '@arco-design/web-react';
import type { FormInstance } from '@arco-design/web-react/es/Form';
import { IconDelete, IconFile, IconPlus } from '@arco-design/web-react/icon';
import '@arco-design/web-react/es/Steps/style/index.css';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import {
  AppModal,
  AppTable,
  GovernanceSummaryBar,
  ListHeaderActions,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  SearchToolbar,
  buildStandardPagination,
} from '../../../components';
import { usePermission } from '../../../hooks/usePermission';
import { isForbiddenRequestError, isRequestError } from '../../../api/request';
import { formatDateTime } from '../../../core/format/dateTime';
import { getBizScopeOptions, type BizScopeOptionItem } from '../bizscope/api';
import { getGroupList, type GroupRow } from '../cmdb/group/api';
import DeployTargetSelector from '../deploy/task/DeployTargetSelector';
import { useVisibilityPolling } from '../shared/useVisibilityPolling';
import {
  getDeployCredentialList,
  type DeployCredentialRow,
  type DeployTargetResolution,
} from '../deploy/api';
import PasswordInput from '../../../components/patterns/forms/PasswordInput';
import SecretTextArea from '../shared/SecretTextArea';
import StatusBadge from '../shared/StatusBadge';
import { isTaskActive, TASK_STATUSES } from './taskState';
import { buildCreateTaskPayload, type CreateTaskFormValues } from './createTaskPayload';
import {
  FINGERPRINT_PAGE_SIZE,
  parseKnownHostsFingerprints,
  reviewHostFingerprints,
  type FingerprintEntry,
  type FingerprintReview,
  type FingerprintStatus,
} from './fingerprintReview';
import { FILE_CHOICE_PAGE_SIZE, useFileChoices } from './useFileChoices';
import { useFiledistListQuery } from './useFiledistListQuery';
import {
  createTask,
  deleteTask,
  getTaskList,
  type CreateTaskPayload,
  type DistributionTaskRow,
  type FileRecordRow,
} from './api';
import '../../../assets/list-page.css';
import './filedist.css';

const formatSize = (size: number) => {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
};

const FINGERPRINT_STATUS_COLOR: Record<FingerprintStatus, string> = {
  ok: 'green',
  stale: 'orange',
  invalid: 'red',
  missing: 'gray',
};

function flattenGroups(groups: GroupRow[]): GroupRow[] {
  return groups.flatMap((group) => [group, ...flattenGroups(group.children || [])]);
}

function resolveTaskProgressStatus(status: string): 'error' | 'success' | 'normal' {
  if (status === 'failed') return 'error';
  if (status === 'completed') return 'success';
  return 'normal';
}

function isDistributionTargetResolutionValid(
  targetResolution: DeployTargetResolution | null,
  businessScopeId: number | undefined,
): targetResolution is DeployTargetResolution {
  if (!businessScopeId || targetResolution?.selection.businessScopeId !== businessScopeId) {
    return false;
  }
  return (
    targetResolution.hosts.length > 0 &&
    targetResolution.unavailableCount === 0 &&
    targetResolution.ineligibleCount === 0
  );
}

function computePreflightBlockers(
  formVals: Partial<CreateTaskFormValues>,
  targetResolution: DeployTargetResolution | null,
  fingerprintProblemCount: number,
  t: TFunction,
): string[] {
  const blockers: string[] = [];
  if (!formVals.name) blockers.push(t('business.filedist.taskName'));
  if (!formVals.fileId) blockers.push(t('business.filedist.create.selectFile'));
  if (
    !targetResolution ||
    targetResolution.hosts.length === 0 ||
    targetResolution.unavailableCount > 0 ||
    targetResolution.ineligibleCount > 0
  ) {
    blockers.push(t('business.filedist.create.selectionRequired'));
  }
  if (fingerprintProblemCount > 0) {
    blockers.push(t('business.filedist.create.fingerprintIncomplete'));
  }
  return blockers;
}

function resolveCreateTaskErrorMessage(createException: unknown, t: TFunction): string {
  if (isForbiddenRequestError(createException)) {
    return t('business.filedist.createForbidden');
  }
  if (
    isRequestError(createException) &&
    createException.messageKey &&
    createException.messageKey !== 'create_failed'
  ) {
    return t(createException.messageKey, {
      defaultValue: t('business.filedist.createFailed'),
    });
  }
  return t('business.filedist.createFailed');
}

function tryBuildCreateTaskPayload(
  values: CreateTaskFormValues,
  targetResolution: DeployTargetResolution,
  authMode: 'password' | 'privateKey',
  scheduledAtRaw: unknown,
  t: TFunction,
): { ok: true; payload: CreateTaskPayload } | { ok: false; message: string } {
  try {
    return {
      ok: true,
      payload: buildCreateTaskPayload(values, targetResolution, authMode, scheduledAtRaw),
    };
  } catch (validationError) {
    const key =
      validationError instanceof Error
        ? validationError.message
        : 'business.filedist.createFailed';
    return {
      ok: false,
      message: t(key, { defaultValue: t('business.filedist.createFailed') }),
    };
  }
}

function buildDistributionTaskColumns({
  t,
  canDelete,
  onOpenDetail,
  onDeleteTask,
}: {
  t: TFunction;
  canDelete: boolean;
  onOpenDetail: (id: number) => void;
  onDeleteTask: (row: DistributionTaskRow) => Promise<void>;
}): ColumnProps<DistributionTaskRow>[] {
  return [
    {
      title: t('business.filedist.taskName'),
      dataIndex: 'name',
      width: 220,
      render: (_: unknown, row) => (
        <Link to={`/business/filedist/tasks/${row.id}`}>{row.name}</Link>
      ),
    },
    {
      title: t('business.filedist.fileName'),
      dataIndex: 'fileName',
      width: 180,
      render: (_: unknown, row) => row.fileName || '-',
    },
    {
      title: t('business.filedist.status'),
      dataIndex: 'status',
      width: 120,
      render: (_: unknown, row) => (
        <StatusBadge
          status={row.status}
          label={t(`business.filedist.status.${row.status}`, {
            defaultValue: t('business.filedist.status.unknown'),
          })}
        />
      ),
    },
    {
      title: t('business.filedist.targetSummary'),
      width: 200,
      render: (_: unknown, row) => (
        <Space size={6} wrap>
          <Tag color="green">
            {t('business.filedist.targetSuccessRatio', {
              success: row.successCount ?? 0,
              total: row.totalTargets ?? 0,
            })}
          </Tag>
          {(row.failedCount ?? 0) > 0 ? (
            <Tag color="red">
              {t('business.filedist.targetFailedBadge', { count: row.failedCount })}
            </Tag>
          ) : null}
        </Space>
      ),
    },
    {
      title: t('business.filedist.progress'),
      dataIndex: 'progress',
      width: 150,
      render: (_: unknown, row) => (
        <Progress
          percent={row.progress ?? 0}
          size="small"
          status={resolveTaskProgressStatus(row.status)}
        />
      ),
    },
    {
      title: t('business.filedist.createdAt'),
      dataIndex: 'createdAt',
      width: 180,
      render: (_: unknown, row) => (row.createdAt ? formatDateTime(row.createdAt) : '-'),
    },
    {
      title: t('common.action'),
      width: 150,
      fixed: 'right',
      render: (_: unknown, row) => (
        <Space className="system-list__actions">
          <Button type="text" size="small" onClick={() => onOpenDetail(row.id)}>
            {t('common.detail')}
          </Button>
          {canDelete && !isTaskActive(row.status) ? (
            <Popconfirm title={t('common.deleteConfirm')} onOk={() => void onDeleteTask(row)}>
              <Button type="text" status="danger" size="small" icon={<IconDelete />}>
                {t('common.delete')}
              </Button>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];
}

function DistributionTasksTableBody({
  tasks,
  tasksTotal,
  tasksLoading,
  tasksError,
  tasksPage,
  tasksPageSize,
  taskColumns,
  onRetry,
  onPageChange,
}: Readonly<{
  tasks: DistributionTaskRow[];
  tasksTotal: number;
  tasksLoading: boolean;
  tasksError: unknown;
  tasksPage: number;
  tasksPageSize: number;
  taskColumns: ColumnProps<DistributionTaskRow>[];
  onRetry: () => void;
  onPageChange: (nextPage: number, nextPageSize?: number) => void;
}>) {
  const { t } = useTranslation();
  if (tasksLoading && tasks.length === 0) {
    return <PageLoading />;
  }
  if (tasksError && tasks.length === 0) {
    const desc = isForbiddenRequestError(tasksError)
      ? t('business.filedist.createForbidden')
      : undefined;
    return <PageError description={desc} onRetry={onRetry} />;
  }
  if (!tasksError && tasks.length === 0) {
    return <PageEmpty description={t('business.filedist.noTasks')} />;
  }
  return (
    <>
      {tasksError ? (
        <Alert
          type="warning"
          content={
            isForbiddenRequestError(tasksError)
              ? t('business.filedist.createForbidden')
              : t('business.filedist.refreshFailed')
          }
        />
      ) : null}
      <AppTable
        className="system-list__table"
        rowKey="id"
        data={tasks}
        columns={taskColumns}
        loading={tasksLoading}
        scroll={{ x: 'max-content' }}
        pagination={buildStandardPagination(t, {
          current: tasksPage,
          pageSize: tasksPageSize,
          total: tasksTotal,
          onChange: onPageChange,
          pageSizeChangeResetCurrent: true,
        })}
      />
    </>
  );
}

function WizardStep1FileSelect({
  hidden,
  selectableFiles,
  createFilesCount,
  fileChoicesTotal,
  fileChoicesPage,
  fileChoicesLoading,
  fileChoicesError,
  fileChoicesKeyword,
  onSearchInput,
  onPageChange,
  onReloadChoices,
  onNavigateToFiles,
}: Readonly<{
  hidden: boolean;
  selectableFiles: FileRecordRow[];
  createFilesCount: number;
  fileChoicesTotal: number;
  fileChoicesPage: number;
  fileChoicesLoading: boolean;
  fileChoicesError: unknown;
  fileChoicesKeyword: string;
  onSearchInput: (value: string) => void;
  onPageChange: (page: number) => void;
  onReloadChoices: () => void;
  onNavigateToFiles: () => void;
}>) {
  const { t } = useTranslation();
  const showNoFilesAlert =
    !fileChoicesLoading &&
    !fileChoicesError &&
    !fileChoicesKeyword &&
    fileChoicesPage === 1 &&
    createFilesCount === 0;

  return (
    <div hidden={hidden}>
      <Form.Item
        field="name"
        label={t('business.filedist.taskName')}
        rules={[{ required: true }]}
      >
        <Input maxLength={128} />
      </Form.Item>
      <Form.Item
        field="fileId"
        label={t('business.filedist.create.selectFile')}
        rules={[{ required: true }]}
      >
        <Select
          showSearch
          filterOption={false}
          loading={fileChoicesLoading}
          placeholder={t('business.filedist.create.selectFilePlaceholder')}
          onInputValueChange={(value, reason) => {
            if (reason === 'manual') onSearchInput(value);
          }}
        >
          {selectableFiles.map((file) => (
            <Select.Option key={file.id} value={file.id}>
              {file.fileName || file.name} · {formatSize(file.fileSize || file.size || 0)}
            </Select.Option>
          ))}
        </Select>
      </Form.Item>
      {fileChoicesTotal > 0 ? (
        <Pagination
          simple
          current={fileChoicesPage}
          total={fileChoicesTotal}
          pageSize={FILE_CHOICE_PAGE_SIZE}
          onChange={onPageChange}
        />
      ) : null}
      {fileChoicesError ? (
        <PageError
          description={
            isForbiddenRequestError(fileChoicesError)
              ? t('business.filedist.createForbidden')
              : t('business.filedist.create.optionsFailed')
          }
          onRetry={onReloadChoices}
        />
      ) : null}
      {showNoFilesAlert ? (
        <Alert
          type="warning"
          content={t('business.filedist.create.noFileFirst')}
          action={
            <Button size="mini" onClick={onNavigateToFiles}>
              {t('operations.filedist.files.menu')}
            </Button>
          }
        />
      ) : null}
    </div>
  );
}

function WizardFingerprintReviewSection({
  hostCount,
  fingerprintReview,
  fingerprints,
  fingerprintPage,
  knownHostsPaste,
  parsingKnownHosts,
  onKnownHostsChange,
  onParseKnownHosts,
  onFingerprintValueChange,
  onFingerprintPageChange,
}: Readonly<{
  hostCount: number;
  fingerprintReview: FingerprintReview;
  fingerprints: Record<string, FingerprintEntry>;
  fingerprintPage: number;
  knownHostsPaste: string;
  parsingKnownHosts: boolean;
  onKnownHostsChange: (value: string) => void;
  onParseKnownHosts: () => void;
  onFingerprintValueChange: (hostId: number, value: string, stateVersion: number) => void;
  onFingerprintPageChange: (page: number) => void;
}>) {
  const { t } = useTranslation();
  const visibleItems = fingerprintReview.items.slice(
    (fingerprintPage - 1) * FINGERPRINT_PAGE_SIZE,
    fingerprintPage * FINGERPRINT_PAGE_SIZE,
  );

  return (
    <>
      <Divider orientation="left">
        {t('business.filedist.create.fingerprintReview', { count: hostCount })}
      </Divider>
      <Space direction="vertical" size={8} className="ops-full-width">
        <Typography.Text type="secondary">
          {t('business.filedist.create.fingerprintSummary', {
            total: hostCount,
            ok: fingerprintReview.okCount,
            missing: fingerprintReview.missingCount,
            invalid: fingerprintReview.invalidCount,
            stale: fingerprintReview.staleCount,
          })}
        </Typography.Text>
        <Input.TextArea
          autoSize={{ minRows: 2, maxRows: 4 }}
          value={knownHostsPaste}
          onChange={onKnownHostsChange}
          placeholder={t('business.filedist.create.knownHostsPlaceholder')}
        />
        <Space>
          <Button
            size="small"
            loading={parsingKnownHosts}
            disabled={!knownHostsPaste.trim()}
            onClick={onParseKnownHosts}
          >
            {t('business.filedist.create.knownHostsParse')}
          </Button>
          {knownHostsPaste ? (
            <Button size="small" type="text" onClick={() => onKnownHostsChange('')}>
              {t('common.clear')}
            </Button>
          ) : null}
        </Space>
        {fingerprintReview.staleCount > 0 ? (
          <Alert type="warning" content={t('business.filedist.create.fingerprintRefresh')} />
        ) : null}
        <div className="filedist-fingerprint-review">
          {visibleItems.map(({ host, status }) => (
            <div className="filedist-fingerprint-row" key={host.id}>
              <span className="filedist-fingerprint-row__host">
                {host.hostname} · {host.ip}
              </span>
              <Input
                id={`filedist-fingerprint-${host.id}`}
                className="filedist-fingerprint-row__input"
                autoComplete="off"
                value={fingerprints[String(host.id)]?.value ?? ''}
                aria-invalid={status !== 'ok'}
                aria-label={t('business.filedist.create.hostFingerprintFor', {
                  host: `${host.hostname} · ${host.ip}`,
                })}
                placeholder={t('business.filedist.create.fingerprintPlaceholder')}
                onChange={(value) => onFingerprintValueChange(host.id, value, host.stateVersion)}
              />
              <Tag color={FINGERPRINT_STATUS_COLOR[status] || 'gray'}>
                {t(`business.filedist.create.fingerprintStatus.${status}`)}
              </Tag>
            </div>
          ))}
        </div>
        {hostCount > FINGERPRINT_PAGE_SIZE ? (
          <Pagination
            simple
            current={fingerprintPage}
            pageSize={FINGERPRINT_PAGE_SIZE}
            total={hostCount}
            onChange={onFingerprintPageChange}
          />
        ) : null}
      </Space>
    </>
  );
}

function WizardStep3AuthSection({
  hidden,
  credentials,
  selectedScopeId,
  authMode,
  createForm,
  targetResolution,
  fingerprintReview,
  fingerprints,
  fingerprintPage,
  knownHostsPaste,
  parsingKnownHosts,
  onAuthModeChange,
  onScheduledAtChange,
  onKnownHostsChange,
  onParseKnownHosts,
  onFingerprintValueChange,
  onFingerprintPageChange,
}: Readonly<{
  hidden: boolean;
  credentials: DeployCredentialRow[];
  selectedScopeId: number | undefined;
  authMode: 'password' | 'privateKey';
  createForm: FormInstance<CreateTaskFormValues>;
  targetResolution: DeployTargetResolution | null;
  fingerprintReview: FingerprintReview;
  fingerprints: Record<string, FingerprintEntry>;
  fingerprintPage: number;
  knownHostsPaste: string;
  parsingKnownHosts: boolean;
  onAuthModeChange: (mode: 'password' | 'privateKey') => void;
  onScheduledAtChange: (value: unknown) => void;
  onKnownHostsChange: (value: string) => void;
  onParseKnownHosts: () => void;
  onFingerprintValueChange: (hostId: number, value: string, stateVersion: number) => void;
  onFingerprintPageChange: (page: number) => void;
}>) {
  const { t } = useTranslation();
  const scopedCredentials = credentials.filter(
    (item) =>
      item.status === 'active' &&
      (item.businessScopeId === 0 || item.businessScopeId === selectedScopeId),
  );
  const hostCount = targetResolution?.hosts.length ?? 0;

  return (
    <div hidden={hidden}>
      {credentials.length > 0 ? (
        <Form.Item
          label={t('business.filedist.create.credentialPreset')}
          extra={t('business.filedist.create.credentialPresetHint')}
        >
          <Select
            allowClear
            placeholder={t('business.filedist.create.credentialPresetPlaceholder')}
            onChange={(credId) => {
              const chosen = credentials.find((item) => item.id === credId);
              if (!chosen) return;
              const nextMode = chosen.authMode === 'private_key' ? 'privateKey' : 'password';
              onAuthModeChange(nextMode);
              createForm.setFieldsValue({
                username: chosen.username,
                password: undefined,
                privateKey: undefined,
              });
            }}
          >
            {scopedCredentials.map((item) => (
              <Select.Option key={item.id} value={item.id}>
                {`${item.name} (${item.username})`}
              </Select.Option>
            ))}
          </Select>
        </Form.Item>
      ) : null}
      <div className="filedist-target-config">
        <Form.Item
          field="username"
          label={t('business.filedist.create.sshUsername')}
          rules={[{ required: true }]}
        >
          <Input
            autoComplete="off"
            placeholder={t('business.filedist.create.usernamePlaceholder')}
          />
        </Form.Item>
        <Form.Item
          field="targetPath"
          label={t('business.filedist.targetPath')}
          rules={[{ required: true }]}
        >
          <Input placeholder={t('business.filedist.create.pathPlaceholder')} />
        </Form.Item>
        <Form.Item label={t('business.filedist.create.authMode')}>
          <Select
            value={authMode}
            onChange={(mode: 'password' | 'privateKey') => {
              createForm.setFieldsValue({ password: undefined, privateKey: undefined });
              onAuthModeChange(mode);
            }}
          >
            <Select.Option value="password">{t('business.filedist.create.password')}</Select.Option>
            <Select.Option value="privateKey">
              {t('business.filedist.create.privateKey')}
            </Select.Option>
          </Select>
        </Form.Item>
        {authMode === 'password' ? (
          <Form.Item
            field="password"
            label={t('business.filedist.create.password')}
            rules={[{ required: true }]}
          >
            <PasswordInput autoComplete="new-password" />
          </Form.Item>
        ) : (
          <Form.Item
            field="privateKey"
            label={t('business.filedist.create.privateKey')}
            rules={[{ required: true }]}
          >
            <SecretTextArea autoComplete="off" autoSize={{ minRows: 3, maxRows: 6 }} />
          </Form.Item>
        )}
        <Form.Item
          field="maxRetries"
          label={t('business.filedist.create.maxRetries')}
          initialValue={3}
        >
          <InputNumber min={0} max={20} className="ops-full-width" />
        </Form.Item>
        <Form.Item field="scheduledAt" label={t('business.filedist.create.scheduledAt')}>
          <DatePicker
            className="ops-full-width"
            showTime
            format="YYYY-MM-DD HH:mm:ss"
            onChange={onScheduledAtChange}
          />
        </Form.Item>
      </div>
      {hostCount > 0 ? (
        <WizardFingerprintReviewSection
          hostCount={hostCount}
          fingerprintReview={fingerprintReview}
          fingerprints={fingerprints}
          fingerprintPage={fingerprintPage}
          knownHostsPaste={knownHostsPaste}
          parsingKnownHosts={parsingKnownHosts}
          onKnownHostsChange={onKnownHostsChange}
          onParseKnownHosts={onParseKnownHosts}
          onFingerprintValueChange={onFingerprintValueChange}
          onFingerprintPageChange={onFingerprintPageChange}
        />
      ) : null}
    </div>
  );
}

function WizardStep4PreflightSection({
  hidden,
  preflightBlockers,
  summaryValues,
  chosenFile,
  targetHostCount,
  authMode,
  okFingerprintCount,
}: Readonly<{
  hidden: boolean;
  preflightBlockers: string[];
  summaryValues: Partial<CreateTaskFormValues>;
  chosenFile: FileRecordRow | undefined;
  targetHostCount: number;
  authMode: 'password' | 'privateKey';
  okFingerprintCount: number;
}>) {
  const { t } = useTranslation();
  return (
    <div hidden={hidden}>
      <Space direction="vertical" size={12} className="ops-full-width">
        {preflightBlockers.length > 0 ? (
          <Alert
            type="error"
            title={t('business.filedist.wizard.preflightBlocked')}
            content={preflightBlockers.join(' · ')}
          />
        ) : (
          <Alert type="success" content={t('business.filedist.wizard.preflightReady')} />
        )}
        <Descriptions
          border
          column={2}
          size="small"
          data={[
            { label: t('business.filedist.taskName'), value: summaryValues.name || '-' },
            {
              label: t('business.filedist.fileName'),
              value: chosenFile ? chosenFile.fileName || chosenFile.name : '-',
            },
            {
              label: t('business.filedist.create.targets'),
              value: String(targetHostCount),
            },
            {
              label: t('business.filedist.targetPath'),
              value: summaryValues.targetPath || '-',
            },
            {
              label: t('business.filedist.create.sshUsername'),
              value: summaryValues.username || '-',
            },
            {
              label: t('business.filedist.create.authMode'),
              value: t(
                authMode === 'password'
                  ? 'business.filedist.create.password'
                  : 'business.filedist.create.privateKey',
              ),
            },
            {
              label: t('business.filedist.create.maxRetries'),
              value: String(summaryValues.maxRetries ?? 3),
            },
            {
              label: t('business.filedist.create.fingerprintReview', {
                count: targetHostCount,
              }),
              value: `${okFingerprintCount}/${targetHostCount}`,
            },
          ]}
        />
        <Alert type="warning" content={t('business.filedist.create.endpointHint')} />
      </Space>
    </div>
  );
}

async function tryValidateWizardFields(
  createForm: FormInstance<CreateTaskFormValues>,
  fields: Array<keyof CreateTaskFormValues>,
): Promise<Partial<CreateTaskFormValues> | null> {
  try {
    return await createForm.validate(fields);
  } catch {
    return null;
  }
}

async function resolveNextWizardStep({
  wizardStep,
  createForm,
  targetResolution,
  authMode,
  fingerprintReview,
  t,
  setCreateError,
  locateFingerprint,
}: {
  wizardStep: number;
  createForm: FormInstance<CreateTaskFormValues>;
  targetResolution: DeployTargetResolution | null;
  authMode: 'password' | 'privateKey';
  fingerprintReview: FingerprintReview;
  t: TFunction;
  setCreateError: (error: string | null) => void;
  locateFingerprint: (index: number) => void;
}): Promise<number | null> {
  if (wizardStep === 1) {
    const vals = await tryValidateWizardFields(createForm, ['name', 'fileId']);
    return vals ? 2 : null;
  }
  if (wizardStep === 2) {
    const vals = await tryValidateWizardFields(createForm, ['businessScopeId']);
    if (!vals) return null;
    if (!isDistributionTargetResolutionValid(targetResolution, vals.businessScopeId)) {
      setCreateError(t('business.filedist.create.selectionRequired'));
      return null;
    }
    return 3;
  }
  if (wizardStep !== 3) return null;
  const authField = authMode === 'password' ? 'password' : 'privateKey';
  const vals = await tryValidateWizardFields(createForm, ['username', 'targetPath', authField]);
  if (!vals) return null;
  if (fingerprintReview.problemCount > 0) {
    setCreateError(t('business.filedist.create.fingerprintIncomplete'));
    locateFingerprint(fingerprintReview.firstProblemIndex);
    return null;
  }
  return 4;
}

async function advanceWizardStep(args: {
  wizardStep: number;
  createForm: FormInstance<CreateTaskFormValues>;
  targetResolution: DeployTargetResolution | null;
  authMode: 'password' | 'privateKey';
  fingerprintReview: FingerprintReview;
  t: TFunction;
  setWizardStep: (step: number) => void;
  setCreateError: (error: string | null) => void;
  locateFingerprint: (index: number) => void;
}): Promise<void> {
  args.setCreateError(null);
  const nextStep = await resolveNextWizardStep(args);
  if (nextStep !== null) {
    args.setWizardStep(nextStep);
  }
}

export default function DistributionTaskList() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [createForm] = Form.useForm<CreateTaskFormValues>();

  const [tasksPage, setTasksPage] = useState(1);
  const [tasksPageSize, setTasksPageSize] = useState(20);
  const [keyword, setKeyword] = useState('');
  const [taskStatus, setTaskStatus] = useState('');

  const [createVisible, setCreateVisible] = useState(false);
  const [wizardStep, setWizardStep] = useState<number>(1);
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const {
    items: createFiles,
    total: fileChoicesTotal,
    page: fileChoicesPage,
    loading: fileChoicesLoading,
    error: fileChoicesError,
    keyword: fileChoicesKeyword,
    search: searchFileChoices,
    setPage: setFileChoicesPage,
    reload: reloadFileChoices,
  } = useFileChoices(createVisible);

  const [scopeOptions, setScopeOptions] = useState<BizScopeOptionItem[]>([]);
  const [groups, setGroups] = useState<Array<{ id: number; label: string }>>([]);
  const [credentials, setCredentials] = useState<DeployCredentialRow[]>([]);
  const [prefilledFile, setPrefilledFile] = useState<FileRecordRow | null>(null);
  const [knownHostsPaste, setKnownHostsPaste] = useState('');
  const [parsingKnownHosts, setParsingKnownHosts] = useState(false);
  const [selectedScopeId, setSelectedScopeId] = useState<number>();
  const [targetResolution, setTargetResolution] = useState<DeployTargetResolution | null>(null);
  const [fingerprints, setFingerprints] = useState<Record<string, FingerprintEntry>>({});
  const [fingerprintPage, setFingerprintPage] = useState(1);
  const [scheduledAtRaw, setScheduledAtRaw] = useState<unknown>(undefined);
  const [authMode, setAuthMode] = useState<'password' | 'privateKey'>('password');
  const [createOptionsLoading, setCreateOptionsLoading] = useState(false);
  const [createOptionsError, setCreateOptionsError] = useState<unknown>(null);

  const createGeneration = useRef(0);
  const createOptionsGeneration = useRef(0);
  const createController = useRef<AbortController | null>(null);
  const createInFlight = useRef(false);

  const canCreate = hasPerm('business:filedist:create');
  const canDelete = hasPerm('business:filedist:delete');
  const canListCredentials = hasPerm('business:deploy:credential:list');

  useEffect(
    () => () => {
      createGeneration.current += 1;
      createOptionsGeneration.current += 1;
      createController.current?.abort();
    },
    [],
  );

  const lookupTasks = useCallback(
    (signal: AbortSignal) =>
      getTaskList(
        { keyword, status: taskStatus, page: tasksPage, pageSize: tasksPageSize },
        signal,
      ),
    [keyword, taskStatus, tasksPage, tasksPageSize],
  );

  const {
    items: tasks,
    total: tasksTotal,
    loading: tasksLoading,
    error: tasksError,
    refresh: loadTasks,
    refreshSilently: refreshTasksSilently,
  } = useFiledistListQuery(lookupTasks);

  const hasActiveTasks = useMemo(() => tasks.some((task) => isTaskActive(task.status)), [tasks]);
  useVisibilityPolling(refreshTasksSilently, {
    enabled: hasActiveTasks,
    intervalMs: 5000,
  });

  const loadOptionalCredentials = useCallback(
    (isCurrent: () => boolean) => {
      if (!canListCredentials) return;
      void getDeployCredentialList()
        .then((items) => {
          if (isCurrent()) setCredentials(items || []);
        })
        .catch(() => {
          // Credential lookup is optional; manual entry remains usable.
        });
    },
    [canListCredentials],
  );

  const openCreate = useCallback(
    async (initialFile?: FileRecordRow) => {
      createGeneration.current += 1;
      const activation = ++createOptionsGeneration.current;
      createController.current?.abort();
      const controller = new AbortController();
      createController.current = controller;
      const isCurrent = () =>
        !controller.signal.aborted && activation === createOptionsGeneration.current;

      createForm.resetFields();
      setWizardStep(1);
      setPrefilledFile(initialFile ?? null);
      setKnownHostsPaste('');
      setTargetResolution(null);
      setFingerprints({});
      setFingerprintPage(1);
      setSelectedScopeId(undefined);
      setCreateError(null);
      setScheduledAtRaw(undefined);
      setAuthMode('password');
      searchFileChoices('');
      setFileChoicesPage(1);
      setScopeOptions([]);
      setGroups([]);
      setCredentials([]);
      setCreateOptionsError(null);
      setCreateOptionsLoading(true);
      setCreateVisible(true);
      if (initialFile) {
        const displayName =
          initialFile.fileName || initialFile.name || initialFile.displayName || `#${initialFile.id}`;
        createForm.setFieldsValue({
          fileId: initialFile.id,
          name: t('business.filedist.quickDistributeTaskName', { name: displayName }).slice(0, 128),
        });
      }
      try {
        const [scopeResponse, groupResponse] = await Promise.all([
          getBizScopeOptions(controller.signal),
          getGroupList(),
        ]);
        if (!isCurrent()) return;
        setScopeOptions(scopeResponse || []);
        setGroups(
          flattenGroups(groupResponse || []).map((group) => ({ id: group.id, label: group.name })),
        );
        loadOptionalCredentials(isCurrent);
      } catch (requestError) {
        if (isCurrent()) setCreateOptionsError(requestError);
      } finally {
        if (isCurrent()) setCreateOptionsLoading(false);
      }
    },
    [createForm, loadOptionalCredentials, searchFileChoices, setFileChoicesPage, t],
  );

  // Support deep link from FileLibraryPage: /business/filedist/tasks?createForFileId=123&fileName=app.tar.gz
  useEffect(() => {
    const rawFileId = Number(searchParams.get('createForFileId') || 0);
    if (!canCreate || !Number.isSafeInteger(rawFileId) || rawFileId <= 0) return;
    const rawName = searchParams.get('fileName') || `#${rawFileId}`;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('createForFileId');
    nextParams.delete('fileName');
    setSearchParams(nextParams, { replace: true });
    const timer = globalThis.setTimeout(() => {
      void openCreate({
        id: rawFileId,
        storageId: 0,
        name: rawName,
        fileName: rawName,
        size: 0,
      });
    }, 0);
    return () => globalThis.clearTimeout(timer);
  }, [canCreate, openCreate, searchParams, setSearchParams]);

  const closeCreate = useCallback(() => {
    if (createInFlight.current) return;
    createGeneration.current += 1;
    createOptionsGeneration.current += 1;
    createController.current?.abort();
    setCreateVisible(false);
    setWizardStep(1);
    setCreateSubmitting(false);
    setCreateError(null);
    setPrefilledFile(null);
    setKnownHostsPaste('');
    setTargetResolution(null);
    setFingerprints({});
    setFingerprintPage(1);
    setSelectedScopeId(undefined);
    setScheduledAtRaw(undefined);
    createForm.resetFields();
  }, [createForm]);

  const handleParseKnownHosts = useCallback(async () => {
    if (!targetResolution || !knownHostsPaste.trim()) return;
    setParsingKnownHosts(true);
    try {
      const result = await parseKnownHostsFingerprints(knownHostsPaste, targetResolution.hosts);
      if (result.matchedCount === 0) {
        Message.warning(t('business.filedist.create.knownHostsNoMatch'));
        return;
      }
      setFingerprints((previous) => ({ ...previous, ...result.matched }));
      Message.success(t('business.filedist.create.knownHostsMatched', { count: result.matchedCount }));
    } finally {
      setParsingKnownHosts(false);
    }
  }, [knownHostsPaste, t, targetResolution]);

  const selectableFiles = useMemo(() => {
    if (!prefilledFile || createFiles.some((item) => item.id === prefilledFile.id)) {
      return createFiles;
    }
    return [prefilledFile, ...createFiles];
  }, [createFiles, prefilledFile]);

  const fingerprintReview = useMemo(
    () => reviewHostFingerprints(targetResolution?.hosts ?? [], fingerprints),
    [targetResolution, fingerprints],
  );

  const locateFingerprint = useCallback(
    (index: number) => {
      const host = targetResolution?.hosts[index];
      if (!host) return;
      setWizardStep(3);
      setFingerprintPage(Math.floor(index / FINGERPRINT_PAGE_SIZE) + 1);
      setTimeout(() => document.getElementById(`filedist-fingerprint-${host.id}`)?.focus());
    },
    [targetResolution],
  );

  const handleDeleteTask = useCallback(
    async (row: DistributionTaskRow) => {
      try {
        await deleteTask(row.id);
        Message.success(t('common.deleteSuccess'));
        await loadTasks();
      } catch {
        Message.error(t('common.failed'));
      }
    },
    [loadTasks, t],
  );

  const submitCreate = async () => {
    if (createInFlight.current) return;
    const generation = createGeneration.current;
    let values: CreateTaskFormValues;
    try {
      values = await createForm.validate();
    } catch {
      return;
    }
    if (createInFlight.current || generation !== createGeneration.current) return;
    if (!isDistributionTargetResolutionValid(targetResolution, values.businessScopeId)) {
      Message.warning(t('business.filedist.create.selectionRequired'));
      return;
    }
    const review = reviewHostFingerprints(targetResolution.hosts, fingerprints);
    if (review.problemCount > 0) {
      setCreateError(t('business.filedist.create.fingerprintIncomplete'));
      locateFingerprint(review.firstProblemIndex);
      return;
    }
    const built = tryBuildCreateTaskPayload(
      { ...values, hostFingerprints: fingerprints },
      targetResolution,
      authMode,
      scheduledAtRaw,
      t,
    );
    if (!built.ok) {
      setCreateError(built.message);
      return;
    }
    setCreateSubmitting(true);
    createInFlight.current = true;
    setCreateError(null);
    try {
      const created = await createTask(built.payload);
      if (generation !== createGeneration.current) return;
      Message.success(t('business.filedist.createSuccess'));
      createInFlight.current = false;
      closeCreate();
      navigate(`/business/filedist/tasks/${created.id}`);
    } catch (createException) {
      if (generation !== createGeneration.current) return;
      setCreateError(resolveCreateTaskErrorMessage(createException, t));
    } finally {
      createInFlight.current = false;
      setCreateSubmitting(false);
    }
  };

  const preflightBlockers = useMemo(
    () =>
      computePreflightBlockers(
        createForm.getFieldsValue(),
        targetResolution,
        fingerprintReview.problemCount,
        t,
      ),
    [createForm, fingerprintReview.problemCount, t, targetResolution],
  );

  const createSubmitDisabled = Boolean(
    createOptionsLoading ||
      createOptionsError ||
      fileChoicesLoading ||
      fileChoicesError ||
      !selectableFiles.length ||
      preflightBlockers.length > 0,
  );

  const taskColumns = useMemo(
    () =>
      buildDistributionTaskColumns({
        t,
        canDelete,
        onOpenDetail: (id) => navigate(`/business/filedist/tasks/${id}`),
        onDeleteTask: handleDeleteTask,
      }),
    [canDelete, handleDeleteTask, navigate, t],
  );

  const runningCount = useMemo(
    () => tasks.filter((item) => isTaskActive(item.status)).length,
    [tasks],
  );
  const failedCount = useMemo(
    () => tasks.filter((item) => item.status === 'failed' || item.status === 'partial').length,
    [tasks],
  );

  const summaryValues = createForm.getFieldsValue();
  const chosenFile = selectableFiles.find((f) => f.id === summaryValues.fileId);

  const handleTasksPageChange = (nextPage: number, nextPageSize?: number) => {
    setTasksPage(nextPage || 1);
    if (nextPageSize && nextPageSize !== tasksPageSize) {
      setTasksPageSize(nextPageSize);
      setTasksPage(1);
    }
  };

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          title={t('operations.filedist.tasks.menu')}
          description={t('business.filedist.taskOverview')}
          metrics={[
            { key: 'total', label: t('operations.filedist.tasks.menu'), value: tasksTotal },
            { key: 'running', label: t('business.filedist.status.running'), value: runningCount },
            { key: 'failed', label: t('business.filedist.status.failed'), value: failedCount },
          ]}
          action={
            <Button icon={<IconFile />} onClick={() => navigate('/business/filedist/files')}>
              {t('operations.filedist.files.menu')}
            </Button>
          }
        />

        <Card className="page-panel system-list__table-card">
          <Space direction="vertical" size={16} className="ops-full-width">
            <SearchToolbar
              keyword={keyword}
              keywordPlaceholder={t('common.keyword')}
              onKeywordChange={(value) => {
                setKeyword(value);
                setTasksPage(1);
              }}
              inlineFilters={
                <Select
                  value={taskStatus || undefined}
                  onChange={(value) => {
                    setTaskStatus(value || '');
                    setTasksPage(1);
                  }}
                  placeholder={t('business.filedist.status')}
                  allowClear
                >
                  {TASK_STATUSES.map((status) => (
                    <Select.Option key={status} value={status}>
                      {t(`business.filedist.status.${status}`)}
                    </Select.Option>
                  ))}
                </Select>
              }
              hasActiveFilters={Boolean(keyword || taskStatus)}
              onClearAll={() => {
                setKeyword('');
                setTaskStatus('');
                setTasksPage(1);
              }}
              extra={
                canCreate ? (
                  <ListHeaderActions
                    primary={
                      <Button type="primary" icon={<IconPlus />} onClick={() => void openCreate()}>
                        {t('business.filedist.createTask')}
                      </Button>
                    }
                  />
                ) : undefined
              }
            />

            <DistributionTasksTableBody
              tasks={tasks}
              tasksTotal={tasksTotal}
              tasksLoading={tasksLoading}
              tasksError={tasksError}
              tasksPage={tasksPage}
              tasksPageSize={tasksPageSize}
              taskColumns={taskColumns}
              onRetry={() => void loadTasks()}
              onPageChange={handleTasksPageChange}
            />
          </Space>
        </Card>
      </Space>

      <AppModal
        size="xl"
        title={t('business.filedist.createTask')}
        visible={createVisible}
        footer={null}
        onCancel={closeCreate}
      >
        <Steps current={wizardStep} size="small" className="filedist-wizard-steps">
          <Steps.Step title={t('business.filedist.wizard.step1')} />
          <Steps.Step title={t('business.filedist.wizard.step2')} />
          <Steps.Step title={t('business.filedist.wizard.step3')} />
          <Steps.Step title={t('business.filedist.wizard.step4')} />
        </Steps>

        {createOptionsLoading ? <PageLoading /> : null}
        {createOptionsError ? (
          <PageError
            description={
              isForbiddenRequestError(createOptionsError)
                ? t('business.filedist.createForbidden')
                : t('business.filedist.create.optionsFailed')
            }
            onRetry={() => void openCreate()}
          />
        ) : null}

        <div inert={createSubmitting}>
          <Form form={createForm} layout="vertical" disabled={createSubmitting}>
            <WizardStep1FileSelect
              hidden={wizardStep !== 1}
              selectableFiles={selectableFiles}
              createFilesCount={createFiles.length}
              fileChoicesTotal={fileChoicesTotal}
              fileChoicesPage={fileChoicesPage}
              fileChoicesLoading={fileChoicesLoading}
              fileChoicesError={fileChoicesError}
              fileChoicesKeyword={fileChoicesKeyword}
              onSearchInput={(value) => {
                createGeneration.current += 1;
                createForm.setFieldsValue({ fileId: undefined });
                searchFileChoices(value);
              }}
              onPageChange={(page) => {
                createGeneration.current += 1;
                createForm.setFieldsValue({ fileId: undefined });
                setFileChoicesPage(page);
              }}
              onReloadChoices={reloadFileChoices}
              onNavigateToFiles={() => navigate('/business/filedist/files')}
            />

            <div hidden={wizardStep !== 2}>
              <Form.Item
                field="businessScopeId"
                label={t('business.deploy.task.businessScope')}
                rules={[{ required: true }]}
              >
                <Select
                  placeholder={t('business.deploy.task.businessScopePlaceholder')}
                  onChange={(value) => {
                    createGeneration.current += 1;
                    setSelectedScopeId(value);
                    setTargetResolution(null);
                    setFingerprints({});
                    setFingerprintPage(1);
                  }}
                >
                  {scopeOptions.map((item) => (
                    <Select.Option key={item.id} value={item.id}>
                      {item.name}
                    </Select.Option>
                  ))}
                </Select>
              </Form.Item>
              {selectedScopeId ? (
                <Form.Item label={t('business.filedist.create.targets')} required>
                  <DeployTargetSelector
                    key={selectedScopeId}
                    scopeId={selectedScopeId}
                    groups={groups}
                    onChange={(resolution) => {
                      createGeneration.current += 1;
                      setTargetResolution(resolution);
                      setFingerprintPage(1);
                    }}
                  />
                </Form.Item>
              ) : null}
            </div>

            <WizardStep3AuthSection
              hidden={wizardStep !== 3}
              credentials={credentials}
              selectedScopeId={selectedScopeId}
              authMode={authMode}
              createForm={createForm}
              targetResolution={targetResolution}
              fingerprintReview={fingerprintReview}
              fingerprints={fingerprints}
              fingerprintPage={fingerprintPage}
              knownHostsPaste={knownHostsPaste}
              parsingKnownHosts={parsingKnownHosts}
              onAuthModeChange={setAuthMode}
              onScheduledAtChange={setScheduledAtRaw}
              onKnownHostsChange={setKnownHostsPaste}
              onParseKnownHosts={() => void handleParseKnownHosts()}
              onFingerprintValueChange={(hostId, value, stateVersion) =>
                setFingerprints((previous) => ({
                  ...previous,
                  [String(hostId)]: { value, stateVersion },
                }))
              }
              onFingerprintPageChange={setFingerprintPage}
            />

            <WizardStep4PreflightSection
              hidden={wizardStep !== 4}
              preflightBlockers={preflightBlockers}
              summaryValues={summaryValues}
              chosenFile={chosenFile}
              targetHostCount={targetResolution?.hosts.length ?? 0}
              authMode={authMode}
              okFingerprintCount={fingerprintReview.okCount}
            />

            {createError ? (
              <Alert type="error" role="alert" content={createError} className="filedist-wizard-alert" />
            ) : null}

            <div className="filedist-wizard-footer">
              <Button onClick={closeCreate} disabled={createSubmitting}>
                {t('common.cancel')}
              </Button>
              <Space>
                {wizardStep > 1 ? (
                  <Button
                    disabled={createSubmitting}
                    onClick={() => {
                      setCreateError(null);
                      setWizardStep((s) => Math.max(1, s - 1));
                    }}
                  >
                    {t('common.previous')}
                  </Button>
                ) : null}
                {wizardStep < 4 ? (
                  <Button
                    type="primary"
                    onClick={() =>
                      void advanceWizardStep({
                        wizardStep,
                        createForm,
                        targetResolution,
                        authMode,
                        fingerprintReview,
                        t,
                        setWizardStep,
                        setCreateError,
                        locateFingerprint,
                      })
                    }
                  >
                    {t('common.next')}
                  </Button>
                ) : (
                  <Button
                    type="primary"
                    loading={createSubmitting}
                    disabled={createSubmitDisabled}
                    onClick={() => void submitCreate()}
                  >
                    {t('business.filedist.createTask')}
                  </Button>
                )}
              </Space>
            </div>
          </Form>
        </div>
      </AppModal>
    </PageContainer>
  );
}
