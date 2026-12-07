import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Collapse, Input, Pagination, Space, Tag, Typography } from '@arco-design/web-react';
import { AppModal, ChangeDiff } from '../../../../components';
import { isForbiddenRequestError } from '../../../../api/request';
import {
  getDeployTaskDetail,
  previewDeployTask,
  startDeployTask,
  type DeployTaskPreviewPlan,
  type DeployTaskPreviewResponse,
  type DeployTaskRow,
  type StartDeployTaskPayload,
} from '../api';
import {
  classifyPreviewStartError,
  clearPendingStartIntent,
  isPayloadEqualForStart,
  readPendingStartIntent,
  writePendingStartIntent,
  type PendingStartIntent,
} from './deployWorkbenchState';
import '@arco-design/web-react/es/Collapse/style/css.js';
import '../deploy.css';

export interface DeployTaskPreviewProps {
  taskId: number;
  taskStateVersion?: string;
  payload: StartDeployTaskPayload;
  onClose: () => void;
  onStarted: (startedTask?: DeployTaskRow) => void | Promise<void>;
  embedded?: boolean;
  canStart?: boolean;
  onBack?: () => void;
  backLabel?: string;
  confirmLabel?: string;
}

export default function DeployTaskPreview(props: Readonly<DeployTaskPreviewProps>) {
  const { taskId, taskStateVersion, payload } = props;
  const intentKey = JSON.stringify([taskId, taskStateVersion || '', payload.credentialRefId, payload.timeoutSeconds, payload.hostFingerprint, Boolean(payload.autoPinHostKey)]);
  return <DeployTaskReview key={intentKey} {...props} />;
}

export function DeployTaskPreviewPanel(props: Readonly<DeployTaskPreviewProps>) {
  const { taskId, taskStateVersion, payload } = props;
  const intentKey = JSON.stringify([taskId, taskStateVersion || '', payload.credentialRefId, payload.timeoutSeconds, payload.hostFingerprint, Boolean(payload.autoPinHostKey)]);
  return <DeployTaskReview key={intentKey} {...props} embedded />;
}

function DeployTaskReview({
  taskId,
  taskStateVersion,
  payload,
  onClose,
  onStarted,
  embedded = false,
  canStart = true,
  onBack,
  backLabel,
  confirmLabel,
}: Readonly<DeployTaskPreviewProps>) {
  const { t } = useTranslation();
  const [preview, setPreview] = useState<DeployTaskPreviewResponse | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'forbidden' | 'stale' | 'unknown'>('loading');
  const [generation, setGeneration] = useState(0);
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [postStartFailed, setPostStartFailed] = useState(false);
  const [pendingIntent, setPendingIntent] = useState<PendingStartIntent | null>(null);
  const [pendingExpired, setPendingExpired] = useState(false);
  const [unknownCheckedDraft, setUnknownCheckedDraft] = useState(false);
  const submittingRef = useRef(false);
  const requestKey = useRef<string>(crypto.randomUUID());
  const onStartedRef = useRef(onStarted);
  useEffect(() => {
    onStartedRef.current = onStarted;
  }, [onStarted]);

  const { credentialRefId, timeoutSeconds, hostFingerprint, autoPinHostKey } = payload;

  const inspectTaskStatus = useCallback(async (clearWhenAccepted: boolean): Promise<'accepted' | 'draft' | 'failed'> => {
    if (typeof getDeployTaskDetail !== 'function') {
      return 'failed';
    }
    try {
      const current = await getDeployTaskDetail(taskId);
      if (current && current.status !== 'draft') {
        if (clearWhenAccepted) {
          clearPendingStartIntent(taskId);
          setPendingIntent(null);
        }
        setAccepted(true);
        setPreview(null);
        try {
          await onStartedRef.current(current);
        } catch {
          setPostStartFailed(true);
        }
        return 'accepted';
      }
      return 'draft';
    } catch {
      return 'failed';
    }
  }, [taskId]);

  useEffect(() => {
    const controller = new AbortController();
    let expiry: ReturnType<typeof setTimeout> | undefined;
    const currentPayload: StartDeployTaskPayload = {
      ...(credentialRefId !== undefined ? { credentialRefId } : {}),
      ...(timeoutSeconds !== undefined ? { timeoutSeconds } : {}),
      ...(hostFingerprint !== undefined ? { hostFingerprint } : {}),
      ...(autoPinHostKey !== undefined ? { autoPinHostKey } : {}),
    };

    const loadPreview = () => {
      void previewDeployTask(
        taskId,
        {
          credentialRefId,
          timeoutSeconds,
          hostFingerprint,
          autoPinHostKey,
        },
        controller.signal,
      ).then((result) => {
        if (controller.signal.aborted) return;
        const remaining = new Date(result.expiresAt).getTime() - Date.now();
        if (!Number.isFinite(remaining) || remaining <= 0) {
          setState('stale');
          return;
        }
        setPreview(result);
        setState('ready');
        expiry = setTimeout(() => {
          setPreview(null);
          setState('stale');
        }, remaining);
      }).catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState(isForbiddenRequestError(error) ? 'forbidden' : 'error');
        }
      });
    };

    if (generation === 0) {
      const saved = readPendingStartIntent(taskId);
      const versionMatches = !taskStateVersion || !saved?.taskStateVersion || saved.taskStateVersion === taskStateVersion;
      if (saved && versionMatches && isPayloadEqualForStart(saved.payload, currentPayload)) {
        requestKey.current = saved.requestKey;
        void (async () => {
          const outcome = await inspectTaskStatus(true);
          if (controller.signal.aborted || outcome === 'accepted') return;
          setPendingIntent(saved);
          setUnknownCheckedDraft(outcome === 'draft');
          setState('unknown');
        })();
        return () => {
          controller.abort();
          if (expiry) clearTimeout(expiry);
        };
      }
      if (saved && !versionMatches) {
        clearPendingStartIntent(taskId);
      }
    }

    loadPreview();
    return () => {
      controller.abort();
      if (expiry) clearTimeout(expiry);
    };
  }, [taskId, taskStateVersion, credentialRefId, timeoutSeconds, hostFingerprint, autoPinHostKey, generation, inspectTaskStatus]);

  const refresh = () => {
    clearPendingStartIntent(taskId);
    setPendingIntent(null);
    setPendingExpired(false);
    setUnknownCheckedDraft(false);
    setPreview(null);
    setState('loading');
    setPage(1);
    requestKey.current = crypto.randomUUID();
    setGeneration((value) => value + 1);
  };

  const executeStart = async (intentVersion: string, expiresAt: string, idempotencyKey: string) => {
    const expiresMs = new Date(expiresAt).getTime();
    if (!canStart || submittingRef.current || !Number.isFinite(expiresMs) || expiresMs <= Date.now()) return;
    submittingRef.current = true;
    setSubmitting(true);
    const savedIntent: PendingStartIntent = {
      taskId,
      taskStateVersion,
      requestKey: idempotencyKey,
      intentVersion,
      expiresAt,
      payload,
      savedAt: new Date().toISOString(),
    };
    writePendingStartIntent(savedIntent);
    try {
      let started: DeployTaskRow;
      try {
        started = await startDeployTask(taskId, { ...payload, intentVersion }, idempotencyKey);
      } catch (error) {
        const failureKind = classifyPreviewStartError(error);
        if (failureKind === 'forbidden') {
          clearPendingStartIntent(taskId);
          setPendingIntent(null);
          setPreview(null);
          setState('forbidden');
          return;
        }
        if (failureKind === 'unknown') {
          setPendingIntent(savedIntent);
          const outcome = await inspectTaskStatus(true);
          if (outcome !== 'accepted') {
            setUnknownCheckedDraft(outcome === 'draft');
            setState('unknown');
          }
          return;
        }
        clearPendingStartIntent(taskId);
        setPendingIntent(null);
        setPreview(null);
        setState('stale');
        return;
      }
      clearPendingStartIntent(taskId);
      setPendingIntent(null);
      setAccepted(true);
      setPreview(null);
      try {
        await onStartedRef.current(started);
      } catch {
        setPostStartFailed(true);
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const confirm = async () => {
    if (!preview) return;
    await executeStart(preview.intentVersion, preview.expiresAt, requestKey.current);
  };

  const handleCheckUnknownStatus = async () => {
    if (checkingStatus) return;
    setCheckingStatus(true);
    try {
      const outcome = await inspectTaskStatus(true);
      setUnknownCheckedDraft(outcome === 'draft');
    } finally {
      setCheckingStatus(false);
    }
  };

  useEffect(() => {
    if (!pendingIntent) return;
    const expiresMs = pendingIntent.expiresAt ? new Date(pendingIntent.expiresAt).getTime() : Number.NaN;
    const remaining = Number.isFinite(expiresMs) ? expiresMs - Date.now() : 0;
    const timer = globalThis.setTimeout(
      () => setPendingExpired(true),
      Math.max(0, remaining),
    );
    return () => globalThis.clearTimeout(timer);
  }, [pendingIntent]);

  const canReplayUnknown = Boolean(
    canStart &&
    pendingIntent &&
    pendingIntent.requestKey &&
    pendingIntent.intentVersion &&
    pendingIntent.expiresAt &&
    !pendingExpired,
  );

  const handleReplayUnknown = async () => {
    if (!pendingIntent || !canReplayUnknown) return;
    const expiresMs = new Date(pendingIntent.expiresAt).getTime();
    if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
      setPendingExpired(true);
      return;
    }
    await executeStart(pendingIntent.intentVersion, pendingIntent.expiresAt, pendingIntent.requestKey);
  };

  const filteredChanges = (preview?.changes || []).filter((line) =>
    `${line.field} ${line.before || ''} ${line.after || ''}`.toLocaleLowerCase().includes(keyword.toLocaleLowerCase()),
  );
  const labels = {
    loading: t('common.loading'),
    empty: t('common.noData'),
    error: t('business.deploy.preview.loadFailed'),
    forbidden: t('business.deploy.preview.forbidden'),
    stale: t('business.deploy.preview.stale'),
    partial: t('business.deploy.preview.partial'),
    ready: t('business.deploy.preview.ready'),
    kindLabels: {
      added: t('business.deploy.preview.added'),
      removed: t('business.deploy.preview.removed'),
      modified: t('business.deploy.preview.modified'),
      unchanged: t('business.deploy.preview.unchanged'),
      conflict: t('business.deploy.preview.conflict'),
    },
    before: t('business.deploy.preview.before'),
    after: t('business.deploy.preview.after'),
    sensitive: t('business.deploy.preview.sensitive'),
    unchangedHidden: t('business.deploy.preview.unchangedHidden'),
    expandUnchanged: t('business.deploy.preview.expandUnchanged'),
    collapseUnchanged: t('business.deploy.preview.collapseUnchanged'),
  };

  const content = (
    <Space direction="vertical" size={16} className="ops-full-width">
      {accepted && <Alert type="success" content={t('business.deploy.preview.startAccepted')} />}
      {postStartFailed && <Alert type="warning" content={t('business.deploy.preview.postStartRefreshFailed')} />}
      {!canStart && !accepted && (
        <Alert type="warning" content={t('business.deploy.preview.noStartPermission')} />
      )}
      {state === 'unknown' && !accepted && (
        <Alert
          type="warning"
          role="alert"
          title={t('business.deploy.preview.startUnknownTitle')}
          content={
            <Space direction="vertical" size={8} className="ops-full-width">
              <Typography.Text>
                {unknownCheckedDraft
                  ? t('business.deploy.preview.startUnknownStillDraft')
                  : t('business.deploy.preview.startUnknownDesc')}
              </Typography.Text>
              <Space wrap>
                <Button size="small" loading={checkingStatus} onClick={() => void handleCheckUnknownStatus()}>
                  {t('business.deploy.preview.checkTaskStatus')}
                </Button>
                {canReplayUnknown ? (
                  <Button size="small" type="primary" loading={submitting} onClick={() => void handleReplayUnknown()}>
                    {t('business.deploy.preview.replayOriginalRequest')}
                  </Button>
                ) : null}
                <Button size="small" disabled={submitting} onClick={refresh}>
                  {t('business.deploy.preview.refresh')}
                </Button>
              </Space>
            </Space>
          }
        />
      )}
      {state === 'error' && !accepted && (
        <Alert
          type="error"
          content={t('business.deploy.preview.loadFailed')}
          action={
            <Button size="small" onClick={refresh}>
              {t('common.retry')}
            </Button>
          }
        />
      )}
      {preview && state !== 'unknown' && (
        <div className="deploy-preview-summary">
          <Typography.Paragraph className="deploy-preview-summary__text">
            {t('business.deploy.preview.scopeSummary', { scope: preview.businessScopeName, count: preview.targetCount })}
          </Typography.Paragraph>
          <Tag color="green">{t('business.deploy.preview.ready')}</Tag>
        </div>
      )}
      {preview && state !== 'unknown' && (
        <Input.Search
          value={keyword}
          aria-label={t('business.deploy.preview.search')}
          placeholder={t('business.deploy.preview.search')}
          allowClear
          onChange={(value) => {
            setKeyword(value);
            setPage(1);
          }}
        />
      )}
      {!accepted && state !== 'unknown' && (
        <ChangeDiff
          title={t('business.deploy.preview.changes')}
          state={state}
          labels={labels}
          lines={filteredChanges.slice((page - 1) * 100, page * 100).map((line) => ({
            key: line.id,
            label: line.field,
            kind: line.kind,
            before: line.before || '—',
            after: line.after || '—',
          }))}
          riskSummary={
            <Space direction="vertical" size={8} className="ops-full-width">
              {preview?.riskKeys.map((key) => <Alert key={key} type="warning" content={t(key)} />)}
            </Space>
          }
        />
      )}
      {preview?.plan && state !== 'unknown' && <FrozenPlan plan={preview.plan} keyword={keyword} />}
      {filteredChanges.length > 100 && state !== 'unknown' && (
        <Pagination simple current={page} pageSize={100} total={filteredChanges.length} onChange={setPage} />
      )}
      <div className="deploy-wizard-actions">
        <Space wrap>
          {onBack ? (
            <Button disabled={submitting} onClick={onBack}>
              {backLabel || t('business.deploy.task.wizard.back')}
            </Button>
          ) : null}
          <Button disabled={submitting} onClick={onClose}>
            {t(accepted ? 'common.close' : 'common.cancel')}
          </Button>
        </Space>
        <Space wrap>
          <Button disabled={accepted || submitting || state === 'loading'} onClick={refresh}>
            {t('business.deploy.preview.refresh')}
          </Button>
          <Button
            type="primary"
            loading={submitting}
            disabled={!canStart || accepted || state !== 'ready' || !preview}
            onClick={() => void confirm()}
          >
            {confirmLabel || t('business.deploy.preview.confirm')}
          </Button>
        </Space>
      </div>
    </Space>
  );

  if (embedded) {
    return <div className="deploy-preview-embedded">{content}</div>;
  }

  return (
    <AppModal
      title={t('business.deploy.preview.title')}
      visible
      size="detail"
      onCancel={submitting ? undefined : onClose}
      footer={null}
    >
      {content}
    </AppModal>
  );
}

function FrozenPlan({ plan, keyword }: Readonly<{ plan: DeployTaskPreviewPlan; keyword: string }>) {
  const { t } = useTranslation();
  const query = keyword.toLocaleLowerCase();
  const matches = (value: string) => value.toLocaleLowerCase().includes(query);
  const steps = plan.steps.flatMap((step) => {
    const headerMatches = matches(`${step.name} ${step.action} ${step.packageName} ${step.packageVersion}`);
    const parameters = headerMatches
      ? step.parameters
      : step.parameters.filter((parameter) => matches(`${parameter.key} ${parameter.hidden ? '' : parameter.value || ''}`));
    return headerMatches || parameters.length ? [{ ...step, parameters }] : [];
  });
  return (
    <section className="deploy-preview-plan" aria-label={t('business.deploy.preview.frozenPlan')}>
      <Typography.Title heading={6}>{t('business.deploy.preview.frozenPlan')}</Typography.Title>
      <Typography.Paragraph>
        {plan.templateId
          ? t('business.deploy.preview.templateSummary', { name: plan.templateName || '—', version: plan.templateVersion || '—' })
          : t('business.deploy.preview.packagePlan')}
      </Typography.Paragraph>
      <Typography.Paragraph type="secondary">{t('business.deploy.preview.parametersUnknown')}</Typography.Paragraph>
      <Typography.Paragraph>{t('business.deploy.preview.planCounts', { steps: plan.stepCount, parameters: plan.parameterCount })}</Typography.Paragraph>
      {plan.truncated && <Alert type="warning" content={t('business.deploy.preview.planTruncated')} />}
      {steps.length === 0 ? (
        <Typography.Paragraph>{t('common.noData')}</Typography.Paragraph>
      ) : (
        <Collapse defaultActiveKey={[steps[0].id]}>
          {steps.map((step) => (
            <Collapse.Item key={step.id} name={step.id} header={step.name || t('business.deploy.preview.unnamedStep')}>
              <Space direction="vertical" size={8} className="ops-full-width">
                {step.packageName && (
                  <Typography.Text>
                    {t('business.deploy.preview.packageSummary', { name: step.packageName, version: step.packageVersion || '—' })}
                  </Typography.Text>
                )}
                <Typography.Text>
                  {t('business.deploy.preview.stepAction', {
                    action: t(`business.deploy.task.action.${step.action}`, { defaultValue: step.action || '—' }),
                  })}
                </Typography.Text>
                <Typography.Text>
                  {t('business.deploy.preview.failurePolicy', {
                    policy: t(`business.deploy.preview.policy.${step.failurePolicy || 'fail_fast'}`, { defaultValue: '—' }),
                  })}
                </Typography.Text>
                {step.parameters.length ? (
                  <dl className="deploy-preview-plan__parameters">
                    {step.parameters.map((parameter) => (
                      <div className="deploy-preview-plan__parameter" key={parameter.key}>
                        <dt>{parameter.key}</dt>
                        <dd>{parameter.hidden ? t('business.deploy.preview.sensitive') : parameter.value || '—'}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <Typography.Text type="secondary">{t('business.deploy.preview.noParameters')}</Typography.Text>
                )}
              </Space>
            </Collapse.Item>
          ))}
        </Collapse>
      )}
    </section>
  );
}
