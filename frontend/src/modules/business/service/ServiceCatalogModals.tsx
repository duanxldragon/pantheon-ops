import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Card, Form, Input, Select, Switch } from '@arco-design/web-react';
import { IconPlus } from '@arco-design/web-react/icon';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import type { FormInstance } from '@arco-design/web-react/es/Form';
import {
  AppModal,
  AppTable,
  PageEmpty,
  PageError,
  PageLoading,
  SearchToolbar,
  buildStandardPagination,
} from '../../../components';
import { isForbiddenRequestError } from '../../../api/request';
import type { BizScopeOptionItem, EnvironmentOption } from '../bizscope/api';
import type { HostRow } from '../cmdb/host/api';
import type { K8sClusterRow, K8sNamespaceRow, K8sWorkloadRow } from '../k8s/api';
import type { ApplicationRow, ServiceInstanceRow, ServiceRow } from './api';
import {
  legacyEnvironmentOptions,
  type ApplicationFormValues,
  type CatalogQuery,
  type InstanceFormValues,
  type ServiceFormValues,
} from './serviceCatalogHelpers';

const FormItem = Form.Item;

export function CatalogLookupNotice({ error }: Readonly<{ error: unknown }>) {
  const { t } = useTranslation();
  if (!error) {
    return null;
  }
  const messageKey = isForbiddenRequestError(error)
    ? 'business.service.catalog.optionsForbidden'
    : 'business.service.catalog.optionsFailed';
  return <Alert type="error" content={t(messageKey)} />;
}

export interface CatalogStateNoticesProps {
  readonly loading: boolean;
  readonly error: unknown;
  readonly applicationCount: number;
  readonly serviceCount: number;
  readonly onRetry: () => void;
}

export function CatalogStateNotices({
  loading,
  error,
  applicationCount,
  serviceCount,
  onRetry,
}: Readonly<CatalogStateNoticesProps>) {
  const catalogEmpty = applicationCount === 0 && serviceCount === 0;
  return (
    <>
      {loading && catalogEmpty ? <PageLoading /> : null}
      {error ? <PageError onRetry={onRetry} /> : null}
    </>
  );
}

export interface CatalogTabPanelProps<T> {
  readonly loading: boolean;
  readonly rows: T[];
  readonly columns: ColumnProps<T>[];
  readonly rowKey: string;
  readonly emptyText: string;
  readonly canCreate: boolean;
  readonly addLabel: string;
  readonly addDisabled: boolean;
  readonly onAdd: () => void;
  readonly query: CatalogQuery;
  readonly total: number;
  readonly onQueryChange: (query: CatalogQuery) => void;
  readonly keywordPlaceholder?: string;
  readonly filters?: ReactNode;
  readonly filtersActive?: boolean;
}

export function CatalogTabPanel<T>({
  loading,
  rows,
  columns,
  rowKey,
  emptyText,
  canCreate,
  addLabel,
  addDisabled,
  onAdd,
  query,
  total,
  onQueryChange,
  keywordPlaceholder,
  filters,
  filtersActive,
}: Readonly<CatalogTabPanelProps<T>>) {
  const { t } = useTranslation();
  return (
    <>
      <SearchToolbar
        keyword={query.keyword ?? ''}
        keywordPlaceholder={keywordPlaceholder}
        onKeywordChange={
          keywordPlaceholder ? (keyword) => onQueryChange({ ...query, page: 1, keyword }) : undefined
        }
        inlineFilters={filters}
        hasActiveFilters={Boolean(query.keyword) || Boolean(filtersActive)}
        onClearAll={() =>
          onQueryChange({
            ...query,
            page: 1,
            keyword: '',
            applicationId: undefined,
            serviceId: undefined,
            environment: undefined,
            targetType: undefined,
            status: undefined,
          })
        }
        extra={
          canCreate ? (
            <Button type="primary" icon={<IconPlus />} disabled={addDisabled} onClick={onAdd}>
              {addLabel}
            </Button>
          ) : undefined
        }
      />
      <Card className="page-panel system-list__table-card">
        {!loading && rows.length === 0 && total === 0 ? (
          <PageEmpty description={emptyText} />
        ) : (
          <AppTable
            className="system-list__table"
            rowKey={rowKey}
            columns={columns}
            data={rows}
            loading={loading}
            pagination={buildStandardPagination(t, {
              current: query.page,
              pageSize: query.pageSize,
              total,
              pageSizeChangeResetCurrent: true,
              onChange: (page, pageSize) => onQueryChange({ ...query, page, pageSize }),
            })}
            scroll={{ x: 'max-content' }}
          />
        )}
      </Card>
    </>
  );
}

export interface ApplicationFormModalProps {
  readonly visible: boolean;
  readonly submitting: boolean;
  readonly form: FormInstance<ApplicationFormValues>;
  readonly bizScopes: BizScopeOptionItem[];
  readonly editing?: ApplicationRow;
  readonly optionsLoading: boolean;
  readonly optionsError: unknown;
  readonly onOk: () => void;
  readonly onCancel: () => void;
}

export function ApplicationFormModal({
  visible,
  submitting,
  form,
  bizScopes,
  editing,
  optionsLoading,
  optionsError,
  onOk,
  onCancel,
}: Readonly<ApplicationFormModalProps>) {
  const { t } = useTranslation();
  return (
    <AppModal
      visible={visible}
      title={t(editing ? 'business.service.catalog.editApplication' : 'business.service.catalog.addApplication')}
      confirmLoading={submitting}
      okButtonProps={{ disabled: !editing && (optionsLoading || Boolean(optionsError)) }}
      onOk={onOk}
      onCancel={onCancel}
    >
      <CatalogLookupNotice error={optionsError} />
      <Form form={form} layout="vertical">
        <FormItem field="code" label={t('business.service.catalog.field.code')} rules={[{ required: true }]}>
          <Input disabled={Boolean(editing)} />
        </FormItem>
        <FormItem field="name" label={t('business.service.catalog.field.application')} rules={[{ required: true }]}>
          <Input />
        </FormItem>
        <FormItem field="businessScopeId" label={t('business.service.catalog.field.scope')} rules={[{ required: true }]}>
          <Select disabled={Boolean(editing)} loading={optionsLoading}>
            {editing ? (
              <Select.Option value={editing.businessScopeId}>{editing.businessScopeName}</Select.Option>
            ) : (
              bizScopes.map((item) => (
                <Select.Option key={item.id} value={item.id}>
                  {item.name}
                </Select.Option>
              ))
            )}
          </Select>
        </FormItem>
        <FormItem field="owner" label={t('business.service.catalog.field.owner')}>
          <Input />
        </FormItem>
        <FormItem field="remark" label={t('common.remark')}>
          <Input.TextArea />
        </FormItem>
      </Form>
    </AppModal>
  );
}

export interface ServiceFormModalProps {
  readonly visible: boolean;
  readonly submitting: boolean;
  readonly form: FormInstance<ServiceFormValues>;
  readonly applications: ApplicationRow[];
  readonly editing?: ServiceRow;
  readonly optionsLoading: boolean;
  readonly optionsError: unknown;
  readonly onApplicationSearch: (keyword: string) => void;
  readonly onOk: () => void;
  readonly onCancel: () => void;
}

export function ServiceFormModal({
  visible,
  submitting,
  form,
  applications,
  editing,
  optionsLoading,
  optionsError,
  onApplicationSearch,
  onOk,
  onCancel,
}: Readonly<ServiceFormModalProps>) {
  const { t } = useTranslation();
  return (
    <AppModal
      visible={visible}
      title={t(editing ? 'business.service.catalog.editService' : 'business.service.catalog.addService')}
      confirmLoading={submitting}
      okButtonProps={{ disabled: !editing && (optionsLoading || Boolean(optionsError)) }}
      onOk={onOk}
      onCancel={onCancel}
    >
      <CatalogLookupNotice error={optionsError} />
      <Form form={form} layout="vertical">
        <FormItem field="applicationId" label={t('business.service.catalog.field.application')} rules={[{ required: true }]}>
          <Select
            disabled={Boolean(editing)}
            showSearch
            filterOption={false}
            onSearch={onApplicationSearch}
            loading={optionsLoading}
          >
            {editing ? (
              <Select.Option value={editing.applicationId}>{editing.applicationName}</Select.Option>
            ) : (
              applications.map((item) => (
                <Select.Option key={item.id} value={item.id}>
                  {item.name}
                </Select.Option>
              ))
            )}
          </Select>
        </FormItem>
        <FormItem field="code" label={t('business.service.catalog.field.code')} rules={[{ required: true }]}>
          <Input disabled={Boolean(editing)} />
        </FormItem>
        <FormItem field="name" label={t('business.service.catalog.field.service')} rules={[{ required: true }]}>
          <Input />
        </FormItem>
        <FormItem field="runtimeType" label={t('business.service.catalog.field.runtime')} rules={[{ required: true }]}>
          <Select>
            {['vm', 'k8s', 'hybrid'].map((runtime) => (
              <Select.Option key={runtime} value={runtime}>
                {t(`business.service.catalog.runtime.${runtime}`)}
              </Select.Option>
            ))}
          </Select>
        </FormItem>
        <FormItem field="description" label={t('common.description')}>
          <Input.TextArea />
        </FormItem>
      </Form>
    </AppModal>
  );
}

export type InstanceTargetType = 'vm' | 'k8s';

interface InstanceEditingSectionProps {
  readonly editing: ServiceInstanceRow;
  readonly changingTarget: boolean;
  readonly onChangingTarget: (enabled: boolean) => void;
}

function InstanceEditingSection({
  editing,
  changingTarget,
  onChangingTarget,
}: Readonly<InstanceEditingSectionProps>) {
  const { t } = useTranslation();
  const bindingValue =
    editing.targetType === 'vm'
      ? t('business.service.catalog.hostBinding', { id: editing.hostId })
      : `${editing.namespace}/${editing.workloadKind}/${editing.workloadName}`;
  return (
    <>
      <FormItem label={t('business.service.catalog.field.service')}>
        <Input value={editing.serviceName} readOnly />
      </FormItem>
      <FormItem label={t('business.service.catalog.field.binding')}>
        <Input value={bindingValue} readOnly />
      </FormItem>
      <FormItem label={t('business.service.catalog.currentVersion')}>
        <Input value={editing.currentVersion} readOnly />
      </FormItem>
      <FormItem label={t('business.service.catalog.changeTarget')}>
        <Switch checked={changingTarget} onChange={onChangingTarget} />
      </FormItem>
      {changingTarget ? <Alert type="info" content={t('business.service.catalog.targetChangeHint')} /> : null}
    </>
  );
}

interface InstanceCreateServiceSectionProps {
  readonly services: ServiceRow[];
  readonly environmentOptions: EnvironmentOption[];
  readonly environmentDefined: boolean;
  readonly environmentLoading: boolean;
  readonly optionsLoading: boolean;
  readonly onServiceSearch: (keyword: string) => void;
  readonly onServiceChange: (serviceId: number) => void;
}

function InstanceCreateServiceSection({
  services,
  environmentOptions,
  environmentDefined,
  environmentLoading,
  optionsLoading,
  onServiceSearch,
  onServiceChange,
}: Readonly<InstanceCreateServiceSectionProps>) {
  const { t } = useTranslation();
  const resolvedEnvironmentOptions = environmentDefined ? environmentOptions : legacyEnvironmentOptions;
  return (
    <>
      <FormItem field="serviceId" label={t('business.service.catalog.field.service')} rules={[{ required: true }]}>
        <Select
          showSearch
          filterOption={false}
          onSearch={onServiceSearch}
          onChange={onServiceChange}
          loading={optionsLoading}
        >
          {services.map((item) => (
            <Select.Option key={item.id} value={item.id}>
              {item.applicationName} / {item.name}
            </Select.Option>
          ))}
        </Select>
      </FormItem>
      <FormItem field="environment" label={t('business.service.instance.environment')} rules={[{ required: true }]}>
        <Select loading={environmentLoading}>
          {resolvedEnvironmentOptions.map((option) => (
            <Select.Option key={option.value} value={option.value}>
              {option.label || option.value}
            </Select.Option>
          ))}
        </Select>
      </FormItem>
      {environmentDefined && environmentOptions.length === 0 ? (
        <Alert type="error" content={t('business.service.catalog.environmentUnavailable')} />
      ) : null}
    </>
  );
}

interface InstanceTargetFieldsSectionProps {
  readonly allowedTargetTypes: InstanceTargetType[];
  readonly targetType: InstanceTargetType;
  readonly hosts: HostRow[];
  readonly clusters: K8sClusterRow[];
  readonly namespaces: K8sNamespaceRow[];
  readonly workloads: K8sWorkloadRow[];
  readonly clusterId?: number;
  readonly namespace?: string;
  readonly workloadKind?: string;
  readonly optionsLoading: boolean;
  readonly onTargetTypeChange: (value: InstanceTargetType) => void;
  readonly onTargetSearch: (keyword: string) => void;
  readonly onClusterChange: (id: number) => void;
  readonly onNamespaceChange: (name: string) => void;
  readonly onWorkloadKindChange: (kind: string) => void;
}

function InstanceTargetFieldsSection({
  allowedTargetTypes,
  targetType,
  hosts,
  clusters,
  namespaces,
  workloads,
  clusterId,
  namespace,
  workloadKind,
  optionsLoading,
  onTargetTypeChange,
  onTargetSearch,
  onClusterChange,
  onNamespaceChange,
  onWorkloadKindChange,
}: Readonly<InstanceTargetFieldsSectionProps>) {
  const { t } = useTranslation();
  return (
    <>
      <FormItem field="targetType" label={t('business.service.instance.target')} rules={[{ required: true }]}>
        <Select onChange={onTargetTypeChange}>
          {allowedTargetTypes.map((value) => (
            <Select.Option key={value} value={value}>
              {t(`business.service.catalog.runtime.${value}`)}
            </Select.Option>
          ))}
        </Select>
      </FormItem>
      {targetType === 'vm' ? (
        <FormItem field="hostId" label={t('business.service.catalog.host')} rules={[{ required: true }]}>
          <Select showSearch filterOption={false} onSearch={onTargetSearch} loading={optionsLoading}>
            {hosts.map((item) => (
              <Select.Option key={item.id} value={item.id}>
                {item.hostname} ({item.ip})
              </Select.Option>
            ))}
          </Select>
        </FormItem>
      ) : (
        <>
          <FormItem field="k8sClusterId" label={t('business.service.catalog.field.cluster')} rules={[{ required: true }]}>
            <Select
              showSearch
              filterOption={false}
              onSearch={onTargetSearch}
              onChange={onClusterChange}
              loading={optionsLoading}
            >
              {clusters.map((item) => (
                <Select.Option key={item.id} value={item.id}>
                  {item.name}
                </Select.Option>
              ))}
            </Select>
          </FormItem>
          <FormItem field="namespace" label={t('business.service.catalog.field.namespace')} rules={[{ required: true }]}>
            <Select disabled={!clusterId} loading={optionsLoading} showSearch onChange={onNamespaceChange}>
              {namespaces.map((item) => (
                <Select.Option key={item.name} value={item.name}>
                  {item.name}
                </Select.Option>
              ))}
            </Select>
          </FormItem>
          <FormItem field="workloadKind" label={t('business.service.catalog.field.workloadKind')} rules={[{ required: true }]}>
            <Select disabled={!namespace} onChange={onWorkloadKindChange}>
              {['Deployment', 'StatefulSet', 'DaemonSet'].map((kind) => (
                <Select.Option key={kind} value={kind}>
                  {kind}
                </Select.Option>
              ))}
            </Select>
          </FormItem>
          <FormItem field="workloadName" label={t('business.service.catalog.field.workloadName')} rules={[{ required: true }]}>
            <Select disabled={!workloadKind} loading={optionsLoading} showSearch>
              {workloads.map((item) => (
                <Select.Option key={`${item.kind}/${item.name}`} value={item.name}>
                  {item.name}
                </Select.Option>
              ))}
            </Select>
          </FormItem>
        </>
      )}
    </>
  );
}

export interface InstanceFormModalProps {
  readonly visible: boolean;
  readonly submitting: boolean;
  readonly form: FormInstance<InstanceFormValues>;
  readonly services: ServiceRow[];
  readonly environmentOptions: EnvironmentOption[];
  readonly environmentDefined: boolean;
  readonly environmentLoading: boolean;
  readonly clusters: K8sClusterRow[];
  readonly hosts: HostRow[];
  readonly namespaces: K8sNamespaceRow[];
  readonly workloads: K8sWorkloadRow[];
  readonly editing?: ServiceInstanceRow;
  readonly changingTarget: boolean;
  readonly onChangingTarget: (enabled: boolean) => void;
  readonly optionsLoading: boolean;
  readonly optionsError: unknown;
  readonly clusterId?: number;
  readonly namespace?: string;
  readonly workloadKind?: string;
  readonly onServiceSearch: (keyword: string) => void;
  readonly onTargetSearch: (keyword: string) => void;
  readonly onClusterChange: (id: number) => void;
  readonly onNamespaceChange: (name: string) => void;
  readonly onWorkloadKindChange: (kind: string) => void;
  readonly allowedTargetTypes: InstanceTargetType[];
  readonly targetType: InstanceTargetType;
  readonly onOk: () => void;
  readonly onCancel: () => void;
  readonly onServiceChange: (serviceId: number) => void;
  readonly onTargetTypeChange: (value: InstanceTargetType) => void;
}

export function InstanceFormModal({
  visible,
  submitting,
  form,
  services,
  environmentOptions,
  environmentDefined,
  environmentLoading,
  clusters,
  hosts,
  namespaces,
  workloads,
  editing,
  changingTarget,
  onChangingTarget,
  optionsLoading,
  optionsError,
  clusterId,
  namespace,
  workloadKind,
  onServiceSearch,
  onTargetSearch,
  onClusterChange,
  onNamespaceChange,
  onWorkloadKindChange,
  allowedTargetTypes,
  targetType,
  onOk,
  onCancel,
  onServiceChange,
  onTargetTypeChange,
}: Readonly<InstanceFormModalProps>) {
  const { t } = useTranslation();
  const needsTargetOptions = !editing || changingTarget;
  const okDisabled = needsTargetOptions && (optionsLoading || Boolean(optionsError));
  return (
    <AppModal
      visible={visible}
      title={t(editing ? 'business.service.catalog.editInstance' : 'business.service.catalog.addInstance')}
      confirmLoading={submitting}
      okButtonProps={{ disabled: okDisabled }}
      onOk={onOk}
      onCancel={onCancel}
    >
      <CatalogLookupNotice error={optionsError} />
      <Form form={form} layout="vertical" initialValues={{ environment: 'prod', targetType: 'vm' }}>
        {editing ? (
          <InstanceEditingSection
            editing={editing}
            changingTarget={changingTarget}
            onChangingTarget={onChangingTarget}
          />
        ) : (
          <InstanceCreateServiceSection
            services={services}
            environmentOptions={environmentOptions}
            environmentDefined={environmentDefined}
            environmentLoading={environmentLoading}
            optionsLoading={optionsLoading}
            onServiceSearch={onServiceSearch}
            onServiceChange={onServiceChange}
          />
        )}
        {needsTargetOptions ? (
          <InstanceTargetFieldsSection
            allowedTargetTypes={allowedTargetTypes}
            targetType={targetType}
            hosts={hosts}
            clusters={clusters}
            namespaces={namespaces}
            workloads={workloads}
            clusterId={clusterId}
            namespace={namespace}
            workloadKind={workloadKind}
            optionsLoading={optionsLoading}
            onTargetTypeChange={onTargetTypeChange}
            onTargetSearch={onTargetSearch}
            onClusterChange={onClusterChange}
            onNamespaceChange={onNamespaceChange}
            onWorkloadKindChange={onWorkloadKindChange}
          />
        ) : null}
        <FormItem field="desiredVersion" label={t('business.service.instance.version')}>
          <Input />
        </FormItem>
      </Form>
    </AppModal>
  );
}
