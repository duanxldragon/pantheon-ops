import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import type { TFunction } from 'i18next';
import {
  Alert,
  Form,
  Message,
  Space,
} from '@arco-design/web-react';
import {
  GovernanceSummaryBar,
  PageContainer,
  PageError,
  PageLoading,
} from '../../../components';
import { parseAlertKeywordDeepLink } from './observabilityDeepLink';
import { usePermission } from '@duanxldragon/pantheon-base-ui';
import {
  ackAlertEvent,
  closeAlertEvent,
  createAlertRule,
  createNotificationChannel,
  getAlertEventDetail,
  getAlertEventList,
  getAlertRuleList,
  getDatasourceList,
  getNotificationChannelList,
  resolveAlertEvent,
  silenceAlertEvent,
  testNotificationChannel,
  updateAlertRule,
  updateNotificationChannel,
  type AlertEventRow,
  type AlertRulePayload,
  type AlertRuleRow,
  type DatasourceRow,
  type NotificationChannelPayload,
  type NotificationChannelRow,
} from './api';
import '../../../assets/list-page.css';
import {
  AlertChannelFormModal,
  AlertEventDetailDrawer,
  AlertRuleFormModal,
  AlertTabs,
} from './AlertCenterPanels';
import {
  ALERT_PAGE_SIZE,
  buildChannelColumns,
  buildChannelConfig,
  buildEventColumns,
  buildRuleColumns,
  buildTroubleshootWindow,
  channelTypeConfig,
  configNumber,
  configRecipients,
  configString,
  effectiveEventStatus,
  extractEventLabels,
  extractServiceLabel,
  formatTriggerValue,
  loadDispositions,
  saveDispositions,
  type AlertDispositionAction,
  type AlertDispositionEntry,
  type ChannelFormValues,
  type DispositionMap,
  type RuleFormValues,
} from './alertCenterColumns';

function deriveSelectedEventContext(
  selectedEvent: AlertEventRow | null,
  ruleById: Map<number, AlertRuleRow>,
  dispositions: DispositionMap,
) {
  if (!selectedEvent) {
    return { labels: {}, query: '', status: '', history: [] as AlertDispositionEntry[] };
  }
  return {
    labels: extractEventLabels(selectedEvent, ruleById),
    query: selectedEvent.query || ruleById.get(selectedEvent.ruleId)?.query || '',
    status: effectiveEventStatus(selectedEvent, dispositions),
    history: dispositions[String(selectedEvent.id)] ?? [],
  };
}

function buildAlertSummaryMetrics(
  t: TFunction,
  counts: {
    events: AlertEventRow[];
    eventTotal: number;
    rules: AlertRuleRow[];
    ruleTotal: number;
    channelCount: number;
  },
) {
  const { events, eventTotal, rules, ruleTotal, channelCount } = counts;
  const firingSuffix = events.length < eventTotal ? t('business.observability.alertCenter.hero.onPageSuffix') : '';
  const activeSuffix = rules.length < ruleTotal ? t('business.observability.alertCenter.hero.onPageSuffix') : '';
  return [
    {
      key: 'firing',
      label: `${t('business.observability.alertCenter.hero.firing')}${firingSuffix}`,
      value: events.filter((item) => item.status === 'firing').length,
    },
    { key: 'rules', label: t('business.observability.alertCenter.hero.rules'), value: ruleTotal },
    {
      key: 'active',
      label: `${t('business.observability.alertCenter.hero.active')}${activeSuffix}`,
      value: rules.filter((item) => item.enabled).length,
    },
    { key: 'channels', label: t('business.observability.alertCenter.hero.channels'), value: channelCount },
  ];
}

function AlertFilterBanner({
  statusFilter,
  keywordFilter,
  searchParams,
  onClear,
}: Readonly<{
  statusFilter: string | undefined;
  keywordFilter: string | undefined;
  searchParams: URLSearchParams;
  onClear: (next: URLSearchParams) => void;
}>) {
  const { t } = useTranslation();
  if (!statusFilter && !keywordFilter) return null;
  return (
    <Alert
      type="info"
      content={t('business.dashboard.alertFilter', { name: keywordFilter ?? '' })}
      closable
      onClose={() => {
        const next = new URLSearchParams(searchParams);
        next.delete('status');
        next.delete('keyword');
        onClear(next);
      }}
    />
  );
}

export default function AlertCenter() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hasPerm } = usePermission();
  const [searchParams, setSearchParams] = useSearchParams();
  const generation = useRef(0);
  const statusFilter = searchParams.get('status') === 'error' ? 'error' : undefined;
  const keywordFilter = parseAlertKeywordDeepLink(searchParams.toString()) || undefined;
  const initialTab = useMemo(() => {
    const requested = searchParams.get('tab');
    if (requested === 'rules' || requested === 'events' || requested === 'channels') {
      return requested;
    }
    return statusFilter === 'error' ? 'rules' : 'events';
  }, [searchParams, statusFilter]);
  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [eventKeyword, setEventKeyword] = useState(() => keywordFilter ?? '');
  const [eventStatusFilter, setEventStatusFilter] = useState<string | undefined>(undefined);
  const [eventSeverityFilter, setEventSeverityFilter] = useState<string | undefined>(undefined);
  const [rules, setRules] = useState<AlertRuleRow[]>([]);
  const [events, setEvents] = useState<AlertEventRow[]>([]);
  // Filter changes restart both tables without an effect: the page state is
  // tagged with the filter signature and derived back to page one once the
  // current filter no longer matches it.
  const filterSignature = `${statusFilter ?? ''}|${keywordFilter ?? ''}|${eventStatusFilter ?? ''}|${eventSeverityFilter ?? ''}`;
  const [pagination, setPagination] = useState({ signature: filterSignature, rule: 1, event: 1 });
  const rulePage = pagination.signature === filterSignature ? pagination.rule : 1;
  const eventPage = pagination.signature === filterSignature ? pagination.event : 1;
  const [ruleTotal, setRuleTotal] = useState(0);
  const [eventTotal, setEventTotal] = useState(0);
  const [channels, setChannels] = useState<NotificationChannelRow[]>([]);
  const [datasources, setDatasources] = useState<DatasourceRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const [ruleVisible, setRuleVisible] = useState(false);
  const [editingRule, setEditingRule] = useState<AlertRuleRow | null>(null);
  const [channelVisible, setChannelVisible] = useState(false);
  const [editingChannel, setEditingChannel] = useState<NotificationChannelRow | null>(null);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<AlertEventRow | null>(null);
  const [eventDetailLoading, setEventDetailLoading] = useState(false);
  const [dispositionNote, setDispositionNote] = useState('');
  const [silenceMinutes, setSilenceMinutes] = useState<number>(60);
  const [dispositionSubmitting, setDispositionSubmitting] = useState(false);
  const [dispositions, setDispositions] = useState<DispositionMap>(() => loadDispositions());
  const [ruleForm] = Form.useForm<RuleFormValues>();
  const [channelForm] = Form.useForm<ChannelFormValues>();
  const channelType = Form.useWatch('type', channelForm);

  const canCreateRule = hasPerm('business:observability:alert_rule:create');
  const canUpdateRule = hasPerm('business:observability:alert_rule:update');
  const canDeleteRule = hasPerm('business:observability:alert_rule:delete');
  const canManageChannels = hasPerm('business:observability:notification:update');
  const canViewDatasources = hasPerm('business:observability:metric_source:view');
  const canViewLogs = hasPerm('business:observability:logs:view');
  const canViewTraces = hasPerm('business:observability:traces:view');
  const canViewK8s = hasPerm('business:k8s:workload:list');
  const canViewArgoCD = hasPerm('business:cicd:argocd:list');
  const canViewDeploy = hasPerm('business:deploy:task:list');
  const canViewAudit = hasPerm('system:operation-log:list');

  const load = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    setError(null);
    try {
      const serverEventStatus = eventStatusFilter === 'firing' || eventStatusFilter === 'resolved' ? eventStatusFilter : undefined;
      const [ruleResponse, eventResponse, channelResponse, datasourceResponse] = await Promise.all([
        getAlertRuleList({ page: rulePage, pageSize: ALERT_PAGE_SIZE, status: statusFilter, keyword: keywordFilter }),
        getAlertEventList({
          page: eventPage,
          pageSize: ALERT_PAGE_SIZE,
          status: serverEventStatus,
          severity: eventSeverityFilter,
        }),
        getNotificationChannelList(),
        canViewDatasources ? getDatasourceList() : Promise.resolve({ items: [] }),
      ]);
      if (current !== generation.current) return;
      setRules(ruleResponse.items);
      setRuleTotal(ruleResponse.total);
      setEvents(eventResponse.items);
      setEventTotal(eventResponse.total);
      setChannels(channelResponse.items);
      setDatasources(datasourceResponse.items.filter((item) => item.type === 'prometheus' || item.type === 'victoriametrics'));
    } catch (requestError) {
      if (current !== generation.current) return;
      setError(requestError);
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [statusFilter, keywordFilter, canViewDatasources, rulePage, eventPage, eventStatusFilter, eventSeverityFilter]);

  useEffect(() => {
    queueMicrotask(() => void load());
    // Invalidate in-flight responses on unmount/filter change by advancing the
    // request generation; this ref intentionally outlives the effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => { generation.current++; };
  }, [load]);

  const ruleById = useMemo(() => {
    const map = new Map<number, AlertRuleRow>();
    rules.forEach((rule) => map.set(rule.id, rule));
    return map;
  }, [rules]);

  const filteredEvents = useMemo(() => {
    const trimmed = eventKeyword.trim().toLowerCase();
    return events.filter((item) => {
      if (eventStatusFilter && effectiveEventStatus(item, dispositions) !== eventStatusFilter) {
        return false;
      }
      if (!trimmed) return true;
      const labels = extractEventLabels(item, ruleById);
      const haystack = [
        item.ruleName,
        item.query ?? '',
        formatTriggerValue(item.value),
        item.groupKey ?? '',
        item.resourceType ?? '',
        item.resourceName ?? '',
        ...Object.entries(labels).map(([k, v]) => `${k}=${v}`),
        ...Object.values(item.annotations ?? {}),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(trimmed);
    });
  }, [dispositions, eventKeyword, eventStatusFilter, events, ruleById]);

  const openEventDetail = useCallback((row: AlertEventRow) => {
    setSelectedEvent(row);
    setDispositionNote('');
    setEventDetailLoading(true);
    void getAlertEventDetail(row.id)
      .then((detail) => {
        setSelectedEvent((current) => (current?.id === row.id ? { ...current, ...detail } : current));
      })
      .catch(() => {
        // Fallback to list row data if detail endpoint is unavailable.
      })
      .finally(() => {
        setEventDetailLoading(false);
      });
  }, []);

  const recordDisposition = useCallback(
    async (action: AlertDispositionAction) => {
      if (!selectedEvent || !canUpdateRule) return;
      const noteText = dispositionNote.trim() || undefined;
      setDispositionSubmitting(true);
      try {
        let updated: AlertEventRow | undefined;
        if (action === 'acknowledged') {
          updated = await ackAlertEvent(selectedEvent.id, noteText);
        } else if (action === 'silenced') {
          updated = await silenceAlertEvent(selectedEvent.id, silenceMinutes || 60, noteText);
        } else if (action === 'closed') {
          updated = await closeAlertEvent(selectedEvent.id, noteText);
        } else {
          updated = await resolveAlertEvent(selectedEvent.id, noteText);
        }
        const key = String(selectedEvent.id);
        const entry: AlertDispositionEntry = {
          action,
          note: noteText,
          at: new Date().toISOString(),
        };
        setDispositions((previous) => {
          const next: DispositionMap = {
            ...previous,
            [key]: [...(previous[key] ?? []), entry],
          };
          saveDispositions(next);
          return next;
        });
        if (updated) {
          setSelectedEvent((current) => (current?.id === selectedEvent.id ? { ...current, ...updated } : current));
        }
        setDispositionNote('');
        Message.success(
          t('business.observability.alertCenter.eventDetail.dispositionSaved', {
            status: t(`business.observability.alertCenter.eventStatus.${action}`),
          }),
        );
        await load();
      } catch {
        Message.error(t('business.observability.alertCenter.eventDetail.dispositionFailed'));
      } finally {
        setDispositionSubmitting(false);
      }
    },
    [canUpdateRule, dispositionNote, load, selectedEvent, silenceMinutes, t],
  );

  const openTracesDeepLink = useCallback(
    (event: AlertEventRow) => {
      const labels = extractEventLabels(event, ruleById);
      const service = extractServiceLabel(labels);
      const windowBounds = buildTroubleshootWindow(event);
      const params = new URLSearchParams();
      if (service) params.set('service', service);
      params.set('start', windowBounds.start);
      params.set('end', windowBounds.end);
      navigate(`/business/observability/traces?${params.toString()}`);
    },
    [navigate, ruleById],
  );

  const openK8sWorkloadDeepLink = useCallback(
    (event: AlertEventRow) => {
      const labels = extractEventLabels(event, ruleById);
      const namespace = labels.namespace || labels.exported_namespace || '';
      const workload = labels.deployment || labels.workload || labels.app || extractServiceLabel(labels);
      const params = new URLSearchParams();
      if (namespace) params.set('namespace', namespace);
      if (workload) params.set('keyword', workload);
      navigate(`/business/k8s/workload?${params.toString()}`);
    },
    [navigate, ruleById],
  );

  const openArgoCDDeepLink = useCallback(
    (event: AlertEventRow) => {
      const labels = extractEventLabels(event, ruleById);
      const app = labels.app || labels.application || extractServiceLabel(labels);
      const params = new URLSearchParams();
      if (app) params.set('keyword', app);
      navigate(`/business/cicd/argocd?${params.toString()}`);
    },
    [navigate, ruleById],
  );

  const openMonitoringDeepLink = useCallback(
    (event: AlertEventRow) => {
      const labels = extractEventLabels(event, ruleById);
      const service = extractServiceLabel(labels);
      const query = event.query || ruleById.get(event.ruleId)?.query || '';
      const windowBounds = buildTroubleshootWindow(event);
      const params = new URLSearchParams();
      params.set('tab', 'queries');
      if (query) params.set('query', query);
      if (service) params.set('service', service);
      params.set('start', windowBounds.start);
      params.set('end', windowBounds.end);
      navigate(`/business/observability/monitoring?${params.toString()}`);
    },
    [navigate, ruleById],
  );

  const openLogsDeepLink = useCallback(
    (event: AlertEventRow) => {
      const labels = extractEventLabels(event, ruleById);
      const service = extractServiceLabel(labels);
      const windowBounds = buildTroubleshootWindow(event);
      const params = new URLSearchParams();
      if (service) {
        const escapedService = service.replaceAll('"', String.raw`\"`);
        params.set('service', service);
        params.set('query', `{service="${escapedService}"}`);
      }
      params.set('start', windowBounds.start);
      params.set('end', windowBounds.end);
      navigate(`/business/observability/logs?${params.toString()}`);
    },
    [navigate, ruleById],
  );

  const openDeployTasksDeepLink = useCallback(
    (event: AlertEventRow) => {
      const labels = extractEventLabels(event, ruleById);
      const keyword = (extractServiceLabel(labels) || labels.host || labels.instance || event.ruleName || '').trim().slice(0, 128);
      navigate(keyword ? `/business/deploy/task?keyword=${encodeURIComponent(keyword)}` : '/business/deploy/task');
    },
    [navigate, ruleById],
  );

  const openAuditDeepLink = useCallback(
    (event: AlertEventRow) => {
      const labels = extractEventLabels(event, ruleById);
      const keyword = (extractServiceLabel(labels) || labels.host || labels.instance || event.ruleName || '').trim().slice(0, 128);
      navigate(keyword ? `/system/operation-log?keyword=${encodeURIComponent(keyword)}` : '/system/operation-log');
    },
    [navigate, ruleById],
  );

  const openCreateRule = useCallback(() => {
    setEditingRule(null);
    ruleForm.resetFields();
    ruleForm.setFieldsValue({ interval: 60, forDuration: 300, severity: 'warning' });
    setRuleVisible(true);
  }, [ruleForm]);

  const openEditRule = useCallback(
    (row: AlertRuleRow) => {
      setEditingRule(row);
      ruleForm.setFieldsValue({
        name: row.name,
        datasourceId: row.datasourceId,
        query: row.query,
        interval: row.interval,
        forDuration: row.forDuration,
        severity: row.severity as RuleFormValues['severity'],
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        resourceName: row.resourceName,
        groupKey: row.groupKey,
        notificationChannels: row.notificationChannels ?? [],
      });
      setRuleVisible(true);
    },
    [ruleForm],
  );

  const submitRule = useCallback(async () => {
    const values = await ruleForm.validate();
    const payload: AlertRulePayload = {
      ...values,
      resourceType: values.resourceType ?? '',
      resourceId: values.resourceId ?? 0,
      resourceName: values.resourceName ?? '',
      groupKey: values.groupKey ?? '',
      enabled: editingRule ? editingRule.enabled : true,
      labels: editingRule?.labels ?? {},
      annotations: editingRule?.annotations ?? {},
      notificationChannels: values.notificationChannels ?? [],
    };
    setSubmitting(true);
    try {
      if (editingRule) {
        await updateAlertRule(editingRule.id, payload);
        Message.success(t('business.observability.alertCenter.ruleUpdateSuccess'));
      } else {
        await createAlertRule(payload);
        Message.success(t('business.observability.alertCenter.ruleCreateSuccess'));
      }
      setRuleVisible(false);
      setEditingRule(null);
      ruleForm.resetFields();
      await load();
    } catch {
      Message.error(
        t(editingRule ? 'business.observability.alertCenter.ruleUpdateFailed' : 'business.observability.alertCenter.ruleCreateFailed'),
      );
    } finally {
      setSubmitting(false);
    }
  }, [editingRule, load, ruleForm, t]);

  const openCreateChannel = useCallback(() => {
    setEditingChannel(null);
    channelForm.resetFields();
    channelForm.setFieldsValue({ type: 'webhook', enabled: true });
    setChannelVisible(true);
  }, [channelForm]);

  const openEditChannel = useCallback(
    (row: NotificationChannelRow) => {
      const config = channelTypeConfig(row);
      setEditingChannel(row);
      channelForm.setFieldsValue({
        name: row.name,
        type: row.type as ChannelFormValues['type'],
        enabled: row.enabled,
        webhookUrl: row.type === 'webhook' ? configString(config, 'url') : configString(config, 'webhookUrl'),
        smtpHost: configString(config, 'smtpHost'),
        smtpPort: configNumber(config, 'smtpPort') ?? 465,
        username: configString(config, 'username'),
        fromAddr: configString(config, 'fromAddr'),
        recipients: configRecipients(config),
      });
      setChannelVisible(true);
    },
    [channelForm],
  );

  const submitChannel = useCallback(async () => {
    const values = await channelForm.validate();
    const payload: NotificationChannelPayload = {
      name: values.name,
      type: values.type,
      enabled: values.enabled ?? true,
      config: buildChannelConfig(values),
    };
    setSubmitting(true);
    try {
      if (editingChannel) {
        await updateNotificationChannel(editingChannel.id, payload);
        Message.success(t('business.observability.alertCenter.channelUpdateSuccess'));
      } else {
        await createNotificationChannel(payload);
        Message.success(t('business.observability.alertCenter.channelCreateSuccess'));
      }
      setChannelVisible(false);
      setEditingChannel(null);
      channelForm.resetFields();
      await load();
    } catch {
      Message.error(
        t(
          editingChannel
            ? 'business.observability.alertCenter.channelUpdateFailed'
            : 'business.observability.alertCenter.channelCreateFailed',
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }, [channelForm, editingChannel, load, t]);

  const testChannel = useCallback(
    async (row: NotificationChannelRow) => {
      setTestingId(row.id);
      try {
        await testNotificationChannel(row.id);
        Message.success(t('business.observability.alertCenter.channelTestSuccess'));
      } catch {
        Message.error(t('business.observability.alertCenter.channelTestFailed'));
      } finally {
        setTestingId(null);
      }
    },
    [t],
  );

  const ruleColumns = useMemo<ColumnProps<AlertRuleRow>[]>(
    // eslint-disable-next-line react-hooks/refs -- load reads a ref only in event handlers (onChange/onOk); never during render
    () => buildRuleColumns({ t, canDeleteRule, canUpdateRule, load, onEdit: openEditRule }),
    [canDeleteRule, canUpdateRule, load, t, openEditRule],
  );

  const eventColumns = useMemo<ColumnProps<AlertEventRow>[]>(
    () => buildEventColumns({ t, ruleById, dispositions, onOpenDetail: openEventDetail }),
    [dispositions, openEventDetail, ruleById, t],
  );

  const channelColumns = useMemo<ColumnProps<NotificationChannelRow>[]>(
    // eslint-disable-next-line react-hooks/refs -- load reads a ref only in event handlers (onChange/onOk); never during render
    () => buildChannelColumns({ t, canManageChannels, load, onEdit: openEditChannel, testingId, onTest: (row) => void testChannel(row) }),
    [canManageChannels, load, t, openEditChannel, testingId, testChannel],
  );

  const selectedContext = deriveSelectedEventContext(selectedEvent, ruleById, dispositions);
  const summaryMetrics = buildAlertSummaryMetrics(t, {
    events,
    eventTotal,
    rules,
    ruleTotal,
    channelCount: channels.length,
  });
  const isInitialEmpty = rules.length === 0 && events.length === 0;
  const displayedEventTotal = eventKeyword.trim() ? filteredEvents.length : eventTotal;

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          title={t('operations.observability.alertCenter.menu')}
          description={t('business.observability.alertCenter.hero.title')}
          metrics={summaryMetrics}
        />
        <AlertFilterBanner
          statusFilter={statusFilter}
          keywordFilter={keywordFilter}
          searchParams={searchParams}
          onClear={setSearchParams}
        />
        {loading && isInitialEmpty ? <PageLoading /> : null}
        {Boolean(error) && isInitialEmpty ? <PageError onRetry={() => void load()} /> : null}
        {!error ? (
          <AlertTabs
            t={t}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            loading={loading}
            rules={rules}
            events={filteredEvents}
            channels={channels}
            datasources={datasources}
            ruleColumns={ruleColumns}
            eventColumns={eventColumns}
            channelColumns={channelColumns}
            canCreateRule={canCreateRule}
            canManageChannels={canManageChannels}
            onAddRule={openCreateRule}
            onAddChannel={openCreateChannel}
            rulePage={rulePage}
            ruleTotal={ruleTotal}
            eventPage={eventPage}
            eventTotal={displayedEventTotal}
            eventKeyword={eventKeyword}
            eventStatusFilter={eventStatusFilter}
            eventSeverityFilter={eventSeverityFilter}
            onEventKeywordChange={setEventKeyword}
            onEventStatusFilterChange={setEventStatusFilter}
            onEventSeverityFilterChange={setEventSeverityFilter}
            onEventClearFilters={() => {
              setEventKeyword('');
              setEventStatusFilter(undefined);
              setEventSeverityFilter(undefined);
            }}
            onRulePageChange={(page) => setPagination({ signature: filterSignature, rule: page, event: eventPage })}
            onEventPageChange={(page) => setPagination({ signature: filterSignature, rule: rulePage, event: page })}
          />
        ) : null}
      </Space>

      <AlertEventDetailDrawer
        t={t}
        selectedEvent={selectedEvent}
        selectedStatus={selectedContext.status}
        selectedQuery={selectedContext.query}
        selectedLabels={selectedContext.labels}
        selectedDispositions={selectedContext.history}
        eventDetailLoading={eventDetailLoading}
        canViewDatasources={canViewDatasources}
        canViewLogs={canViewLogs}
        canViewTraces={canViewTraces}
        canViewK8s={canViewK8s}
        canViewArgoCD={canViewArgoCD}
        canViewDeploy={canViewDeploy}
        canViewAudit={canViewAudit}
        canUpdateRule={canUpdateRule}
        dispositionNote={dispositionNote}
        onChangeDispositionNote={setDispositionNote}
        silenceMinutes={silenceMinutes}
        onChangeSilenceMinutes={setSilenceMinutes}
        dispositionSubmitting={dispositionSubmitting}
        onRecordDisposition={(action) => void recordDisposition(action)}
        onClose={() => setSelectedEvent(null)}
        onOpenMonitoring={openMonitoringDeepLink}
        onOpenLogs={openLogsDeepLink}
        onOpenTraces={openTracesDeepLink}
        onOpenK8s={openK8sWorkloadDeepLink}
        onOpenArgoCD={openArgoCDDeepLink}
        onOpenDeploy={openDeployTasksDeepLink}
        onOpenAudit={openAuditDeepLink}
      />

      <AlertRuleFormModal
        t={t}
        visible={ruleVisible}
        form={ruleForm}
        editing={editingRule !== null}
        datasources={datasources}
        channels={channels}
        submitting={submitting}
        onOk={() => void submitRule()}
        onCancel={() => {
          setRuleVisible(false);
          setEditingRule(null);
        }}
      />
      <AlertChannelFormModal
        t={t}
        visible={channelVisible}
        form={channelForm}
        editing={editingChannel !== null}
        channelType={channelType}
        submitting={submitting}
        onOk={() => void submitChannel()}
        onCancel={() => {
          setChannelVisible(false);
          setEditingChannel(null);
        }}
      />
    </PageContainer>
  );
}
