import { Button, Popconfirm, Space, Switch, Tag, Typography } from '@arco-design/web-react';
import { IconDelete, IconEdit, IconEye, IconSend } from '@arco-design/web-react/icon';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import type { TFunction } from 'i18next';
import { Status } from '../../../components';
import { TABLE_ACTION_COLUMN_WIDTH } from '../../../components/patterns/table/tableAction';
import { TABLE_COLUMN_WIDTH } from '../../../components/patterns/table/tableColumnWidth';
import { formatDateTime } from '../../../core/format/dateTime';
import {
  deleteAlertRule,
  deleteNotificationChannel,
  toggleAlertRule,
  type AlertEventRow,
  type AlertRuleRow,
  type NotificationChannelPayload,
  type NotificationChannelRow,
} from './api';

export const ALERT_PAGE_SIZE = 20;
const DISPOSITION_STORAGE_KEY = 'pantheon.observability.alertEventDispositions';

export type AlertDispositionAction = 'acknowledged' | 'silenced' | 'handled' | 'closed';

export interface AlertDispositionEntry {
  action: AlertDispositionAction;
  note?: string;
  at: string;
}

export type DispositionMap = Record<string, AlertDispositionEntry[]>;

export function loadDispositions(): DispositionMap {
  if (globalThis.window === undefined) return {};
  try {
    const raw = globalThis.window.sessionStorage.getItem(DISPOSITION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as DispositionMap)
      : {};
  } catch {
    return {};
  }
}

export function saveDispositions(map: DispositionMap): void {
  if (globalThis.window === undefined) return;
  try {
    globalThis.window.sessionStorage.setItem(DISPOSITION_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / private mode failures.
  }
}

export interface RuleFormValues {
  name: string;
  datasourceId: number;
  query: string;
  interval: number;
  forDuration: number;
  severity: 'critical' | 'warning' | 'info';
  resourceType?: string;
  resourceId?: number;
  resourceName?: string;
  groupKey?: string;
  notificationChannels?: number[];
}

export interface ChannelFormValues {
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

export const RULE_PRESETS: {
  key: string;
  query: string;
  forDuration: number;
  severity: RuleFormValues['severity'];
}[] = [
  { key: 'targetDown', query: 'up == 0', forDuration: 60, severity: 'critical' },
  {
    key: 'errorRate',
    query:
      'sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m])) > 0.05',
    forDuration: 300,
    severity: 'critical',
  },
  {
    key: 'cpuHigh',
    query: '100 - (avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100) > 85',
    forDuration: 300,
    severity: 'warning',
  },
  {
    key: 'memoryHigh',
    query: '(1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes) * 100 > 90',
    forDuration: 300,
    severity: 'warning',
  },
  {
    key: 'diskHigh',
    query:
      '(1 - node_filesystem_avail_bytes{fstype!~"tmpfs|overlay"} / node_filesystem_size_bytes{fstype=~"ext4|xfs"}) * 100 > 90',
    forDuration: 300,
    severity: 'warning',
  },
];

export function requiredText(t: TFunction) {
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

export function severityStatusTone(value: string): 'error' | 'warning' | 'info' {
  if (value === 'critical') return 'error';
  if (value === 'warning') return 'warning';
  return 'info';
}

export function eventStatusTone(
  status: string,
): 'error' | 'info' | 'warning' | 'success' | 'neutral' {
  if (status === 'firing') return 'error';
  if (status === 'acknowledged') return 'info';
  if (status === 'silenced') return 'warning';
  if (status === 'handled' || status === 'resolved') return 'success';
  if (status === 'closed') return 'neutral';
  return 'neutral';
}

export function formatTriggerValue(value: number | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '-';
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(4)));
}

export function extractEventLabels(
  event: AlertEventRow,
  ruleById: Map<number, AlertRuleRow>,
): Record<string, string> {
  if (event.labels && Object.keys(event.labels).length > 0) {
    return event.labels;
  }
  return ruleById.get(event.ruleId)?.labels ?? {};
}

export function extractServiceLabel(labels: Record<string, string>): string {
  const candidates = ['service', 'app', 'application', 'job', 'instance'];
  for (const key of candidates) {
    const value = labels[key]?.trim();
    if (value) return value;
  }
  return '';
}

export function buildTroubleshootWindow(event: AlertEventRow): { start: string; end: string } {
  const firedMs = Date.parse(event.firedAt);
  const baseFiredMs = Number.isFinite(firedMs) ? firedMs : Date.now() - 15 * 60_000;
  const resolvedMs = event.resolvedAt ? Date.parse(event.resolvedAt) : Number.NaN;
  const startMs = baseFiredMs - 15 * 60_000;
  let endMs =
    Number.isFinite(resolvedMs) && resolvedMs > baseFiredMs
      ? resolvedMs + 5 * 60_000
      : baseFiredMs + 15 * 60_000;
  if (endMs - startMs > 24 * 60 * 60_000) {
    endMs = startMs + 24 * 60 * 60_000;
  }
  return {
    start: new Date(startMs).toISOString(),
    end: new Date(endMs).toISOString(),
  };
}

export function effectiveEventStatus(event: AlertEventRow, dispositions: DispositionMap): string {
  if (event.status === 'closed') return 'closed';
  if (event.status === 'resolved') return 'resolved';
  const latestEntry = dispositions[String(event.id)]?.at(-1);
  if (latestEntry) {
    return latestEntry.action;
  }
  return event.status;
}

export function configString(config: Record<string, unknown> | undefined, key: string): string {
  const value = config?.[key];
  return typeof value === 'string' ? value : '';
}

export function configNumber(
  config: Record<string, unknown> | undefined,
  key: string,
): number | undefined {
  const value = config?.[key];
  return typeof value === 'number' ? value : undefined;
}

export function configRecipients(config: Record<string, unknown> | undefined): string {
  const value = config?.recipients;
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string').join(', ')
    : '';
}

export function buildChannelConfig(values: ChannelFormValues): Record<string, unknown> {
  if (values.type === 'webhook') {
    return { url: values.webhookUrl, method: 'POST', timeout: 10 };
  }
  if (values.type === 'email') {
    const config: Record<string, unknown> = {
      smtpHost: values.smtpHost,
      smtpPort: values.smtpPort,
      username: values.username,
      fromAddr: values.fromAddr,
      recipients: (values.recipients ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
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

export function channelTypeConfig(row: NotificationChannelRow): Record<string, unknown> {
  return row.config ?? {};
}

export function buildRuleColumns(options: {
  t: TFunction;
  canDeleteRule: boolean;
  canUpdateRule: boolean;
  load: () => Promise<void>;
  onEdit: (row: AlertRuleRow) => void;
}): ColumnProps<AlertRuleRow>[] {
  const { t, canDeleteRule, canUpdateRule, load, onEdit } = options;
  return [
    {
      title: t('observability.alert_rule.name'),
      dataIndex: 'name',
      width: TABLE_COLUMN_WIDTH.lg,
    },
    {
      title: t('observability.alert_rule.metric_source'),
      dataIndex: 'datasourceName',
      width: TABLE_COLUMN_WIDTH.name,
    },
    { title: t('observability.alert_rule.promql'), dataIndex: 'query', ellipsis: true },
    {
      title: t('observability.alert_rule.severity'),
      dataIndex: 'severity',
      width: TABLE_COLUMN_WIDTH.status,
      render: (value: string) => (
        <Status
          status={severityStatusTone(value)}
          label={t(`business.observability.alertCenter.severity.${value}`, { defaultValue: value })}
          size="small"
        />
      ),
    },
    {
      title: t('observability.alert_rule.status'),
      dataIndex: 'enabled',
      width: TABLE_COLUMN_WIDTH.status,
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
    {
      title: t('business.observability.alertCenter.firedCount'),
      dataIndex: 'firedCount',
      width: TABLE_COLUMN_WIDTH.status,
    },
    {
      title: t('common.action'),
      width: TABLE_ACTION_COLUMN_WIDTH.medium,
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

export function buildEventColumns(options: {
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
      width: TABLE_COLUMN_WIDTH.tagGroup,
      render: (value: string, row) => (
        <Button type="text" style={{ padding: 0 }} onClick={() => onOpenDetail(row)}>
          {value}
        </Button>
      ),
    },
    {
      title: t('observability.alert_record.severity'),
      dataIndex: 'severity',
      width: TABLE_COLUMN_WIDTH.status,
      render: (value: string) => (
        <Status
          status={severityStatusTone(value)}
          label={t(`business.observability.alertCenter.severity.${value}`, { defaultValue: value })}
          size="small"
        />
      ),
    },
    {
      title: t('observability.alert_record.status'),
      dataIndex: 'status',
      width: TABLE_COLUMN_WIDTH.code,
      render: (_: string, row) => {
        const status = effectiveEventStatus(row, dispositions);
        return (
          <Status
            status={eventStatusTone(status)}
            label={t(`business.observability.alertCenter.eventStatus.${status}`, {
              defaultValue: status,
            })}
            size="small"
          />
        );
      },
    },
    {
      title: t('business.observability.alertCenter.field.value'),
      dataIndex: 'value',
      width: TABLE_COLUMN_WIDTH.status,
      render: (value: number) => (
        <Typography.Text code>{formatTriggerValue(value)}</Typography.Text>
      ),
    },
    {
      title: t('business.observability.alertCenter.field.labels'),
      dataIndex: 'labels',
      width: TABLE_COLUMN_WIDTH.xl,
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
            {row.groupKey ? <Tag size="small" color="arcoblue">{`group=${row.groupKey}`}</Tag> : null}
          </Space>
        );
      },
    },
    {
      title: t('observability.alert_record.fired_at'),
      dataIndex: 'firedAt',
      width: TABLE_COLUMN_WIDTH.datetime,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: t('observability.alert_record.resolved_at'),
      dataIndex: 'resolvedAt',
      width: TABLE_COLUMN_WIDTH.datetime,
      render: (value?: string) => (value ? formatDateTime(value) : '-'),
    },
    {
      title: t('common.action'),
      width: TABLE_ACTION_COLUMN_WIDTH.single,
      fixed: 'right',
      render: (_: unknown, row) => (
        <Button type="text" icon={<IconEye />} onClick={() => onOpenDetail(row)}>
          {t('common.detail')}
        </Button>
      ),
    },
  ];
}

export function buildChannelColumns(options: {
  t: TFunction;
  canManageChannels: boolean;
  load: () => Promise<void>;
  onEdit: (row: NotificationChannelRow) => void;
  testingId: number | null;
  onTest: (row: NotificationChannelRow) => void;
}): ColumnProps<NotificationChannelRow>[] {
  const { t, canManageChannels, load, onEdit, testingId, onTest } = options;
  return [
    {
      title: t('business.observability.alertCenter.field.name'),
      dataIndex: 'name',
      width: TABLE_COLUMN_WIDTH.lg,
    },
    {
      title: t('business.observability.alertCenter.field.type'),
      dataIndex: 'type',
      width: TABLE_COLUMN_WIDTH.code,
      render: (value: string) => <Tag color="cyan">{value}</Tag>,
    },
    {
      title: t('business.observability.alertCenter.field.status'),
      dataIndex: 'enabled',
      width: TABLE_COLUMN_WIDTH.code,
      render: (enabled: boolean, row) => {
        const key = enabled ? row.status || 'active' : 'disabled';
        return (
          <Status
            status={enabled && row.status === 'active' ? 'success' : 'neutral'}
            label={t(`business.observability.alertCenter.channelStatus.${key}`, {
              defaultValue: key,
            })}
            size="small"
          />
        );
      },
    },
    {
      title: t('common.action'),
      width: TABLE_ACTION_COLUMN_WIDTH.wide,
      fixed: 'right',
      render: (_: unknown, row) =>
        canManageChannels ? (
          <Space className="system-list__actions">
            <Popconfirm
              title={t('business.observability.alertCenter.channelTestConfirm')}
              onOk={() => onTest(row)}
            >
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
