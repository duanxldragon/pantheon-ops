import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Button, Select, Space } from '@arco-design/web-react';
import { Status } from '../../../../components';
import { ExecutionStepRail, type ExecutionStep } from '../../../../components/operational';
import OperationalLogPanel from '../../shared/OperationalLogPanel';
import type { DeployTaskHostRow, DeployTaskLogRow, DeployTaskRow, DeployTaskStepRow } from '../api';
import { useDeployTaskLogs } from './useDeployTaskLogs';
import DeployLogDownload from './DeployLogDownload';

const ACTIVE_TASK_STATUSES = new Set(['pending', 'running', 'pause_requested', 'cancel_requested']);
const KNOWN_STEP_STATUSES = new Set([
  'pending',
  'running',
  'success',
  'warning',
  'failed',
  'skipped',
  'canceled',
]);

type StepWithCapture = DeployTaskStepRow & { capturedAt?: string };

function collectRecordedSteps(
  hostSteps: DeployTaskStepRow[],
  historySteps: StepWithCapture[],
): StepWithCapture[] {
  const recordedSteps = new Map<string, StepWithCapture>();
  for (const step of historySteps) {
    recordedSteps.set(`${step.id}:${step.attemptNo}`, step);
  }
  for (const step of hostSteps) {
    const key = `${step.id}:${step.attemptNo}`;
    const existing = recordedSteps.get(key);
    if (!existing || existing.stateVersion <= step.stateVersion) {
      recordedSteps.set(key, step);
    }
  }
  return [...recordedSteps.values()];
}

function parseExplicitAttempt(requestedAttempt: string | null): number | undefined {
  if (!requestedAttempt || !/^[1-9]\d{0,9}$/.test(requestedAttempt)) {
    return undefined;
  }
  const parsed = Number(requestedAttempt);
  return parsed <= 2147483647 ? parsed : undefined;
}

function resolveDefaultAttempt(
  linkedStep: DeployTaskStepRow | undefined,
  failedCheckpoint: DeployTaskStepRow | undefined,
  currentAttemptCount: number,
  attempts: number[],
): number | undefined {
  if (linkedStep && linkedStep.attemptNo > 0) {
    return linkedStep.attemptNo;
  }
  if (failedCheckpoint && failedCheckpoint.attemptNo > 0) {
    return failedCheckpoint.attemptNo;
  }
  if (currentAttemptCount > 1) {
    return undefined;
  }
  return attempts.at(-1);
}

function resolveLatestCaptureIso(steps: StepWithCapture[]): string | undefined {
  const capturedTimes = steps
    .map((step) => (step.capturedAt ? Date.parse(step.capturedAt) : Number.NaN))
    .filter(Number.isFinite);
  return capturedTimes.length > 0 ? new Date(Math.max(...capturedTimes)).toISOString() : undefined;
}

function deriveHostAttemptView(task: DeployTaskRow, params: URLSearchParams) {
  const hosts = task.hosts ?? [];
  const selectedHost =
    hosts.find((host) => String(host.id) === params.get('host')) ??
    hosts.find((host) => host.status === 'failed') ??
    hosts[0];
  const hostSteps = (task.steps ?? []).filter((step) => step.taskHostId === selectedHost?.id);
  const historySteps = (task.stepHistory ?? []).filter(
    (step) => step.taskHostId === selectedHost?.id,
  );
  const attemptSteps = collectRecordedSteps(hostSteps, historySteps);
  const hostLogAttemptNos = (task.logAttempts ?? [])
    .filter((entry) => entry.taskHostId === selectedHost?.id)
    .map((entry) => entry.attemptNo);
  const attempts = [
    ...new Set(
      [...attemptSteps.map((step) => step.attemptNo), ...hostLogAttemptNos].filter(
        (attempt) => Number.isSafeInteger(attempt) && attempt > 0,
      ),
    ),
  ].sort((a, b) => a - b);

  const requestedAttempt = params.get('attempt');
  const requestedStepId = params.get('step');
  const linkedStep =
    hostSteps.find((step) => String(step.id) === requestedStepId) ??
    historySteps.find((step) => String(step.id) === requestedStepId);
  const failedCheckpoint = hostSteps
    .filter((step) => step.status === 'failed')
    .sort((a, b) => a.stepOrder - b.stepOrder || a.id - b.id)[0];
  const currentAttempts = new Set(
    hostSteps.map((step) => step.attemptNo).filter((attempt) => attempt > 0),
  );
  const defaultAttempt = resolveDefaultAttempt(
    linkedStep,
    failedCheckpoint,
    currentAttempts.size,
    attempts,
  );
  const selectedAttempt =
    requestedAttempt === 'all'
      ? undefined
      : (parseExplicitAttempt(requestedAttempt) ?? defaultAttempt);
  const displayAttempts =
    selectedAttempt !== undefined && !attempts.includes(selectedAttempt)
      ? [...attempts, selectedAttempt].sort((a, b) => a - b)
      : attempts;
  const steps = (
    selectedAttempt === undefined
      ? hostSteps
      : attemptSteps.filter((step) => step.attemptNo === selectedAttempt)
  ).sort((a, b) => a.stepOrder - b.stepOrder || a.id - b.id);
  const selectedStep = steps.find((step) => String(step.id) === requestedStepId);

  return {
    hosts,
    selectedHost,
    attempts,
    selectedAttempt,
    displayAttempts,
    steps,
    selectedStep,
    latestCapture: resolveLatestCaptureIso(steps),
  };
}

function buildExecutionRailSteps(steps: DeployTaskStepRow[]): ExecutionStep[] {
  return steps.map((step) => {
    const startMs = step.startedAt ? Date.parse(step.startedAt) : Number.NaN;
    const endMs = step.finishedAt ? Date.parse(step.finishedAt) : Number.NaN;
    const durationMs =
      Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
        ? endMs - startMs
        : undefined;
    return {
      id: String(step.id),
      title: step.stepKey,
      attempts: step.attemptNo,
      durationMs,
      status: (KNOWN_STEP_STATUSES.has(step.status)
        ? step.status
        : 'warning') as ExecutionStep['status'],
    };
  });
}

function buildNextSearchParams(
  current: URLSearchParams,
  values: Record<string, string | undefined>,
): URLSearchParams {
  const next = new URLSearchParams(current);
  next.delete('firstError');
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
  }
  return next;
}

function buildFailureJumpSelection(
  hosts: DeployTaskHostRow[],
  taskSteps: DeployTaskStepRow[],
): Record<string, string | undefined> | null {
  const host = hosts.find((item) => item.status === 'failed');
  if (!host) return null;
  const failedStep = taskSteps
    .filter((step) => step.taskHostId === host.id && step.status === 'failed')
    .sort((a, b) => a.stepOrder - b.stepOrder || a.id - b.id)[0];
  return {
    host: String(host.id),
    attempt: failedStep && failedStep.attemptNo > 0 ? String(failedStep.attemptNo) : 'all',
    step: failedStep ? String(failedStep.id) : undefined,
    stream: 'stderr',
    firstError: '1',
  };
}

function filterHostLogChunks(
  rows: DeployTaskLogRow[],
  selectedHost: DeployTaskHostRow,
  selectedAttempt: number | undefined,
  selectedStep: DeployTaskStepRow | undefined,
) {
  return rows
    .filter(
      (row) =>
        row.taskHostId === selectedHost.id &&
        (selectedAttempt === undefined || row.attemptNo === selectedAttempt) &&
        (!selectedStep || row.taskStepId === selectedStep.id),
    )
    .map((row) => ({
      sequence: row.sequence,
      timestamp: row.createdAt,
      stream: row.stream,
      source: selectedHost.hostname,
      content: row.content,
    }));
}

function formatExecutionLogTitle(
  taskName: string,
  hostname: string,
  selectedAttempt: number | undefined,
  selectedStep: DeployTaskStepRow | undefined,
): string {
  const parts = [taskName, hostname];
  if (selectedAttempt !== undefined) {
    parts.push(`#${selectedAttempt}`);
  }
  if (selectedStep) {
    parts.push(selectedStep.stepKey);
  }
  return parts.join(' / ');
}

function formatHostOptionLabel(host: DeployTaskHostRow, t: TFunction): string {
  const statusText = t(`business.deploy.task.hostStatus.${host.status}`);
  return `${host.hostname} / ${host.hostIp} (${statusText})`;
}

function ExecutionWorkbenchToolbar({
  hosts,
  selectedHost,
  attempts,
  displayAttempts,
  selectedAttempt,
  taskSteps,
  onSelectValues,
  onReload,
}: Readonly<{
  hosts: DeployTaskHostRow[];
  selectedHost: DeployTaskHostRow;
  attempts: number[];
  displayAttempts: number[];
  selectedAttempt: number | undefined;
  taskSteps: DeployTaskStepRow[];
  onSelectValues: (values: Record<string, string | undefined>) => void;
  onReload: () => void;
}>) {
  const { t } = useTranslation();
  const chooseHost = (id: number | string) =>
    onSelectValues({ host: String(id), attempt: undefined, step: undefined, stream: undefined });

  const jumpToFailure = () => {
    const next = buildFailureJumpSelection(hosts, taskSteps);
    if (next) {
      onSelectValues(next);
    }
  };

  return (
    <Space wrap>
      <Select
        virtualListProps={{ height: 240 }}
        value={selectedHost.id}
        onChange={chooseHost}
        aria-label={t('business.deploy.logs.host')}
        options={hosts.map((host) => ({ value: host.id, label: formatHostOptionLabel(host, t) }))}
      />
      {displayAttempts.length > 0 ? (
        <Select
          value={selectedAttempt === undefined ? 'all' : String(selectedAttempt)}
          aria-label={t('business.deploy.logs.attempts')}
          options={[
            { value: 'all', label: t('business.deploy.logs.allAttempts') },
            ...displayAttempts.map((attempt) => ({
              value: String(attempt),
              label: attempts.includes(attempt)
                ? `#${attempt}`
                : t('business.deploy.logs.unrecordedAttempt', { attempt }),
            })),
          ]}
          onChange={(attempt) =>
            onSelectValues({
              host: String(selectedHost.id),
              attempt,
              step: undefined,
              stream: undefined,
            })
          }
        />
      ) : null}
      <Button disabled={!hosts.some((host) => host.status === 'failed')} onClick={jumpToFailure}>
        {t('business.deploy.logs.jumpFailure')}
      </Button>
      <Button onClick={onReload}>{t('business.deploy.logs.reconnect')}</Button>
      <Status
        status="neutral"
        label={`${selectedHost.hostname} / ${selectedHost.hostIp}`}
        variant="tag"
        size="small"
        showDot={false}
      />
    </Space>
  );
}

function ExecutionWorkbenchNotices({
  stepHistoryLimited,
  selectedAttempt,
  attemptCount,
  stepCount,
  latestCapture,
}: Readonly<{
  stepHistoryLimited?: boolean;
  selectedAttempt: number | undefined;
  attemptCount: number;
  stepCount: number;
  latestCapture: string | undefined;
}>) {
  const { t } = useTranslation();
  return (
    <>
      {stepHistoryLimited ? <output>{t('business.deploy.logs.historyLimited')}</output> : null}
      {selectedAttempt === undefined && attemptCount > 0 ? (
        <p>{t('business.deploy.logs.allAttemptsCheckpoint')}</p>
      ) : null}
      {latestCapture ? (
        <output>
          <Status
            status="info"
            label={t('business.deploy.logs.historySnapshot')}
            variant="tag"
            size="small"
            showDot={false}
          />
          <p>{t('business.deploy.logs.historyCapturedAt', { time: latestCapture })}</p>
        </output>
      ) : null}
      {selectedAttempt !== undefined && stepCount === 0 ? (
        <Status
          status="warning"
          label={t('business.deploy.logs.historicalAttempt')}
          variant="tag"
          size="small"
          showDot={false}
        />
      ) : null}
    </>
  );
}

export default function DeployExecutionWorkbench({
  task,
  stale,
  renderHost,
}: Readonly<{
  task: DeployTaskRow;
  stale: boolean;
  renderHost: (host: DeployTaskHostRow) => ReactNode;
}>) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const {
    hosts,
    selectedHost,
    attempts,
    selectedAttempt,
    displayAttempts,
    steps,
    selectedStep,
    latestCapture,
  } = deriveHostAttemptView(task, params);

  const isFirstError = params.get('firstError') === '1';
  const active = ACTIVE_TASK_STATUSES.has(task.status);
  const { rows, state, truncated, reload } = useDeployTaskLogs(
    task.id,
    active,
    {
      hostId: selectedHost?.id,
      attemptNo: selectedAttempt,
      stepId: selectedStep?.id,
      firstError: isFirstError,
    },
    task.stateVersion,
  );

  if (!selectedHost) return null;

  const setSelection = (values: Record<string, string | undefined>) => {
    setParams(buildNextSearchParams(params, values), { replace: true });
  };

  const chunks = filterHostLogChunks(rows, selectedHost, selectedAttempt, selectedStep);
  const rail = buildExecutionRailSteps(steps);
  const labels = {
    loading: t('business.deploy.logs.loading'),
    empty: t('business.deploy.logs.empty'),
    error: t('business.deploy.logs.error'),
    forbidden: t('business.deploy.logs.forbidden'),
    stale: t('business.deploy.logs.stale'),
    partial: t('business.deploy.logs.partial'),
    ready: t('business.deploy.logs.ready'),
    attempts: t('business.deploy.logs.attempts'),
    duration: t('business.deploy.task.duration'),
    jumpToStep: t('business.deploy.logs.jumpStep'),
  };
  const attemptParam = selectedAttempt === undefined ? 'all' : String(selectedAttempt);
  const panelState = stale && state === 'ready' ? 'stale' : state;
  const panelKey = `${task.id}:${selectedHost.id}:${attemptParam}:${selectedStep?.id ?? 'all'}:${params.get('firstError') ?? ''}:${state === 'forbidden'}`;

  return (
    <section className="deploy-execution-workbench" aria-label={t('business.deploy.logs.context')}>
      <ExecutionWorkbenchToolbar
        hosts={hosts}
        selectedHost={selectedHost}
        attempts={attempts}
        displayAttempts={displayAttempts}
        selectedAttempt={selectedAttempt}
        taskSteps={task.steps ?? []}
        onSelectValues={setSelection}
        onReload={reload}
      />
      <ExecutionWorkbenchNotices
        stepHistoryLimited={task.stepHistoryLimited}
        selectedAttempt={selectedAttempt}
        attemptCount={attempts.length}
        stepCount={steps.length}
        latestCapture={latestCapture}
      />
      {steps.length > 0 ? (
        <ExecutionStepRail
          title={t('business.deploy.logs.steps')}
          steps={rail}
          labels={labels}
          statusLabels={{
            pending: t('business.deploy.task.status.pending'),
            running: t('business.deploy.task.status.running'),
            success: t('business.deploy.task.status.success'),
            failed: t('business.deploy.task.status.failed'),
            skipped: t('business.deploy.task.hostStatus.skipped'),
            warning: t('business.observability.alertCenter.severity.warning'),
            canceled: t('business.deploy.task.status.canceled'),
          }}
          activeStepId={selectedStep ? String(selectedStep.id) : undefined}
          onStepClick={(step) =>
            setSelection({
              host: String(selectedHost.id),
              attempt: attemptParam,
              step: step.id,
              stream: undefined,
            })
          }
        />
      ) : null}
      {isFirstError ? (
        <Button onClick={() => setSelection({ firstError: undefined })}>
          {t('business.deploy.logs.showStepLogs')}
        </Button>
      ) : null}
      {selectedStep ? (
        <Button onClick={() => setSelection({ step: undefined, stream: undefined })}>
          {t('business.deploy.logs.allSteps')}
        </Button>
      ) : null}
      <OperationalLogPanel
        key={panelKey}
        title={formatExecutionLogTitle(
          task.name,
          selectedHost.hostname,
          selectedAttempt,
          selectedStep,
        )}
        chunks={chunks}
        state={panelState}
        truncated={truncated}
        redactionNotice={t('business.deploy.logs.knownRedaction')}
        actions={
          <DeployLogDownload
            taskId={task.id}
            forbidden={state === 'forbidden'}
            filter={{
              hostId: selectedHost.id,
              stepId: selectedStep?.id,
              attemptNo: selectedAttempt,
              firstError: isFirstError,
            }}
          />
        }
        stream={params.get('stream') || undefined}
        onStreamChange={(stream) => setSelection({ stream })}
      />
      {renderHost(selectedHost)}
    </section>
  );
}
