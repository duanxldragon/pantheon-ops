import DeployTaskPreview from './DeployTaskPreview';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import {
  buildTaskDetailItems,
  buildTraceRows,
  isTaskStatusReached,
  resolveDeployMessage,
  resolveTaskActionPermissions,
  type DeployTaskStatus,
} from './DeployTaskDetailSections';
import {
  AsyncContentState,
  MarkResultModal,
  StartSshModal,
  TaskDetailHeader,
  TaskExecutionOutcomeCard,
  TaskOverviewCard,
  TemplateParamsCard,
  type MarkResultFormValues,
  type TaskMonitoringOutcome,
} from './DeployTaskDetailPanels';
import {
  buildTaskHostColumns,
  renderLoadErrorState,
  taskStatusFlow,
  TEMPLATE_PARAM_LABEL_MAP,
} from './deployTaskDetailColumns';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Card,
  Descriptions,
  Form,
  Message,
  Space,
  Tag,
  Timeline,
  Typography,
} from '@arco-design/web-react';
import { isForbiddenRequestError, isRequestError } from '../../../../api/request';
import { hasRemoteUnknown, summarizeTaskStatuses, taskStatusLabelKey } from '../../shared/taskStatus';
import { useVisibilityPolling } from '../../shared/useVisibilityPolling';
import {
  buildStandardPagination,
  PageNotFound,
} from '../../../../components';
import AppTable from '../../../../components/data-display/AppTable';
import PageContainer from '../../../../components/patterns/layout/PageContainer';
import { usePermission } from '../../../../hooks/usePermission';
import { formatDateTime } from '../../../../core/format/dateTime';
import {
  cancelDeployTask,
  isDeployTaskCommandConflict,
  deleteDeployTask,
  getDeployCredentialList,
  getDeployRollbackTask,
  getDeployTemplateDetail,
  markDeployHostResult,
  pauseDeployTask,
  resumeDeployTask,
  retryDeployTask,
  type DeployCredentialRow,
  type DeployTaskHostRow,
  type DeployTaskRow,
  type DeployTaskStepRow,
  type DeployTemplateRow,
  type StartDeployTaskPayload,
} from '../api';
import '../../../../assets/list-page.css';
import '../deploy.css';
import { apiRequest } from '@duanxldragon/pantheon-base-ui';
import { useDeployTaskSnapshot } from './useDeployTaskSnapshot';
import { useDeployTaskStream } from './useDeployTaskStream';
import { credentialsForTask } from './taskCredentials';
import DeployExecutionWorkbench from './DeployExecutionWorkbench';
import TemplateDagCanvas, { type DagStepRuntimeInfo } from '../template/TemplateDagCanvas';
import { analyzeTemplateDag } from '../template/dag';
import {
  clearPendingMonitoringIntent,
  readPendingMonitoringIntent,
} from './deployWorkbenchState';
import {
  createMonitoringTarget,
  getMonitoringTargetList,
  probeMonitoringTarget,
  type MonitoringTargetRow,
} from '../../observability/api';

export type { TaskMonitoringOutcome } from './DeployTaskDetailPanels';

type MonitoringEnrollArgs = {
  hostId: number;
  hostIp: string;
  hostname: string;
  businessScopeId: number;
  port: number;
  metricsPath: string;
};

async function findExistingMonitoringTarget(
  hostId: number,
  endpoint: string,
  canViewMonitoring: boolean,
): Promise<MonitoringTargetRow | undefined> {
  if (!canViewMonitoring) return undefined;
  try {
    const listResp = await getMonitoringTargetList(undefined, true, hostId);
    return (listResp.items || []).find(
      (item) => item.hostId === hostId && item.endpoint === endpoint,
    );
  } catch {
    return undefined;
  }
}

async function runTargetHealthProbe(args: {
  taskId: number;
  targetId: number;
  endpoint: string;
  hostIp: string;
  hostname: string;
}): Promise<TaskMonitoringOutcome & { taskId: number }> {
  try {
    const probeResp = await probeMonitoringTarget(args.targetId);
    const isUp = probeResp.healthStatus === 'up' || probeResp.status === 'online';
    return {
      taskId: args.taskId,
      status: isUp ? 'up' : 'probe-failed',
      targetId: args.targetId,
      endpoint: args.endpoint,
      hostIp: args.hostIp,
      hostname: args.hostname,
      error: isUp ? undefined : probeResp.lastError,
    };
  } catch (probeErr) {
    return {
      taskId: args.taskId,
      status: 'probe-failed',
      targetId: args.targetId,
      endpoint: args.endpoint,
      hostIp: args.hostIp,
      hostname: args.hostname,
      error: probeErr instanceof Error ? probeErr.message : undefined,
    };
  }
}

function computeHostDagStepMaps(
  activeHostId: number | undefined,
  steps: DeployTaskStepRow[] | undefined,
): {
  stepRuntimeByCode: Record<string, DagStepRuntimeInfo>;
  stepIdByCode: Record<string, number>;
} {
  const stepRuntimeByCode: Record<string, DagStepRuntimeInfo> = {};
  const stepIdByCode: Record<string, number> = {};
  if (!activeHostId) {
    return { stepRuntimeByCode, stepIdByCode };
  }
  const hostSteps = (steps ?? []).filter((step) => step.taskHostId === activeHostId);
  for (const step of hostSteps) {
    const startMs = step.startedAt ? Date.parse(step.startedAt) : Number.NaN;
    const endMs = step.finishedAt ? Date.parse(step.finishedAt) : Number.NaN;
    const durationSec =
      Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
        ? Math.max(0, Math.round((endMs - startMs) / 1000))
        : undefined;
    stepRuntimeByCode[step.stepKey] = {
      status: step.status,
      durationSec,
      attemptNo: step.attemptNo,
    };
    stepIdByCode[step.stepKey] = step.id;
  }
  return { stepRuntimeByCode, stepIdByCode };
}

function ExecutionHostTraceDetails({
  host,
  t,
}: Readonly<{
  host: DeployTaskHostRow;
  t: TFunction;
}>) {
  const traceRows = buildTraceRows(host);
  const errText = host.errorMessage ? resolveDeployMessage(t, host.errorMessage) : '';
  if (!errText && traceRows.length === 0) return null;
  return (
    <Space direction="vertical" size={12} className="ops-full-width">
      {errText ? <Alert type="error" content={errText} closable={false} /> : null}
      {traceRows.length > 0 ? (
        <Timeline>
          {traceRows.map((tr) => (
            <Timeline.Item
              key={tr.traceKey}
              dotColor="arcoblue"
              label={tr.at ? formatDateTime(tr.at) : '-'}
            >
              <Space size={6} wrap>
                {tr.phase ? <Tag size="small">{tr.phase}</Tag> : null}
                <Typography.Text>{resolveDeployMessage(t, tr.message)}</Typography.Text>
              </Space>
            </Timeline.Item>
          ))}
        </Timeline>
      ) : null}
    </Space>
  );
}

function TaskHostExecutionTableCard({
  hosts,
  hostSummaryItems,
  columns,
  onSelectHost,
  onRetry,
}: Readonly<{
  hosts: DeployTaskHostRow[] | undefined;
  hostSummaryItems: Array<{ key: string; label: string; value: number }>;
  columns: ColumnProps<DeployTaskHostRow>[];
  onSelectHost: (hostId: number) => void;
  onRetry: () => void;
}>) {
  const { t } = useTranslation();
  const hasUnknown = hasRemoteUnknown(
    'deploy',
    (hosts || []).map((item) => item.status),
  );
  return (
    <Card className="page-panel system-list__table-card">
      <Space direction="vertical" size={12} className="ops-full-width">
        <div className="deploy-page__section-top">
          <Space direction="vertical" size={2}>
            <Typography.Text className="ops-text-strong">
              {t('business.deploy.task.hostExecutionTitle')}
            </Typography.Text>
            <Typography.Text type="secondary">
              {t('business.deploy.task.hostSummaryHint')}
            </Typography.Text>
          </Space>
        </div>
        {hasUnknown ? (
          <Alert type="warning" content={t('business.shared.taskStatus.unknownHint')} closable={false} />
        ) : null}
        <div className="deploy-page__host-summary">
          {hostSummaryItems.map((item) => (
            <div key={item.key} className="deploy-page__host-summary-item">
              <span className="deploy-page__host-summary-label">{item.label}</span>
              <span className="deploy-page__host-summary-value">{item.value}</span>
            </div>
          ))}
        </div>
        <AsyncContentState
          loading={false}
          error={null}
          empty={!hosts?.length}
          emptyText={t('business.deploy.task.hostEmpty')}
          failedText={t('common.loadFailedDesc')}
          onRetry={onRetry}
        >
          <AppTable
            rowKey="id"
            className="system-list__table"
            columns={columns}
            data={hosts}
            onRow={(record) => ({
              onClick: () => onSelectHost(record.id),
            })}
            pagination={buildStandardPagination(t, { pageSize: 50 })}
          />
        </AsyncContentState>
      </Space>
    </Card>
  );
}

function toEnrollFailureOutcome(
  taskId: number,
  endpoint: string,
  args: MonitoringEnrollArgs,
  enrollErr: unknown,
): TaskMonitoringOutcome & { taskId: number } {
  return {
    taskId,
    status: 'enroll-failed',
    endpoint,
    hostIp: args.hostIp,
    hostname: args.hostname,
    error: enrollErr instanceof Error ? enrollErr.message : undefined,
  };
}

async function executeMonitoringEnrollment(options: {
  taskId: number;
  args: MonitoringEnrollArgs;
  canViewMonitoring: boolean;
  canProbeMonitoring: boolean;
  isCurrentTask: () => boolean;
}): Promise<(TaskMonitoringOutcome & { taskId: number }) | null> {
  const { taskId, args, canViewMonitoring, canProbeMonitoring, isCurrentTask } = options;
  const endpoint = `http://${args.hostIp}:${args.port}`;
  const metricsPath = args.metricsPath || '/metrics';
  try {
    let target = await findExistingMonitoringTarget(args.hostId, endpoint, canViewMonitoring);
    if (!isCurrentTask()) return null;
    target ??= await createMonitoringTarget({
      businessScopeId: args.businessScopeId > 0 ? args.businessScopeId : undefined,
      hostId: args.hostId,
      targetType: 'host',
      targetName: args.hostname || args.hostIp,
      endpoint,
      metricsPath,
    });
    if (!isCurrentTask()) return null;
    const resolvedEndpoint = target.endpoint || endpoint;
    if (!canProbeMonitoring) {
      return {
        taskId,
        status: 'probe-failed',
        targetId: target.id,
        endpoint: resolvedEndpoint,
        hostIp: args.hostIp,
        hostname: args.hostname,
      };
    }
    const outcome = await runTargetHealthProbe({
      taskId,
      targetId: target.id,
      endpoint: resolvedEndpoint,
      hostIp: args.hostIp,
      hostname: args.hostname,
    });
    return isCurrentTask() ? outcome : null;
  } catch (enrollErr) {
    return isCurrentTask() ? toEnrollFailureOutcome(taskId, endpoint, args, enrollErr) : null;
  }
}

async function loadExistingHostMonitoringOutcome(
  taskId: number,
  returnHost: DeployTaskHostRow,
): Promise<(TaskMonitoringOutcome & { taskId: number }) | null> {
  try {
    const resp = await getMonitoringTargetList(undefined, true, returnHost.hostId);
    const existing = (resp.items || []).find((item) => item.hostId === returnHost.hostId);
    if (!existing) return null;
    const isUp = existing.healthStatus === 'up' || existing.status === 'online';
    return {
      taskId,
      status: isUp ? 'up' : 'probe-failed',
      targetId: existing.id,
      endpoint: existing.endpoint,
      hostIp: returnHost.hostIp || existing.hostIp || '',
      hostname: returnHost.hostname || existing.hostName || existing.targetName || '',
      error: existing.lastError,
    };
  } catch {
    return null;
  }
}

function clearBusyTaskState(
  setter: Dispatch<SetStateAction<number | null>>,
  taskId: number,
) {
  setter((prev) => (prev === taskId ? null : prev));
}

function resolveTaskScopedOutcome(
  outcome: (TaskMonitoringOutcome & { taskId: number }) | null,
  taskId: number | undefined,
): (TaskMonitoringOutcome & { taskId: number }) | null {
  return outcome && taskId !== undefined && outcome.taskId === taskId ? outcome : null;
}

function canRetryMonitoringOutcome(
  canProbeMonitoring: boolean,
  outcome: (TaskMonitoringOutcome & { taskId: number }) | null,
): outcome is TaskMonitoringOutcome & {
  taskId: number;
  status: 'probe-failed' | 'up';
  targetId: number;
  endpoint: string;
  hostIp: string;
  hostname: string;
} {
  return Boolean(
    canProbeMonitoring &&
      outcome &&
      (outcome.status === 'probe-failed' || outcome.status === 'up'),
  );
}

function buildOneClickEnrollArgs(
  task: DeployTaskRow | null,
  returnHost: DeployTaskHostRow | undefined,
  activeOutcomeStatus: TaskMonitoringOutcome['status'] | undefined,
  lastArgs: ({ taskId: number } & MonitoringEnrollArgs) | null,
): MonitoringEnrollArgs | null {
  if (!task) return null;
  if (activeOutcomeStatus === 'enroll-failed' && lastArgs?.taskId === task.id) {
    const { hostId, hostIp, hostname, businessScopeId, port, metricsPath } = lastArgs;
    return { hostId, hostIp, hostname, businessScopeId, port, metricsPath };
  }
  if (!returnHost || returnHost.hostId <= 0 || !returnHost.hostIp) return null;
  return {
    hostId: returnHost.hostId,
    hostIp: returnHost.hostIp,
    hostname: returnHost.hostname || returnHost.hostIp,
    businessScopeId: task.businessScopeId || 0,
    port: 9100,
    metricsPath: '/metrics',
  };
}

function useAutoTaskMonitoringSync(options: {
  task: DeployTaskRow | null;
  returnHost: DeployTaskHostRow | undefined;
  canCreateMonitoring: boolean;
  canViewMonitoring: boolean;
  enrollAndProbeMonitoring: (taskId: number, args: MonitoringEnrollArgs) => Promise<void>;
  setMonitoringOutcome: Dispatch<
    SetStateAction<(TaskMonitoringOutcome & { taskId: number }) | null>
  >;
}) {
  const {
    task,
    returnHost,
    canCreateMonitoring,
    canViewMonitoring,
    enrollAndProbeMonitoring,
    setMonitoringOutcome,
  } = options;
  const handledMonitoringTaskRef = useRef<number | null>(null);

  useEffect(() => {
    if (task?.status !== 'success' || handledMonitoringTaskRef.current === task.id) return;
    const intent = readPendingMonitoringIntent(task.id);
    if (intent && canCreateMonitoring) {
      handledMonitoringTaskRef.current = task.id;
      clearPendingMonitoringIntent(task.id);
      queueMicrotask(() => {
        void enrollAndProbeMonitoring(task.id, intent);
      });
      return;
    }
    if (!canViewMonitoring || !returnHost || returnHost.hostId <= 0) return;
    handledMonitoringTaskRef.current = task.id;
    let active = true;
    void loadExistingHostMonitoringOutcome(task.id, returnHost).then((outcome) => {
      if (active && outcome) setMonitoringOutcome(outcome);
    });
    return () => {
      active = false;
    };
  }, [
    canCreateMonitoring,
    canViewMonitoring,
    enrollAndProbeMonitoring,
    returnHost,
    setMonitoringOutcome,
    task,
  ]);
}

function useTaskMonitoringController(options: {
  task: DeployTaskRow | null;
  returnHost: DeployTaskHostRow | undefined;
  canViewMonitoring: boolean;
  canCreateMonitoring: boolean;
  canProbeMonitoring: boolean;
}) {
  const { task, returnHost, canViewMonitoring, canCreateMonitoring, canProbeMonitoring } = options;
  const [monitoringOutcome, setMonitoringOutcome] = useState<
    (TaskMonitoringOutcome & { taskId: number }) | null
  >(null);
  const [monitoringActionBusyTaskId, setMonitoringActionBusyTaskId] = useState<number | null>(null);
  const currentTaskIdRef = useRef<number>(0);
  const lastMonitoringArgsRef = useRef<({ taskId: number } & MonitoringEnrollArgs) | null>(null);

  useEffect(() => {
    currentTaskIdRef.current = task?.id ?? 0;
  }, [task?.id]);

  const activeMonitoringOutcome = resolveTaskScopedOutcome(monitoringOutcome, task?.id);
  const monitoringActionBusy = Boolean(task && monitoringActionBusyTaskId === task.id);

  const enrollAndProbeMonitoring = useCallback(
    async (taskId: number, args: MonitoringEnrollArgs) => {
      lastMonitoringArgsRef.current = { taskId, ...args };
      setMonitoringActionBusyTaskId(taskId);
      setMonitoringOutcome({
        taskId,
        status: 'enrolling',
        endpoint: `http://${args.hostIp}:${args.port}`,
      });
      try {
        const outcome = await executeMonitoringEnrollment({
          taskId,
          args,
          canViewMonitoring,
          canProbeMonitoring,
          isCurrentTask: () => currentTaskIdRef.current === taskId,
        });
        if (outcome) setMonitoringOutcome(outcome);
      } finally {
        clearBusyTaskState(setMonitoringActionBusyTaskId, taskId);
      }
    },
    [canProbeMonitoring, canViewMonitoring],
  );

  const handleRetryMonitoringProbe = useCallback(async () => {
    if (!canRetryMonitoringOutcome(canProbeMonitoring, activeMonitoringOutcome)) return;
    const { taskId, targetId, endpoint, hostIp, hostname } = activeMonitoringOutcome;
    setMonitoringActionBusyTaskId(taskId);
    try {
      const outcome = await runTargetHealthProbe({
        taskId,
        targetId,
        endpoint,
        hostIp,
        hostname,
      });
      if (currentTaskIdRef.current === taskId) setMonitoringOutcome(outcome);
    } finally {
      clearBusyTaskState(setMonitoringActionBusyTaskId, taskId);
    }
  }, [activeMonitoringOutcome, canProbeMonitoring]);

  const handleOneClickEnrollMonitoring = useCallback(() => {
    const nextArgs = buildOneClickEnrollArgs(
      task,
      returnHost,
      activeMonitoringOutcome?.status,
      lastMonitoringArgsRef.current,
    );
    if (task && nextArgs) {
      void enrollAndProbeMonitoring(task.id, nextArgs);
    }
  }, [activeMonitoringOutcome?.status, enrollAndProbeMonitoring, returnHost, task]);

  useAutoTaskMonitoringSync({
    task,
    returnHost,
    canCreateMonitoring,
    canViewMonitoring,
    enrollAndProbeMonitoring,
    setMonitoringOutcome,
  });

  return {
    activeMonitoringOutcome,
    monitoringActionBusy,
    handleRetryMonitoringProbe,
    handleOneClickEnrollMonitoring,
  };
}

function resolveTaskDagCheck(
  templateId: number | undefined,
  taskTemplate: DeployTemplateRow | null,
) {
  if (!templateId || !taskTemplate || taskTemplate.id !== templateId) return null;
  if (!taskTemplate.steps || taskTemplate.steps.length === 0) return null;
  return analyzeTemplateDag(taskTemplate.steps);
}

function resolveActiveHostForDag(
  hosts: DeployTaskHostRow[] | undefined,
  requestedHostId: string | null,
): DeployTaskHostRow | undefined {
  const list = hosts ?? [];
  if (list.length === 0) return undefined;
  return (
    list.find((host) => String(host.id) === requestedHostId) ??
    list.find((host) => host.status === 'failed') ??
    list[0]
  );
}

function resolveActiveDagStepIndex(
  taskDagCheck: ReturnType<typeof analyzeTemplateDag> | null,
  selectedStepId: string | null,
  stepIdByCode: Record<string, number>,
): number | null {
  if (!taskDagCheck || !selectedStepId) return null;
  const matchedCode = Object.entries(stepIdByCode).find(
    ([, stepId]) => String(stepId) === selectedStepId,
  )?.[0];
  if (!matchedCode) return null;
  const node = taskDagCheck.nodes.find((item) => item.code === matchedCode);
  return node ? node.index : null;
}

function resolveReturnHost(
  hosts: DeployTaskHostRow[] | undefined,
  originHostParam: number,
): DeployTaskHostRow | undefined {
  const list = hosts ?? [];
  if (originHostParam > 0) {
    const matched = list.find((host) => host.hostId === originHostParam);
    if (matched) return matched;
  }
  if (list.length === 1 && list[0].hostId > 0) {
    return list[0];
  }
  return undefined;
}

function buildFailedHostSearchParams(
  currentParams: URLSearchParams,
  host: DeployTaskHostRow,
  steps: DeployTaskStepRow[] | undefined,
): URLSearchParams {
  const failedStep = (steps ?? [])
    .filter((step) => step.taskHostId === host.id && step.status === 'failed')
    .sort((a, b) => a.stepOrder - b.stepOrder || a.id - b.id)[0];
  const next = new URLSearchParams(currentParams);
  next.set('host', String(host.id));
  next.set('attempt', failedStep && failedStep.attemptNo > 0 ? String(failedStep.attemptNo) : 'all');
  if (failedStep) {
    next.set('step', String(failedStep.id));
  } else {
    next.delete('step');
  }
  next.set('stream', 'stderr');
  next.set('firstError', '1');
  return next;
}

function scrollWorkbenchIntoView(sectionEl: HTMLDivElement | null) {
  const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  sectionEl?.scrollIntoView?.({
    behavior: reducedMotion ? 'auto' : 'smooth',
    block: 'start',
  });
}

const ACTIVE_STREAM_TASK_STATUSES = new Set([
  'pending',
  'running',
  'pause_requested',
  'cancel_requested',
]);

function useTaskTemplateAndRollbackIds(task: DeployTaskRow | null) {
  const [rollbackChild, setRollbackChild] = useState<{ taskId: number; id: number } | null>(null);
  const [taskTemplate, setTaskTemplate] = useState<DeployTemplateRow | null>(null);

  // Resolve the derived rollback task through the scoped endpoint so the link is
  // only shown for a task the current reader may already see.
  useEffect(() => {
    const taskId = task?.id;
    if (!taskId || (task?.status !== 'success' && task?.status !== 'failed')) return;
    let cancelled = false;
    void getDeployRollbackTask(taskId)
      .then((rollback) => {
        if (!cancelled) setRollbackChild({ taskId, id: rollback.id });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [task?.id, task?.status]);

  // Load template steps for orchestrated DAG tasks so the execution flowchart
  // mirrors the template DAG with live per-step status and duration badges.
  useEffect(() => {
    const templateId = task?.templateId;
    if (!templateId || templateId <= 0) return;
    let cancelled = false;
    void getDeployTemplateDetail(templateId)
      .then((detail) => {
        if (!cancelled) setTaskTemplate(detail);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [task?.templateId]);

  const rollbackChildId =
    rollbackChild && task && rollbackChild.taskId === task.id ? rollbackChild.id : null;

  return { taskTemplate, rollbackChildId };
}

export default function DeployTaskDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [detailSearchParams, setDetailSearchParams] = useSearchParams();
  const { t } = useTranslation();
  const { hasPerm, isAdmin } = usePermission();
  const [form] = Form.useForm<MarkResultFormValues>();
  const [startForm] = Form.useForm<StartDeployTaskPayload>();
  const { task, error, loading, stale: detailStale, loadData, deny } = useDeployTaskSnapshot(
    id ? Number(id) : undefined,
  );
  const [selectedHost, setSelectedHost] = useState<DeployTaskHostRow | null>(null);
  const [visible, setVisible] = useState(false);
  const [startVisible, setStartVisible] = useState(false);
  const [previewRequest, setPreviewRequest] = useState<{
    taskId: number;
    payload: StartDeployTaskPayload;
  } | null>(null);
  const [commandConflictTaskId, setCommandConflictTaskId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [startSubmitting, setStartSubmitting] = useState(false);
  const [credentials, setCredentials] = useState<DeployCredentialRow[]>([]);

  const canMark = hasPerm('business:deploy:task:mark-result');
  const canStart = hasPerm('business:deploy:task:start');
  const canCancel = hasPerm('business:deploy:task:cancel');
  const canPause = hasPerm('business:deploy:task:pause');
  const canResume = hasPerm('business:deploy:task:resume');
  const canRetry = hasPerm('business:deploy:task:retry');
  const canRollback = hasPerm('business:deploy:task:rollback');
  const canUpdate = hasPerm('business:deploy:task:update');
  const canDelete = hasPerm('business:deploy:task:delete');
  const canListCredentials = hasPerm('business:deploy:credential:list');
  const canOpenServiceCatalog = hasPerm('business:service:list') || hasPerm('business:service:view');
  const canViewCmdbHost = hasPerm('business:cmdb:host:detail');
  const canViewMonitoring = hasPerm('business:observability:metric_source:view');
  const canCreateMonitoring = hasPerm('business:observability:metric_source:create');
  const canProbeMonitoring = hasPerm('business:observability:metric_source:update');
  const workbenchSectionRef = useRef<HTMLDivElement | null>(null);

  const closeResultModal = useCallback(() => {
    setVisible(false);
    setSelectedHost(null);
    form.resetFields();
  }, [form]);

  const closeStartModal = useCallback(() => {
    setStartVisible(false);
    startForm.resetFields();
  }, [startForm]);

  useEffect(() => {
    let disposed = false;
    queueMicrotask(() => {
      if (disposed) return;
      // Clear modal copies and selections when the task loses current access.
      if (!task) {
        closeResultModal();
        closeStartModal();
        setPreviewRequest(null);
        setCredentials([]);
      } else if (selectedHost && !task.hosts?.some((host) => host.id === selectedHost.id)) {
        closeResultModal();
      }
    });
    return () => {
      disposed = true;
    };
  }, [task, selectedHost, closeResultModal, closeStartModal]);

  const streamActive = Boolean(task && ACTIVE_STREAM_TASK_STATUSES.has(task.status));
  const streamConnected = useDeployTaskStream(
    task?.id,
    streamActive,
    () => {
      void loadData({ silent: true });
    },
    deny,
  );

  const shouldPollFallback = streamActive && (!streamConnected || detailStale);
  useVisibilityPolling(() => loadData({ silent: true }), {
    enabled: shouldPollFallback,
    intervalMs: 5000,
  });

  const { taskTemplate, rollbackChildId } = useTaskTemplateAndRollbackIds(task);

  const taskDagCheck = useMemo(
    () => resolveTaskDagCheck(task?.templateId, taskTemplate),
    [task?.templateId, taskTemplate],
  );

  const activeHostForDag = useMemo(
    () => resolveActiveHostForDag(task?.hosts, detailSearchParams.get('host')),
    [detailSearchParams, task?.hosts],
  );

  const { stepRuntimeByCode, stepIdByCode } = useMemo(
    () => computeHostDagStepMaps(activeHostForDag?.id, task?.steps),
    [activeHostForDag?.id, task?.steps],
  );

  const activeDagStepIndex = useMemo(
    () => resolveActiveDagStepIndex(taskDagCheck, detailSearchParams.get('step'), stepIdByCode),
    [detailSearchParams, stepIdByCode, taskDagCheck],
  );

  const handleSelectDagStep = useCallback(
    (stepCode: string) => {
      const stepId = stepIdByCode[stepCode];
      if (!stepId || !activeHostForDag) return;
      const next = new URLSearchParams(detailSearchParams);
      next.set('host', String(activeHostForDag.id));
      next.set('step', String(stepId));
      next.delete('firstError');
      setDetailSearchParams(next, { replace: true });
    },
    [activeHostForDag, detailSearchParams, setDetailSearchParams, stepIdByCode],
  );

  const handleLocateFailedHost = useCallback(
    (host: DeployTaskHostRow) => {
      const next = buildFailedHostSearchParams(detailSearchParams, host, task?.steps);
      setDetailSearchParams(next, { replace: true });
      scrollWorkbenchIntoView(workbenchSectionRef.current);
    },
    [detailSearchParams, setDetailSearchParams, task?.steps],
  );

  const originHostParam = Number(detailSearchParams.get('originHostId') || 0);
  const returnHost = useMemo(
    () => resolveReturnHost(task?.hosts, originHostParam),
    [originHostParam, task?.hosts],
  );

  const hasValidServiceLink = Boolean(
    canOpenServiceCatalog && task && task.serviceId > 0 && task.serviceInstanceId > 0,
  );
  const justAccepted = detailSearchParams.get('accepted') === '1';

  const {
    activeMonitoringOutcome,
    monitoringActionBusy,
    handleRetryMonitoringProbe,
    handleOneClickEnrollMonitoring,
  } = useTaskMonitoringController({
    task,
    returnHost,
    canViewMonitoring,
    canCreateMonitoring,
    canProbeMonitoring,
  });

  const handleRollbackTask = async () => {
    if (!task || !canRollback) return;
    setSubmitting(true);
    try {
      const draft = await apiRequest<DeployTaskRow>({ url: `/business/deploy/tasks/${task.id}/rollback`, method: 'post' });
      navigate(`/business/deploy/task?editId=${draft.id}`);
    } catch (rollbackError) {
      if (isForbiddenRequestError(rollbackError)) deny();
      Message.error(isRequestError(rollbackError) && rollbackError.messageKey ? t(rollbackError.messageKey) : t('business.deploy.task.rollbackFailed'));
    } finally { setSubmitting(false); }
  };

  const heroStats = useMemo(
    () => [
      { key: 'total', label: t('business.deploy.task.hostTotal'), value: task?.hosts?.length || 0 },
      {
        key: 'success',
        label: t('business.deploy.task.status.success'),
        value: task?.hosts?.filter((item) => item.status === 'success').length || 0,
      },
      {
        key: 'failed',
        label: t('business.deploy.task.status.failed'),
        value: task?.hosts?.filter((item) => item.status === 'failed').length || 0,
      },
    ],
    [task, t],
  );

  const templateParamItems = useMemo(
    () =>
      Object.entries(task?.templateParams || {}).map(([key, value]) => ({
        label: TEMPLATE_PARAM_LABEL_MAP[key] ? t(TEMPLATE_PARAM_LABEL_MAP[key]) : key,
        value: String(value),
      })),
    [t, task],
  );

  const hostSummaryItems = useMemo(() => {
    const summary = summarizeTaskStatuses('deploy', (task?.hosts || []).map((item) => item.status));
    return [
      { key: 'pending', label: t('business.deploy.task.hostStatus.pending'), value: summary.pending },
      { key: 'running', label: t('business.deploy.task.hostStatus.running'), value: summary.running },
      { key: 'success', label: t('business.deploy.task.hostStatus.success'), value: summary.succeeded },
      { key: 'failed', label: t('business.deploy.task.hostStatus.failed'), value: summary.failed },
      { key: 'skipped', label: t('business.deploy.task.hostStatus.skipped'), value: summary.canceled },
      { key: 'retryable', label: t(taskStatusLabelKey('retryable')), value: summary.retryable },
      { key: 'unknown', label: t(taskStatusLabelKey('unknown')), value: summary.unknown },
    ];
  }, [task, t]);

  const taskFlowItems = useMemo(() => {
    const activeTaskStatus = (task?.status || 'draft') as DeployTaskStatus;
    return taskStatusFlow.map((item) => ({
      ...item,
      active: item.key === activeTaskStatus,
      reached: isTaskStatusReached(item.key, activeTaskStatus),
    }));
  }, [task]);

  const {
    canStartTask,
    canCancelTask,
    canPauseTask,
    canResumeTask,
    canRetryTask,
    canEditTask,
    canDeleteTask,
  } = resolveTaskActionPermissions(task, {
    canStart,
    canCancel,
    canPause,
    canResume,
    canRetry,
    canUpdate,
    canDelete,
  });

  const openResult = (row: DeployTaskHostRow) => {
    setSelectedHost(row);
    form.resetFields();
    form.setFieldsValue({ stdout: '', stderr: '', errorMessage: '' });
    setVisible(true);
  };

  const submitResult = useCallback(
    async (
      host: DeployTaskHostRow,
      payload: {
        status: 'success' | 'failed' | 'skipped';
        stdout?: string;
        stderr?: string;
        errorMessage?: string;
      },
    ) => {
      setSubmitting(true);
      try {
        await markDeployHostResult(host.id, {
          ...payload,
          executionVersion: host.executionVersion,
          remoteAttemptId: host.remoteAttemptId,
        });
        Message.success(t(host.remoteAttemptId ? 'business.deploy.taskHost.confirmRemoteStoppedSuccess' : 'business.deploy.task.markSuccess'));
        closeResultModal();
        await loadData();
      } finally {
        setSubmitting(false);
      }
    },
    [closeResultModal, loadData, t],
  );

  const handleSubmit = async () => {
    if (!selectedHost) return;
    let values: MarkResultFormValues;
    try {
      values = await form.validate();
    } catch {
      return;
    }
    await submitResult(selectedHost, { status: 'failed', ...values });
  };

  const handleStart = useCallback(
    (payload?: StartDeployTaskPayload) => {
      if (!task) {
        return;
      }
      setPreviewRequest({ taskId: task.id, payload: payload || {} });
      closeStartModal();
    },
    [closeStartModal, task],
  );

  const openStart = useCallback(() => {
    if (!task) {
      return;
    }
    if (task.executorType !== 'ssh') {
      handleStart();
      return;
    }
    startForm.resetFields();
    setStartVisible(true);
    if (canListCredentials) {
      void getDeployCredentialList()
        .then(setCredentials)
        .catch(() => setCredentials([]));
    } else {
      setCredentials([]);
    }
  }, [canListCredentials, handleStart, startForm, task]);

  const submitStart = useCallback(async () => {
    const values = await startForm.validate();
    const trimmedFingerprint = (values.hostFingerprint || '').trim();
    const payload: StartDeployTaskPayload = {
      ...values,
      hostFingerprint: trimmedFingerprint || undefined,
      autoPinHostKey: !trimmedFingerprint,
    };
    setStartSubmitting(true);
    try {
      handleStart(payload);
    } finally {
      setStartSubmitting(false);
    }
  }, [handleStart, startForm]);

  const handleCancelTask = useCallback(async () => {
    if (!task) {
      return;
    }
    setSubmitting(true);
    try {
      setCommandConflictTaskId(null);
      await cancelDeployTask(task.id, task.stateVersion);
      Message.success(t('business.deploy.task.cancelSuccess'));
      await loadData();
    } catch (error) {
      if (!isDeployTaskCommandConflict(error)) throw error;
      setCommandConflictTaskId(task.id);
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }, [loadData, t, task]);

  const handleTaskControl = useCallback(
    async (action: 'pause' | 'resume' | 'retry') => {
      if (!task) return;
      setSubmitting(true);
      try {
        const controls = {
          pause: pauseDeployTask,
          resume: resumeDeployTask,
          retry: retryDeployTask,
        };
        setCommandConflictTaskId(null);
        await controls[action](task.id, task.stateVersion);
        Message.success(t(`business.deploy.task.${action}Success`));
        await loadData();
      } catch (error) {
        if (!isDeployTaskCommandConflict(error)) throw error;
        setCommandConflictTaskId(task.id);
        await loadData();
      } finally {
        setSubmitting(false);
      }
    },
    [loadData, t, task],
  );

  const handleDeleteTask = useCallback(async () => {
    if (!task) {
      return;
    }
    setSubmitting(true);
    try {
      await deleteDeployTask(task.id);
      Message.success(t('common.deleteSuccess'));
      navigate('/business/deploy/task');
    } finally {
      setSubmitting(false);
    }
  }, [navigate, t, task]);

  const columns = buildTaskHostColumns({
    t,
    canMark,
    canViewCmdbHost,
    submitting,
    submitResult,
    openResult,
  });

  const loadErrorState = renderLoadErrorState({ loading, error, t, loadData });
  if (loadErrorState) {
    return loadErrorState;
  }
  if (!task) {
    return (
      <PageContainer>
        <PageNotFound />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <TaskDetailHeader
        task={task}
        streamConnected={streamConnected && !detailStale}
        returnHost={returnHost}
        canViewCmdbHost={canViewCmdbHost}
        t={t}
        navigate={navigate}
      />
      <Space direction="vertical" size={16} className="system-page-template">
        {commandConflictTaskId === task.id && <Alert type="warning" role="status" content={t('business.deploy.task.commandConflict')} />}
        <TaskExecutionOutcomeCard
          task={task}
          t={t}
          detailStale={detailStale}
          justAccepted={justAccepted}
          returnHost={returnHost}
          canViewCmdbHost={canViewCmdbHost}
          canViewMonitoring={canViewMonitoring}
          canCreateMonitoring={canCreateMonitoring}
          canProbeMonitoring={canProbeMonitoring}
          hasValidServiceLink={hasValidServiceLink}
          monitoringOutcome={activeMonitoringOutcome}
          monitoringActionBusy={monitoringActionBusy}
          onRefresh={() => void loadData()}
          onLocateFailedHost={handleLocateFailedHost}
          onEnrollMonitoring={handleOneClickEnrollMonitoring}
          onRetryMonitoringProbe={() => void handleRetryMonitoringProbe()}
        />
        <TaskOverviewCard
          task={task}
          t={t}
          navigate={navigate}
          heroStats={heroStats}
          taskFlowItems={taskFlowItems}
          canEditTask={canEditTask}
          canStartTask={canStartTask}
          canCancelTask={canCancelTask}
          canPauseTask={canPauseTask}
          canResumeTask={canResumeTask}
          canRetryTask={canRetryTask}
          canDeleteTask={canDeleteTask}
          startSubmitting={startSubmitting}
          submitting={submitting}
          openStart={openStart}
          handleCancelTask={handleCancelTask}
          handlePauseTask={() => void handleTaskControl('pause')}
          handleResumeTask={() => void handleTaskControl('resume')}
          handleRetryTask={() => void handleTaskControl('retry')}
          canRollbackTask={canRollback && ['success', 'failed'].includes(task.status)}
          handleRollbackTask={() => { void handleRollbackTask(); }}
          handleDeleteTask={handleDeleteTask}
        />
        {taskDagCheck && taskDagCheck.nodes.length > 0 ? (
          <Card className="page-panel">
            <TemplateDagCanvas
              dagCheck={taskDagCheck}
              readOnly
              activeStepIndex={activeDagStepIndex}
              stepRuntimeByCode={stepRuntimeByCode}
              onSelectStepCode={handleSelectDagStep}
            />
          </Card>
        ) : null}
        <div ref={workbenchSectionRef}>
          <Card className="page-panel">
            <DeployExecutionWorkbench
              key={task.id}
              task={task}
              stale={detailStale || (streamActive && !streamConnected)}
              renderHost={(host) => <ExecutionHostTraceDetails host={host} t={t} />}
            />
          </Card>
        </div>
        <TaskHostExecutionTableCard
          hosts={task.hosts}
          hostSummaryItems={hostSummaryItems}
          columns={columns}
          onSelectHost={(hostId) => {
            const next = new URLSearchParams(detailSearchParams);
            next.set('host', String(hostId));
            next.delete('step');
            next.delete('firstError');
            setDetailSearchParams(next, { replace: true });
          }}
          onRetry={() => void loadData()}
        />
        <Card className="page-panel">
          <Descriptions column={2} data={buildTaskDetailItems(task, t, canOpenServiceCatalog, rollbackChildId)} />
        </Card>
        <TemplateParamsCard t={t} items={templateParamItems} />
      </Space>
      {detailStale ? <output>{t('business.deploy.task.refreshStale')}</output> : null}
      <MarkResultModal
          confirmRemote={Boolean(selectedHost?.remoteAttemptId)}
        visible={visible}
        t={t}
        form={form}
        submitting={submitting}
        onClose={closeResultModal}
        onSubmit={handleSubmit}
      />
      {previewRequest && <DeployTaskPreview key={`${previewRequest.taskId}:${JSON.stringify(previewRequest.payload)}`} taskId={previewRequest.taskId} taskStateVersion={task.stateVersion} payload={previewRequest.payload} canStart={canStart} onClose={() => setPreviewRequest(null)} onStarted={async () => { setPreviewRequest(null); Message.success(t('business.deploy.task.startSuccess')); await loadData(); }} />}
      <StartSshModal
        visible={startVisible}
        t={t}
        form={startForm}
        credentials={credentialsForTask(credentials, task.businessScopeId, isAdmin)}
        startSubmitting={startSubmitting}
        onClose={closeStartModal}
        onSubmit={submitStart}
      />
    </PageContainer>
  );
}
