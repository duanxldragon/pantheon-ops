import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Divider,
  Form,
  Input,
  InputNumber,
  Message,
  Popconfirm,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Timeline,
  Typography,
} from '@arco-design/web-react';
import { IconDelete, IconEdit, IconEye, IconLaunch, IconPlus, IconSend } from '@arco-design/web-react/icon';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import type { FormInstance } from '@arco-design/web-react/es/Form';
import type { TFunction } from 'i18next';
import {
  AppDrawer,
  AppModal,
  AppTable,
  GovernanceSummaryBar,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  SearchToolbar,
  buildStandardPagination,
} from '../../../components';
import { formatDateTime } from '../../../core/format/dateTime';
import { parseAlertKeywordDeepLink } from './observabilityDeepLink';
import { usePermission } from '@duanxldragon/pantheon-base-ui';
import {
  ackAlertEvent,
  createAlertRule,
  createNotificationChannel,
  deleteAlertRule,
  deleteNotificationChannel,
  getAlertEventDetail,
  getAlertEventList,
  getAlertRuleList,
  getDatasourceList,
  getNotificationChannelList,
  resolveAlertEvent,
  silenceAlertEvent,
  testNotificationChannel,
  toggleAlertRule,
  updateAlertRule,
  updateNotificationChannel,
  type AlertEventRow,
  type AlertRulePayload,
  type AlertRuleRow,
  type DatasourceRow,
  type NotificationChannelPayload,
  type NotificationChannelRow,
} from './api';
import PasswordInput from '../../../components/patterns/forms/PasswordInput';
import '../../../assets/list-page.css';

const { TabPane } = Tabs;
const FormItem = Form.Item;

// Server pagination page size for the alert rule and event tables.
const ALERT_PAGE_SIZE = 20;
const DISPOSITION_STORAGE_KEY = 'pantheon.observability.alertEventDispositions';

type AlertDispositionAction = 'acknowledged' | 'silenced' | 'handled';

interface AlertDispositionEntry {
  action: AlertDispositionAction;
  note?: string;
  at: string;
}

type DispositionMap = Record<string, AlertDispositionEntry[]>;

function loadDispositions(): DispositionMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(DISPOSITION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as DispositionMap) : {};
  } catch {
    return {};
  }
}

function saveDispositions(map: DispositionMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(DISPOSITION_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / private mode failures.
  }
}

interface RuleFormValues {
  name: string;
  datasourceId: number;
  query: string;
  interval: number;
  forDuration: number;
  severity: 'critical' | 'warning' | 'info';
  notificationChannels?: number[];
}

interface ChannelFormValues {
  name: string;
  type: NotificationChannelPayload['type'];
  enabled: boolean;
  webhookUrl?: string;
  secret?: string;
  smtpHost?: string;
  smtpPort?: number;
  username?: string;
  password?: string;
  fromAddr?: string;
  recipients?: string;
}

// Common alert recipes prefill the PromQL editor; the expression stays editable
// so advanced rules are not limited by the presets.
const RULE_PRESETS: { key: string; query: string; forDuration: number; severity: RuleFormValues['severity'] }[] = [
  { key: 'targetDown', query: 'up == 0', forDuration: 60, severity: 'critical' },
  { key: 'errorRate', query: 'sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m])) > 0.05', forDuration: 300, severity: 'critical' },
  { key: 'cpuHigh', query: '100 - (avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100) > 85', forDuration: 300, severity: 'warning' },
  { key: 'memoryHigh', query: '(1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes) * 100 > 90', forDuration: 300, severity: 'warning' },
  { key: 'diskHigh', query: '(1 - node_filesystem_avail_bytes{fstype!~"tmpfs|overlay"} / node_filesystem_size_bytes{fstype=~"ext4|xfs"}) * 100 > 90', forDuration: 300, severity: 'warning' },
];

// Arco has no whitespace rule; a validator keeps "   " from being submitted.
function requiredText(t: TFunction) {
  return [
    { required: true, message: t('common.required') },
    {
      validator: (value: unknown, callback: (error?: string) => void) => {
        if (typeof value === 'string' && value.trim() === '') {
          callback(t('common.required'));
          return;
        }
        callback();
      },
    },
  ];
}

function severityTagColor(value: string): string {
  if (value === 'critical') {
    return 'red';
  }
  if (value === 'warning') {
    return 'orange';
  }
  return 'arcoblue';
}

function eventStatusTagColor(status: string): string {
  if (status === 'firing') return 'red';
  if (status === 'acknowledged') return 'arcoblue';
  if (status === 'silenced') return 'orange';
  if (status === 'handled' || status === 'resolved') return 'green';
  return 'gray';
}

function formatTriggerValue(value: number | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '-';
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(4)));
}

function extractEventLabels(event: AlertEventRow, ruleById: Map<number, AlertRuleRow>): Record<string, string> {
  if (event.labels && Object.keys(event.labels).length > 0) {
    return event.labels;
  }
  return ruleById.get(event.ruleId)?.labels ?? {};
}

function extractServiceLabel(labels: Record<string, string>): string {
  const candidates = ['service', 'app', 'application', 'job', 'instance'];
  for (const key of candidates) {
    const value = labels[key]?.trim();
    if (value) return value;
  }
  return '';
}

function buildTroubleshootWindow(event: AlertEventRow): { start: string; end: string } {
  const firedMs = Date.parse(event.firedAt);
  const baseFiredMs = Number.isFinite(firedMs) ? firedMs : Date.now() - 15 * 60_000;
  const resolvedMs = event.resolvedAt ? Date.parse(event.resolvedAt) : Number.NaN;
  const startMs = baseFiredMs - 15 * 60_000;
  let endMs = Number.isFinite(resolvedMs) && resolvedMs > baseFiredMs ? resolvedMs + 5 * 60_000 : baseFiredMs + 15 * 60_000;
  if (endMs - startMs > 24 * 60 * 60_000) {
    endMs = startMs + 24 * 60 * 60_000;
  }
  return {
    start: new Date(startMs).toISOString(),
    end: new Date(endMs).toISOString(),
  };
}

function effectiveEventStatus(event: AlertEventRow, dispositions: DispositionMap): string {
  if (event.status === 'resolved') return 'resolved';
  const entries = dispositions[String(event.id)];
  if (entries && entries.length > 0) {
    return entries[entries.length - 1].action;
  }
  return event.status;
}

function configString(config: Record<string, unknown> | undefined, key: string): string {
  const value = config?.[key];
  return typeof value === 'string' ? value : '';
}

function configNumber(config: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = config?.[key];
  return typeof value === 'number' ? value : undefined;
}

function configRecipients(config: Record<string, unknown> | undefined): string {
  const value = config?.recipients;
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').join(', ') : '';
}

// buildChannelConfig only sends fields the operator actually filled, so omitted
// secrets stay encrypted on the server instead of being cleared.
function buildChannelConfig(values: ChannelFormValues): Record<string, unknown> {
  if (values.type === 'webhook') {
    return { url: values.webhookUrl, method: 'POST', timeout: 10 };
  }
  if (values.type === 'email') {
    const config: Record<string, unknown> = {
      smtpHost: values.smtpHost,
      smtpPort: values.smtpPort,
      username: values.username,
      fromAddr: values.fromAddr,
      recipients: (values.recipients ?? '').split(',').map((item) => item.trim()).filter(Boolean),
    };
    if (values.password) {
      config.password = values.password;
    }
    return config;
  }
  const config: Record<string, unknown> = { webhookUrl: values.webhookUrl };
  if (values.secret) {
    config.secret = values.secret;
  }
  return config;
}

function channelTypeConfig(row: NotificationChannelRow): Record<string, unknown> {
  return row.config ?? {};
}

function buildRuleColumns(options: {
  t: TFunction;
  canDeleteRule: boolean;
  canUpdateRule: boolean;
  load: () => Promise<void>;
  onEdit: (row: AlertRuleRow) => void;
}): ColumnProps<AlertRuleRow>[] {
  const { t, canDeleteRule, canUpdateRule, load, onEdit } = options;
  return [
    { title: t('observability.alert_rule.name'), dataIndex: 'name', width: 200 },
    { title: t('observability.alert_rule.metric_source'), dataIndex: 'datasourceName', width: 180 },
    { title: t('observability.alert_rule.promql'), dataIndex: 'query', ellipsis: true },
    {
      title: t('observability.alert_rule.severity'),
      dataIndex: 'severity',
      width: 110,
      render: (value: string) => (
        <Tag color={severityTagColor(value)}>
          {t(`business.observability.alertCenter.severity.${value}`, { defaultValue: value })}
        </Tag>
      ),
    },
    {
      title: t('observability.alert_rule.status'),
      dataIndex: 'enabled',
      width: 90,
      render: (enabled: boolean, row) => (
        <Switch
          checked={enabled}
          disabled={!canUpdateRule}
          onChange={async (checked) => {
            await toggleAlertRule(row.id, checked);
            await load();
          }}
        />
      ),
    },
    { title: t('business.observability.alertCenter.firedCount'), dataIndex: 'firedCount', width: 90 },
    {
      title: t('common.action'),
      width: 190,
      fixed: 'right',
      render: (_: unknown, row) => (
        <Space className="system-list__actions">
          {canUpdateRule ? (
            <Button type="text" icon={<IconEdit />} onClick={() => onEdit(row)}>
              {t('common.edit')}
            </Button>
          ) : null}
          {canDeleteRule ? (
            <Popconfirm
              title={t('observability.alert_rule.delete_confirm')}
              onOk={async () => {
                await deleteAlertRule(row.id);
                await load();
              }}
            >
              <Button type="text" status="danger" icon={<IconDelete />}>
                {t('common.delete')}
              </Button>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];
}

function buildEventColumns(options: {
  t: TFunction;
  ruleById: Map<number, AlertRuleRow>;
  dispositions: DispositionMap;
  onOpenDetail: (row: AlertEventRow) => void;
}): ColumnProps<AlertEventRow>[] {
  const { t, ruleById, dispositions, onOpenDetail } = options;
  return [
    {
      title: t('observability.alert_record.rule_name'),
      dataIndex: 'ruleName',
      width: 220,
      render: (value: string, row) => (
        <Button type="text" style={{ padding: 0 }} onClick={() => onOpenDetail(row)}>
          {value}
        </Button>
      ),
    },
    {
      title: t('observability.alert_record.severity'),
      dataIndex: 'severity',
      width: 105,
      render: (value: string) => (
        <Tag color={severityTagColor(value)}>
          {t(`business.observability.alertCenter.severity.${value}`, { defaultValue: value })}
        </Tag>
      ),
    },
    {
      title: t('observability.alert_record.status'),
      dataIndex: 'status',
      width: 120,
      render: (_: string, row) => {
        const status = effectiveEventStatus(row, dispositions);
        return (
          <Tag color={eventStatusTagColor(status)}>
            {t(`business.observability.alertCenter.eventStatus.${status}`, { defaultValue: status })}
          </Tag>
        );
      },
    },
    {
      title: t('business.observability.alertCenter.field.value'),
      dataIndex: 'value',
      width: 110,
      render: (value: number) => <Typography.Text code>{formatTriggerValue(value)}</Typography.Text>,
    },
    {
      title: t('business.observability.alertCenter.field.labels'),
      dataIndex: 'labels',
      width: 260,
      render: (_: unknown, row) => {
        const entries = Object.entries(extractEventLabels(row, ruleById));
        if (entries.length === 0) return '-';
        const visible = entries.slice(0, 3);
        const hiddenCount = entries.length - visible.length;
        return (
          <Space wrap size={4}>
            {visible.map(([k, v]) => (
              <Tag key={k} size="small" color="gray">
                {`${k}=${v}`}
              </Tag>
            ))}
            {hiddenCount > 0 ? <Tag size="small">{`+${hiddenCount}`}</Tag> : null}
          </Space>
        );
      },
    },
    {
      title: t('observability.alert_record.fired_at'),
      dataIndex: 'firedAt',
      width: 185,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: t('observability.alert_record.resolved_at'),
      dataIndex: 'resolvedAt',
      width: 185,
      render: (value?: string) => (value ? formatDateTime(value) : '-'),
    },
    {
      title: t('common.action'),
      width: 110,
      fixed: 'right',
      render: (_: unknown, row) => (
        <Button type="text" icon={<IconEye />} onClick={() => onOpenDetail(row)}>
          {t('common.detail')}
        </Button>
      ),
    },
  ];
}

function buildChannelColumns(options: {
  t: TFunction;
  canManageChannels: boolean;
  load: () => Promise<void>;
  onEdit: (row: NotificationChannelRow) => void;
  testingId: number | null;
  onTest: (row: NotificationChannelRow) => void;
}): ColumnProps<NotificationChannelRow>[] {
  const { t, canManageChannels, load, onEdit, testingId, onTest } = options;
  return [
    { title: t('business.observability.alertCenter.field.name'), dataIndex: 'name', width: 200 },
    { title: t('business.observability.alertCenter.field.type'), dataIndex: 'type', width: 120, render: (value: string) => <Tag color="cyan">{value}</Tag> },
    {
      title: t('business.observability.alertCenter.field.status'),
      dataIndex: 'enabled',
      width: 120,
      render: (enabled: boolean, row) => {
        const key = enabled ? (row.status || 'active') : 'disabled';
        return (
          <Tag color={enabled && row.status === 'active' ? 'green' : 'gray'}>
            {t(`business.observability.alertCenter.channelStatus.${key}`, { defaultValue: key })}
          </Tag>
        );
      },
    },
    {
      title: t('common.action'),
      width: 260,
      fixed: 'right',
      render: (_: unknown, row) =>
        canManageChannels ? (
          <Space className="system-list__actions">
            <Popconfirm title={t('business.observability.alertCenter.channelTestConfirm')} onOk={() => onTest(row)}>
              <Button type="text" icon={<IconSend />} loading={testingId === row.id}>
                {t('business.observability.alertCenter.channelTest')}
              </Button>
            </Popconfirm>
            <Button type="text" icon={<IconEdit />} onClick={() => onEdit(row)}>
              {t('common.edit')}
            </Button>
            <Popconfirm
              title={t('business.observability.alertCenter.channelDeleteConfirm')}
              onOk={async () => {
                await deleteNotificationChannel(row.id);
                await load();
              }}
            >
              <Button type="text" status="danger" icon={<IconDelete />}>
                {t('common.delete')}
              </Button>
            </Popconfirm>
          </Space>
        ) : null,
    },
  ];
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
        setSelectedEvent((current) => (current && current.id === row.id ? { ...current, ...detail } : current));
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
          setSelectedEvent((current) => (current && current.id === selectedEvent.id ? { ...current, ...updated } : current));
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
        params.set('service', service);
        params.set('query', `{service="${service.replaceAll('"', '\\"')}"}`);
      }
      params.set('start', windowBounds.start);
      params.set('end', windowBounds.end);
      navigate(`/business/observability/logs?${params.toString()}`);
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

  const selectedLabels = selectedEvent ? extractEventLabels(selectedEvent, ruleById) : {};
  const selectedQuery = selectedEvent ? selectedEvent.query || ruleById.get(selectedEvent.ruleId)?.query || '' : '';
  const selectedStatus = selectedEvent ? effectiveEventStatus(selectedEvent, dispositions) : '';
  const selectedDispositions = selectedEvent ? dispositions[String(selectedEvent.id)] ?? [] : [];

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          eyebrow={t('business.observability.alertCenter.hero.eyebrow')}
          title={t('operations.observability.alertCenter.menu')}
          description={t('business.observability.alertCenter.hero.title')}
          metrics={[
            { key: 'firing', label: t('business.observability.alertCenter.hero.firing'), value: events.filter((item) => item.status === 'firing').length },
            { key: 'rules', label: t('business.observability.alertCenter.hero.rules'), value: ruleTotal },
            { key: 'active', label: t('business.observability.alertCenter.hero.active'), value: rules.filter((item) => item.enabled).length },
            { key: 'channels', label: t('business.observability.alertCenter.hero.channels'), value: channels.length },
          ]}
        />
        {statusFilter || keywordFilter ? (
          <Alert
            type="info"
            content={t('business.dashboard.alertFilter', { name: keywordFilter ?? '' })}
            closable
            onClose={() => {
              const next = new URLSearchParams(searchParams);
              next.delete('status');
              next.delete('keyword');
              setSearchParams(next);
            }}
          />
        ) : null}
        {loading && rules.length === 0 && events.length === 0 ? <PageLoading /> : null}
        {error && rules.length === 0 && events.length === 0 ? <PageError onRetry={() => void load()} /> : null}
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
            eventTotal={eventKeyword.trim() ? filteredEvents.length : eventTotal}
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

      <AppDrawer
        visible={selectedEvent !== null}
        title={t('business.observability.alertCenter.eventDetail.title')}
        width="min(680px, 100vw)"
        footer={null}
        onCancel={() => setSelectedEvent(null)}
      >
        {selectedEvent ? (
          <Space direction="vertical" size={16} className="ops-full-width">
            <Descriptions
              column={2}
              border
              size="small"
              data={[
                { label: t('observability.alert_record.rule_name'), value: selectedEvent.ruleName },
                {
                  label: t('observability.alert_record.severity'),
                  value: (
                    <Tag color={severityTagColor(selectedEvent.severity)}>
                      {t(`business.observability.alertCenter.severity.${selectedEvent.severity}`, { defaultValue: selectedEvent.severity })}
                    </Tag>
                  ),
                },
                {
                  label: t('observability.alert_record.status'),
                  value: (
                    <Tag color={eventStatusTagColor(selectedStatus)}>
                      {t(`business.observability.alertCenter.eventStatus.${selectedStatus}`, { defaultValue: selectedStatus })}
                    </Tag>
                  ),
                },
                { label: t('business.observability.alertCenter.field.value'), value: formatTriggerValue(selectedEvent.value) },
                { label: t('observability.alert_record.fired_at'), value: formatDateTime(selectedEvent.firedAt) },
                {
                  label: t('observability.alert_record.resolved_at'),
                  value: selectedEvent.resolvedAt ? formatDateTime(selectedEvent.resolvedAt) : '-',
                },
              ]}
            />

            {selectedQuery ? (
              <div>
                <Typography.Text type="secondary">{t('business.observability.alertCenter.field.query')}</Typography.Text>
                <div className="ops-mt-md">
                  <Typography.Text code copyable>
                    {selectedQuery}
                  </Typography.Text>
                </div>
              </div>
            ) : null}

            <div>
              <Typography.Text type="secondary">{t('business.observability.alertCenter.field.labels')}</Typography.Text>
              <div className="ops-mt-md">
                {Object.keys(selectedLabels).length > 0 ? (
                  <Space wrap size={6}>
                    {Object.entries(selectedLabels).map(([k, v]) => (
                      <Tag key={k} color="gray">{`${k}=${v}`}</Tag>
                    ))}
                  </Space>
                ) : (
                  <Typography.Text type="secondary">{t('business.observability.alertCenter.eventDetail.noLabels')}</Typography.Text>
                )}
              </div>
            </div>

            {selectedEvent.annotations && Object.keys(selectedEvent.annotations).length > 0 ? (
              <Descriptions
                column={1}
                border
                size="small"
                title={t('business.observability.alertCenter.field.annotations')}
                data={Object.entries(selectedEvent.annotations).map(([k, v]) => ({ label: k, value: v }))}
              />
            ) : null}

            <Divider />

            <div>
              <Typography.Title heading={6}>
                {t('business.observability.alertCenter.eventDetail.troubleshootTitle')}
              </Typography.Title>
              <Space wrap>
                {canViewDatasources ? (
                  <Button type="primary" icon={<IconLaunch />} onClick={() => openMonitoringDeepLink(selectedEvent)}>
                    {t('business.observability.alertCenter.eventDetail.openMonitoring')}
                  </Button>
                ) : null}
                {canViewLogs ? (
                  <Button icon={<IconLaunch />} onClick={() => openLogsDeepLink(selectedEvent)}>
                    {t('business.observability.alertCenter.eventDetail.openLogs')}
                  </Button>
                ) : null}
                <Button icon={<IconLaunch />} onClick={() => openTracesDeepLink(selectedEvent)}>
                  {t('business.observability.alertCenter.eventDetail.openTraces')}
                </Button>
                <Button icon={<IconLaunch />} onClick={() => openK8sWorkloadDeepLink(selectedEvent)}>
                  {t('business.observability.alertCenter.eventDetail.openK8s')}
                </Button>
                <Button icon={<IconLaunch />} onClick={() => openArgoCDDeepLink(selectedEvent)}>
                  {t('business.observability.alertCenter.eventDetail.openArgoCD')}
                </Button>
              </Space>
            </div>

            {canUpdateRule ? (
              <>
                <Divider />
                <div>
                  <Typography.Title heading={6}>
                    {t('business.observability.alertCenter.eventDetail.dispositionTitle')}
                  </Typography.Title>
                  <Alert
                    type="info"
                    className="ops-mb-md"
                    content={t('business.observability.alertCenter.eventDetail.dispositionPersistedHint')}
                  />
                  <Space direction="vertical" size={8} className="ops-full-width">
                    <Input
                      value={dispositionNote}
                      onChange={setDispositionNote}
                      placeholder={t('business.observability.alertCenter.eventDetail.dispositionNotePlaceholder')}
                    />
                    <Space wrap>
                      <Select
                        size="small"
                        value={silenceMinutes}
                        onChange={(val) => setSilenceMinutes(Number(val) || 60)}
                        className="ops-select-sm"
                      >
                        <Select.Option value={30}>30m</Select.Option>
                        <Select.Option value={60}>1h</Select.Option>
                        <Select.Option value={240}>4h</Select.Option>
                        <Select.Option value={1440}>24h</Select.Option>
                      </Select>
                      <Button type="outline" loading={dispositionSubmitting} onClick={() => void recordDisposition('acknowledged')}>
                        {t('business.observability.alertCenter.eventDetail.actionAck')}
                      </Button>
                      <Button type="outline" status="warning" loading={dispositionSubmitting} onClick={() => void recordDisposition('silenced')}>
                        {t('business.observability.alertCenter.eventDetail.actionSilence')}
                      </Button>
                      <Button type="primary" status="success" loading={dispositionSubmitting} onClick={() => void recordDisposition('handled')}>
                        {t('business.observability.alertCenter.eventDetail.actionHandled')}
                      </Button>
                    </Space>
                  </Space>
                </div>
              </>
            ) : null}

            <Divider />

            <div>
              <Typography.Title heading={6}>
                {t('business.observability.alertCenter.eventDetail.timelineTitle')}
              </Typography.Title>
              {eventDetailLoading ? <PageLoading /> : null}
              <Timeline>
                <Timeline.Item label={formatDateTime(selectedEvent.firedAt)} dotColor="var(--color-error)">
                  {t('business.observability.alertCenter.eventDetail.timelineFired', {
                    value: formatTriggerValue(selectedEvent.value),
                  })}
                </Timeline.Item>
                {selectedDispositions.map((entry, idx) => (
                  <Timeline.Item
                    key={`${entry.action}-${entry.at}-${idx}`}
                    label={formatDateTime(entry.at)}
                    dotColor={entry.action === 'handled' ? 'var(--color-success)' : 'var(--color-info)'}
                  >
                    <Space direction="vertical" size={2}>
                      <Tag color={eventStatusTagColor(entry.action)}>
                        {t(`business.observability.alertCenter.eventStatus.${entry.action}`)}
                      </Tag>
                      {entry.note ? <Typography.Text type="secondary">{entry.note}</Typography.Text> : null}
                    </Space>
                  </Timeline.Item>
                ))}
                {selectedEvent.resolvedAt ? (
                  <Timeline.Item label={formatDateTime(selectedEvent.resolvedAt)} dotColor="var(--color-success)">
                    {t('business.observability.alertCenter.eventDetail.timelineResolved')}
                  </Timeline.Item>
                ) : null}
              </Timeline>
            </div>
          </Space>
        ) : null}
      </AppDrawer>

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

interface AlertTabsProps {
  t: TFunction;
  activeTab: string;
  onTabChange: (tab: string) => void;
  loading: boolean;
  rules: AlertRuleRow[];
  events: AlertEventRow[];
  channels: NotificationChannelRow[];
  datasources: DatasourceRow[];
  ruleColumns: ColumnProps<AlertRuleRow>[];
  eventColumns: ColumnProps<AlertEventRow>[];
  channelColumns: ColumnProps<NotificationChannelRow>[];
  canCreateRule: boolean;
  canManageChannels: boolean;
  onAddRule: () => void;
  onAddChannel: () => void;
  rulePage: number;
  ruleTotal: number;
  eventPage: number;
  eventTotal: number;
  eventKeyword: string;
  eventStatusFilter?: string;
  eventSeverityFilter?: string;
  onEventKeywordChange: (value: string) => void;
  onEventStatusFilterChange: (value: string | undefined) => void;
  onEventSeverityFilterChange: (value: string | undefined) => void;
  onEventClearFilters: () => void;
  onRulePageChange: (page: number) => void;
  onEventPageChange: (page: number) => void;
}

function AlertTabs({
  t,
  activeTab,
  onTabChange,
  loading,
  rules,
  events,
  channels,
  datasources,
  ruleColumns,
  eventColumns,
  channelColumns,
  canCreateRule,
  canManageChannels,
  onAddRule,
  onAddChannel,
  rulePage,
  ruleTotal,
  eventPage,
  eventTotal,
  eventKeyword,
  eventStatusFilter,
  eventSeverityFilter,
  onEventKeywordChange,
  onEventStatusFilterChange,
  onEventSeverityFilterChange,
  onEventClearFilters,
  onRulePageChange,
  onEventPageChange,
}: Readonly<AlertTabsProps>) {
  const [ruleKeyword, setRuleKeyword] = useState('');
  const [channelKeyword, setChannelKeyword] = useState('');

  const filteredRules = useMemo(() => {
    const q = ruleKeyword.trim().toLowerCase();
    if (!q) return rules;
    return rules.filter((r) => [r.name, r.query, r.severity].filter(Boolean).join(' ').toLowerCase().includes(q));
  }, [ruleKeyword, rules]);

  const filteredChannels = useMemo(() => {
    const q = channelKeyword.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter((c) => [c.name, c.type].filter(Boolean).join(' ').toLowerCase().includes(q));
  }, [channelKeyword, channels]);

  return (
    <Tabs activeTab={activeTab} onChange={onTabChange}>
      <TabPane key="events" title={t('business.observability.alertCenter.eventsTab')}>
        <SearchToolbar
          keyword={eventKeyword}
          keywordPlaceholder={t('business.observability.alertCenter.eventSearchPlaceholder')}
          onKeywordChange={onEventKeywordChange}
          onClearAll={onEventClearFilters}
          hasActiveFilters={Boolean(eventKeyword.trim() || eventStatusFilter || eventSeverityFilter)}
          inlineFilters={
            <>
              <Select
                allowClear
                className="ops-select-sm"
                value={eventStatusFilter}
                placeholder={t('business.observability.alertCenter.eventStatusPlaceholder')}
                onChange={(value) => onEventStatusFilterChange(value || undefined)}
              >
                <Select.Option value="firing">{t('business.observability.alertCenter.eventStatus.firing')}</Select.Option>
                <Select.Option value="resolved">{t('business.observability.alertCenter.eventStatus.resolved')}</Select.Option>
                <Select.Option value="acknowledged">{t('business.observability.alertCenter.eventStatus.acknowledged')}</Select.Option>
                <Select.Option value="silenced">{t('business.observability.alertCenter.eventStatus.silenced')}</Select.Option>
                <Select.Option value="handled">{t('business.observability.alertCenter.eventStatus.handled')}</Select.Option>
              </Select>
              <Select
                allowClear
                className="ops-select-sm"
                value={eventSeverityFilter}
                placeholder={t('business.observability.alertCenter.eventSeverityPlaceholder')}
                onChange={(value) => onEventSeverityFilterChange(value || undefined)}
              >
                <Select.Option value="critical">{t('business.observability.alertCenter.severity.critical')}</Select.Option>
                <Select.Option value="warning">{t('business.observability.alertCenter.severity.warning')}</Select.Option>
                <Select.Option value="info">{t('business.observability.alertCenter.severity.info')}</Select.Option>
              </Select>
            </>
          }
        />
        <Card className="page-panel system-list__table-card">
          {!loading && events.length === 0 ? (
            <PageEmpty description={t('observability.alertRecord.empty')} />
          ) : (
            <AppTable
              className="system-list__table"
              rowKey="id"
              loading={loading}
              columns={eventColumns}
              data={events}
              scroll={{ x: 'max-content' }}
              pagination={buildStandardPagination(t, {
                current: eventPage,
                pageSize: ALERT_PAGE_SIZE,
                total: eventTotal,
                onChange: (page) => onEventPageChange(page),
              })}
            />
          )}
        </Card>
      </TabPane>
      <TabPane key="rules" title={t('business.observability.alertCenter.rulesTab')}>
        <SearchToolbar
          keyword={ruleKeyword}
          keywordPlaceholder={t('common.keyword')}
          onKeywordChange={setRuleKeyword}
          hasActiveFilters={Boolean(ruleKeyword)}
          onClearAll={() => setRuleKeyword('')}
          extra={
            canCreateRule ? (
              <Button type="primary" icon={<IconPlus />} disabled={datasources.length === 0} onClick={onAddRule}>
                {t('business.observability.alertCenter.addRule')}
              </Button>
            ) : undefined
          }
        />
        <Card className="page-panel system-list__table-card">
          {!loading && filteredRules.length === 0 ? (
            <PageEmpty description={t('business.observability.alertRule.empty')} />
          ) : (
            <AppTable
              className="system-list__table"
              rowKey="id"
              loading={loading}
              columns={ruleColumns}
              data={filteredRules}
              scroll={{ x: 'max-content' }}
              pagination={buildStandardPagination(t, {
                current: rulePage,
                pageSize: ALERT_PAGE_SIZE,
                total: ruleTotal,
                onChange: (page) => onRulePageChange(page),
              })}
            />
          )}
        </Card>
      </TabPane>
      <TabPane key="channels" title={t('business.observability.alertCenter.channelsTab')}>
        <SearchToolbar
          keyword={channelKeyword}
          keywordPlaceholder={t('common.keyword')}
          onKeywordChange={setChannelKeyword}
          hasActiveFilters={Boolean(channelKeyword)}
          onClearAll={() => setChannelKeyword('')}
          extra={
            canManageChannels ? (
              <Button type="primary" icon={<IconPlus />} onClick={onAddChannel}>
                {t('business.observability.alertCenter.addChannel')}
              </Button>
            ) : undefined
          }
        />
        <Card className="page-panel system-list__table-card">
          {!loading && filteredChannels.length === 0 ? (
            <PageEmpty description={t('business.observability.alertCenter.channelEmpty')} />
          ) : (
            <AppTable className="system-list__table" rowKey="id" loading={loading} columns={channelColumns} data={filteredChannels} pagination={false} />
          )}
        </Card>
      </TabPane>
    </Tabs>
  );
}

interface AlertRuleFormModalProps {
  t: TFunction;
  visible: boolean;
  form: FormInstance<RuleFormValues>;
  editing: boolean;
  datasources: DatasourceRow[];
  channels: NotificationChannelRow[];
  submitting: boolean;
  onOk: () => void;
  onCancel: () => void;
}

function AlertRuleFormModal({ t, visible, form, editing, datasources, channels, submitting, onOk, onCancel }: Readonly<AlertRuleFormModalProps>) {
  return (
    <AppModal
      visible={visible}
      title={t(editing ? 'business.observability.alertCenter.editRule' : 'business.observability.alertCenter.addRule')}
      confirmLoading={submitting}
      onOk={onOk}
      onCancel={onCancel}
    >
      <Form form={form} layout="vertical" initialValues={{ interval: 60, forDuration: 300, severity: 'warning' }}>
        <FormItem field="name" label={t('observability.alert_rule.name')} rules={requiredText(t)}>
          <Input />
        </FormItem>
        <FormItem field="datasourceId" label={t('observability.alert_rule.metric_source')} rules={[{ required: true }]}>
          <Select>
            {datasources.map((item) => (
              <Select.Option key={item.id} value={item.id}>
                {item.name}
              </Select.Option>
            ))}
          </Select>
        </FormItem>
        <FormItem label={t('business.observability.alertCenter.builder.label')} extra={t('business.observability.alertCenter.builder.hint')}>
          <Select
            allowClear
            placeholder={t('business.observability.alertCenter.builder.placeholder')}
            onChange={(key?: string) => {
              const preset = RULE_PRESETS.find((item) => item.key === key);
              if (preset) {
                form.setFieldsValue({ query: preset.query, forDuration: preset.forDuration, severity: preset.severity });
              }
            }}
          >
            {RULE_PRESETS.map((item) => (
              <Select.Option key={item.key} value={item.key}>
                {t(`business.observability.alertCenter.builder.${item.key}`)}
              </Select.Option>
            ))}
          </Select>
        </FormItem>
        <FormItem field="query" label="PromQL" rules={requiredText(t)}>
          <Input.TextArea autoSize={{ minRows: 3, maxRows: 6 }} />
        </FormItem>
        <FormItem field="severity" label={t('observability.alert_rule.severity')} rules={[{ required: true }]}>
          <Select>
            <Select.Option value="critical">{t('business.observability.alertCenter.severity.critical')}</Select.Option>
            <Select.Option value="warning">{t('business.observability.alertCenter.severity.warning')}</Select.Option>
            <Select.Option value="info">{t('business.observability.alertCenter.severity.info')}</Select.Option>
          </Select>
        </FormItem>
        <FormItem field="interval" label={t('business.observability.alertCenter.field.interval')} rules={[{ required: true, type: 'number', min: 10 }]}>
          <InputNumber min={10} />
        </FormItem>
        <FormItem field="forDuration" label={t('business.observability.alertCenter.field.forDuration')} rules={[{ required: true, type: 'number', min: 0 }]}>
          <InputNumber min={0} />
        </FormItem>
        <FormItem field="notificationChannels" label={t('business.observability.alertCenter.channelsTab')}>
          <Select mode="multiple">
            {channels.map((item) => (
              <Select.Option key={item.id} value={item.id}>
                {item.name}
              </Select.Option>
            ))}
          </Select>
        </FormItem>
      </Form>
    </AppModal>
  );
}

interface AlertChannelFormModalProps {
  t: TFunction;
  visible: boolean;
  form: FormInstance<ChannelFormValues>;
  editing: boolean;
  channelType: ChannelFormValues['type'] | undefined;
  submitting: boolean;
  onOk: () => void;
  onCancel: () => void;
}

function AlertChannelFormModal({ t, visible, form, editing, channelType, submitting, onOk, onCancel }: Readonly<AlertChannelFormModalProps>) {
  return (
    <AppModal
      visible={visible}
      title={t(editing ? 'business.observability.alertCenter.editChannel' : 'business.observability.alertCenter.addChannel')}
      confirmLoading={submitting}
      onOk={onOk}
      onCancel={onCancel}
    >
      <Form form={form} layout="vertical" initialValues={{ type: 'webhook', enabled: true }}>
        <FormItem field="name" label={t('business.observability.alertCenter.field.name')} rules={requiredText(t)}>
          <Input />
        </FormItem>
        <FormItem field="type" label={t('business.observability.alertCenter.field.type')} rules={[{ required: true }]}>
          <Select>
            <Select.Option value="webhook">Webhook</Select.Option>
            <Select.Option value="slack">Slack</Select.Option>
            <Select.Option value="dingtalk">DingTalk</Select.Option>
            <Select.Option value="feishu">Feishu</Select.Option>
            <Select.Option value="email">Email</Select.Option>
          </Select>
        </FormItem>
        <FormItem field="enabled" label={t('business.observability.alertCenter.field.enabled')} triggerPropName="checked">
          <Switch />
        </FormItem>
        {channelType === 'email' ? (
          <>
            <FormItem field="smtpHost" label={t('business.observability.alertCenter.field.smtpHost')} rules={requiredText(t)}>
              <Input placeholder="smtp.example.com" />
            </FormItem>
            <FormItem
              field="smtpPort"
              label={t('business.observability.alertCenter.field.smtpPort')}
              rules={[{ required: true, type: 'number', min: 1, max: 65535 }]}
            >
              <InputNumber min={1} max={65535} />
            </FormItem>
            <FormItem field="username" label={t('business.observability.alertCenter.field.smtpUser')}>
              <Input />
            </FormItem>
            <FormItem
              field="password"
              label={t('business.observability.alertCenter.field.smtpPassword')}
              extra={editing ? t('business.observability.alertCenter.field.secretKeep') : undefined}
            >
              <PasswordInput />
            </FormItem>
            <FormItem field="fromAddr" label={t('business.observability.alertCenter.field.fromAddr')} rules={requiredText(t)}>
              <Input placeholder="alert@example.com" />
            </FormItem>
            <FormItem
              field="recipients"
              label={t('business.observability.alertCenter.field.recipients')}
              rules={requiredText(t)}
              extra={t('business.observability.alertCenter.field.recipientsHint')}
            >
              <Input placeholder="ops@example.com, sre@example.com" />
            </FormItem>
          </>
        ) : (
          <>
            <FormItem
              field="webhookUrl"
              label={t('business.observability.alertCenter.field.webhookUrl')}
              rules={[{ required: true, type: 'url' }]}
              extra={editing ? t('business.observability.alertCenter.field.secretKeep') : undefined}
            >
              <Input />
            </FormItem>
            {channelType !== 'webhook' ? (
              <FormItem
                field="secret"
                label={t('business.observability.alertCenter.field.secret')}
                extra={editing ? t('business.observability.alertCenter.field.secretKeep') : undefined}
              >
                <PasswordInput />
              </FormItem>
            ) : null}
          </>
        )}
      </Form>
    </AppModal>
  );
}
