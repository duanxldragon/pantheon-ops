import { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Divider,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Timeline,
  Typography,
} from '@arco-design/web-react';
import { IconLaunch, IconPlus } from '@arco-design/web-react/icon';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import type { FormInstance } from '@arco-design/web-react/es/Form';
import type { TFunction } from 'i18next';
import {
  AppDrawer,
  AppModal,
  AppTable,
  PageEmpty,
  PageLoading,
  SearchToolbar,
  Status,
  buildStandardPagination,
} from '../../../components';
import PasswordInput from '../../../components/patterns/forms/PasswordInput';
import { formatDateTime } from '../../../core/format/dateTime';
import type { AlertEventRow, AlertRuleRow, DatasourceRow, NotificationChannelRow } from './api';
import {
  ALERT_PAGE_SIZE,
  eventStatusTone,
  formatTriggerValue,
  requiredText,
  RULE_PRESETS,
  severityStatusTone,
  type AlertDispositionAction,
  type AlertDispositionEntry,
  type ChannelFormValues,
  type RuleFormValues,
} from './alertCenterColumns';

const { TabPane } = Tabs;
const FormItem = Form.Item;

export interface AlertEventDetailDrawerProps {
  readonly t: TFunction;
  readonly selectedEvent: AlertEventRow | null;
  readonly selectedStatus: string;
  readonly selectedQuery: string;
  readonly selectedLabels: Record<string, string>;
  readonly selectedDispositions: AlertDispositionEntry[];
  readonly eventDetailLoading: boolean;
  readonly canViewDatasources: boolean;
  readonly canViewLogs: boolean;
  readonly canViewTraces?: boolean;
  readonly canViewK8s?: boolean;
  readonly canViewArgoCD?: boolean;
  readonly canViewDeploy?: boolean;
  readonly canViewAudit?: boolean;
  readonly onOpenDeploy?: (event: AlertEventRow) => void;
  readonly onOpenAudit?: (event: AlertEventRow) => void;
  readonly canUpdateRule: boolean;
  readonly dispositionNote: string;
  readonly onChangeDispositionNote: (value: string) => void;
  readonly silenceMinutes: number;
  readonly onChangeSilenceMinutes: (value: number) => void;
  readonly dispositionSubmitting: boolean;
  readonly onRecordDisposition: (action: AlertDispositionAction) => void;
  readonly onClose: () => void;
  readonly onOpenMonitoring: (event: AlertEventRow) => void;
  readonly onOpenLogs: (event: AlertEventRow) => void;
  readonly onOpenTraces: (event: AlertEventRow) => void;
  readonly onOpenK8s: (event: AlertEventRow) => void;
  readonly onOpenArgoCD: (event: AlertEventRow) => void;
}

function AlertEventMetadataSection({
  t,
  selectedEvent,
  selectedStatus,
  selectedQuery,
  selectedLabels,
}: Readonly<{
  t: TFunction;
  selectedEvent: AlertEventRow;
  selectedStatus: string;
  selectedQuery: string;
  selectedLabels: Record<string, string>;
}>) {
  const labelEntries = Object.entries(selectedLabels);
  const annotationEntries = Object.entries(selectedEvent.annotations ?? {});
  return (
    <>
      <Descriptions
        column={2}
        border
        size="small"
        data={[
          { label: t('observability.alert_record.rule_name'), value: selectedEvent.ruleName },
          {
            label: t('observability.alert_record.severity'),
            value: (
              <Status
                status={severityStatusTone(selectedEvent.severity)}
                label={t(`business.observability.alertCenter.severity.${selectedEvent.severity}`, {
                  defaultValue: selectedEvent.severity,
                })}
                size="small"
              />
            ),
          },
          {
            label: t('observability.alert_record.status'),
            value: (
              <Status
                status={eventStatusTone(selectedStatus)}
                label={t(`business.observability.alertCenter.eventStatus.${selectedStatus}`, {
                  defaultValue: selectedStatus,
                })}
                size="small"
              />
            ),
          },
          {
            label: t('business.observability.alertCenter.field.value'),
            value: formatTriggerValue(selectedEvent.value),
          },
          {
            label: t('observability.alert_record.fired_at'),
            value: formatDateTime(selectedEvent.firedAt),
          },
          {
            label: t('observability.alert_record.resolved_at'),
            value: selectedEvent.resolvedAt ? formatDateTime(selectedEvent.resolvedAt) : '-',
          },
          {
            label: t('business.observability.alertCenter.field.resource'),
            value: selectedEvent.resourceType
              ? [selectedEvent.resourceType, selectedEvent.resourceId ? `#${selectedEvent.resourceId}` : '', selectedEvent.resourceName || '']
                  .filter(Boolean)
                  .join(' / ')
              : '-',
          },
          {
            label: t('business.observability.alertCenter.field.groupKey'),
            value: selectedEvent.groupKey || '-',
          },
          {
            label: t('business.observability.alertCenter.field.closedAt'),
            value: selectedEvent.closedAt ? formatDateTime(selectedEvent.closedAt) : '-',
          },
          {
            label: t('business.observability.alertCenter.field.closedBy'),
            value: selectedEvent.closedBy || '-',
          },
        ]}
      />

      {selectedQuery ? (
        <div>
          <Typography.Text type="secondary">
            {t('business.observability.alertCenter.field.query')}
          </Typography.Text>
          <div className="ops-mt-md">
            <Typography.Text code copyable>
              {selectedQuery}
            </Typography.Text>
          </div>
        </div>
      ) : null}

      <div>
        <Typography.Text type="secondary">
          {t('business.observability.alertCenter.field.labels')}
        </Typography.Text>
        <div className="ops-mt-md">
          {labelEntries.length > 0 ? (
            <Space wrap size={6}>
              {labelEntries.map(([k, v]) => (
                <Tag key={k} color="gray">{`${k}=${v}`}</Tag>
              ))}
            </Space>
          ) : (
            <Typography.Text type="secondary">
              {t('business.observability.alertCenter.eventDetail.noLabels')}
            </Typography.Text>
          )}
        </div>
      </div>

      {annotationEntries.length > 0 ? (
        <Descriptions
          column={1}
          border
          size="small"
          title={t('business.observability.alertCenter.field.annotations')}
          data={annotationEntries.map(([k, v]) => ({
            label: k,
            value: v,
          }))}
        />
      ) : null}
    </>
  );
}

function AlertEventTroubleshootSection({
  t,
  selectedEvent,
  canViewDatasources,
  canViewLogs,
  canViewTraces,
  canViewK8s,
  canViewArgoCD,
  canViewDeploy,
  canViewAudit,
  onOpenMonitoring,
  onOpenLogs,
  onOpenTraces,
  onOpenK8s,
  onOpenArgoCD,
  onOpenDeploy,
  onOpenAudit,
}: Readonly<{
  t: TFunction;
  selectedEvent: AlertEventRow;
  canViewDatasources: boolean;
  canViewLogs: boolean;
  canViewTraces: boolean;
  canViewK8s: boolean;
  canViewArgoCD: boolean;
  canViewDeploy: boolean;
  canViewAudit: boolean;
  onOpenMonitoring: (event: AlertEventRow) => void;
  onOpenLogs: (event: AlertEventRow) => void;
  onOpenTraces: (event: AlertEventRow) => void;
  onOpenK8s: (event: AlertEventRow) => void;
  onOpenArgoCD: (event: AlertEventRow) => void;
  onOpenDeploy?: (event: AlertEventRow) => void;
  onOpenAudit?: (event: AlertEventRow) => void;
}>) {
  return (
    <div>
      <Typography.Title heading={6}>
        {t('business.observability.alertCenter.eventDetail.troubleshootTitle')}
      </Typography.Title>
      <Space wrap>
        {canViewDatasources ? (
          <Button
            type="primary"
            icon={<IconLaunch />}
            onClick={() => onOpenMonitoring(selectedEvent)}
          >
            {t('business.observability.alertCenter.eventDetail.openMonitoring')}
          </Button>
        ) : null}
        {canViewLogs ? (
          <Button icon={<IconLaunch />} onClick={() => onOpenLogs(selectedEvent)}>
            {t('business.observability.alertCenter.eventDetail.openLogs')}
          </Button>
        ) : null}
        {canViewTraces ? (
          <Button icon={<IconLaunch />} onClick={() => onOpenTraces(selectedEvent)}>
            {t('business.observability.alertCenter.eventDetail.openTraces')}
          </Button>
        ) : null}
        {canViewK8s ? (
          <Button icon={<IconLaunch />} onClick={() => onOpenK8s(selectedEvent)}>
            {t('business.observability.alertCenter.eventDetail.openK8s')}
          </Button>
        ) : null}
        {canViewArgoCD ? (
          <Button icon={<IconLaunch />} onClick={() => onOpenArgoCD(selectedEvent)}>
            {t('business.observability.alertCenter.eventDetail.openArgoCD')}
          </Button>
        ) : null}
        {canViewDeploy && onOpenDeploy ? (
          <Button icon={<IconLaunch />} onClick={() => onOpenDeploy(selectedEvent)}>
            {t('business.observability.alertCenter.eventDetail.openDeployTasks')}
          </Button>
        ) : null}
        {canViewAudit && onOpenAudit ? (
          <Button icon={<IconLaunch />} onClick={() => onOpenAudit(selectedEvent)}>
            {t('business.observability.alertCenter.eventDetail.openAudit')}
          </Button>
        ) : null}
      </Space>
    </div>
  );
}

function AlertEventDispositionSection({
  t,
  dispositionNote,
  onChangeDispositionNote,
  silenceMinutes,
  onChangeSilenceMinutes,
  dispositionSubmitting,
  onRecordDisposition,
}: Readonly<{
  t: TFunction;
  dispositionNote: string;
  onChangeDispositionNote: (value: string) => void;
  silenceMinutes: number;
  onChangeSilenceMinutes: (value: number) => void;
  dispositionSubmitting: boolean;
  onRecordDisposition: (action: AlertDispositionAction) => void;
}>) {
  return (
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
            onChange={onChangeDispositionNote}
            placeholder={t(
              'business.observability.alertCenter.eventDetail.dispositionNotePlaceholder',
            )}
          />
          <Space wrap>
            <Select
              size="small"
              value={silenceMinutes}
              onChange={(val) => onChangeSilenceMinutes(Number(val) || 60)}
              className="ops-select-sm"
            >
              <Select.Option value={30}>30m</Select.Option>
              <Select.Option value={60}>1h</Select.Option>
              <Select.Option value={240}>4h</Select.Option>
              <Select.Option value={1440}>24h</Select.Option>
            </Select>
            <Button
              type="outline"
              loading={dispositionSubmitting}
              onClick={() => onRecordDisposition('acknowledged')}
            >
              {t('business.observability.alertCenter.eventDetail.actionAck')}
            </Button>
            <Button
              type="outline"
              status="warning"
              loading={dispositionSubmitting}
              onClick={() => onRecordDisposition('silenced')}
            >
              {t('business.observability.alertCenter.eventDetail.actionSilence')}
            </Button>
            <Button
              type="primary"
              status="success"
              loading={dispositionSubmitting}
              onClick={() => onRecordDisposition('handled')}
            >
              {t('business.observability.alertCenter.eventDetail.actionHandled')}
            </Button>
            <Button
              type="outline"
              loading={dispositionSubmitting}
              onClick={() => onRecordDisposition('closed')}
            >
              {t('business.observability.alertCenter.eventDetail.actionClose')}
            </Button>
          </Space>
        </Space>
      </div>
    </>
  );
}

function AlertEventTimelineSection({
  t,
  selectedEvent,
  selectedDispositions,
  eventDetailLoading,
}: Readonly<{
  t: TFunction;
  selectedEvent: AlertEventRow;
  selectedDispositions: AlertDispositionEntry[];
  eventDetailLoading: boolean;
}>) {
  return (
    <div>
      <Typography.Title heading={6}>
        {t('business.observability.alertCenter.eventDetail.timelineTitle')}
      </Typography.Title>
      {eventDetailLoading ? <PageLoading /> : null}
      <Timeline>
        <Timeline.Item label={formatDateTime(selectedEvent.firedAt)} dotColor="var(--ds-status-error)">
          {t('business.observability.alertCenter.eventDetail.timelineFired', {
            value: formatTriggerValue(selectedEvent.value),
          })}
        </Timeline.Item>
        {selectedDispositions.map((entry, idx) => (
          <Timeline.Item
            key={`${entry.action}-${entry.at}-${idx}`}
            label={formatDateTime(entry.at)}
            dotColor={entry.action === 'handled' ? 'var(--ds-status-success)' : 'var(--ds-status-info)'}
          >
            <Space direction="vertical" size={2}>
              <Status
                status={eventStatusTone(entry.action)}
                label={t(`business.observability.alertCenter.eventStatus.${entry.action}`)}
                size="small"
              />
              {entry.note ? <Typography.Text type="secondary">{entry.note}</Typography.Text> : null}
            </Space>
          </Timeline.Item>
        ))}
        {selectedEvent.resolvedAt ? (
          <Timeline.Item
            label={formatDateTime(selectedEvent.resolvedAt)}
            dotColor="var(--ds-status-success)"
          >
            {t('business.observability.alertCenter.eventDetail.timelineResolved')}
          </Timeline.Item>
        ) : null}
        {selectedEvent.closedAt ? (
          <Timeline.Item
            label={formatDateTime(selectedEvent.closedAt)}
            dotColor="var(--ds-status-neutral)"
          >
            {t('business.observability.alertCenter.eventDetail.timelineClosed')}
          </Timeline.Item>
        ) : null}
      </Timeline>
    </div>
  );
}

export function AlertEventDetailDrawer({
  t,
  selectedEvent,
  selectedStatus,
  selectedQuery,
  selectedLabels,
  selectedDispositions,
  eventDetailLoading,
  canViewDatasources,
  canViewLogs,
  canViewTraces = false,
  canViewK8s = false,
  canViewArgoCD = false,
  canViewDeploy = false,
  canViewAudit = false,
  onOpenDeploy,
  onOpenAudit,
  canUpdateRule,
  dispositionNote,
  onChangeDispositionNote,
  silenceMinutes,
  onChangeSilenceMinutes,
  dispositionSubmitting,
  onRecordDisposition,
  onClose,
  onOpenMonitoring,
  onOpenLogs,
  onOpenTraces,
  onOpenK8s,
  onOpenArgoCD,
}: Readonly<AlertEventDetailDrawerProps>) {
  return (
    <AppDrawer
      visible={selectedEvent !== null}
      title={t('business.observability.alertCenter.eventDetail.title')}
      width="min(680px, 100vw)"
      footer={null}
      onCancel={onClose}
    >
      {selectedEvent ? (
        <Space direction="vertical" size={16} className="ops-full-width">
          <AlertEventMetadataSection
            t={t}
            selectedEvent={selectedEvent}
            selectedStatus={selectedStatus}
            selectedQuery={selectedQuery}
            selectedLabels={selectedLabels}
          />
          <Divider />
          <AlertEventTroubleshootSection
            t={t}
            selectedEvent={selectedEvent}
            canViewDatasources={canViewDatasources}
            canViewLogs={canViewLogs}
            canViewTraces={canViewTraces}
            canViewK8s={canViewK8s}
            canViewArgoCD={canViewArgoCD}
            canViewDeploy={canViewDeploy}
            canViewAudit={canViewAudit}
            onOpenDeploy={onOpenDeploy}
            onOpenAudit={onOpenAudit}
            onOpenMonitoring={onOpenMonitoring}
            onOpenLogs={onOpenLogs}
            onOpenTraces={onOpenTraces}
            onOpenK8s={onOpenK8s}
            onOpenArgoCD={onOpenArgoCD}
          />
          {canUpdateRule ? (
            <AlertEventDispositionSection
              t={t}
              dispositionNote={dispositionNote}
              onChangeDispositionNote={onChangeDispositionNote}
              silenceMinutes={silenceMinutes}
              onChangeSilenceMinutes={onChangeSilenceMinutes}
              dispositionSubmitting={dispositionSubmitting}
              onRecordDisposition={onRecordDisposition}
            />
          ) : null}
          <Divider />
          <AlertEventTimelineSection
            t={t}
            selectedEvent={selectedEvent}
            selectedDispositions={selectedDispositions}
            eventDetailLoading={eventDetailLoading}
          />
        </Space>
      ) : null}
    </AppDrawer>
  );
}

export interface AlertTabsProps {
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

export function AlertTabs({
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
    return rules.filter((r) =>
      [r.name, r.query, r.severity].filter(Boolean).join(' ').toLowerCase().includes(q),
    );
  }, [ruleKeyword, rules]);

  const filteredChannels = useMemo(() => {
    const q = channelKeyword.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter((c) =>
      [c.name, c.type].filter(Boolean).join(' ').toLowerCase().includes(q),
    );
  }, [channelKeyword, channels]);

  return (
    <Tabs activeTab={activeTab} onChange={onTabChange}>
      <TabPane key="events" title={t('business.observability.alertCenter.eventsTab')}>
        <SearchToolbar
          keyword={eventKeyword}
          keywordPlaceholder={t('business.observability.alertCenter.eventSearchPlaceholder')}
          onKeywordChange={onEventKeywordChange}
          onClearAll={onEventClearFilters}
          hasActiveFilters={Boolean(
            eventKeyword.trim() || eventStatusFilter || eventSeverityFilter,
          )}
          inlineFilters={
            <>
              <Select
                allowClear
                className="ops-select-sm"
                value={eventStatusFilter}
                placeholder={t('business.observability.alertCenter.eventStatusPlaceholder')}
                onChange={(value) => onEventStatusFilterChange(value || undefined)}
              >
                <Select.Option value="firing">
                  {t('business.observability.alertCenter.eventStatus.firing')}
                </Select.Option>
                <Select.Option value="resolved">
                  {t('business.observability.alertCenter.eventStatus.resolved')}
                </Select.Option>
                <Select.Option value="acknowledged">
                  {t('business.observability.alertCenter.eventStatus.acknowledged')}
                </Select.Option>
                <Select.Option value="silenced">
                  {t('business.observability.alertCenter.eventStatus.silenced')}
                </Select.Option>
                <Select.Option value="handled">
                  {t('business.observability.alertCenter.eventStatus.handled')}
                </Select.Option>
              </Select>
              <Select
                allowClear
                className="ops-select-sm"
                value={eventSeverityFilter}
                placeholder={t('business.observability.alertCenter.eventSeverityPlaceholder')}
                onChange={(value) => onEventSeverityFilterChange(value || undefined)}
              >
                <Select.Option value="critical">
                  {t('business.observability.alertCenter.severity.critical')}
                </Select.Option>
                <Select.Option value="warning">
                  {t('business.observability.alertCenter.severity.warning')}
                </Select.Option>
                <Select.Option value="info">
                  {t('business.observability.alertCenter.severity.info')}
                </Select.Option>
              </Select>
            </>
          }
        />
        <Card className="page-panel system-list__table-card">
          {!loading && events.length === 0 ? (
            <PageEmpty description={t('business.observability.alertRecord.empty')} />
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
              <Button
                type="primary"
                icon={<IconPlus />}
                disabled={datasources.length === 0}
                onClick={onAddRule}
              >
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
            <AppTable
              className="system-list__table"
              rowKey="id"
              loading={loading}
              columns={channelColumns}
              data={filteredChannels}
              pagination={false}
            />
          )}
        </Card>
      </TabPane>
    </Tabs>
  );
}

export interface AlertRuleFormModalProps {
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

export function AlertRuleFormModal({
  t,
  visible,
  form,
  editing,
  datasources,
  channels,
  submitting,
  onOk,
  onCancel,
}: Readonly<AlertRuleFormModalProps>) {
  return (
    <AppModal
      visible={visible}
      title={t(
        editing
          ? 'business.observability.alertCenter.editRule'
          : 'business.observability.alertCenter.addRule',
      )}
      confirmLoading={submitting}
      onOk={onOk}
      onCancel={onCancel}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ interval: 60, forDuration: 300, severity: 'warning' }}
      >
        <FormItem field="name" label={t('observability.alert_rule.name')} rules={requiredText(t)}>
          <Input />
        </FormItem>
        <FormItem
          field="datasourceId"
          label={t('observability.alert_rule.metric_source')}
          rules={[{ required: true }]}
        >
          <Select>
            {datasources.map((item) => (
              <Select.Option key={item.id} value={item.id}>
                {item.name}
              </Select.Option>
            ))}
          </Select>
        </FormItem>
        <FormItem
          label={t('business.observability.alertCenter.builder.label')}
          extra={t('business.observability.alertCenter.builder.hint')}
        >
          <Select
            allowClear
            placeholder={t('business.observability.alertCenter.builder.placeholder')}
            onChange={(key?: string) => {
              const preset = RULE_PRESETS.find((item) => item.key === key);
              if (preset) {
                form.setFieldsValue({
                  query: preset.query,
                  forDuration: preset.forDuration,
                  severity: preset.severity,
                });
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
        <FormItem
          field="severity"
          label={t('observability.alert_rule.severity')}
          rules={[{ required: true }]}
        >
          <Select>
            <Select.Option value="critical">
              {t('business.observability.alertCenter.severity.critical')}
            </Select.Option>
            <Select.Option value="warning">
              {t('business.observability.alertCenter.severity.warning')}
            </Select.Option>
            <Select.Option value="info">
              {t('business.observability.alertCenter.severity.info')}
            </Select.Option>
          </Select>
        </FormItem>
        <FormItem
          field="interval"
          label={t('business.observability.alertCenter.field.interval')}
          rules={[{ required: true, type: 'number', min: 10 }]}
        >
          <InputNumber min={10} />
        </FormItem>
        <FormItem
          field="forDuration"
          label={t('business.observability.alertCenter.field.forDuration')}
          rules={[{ required: true, type: 'number', min: 0 }]}
        >
          <InputNumber min={0} />
        </FormItem>
        <FormItem
          field="resourceType"
          label={t('business.observability.alertCenter.field.resourceType')}
        >
          <Select allowClear>
            <Select.Option value="service">
              {t('business.observability.alertCenter.resourceType.service')}
            </Select.Option>
            <Select.Option value="service_instance">
              {t('business.observability.alertCenter.resourceType.service_instance')}
            </Select.Option>
            <Select.Option value="host">
              {t('business.observability.alertCenter.resourceType.host')}
            </Select.Option>
            <Select.Option value="pod">
              {t('business.observability.alertCenter.resourceType.pod')}
            </Select.Option>
          </Select>
        </FormItem>
        <FormItem
          field="resourceId"
          label={t('business.observability.alertCenter.field.resourceId')}
        >
          <InputNumber min={0} precision={0} />
        </FormItem>
        <FormItem
          field="resourceName"
          label={t('business.observability.alertCenter.field.resourceName')}
        >
          <Input maxLength={191} />
        </FormItem>
        <FormItem
          field="groupKey"
          label={t('business.observability.alertCenter.field.groupKey')}
        >
          <Input maxLength={191} />
        </FormItem>
        <FormItem
          field="notificationChannels"
          label={t('business.observability.alertCenter.channelsTab')}
        >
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

export interface AlertChannelFormModalProps {
  t: TFunction;
  visible: boolean;
  form: FormInstance<ChannelFormValues>;
  editing: boolean;
  channelType: ChannelFormValues['type'] | undefined;
  submitting: boolean;
  onOk: () => void;
  onCancel: () => void;
}

export function AlertChannelFormModal({
  t,
  visible,
  form,
  editing,
  channelType,
  submitting,
  onOk,
  onCancel,
}: Readonly<AlertChannelFormModalProps>) {
  return (
    <AppModal
      visible={visible}
      title={t(
        editing
          ? 'business.observability.alertCenter.editChannel'
          : 'business.observability.alertCenter.addChannel',
      )}
      confirmLoading={submitting}
      onOk={onOk}
      onCancel={onCancel}
    >
      <Form form={form} layout="vertical" initialValues={{ type: 'webhook', enabled: true }}>
        <FormItem
          field="name"
          label={t('business.observability.alertCenter.field.name')}
          rules={requiredText(t)}
        >
          <Input />
        </FormItem>
        <FormItem
          field="type"
          label={t('business.observability.alertCenter.field.type')}
          rules={[{ required: true }]}
        >
          <Select>
            <Select.Option value="webhook">Webhook</Select.Option>
            <Select.Option value="slack">Slack</Select.Option>
            <Select.Option value="dingtalk">DingTalk</Select.Option>
            <Select.Option value="feishu">Feishu</Select.Option>
            <Select.Option value="email">Email</Select.Option>
          </Select>
        </FormItem>
        <FormItem
          field="enabled"
          label={t('business.observability.alertCenter.field.enabled')}
          triggerPropName="checked"
        >
          <Switch />
        </FormItem>
        {channelType === 'email' ? (
          <>
            <FormItem
              field="smtpHost"
              label={t('business.observability.alertCenter.field.smtpHost')}
              rules={requiredText(t)}
            >
              <Input placeholder="smtp.example.com" />
            </FormItem>
            <FormItem
              field="smtpPort"
              label={t('business.observability.alertCenter.field.smtpPort')}
              rules={[{ required: true, type: 'number', min: 1, max: 65535 }]}
            >
              <InputNumber min={1} max={65535} />
            </FormItem>
            <FormItem
              field="username"
              label={t('business.observability.alertCenter.field.smtpUser')}
            >
              <Input />
            </FormItem>
            <FormItem
              field="password"
              label={t('business.observability.alertCenter.field.smtpPassword')}
              extra={editing ? t('business.observability.alertCenter.field.secretKeep') : undefined}
            >
              <PasswordInput />
            </FormItem>
            <FormItem
              field="fromAddr"
              label={t('business.observability.alertCenter.field.fromAddr')}
              rules={requiredText(t)}
            >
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
                extra={
                  editing ? t('business.observability.alertCenter.field.secretKeep') : undefined
                }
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
