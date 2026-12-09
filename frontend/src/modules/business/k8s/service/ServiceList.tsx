import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Card,
  Message,
  Popconfirm,
  Space,
  Tag,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconDelete, IconEdit, IconPlus, IconRefresh } from '@arco-design/web-react/icon';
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
  TABLE_ACTION_COLUMN_WIDTH,
} from '../../../../components';
import { usePermission } from '../../../../hooks/usePermission';
import { isRequestError } from '../../../../api/request';
import { resolveFallbackMessageKey } from '../../../../api/requestErrorUtils';
import { useOpsContext } from '../../shared/opsContextStore';
import {
  createK8sService,
  deleteK8sService,
  getK8sServiceList,
  updateK8sService,
  type K8sServicePort,
  type K8sServiceRow,
} from '../api';
import K8sContextBar from '../components/K8sContextBar';
import '../../../../assets/list-page.css';
import ServiceEditor from './ServiceEditor';
import { createServiceDraft, serviceDraftPayload, type ServiceDraft } from './serviceDraft';

function formatSelector(selector: Record<string, string> | null) {
  const entries = Object.entries(selector ?? {});
  return entries.length > 0 ? entries.map(([key, value]) => `${key}=${value}`).join(', ') : '-';
}

async function persistServiceDraft(
  editor: { clusterId: number; row: K8sServiceRow | null },
  draft: ServiceDraft,
  payload: { selector: Record<string, string>; ports: K8sServicePort[] },
): Promise<void> {
  if (editor.row) {
    await updateK8sService(
      editor.clusterId,
      editor.row.namespace,
      editor.row.name,
      {
        ...payload,
        type: draft.type,
        uid: editor.row.uid,
        resourceVersion: editor.row.resourceVersion,
      },
      { skipErrorMessage: true },
    );
    return;
  }
  await createK8sService(
    editor.clusterId,
    draft.namespace.trim(),
    {
      ...payload,
      name: draft.name.trim(),
      type: draft.type,
    },
    { skipErrorMessage: true },
  );
}

function resolveServiceWriteErrorMessage(
  requestError: unknown,
  isUpdating: boolean,
  t: TFunction,
): string {
  const defaultKey = isUpdating
    ? 'business.k8s.service.updateFailed'
    : 'business.k8s.service.createFailed';
  if (!isRequestError(requestError)) {
    return t(defaultKey);
  }
  const fallback = resolveFallbackMessageKey(requestError.kind);
  return requestError.messageKey
    ? t(requestError.messageKey, { defaultValue: t(fallback) })
    : t(fallback);
}

interface ServiceFeedbackHandle {
  error: (content: string) => void;
}

// Keep one Message hook instance for the lifetime of this modal. Form renders
// must not recreate its notice owner; closing the modal removes only its toast.
const ServiceWriteFeedback = memo(
  forwardRef<ServiceFeedbackHandle>(function ServiceWriteFeedback(_, ref) {
    const [feedback, holder] = Message.useMessage({ maxCount: 1 });
    useImperativeHandle(
      ref,
      () => ({
        error: (content) => {
          // Arco's first ref callback may replay in React StrictMode. The
          // modal-local ID makes that registration update the same notice.
          feedback.error?.({ id: 'c04-service-write-error', content });
        },
      }),
      [feedback],
    );
    return holder;
  }),
);

export default function ServiceList() {
  const { t } = useTranslation();
  const feedback = useRef<ServiceFeedbackHandle>(null);
  const { hasPerm } = usePermission();
  const { context: opsContext } = useOpsContext();
  const [clusterId, setClusterId] = useState<number | undefined>(() => opsContext.clusterId);
  const [namespace, setNamespace] = useState<string>(() => opsContext.namespace ?? '');
  const [name, setName] = useState('');
  const [data, setData] = useState<K8sServiceRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [editor, setEditor] = useState<{ clusterId: number; row: K8sServiceRow | null } | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [draft, setDraft] = useState(createServiceDraft);
  const [validation, setValidation] = useState<string | null>(null);

  const canCreate = hasPerm('business:k8s:service:create');
  const canUpdate = hasPerm('business:k8s:service:update');
  const canDelete = hasPerm('business:k8s:service:delete');

  const loadData = useCallback(async () => {
    if (!clusterId) {
      setData([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await getK8sServiceList(clusterId, {
        namespace: namespace || undefined,
        name: name || undefined,
      });
      setData(result.items);
    } catch (requestError) {
      setError(requestError);
      setData([]);
      if (!isRequestError(requestError)) Message.error(t('common.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [clusterId, name, namespace, t]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const metrics = useMemo(
    () => [
      { key: 'total', label: t('business.k8s.service.hero.total'), value: data.length },
      {
        key: 'load-balancer',
        label: t('business.k8s.service.hero.loadBalancer'),
        value: data.filter((item) => item.type === 'LoadBalancer').length,
      },
    ],
    [data, t],
  );

  const handleSave = useCallback(async () => {
    const canSave = editor?.row ? canUpdate : canCreate;
    if (!editor || submitting || !canSave) return;
    const payload = serviceDraftPayload(draft);
    if (typeof payload === 'string') {
      setValidation(payload);
      return;
    }
    setValidation(null);
    setSubmitting(true);
    try {
      await persistServiceDraft(editor, draft, payload);
      Message.success(
        t(editor.row ? 'business.k8s.service.updateSuccess' : 'business.k8s.service.createSuccess'),
      );
      setEditor(null);
      await loadData();
    } catch (requestError) {
      // This form owns its error feedback inside the existing modal layer.
      // Preserve the draft and original identity; never fetch a fresh token.
      feedback.current?.error(resolveServiceWriteErrorMessage(requestError, Boolean(editor.row), t));
    } finally {
      setSubmitting(false);
    }
  }, [canCreate, canUpdate, draft, editor, loadData, submitting, t]);

  const columns = useMemo<ColumnProps<K8sServiceRow>[]>(
    () => [
      { title: t('business.k8s.service.field.name'), dataIndex: 'name', width: 180 },
      { title: t('business.k8s.service.field.namespace'), dataIndex: 'namespace', width: 140 },
      {
        title: t('business.k8s.service.field.type'),
        dataIndex: 'type',
        width: 130,
        render: (_: unknown, row) => <Tag color="arcoblue">{row.type}</Tag>,
      },
      {
        title: t('business.k8s.service.field.clusterIP'),
        dataIndex: 'clusterIP',
        width: 150,
        render: (_: unknown, row) => row.clusterIP || '-',
      },
      {
        title: t('business.k8s.service.field.ports'),
        dataIndex: 'ports',
        width: 210,
        render: (_: unknown, row) =>
          row.ports.map((port) => `${port.port}:${port.targetPort}/${port.protocol}`).join(', ') ||
          '-',
      },
      {
        title: t('business.k8s.service.field.selector'),
        dataIndex: 'selector',
        render: (_: unknown, row) => formatSelector(row.selector),
      },
      {
        title: t('common.action'),
        width: TABLE_ACTION_COLUMN_WIDTH.compact,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space size={4}>
            {canUpdate ? (
              <Button
                type="text"
                size="small"
                icon={<IconEdit />}
                disabled={
                  !row.uid ||
                  !row.resourceVersion ||
                  !['ClusterIP', 'NodePort', 'LoadBalancer'].includes(row.type) ||
                  deleting !== null
                }
                onClick={() => {
                  if (!clusterId) return;
                  setDraft(createServiceDraft(row));
                  setValidation(null);
                  setEditor({ clusterId, row: { ...row } });
                }}
              >
                {t('common.edit')}
              </Button>
            ) : null}
            {canDelete ? (
              <Popconfirm
                title={t('business.k8s.service.deleteConfirm', { name: row.name })}
                onOk={async () => {
                  if (
                    !clusterId ||
                    deleting !== null ||
                    !canDelete ||
                    !row.uid ||
                    !row.resourceVersion
                  )
                    return;
                  setDeleting(row.uid);
                  try {
                    await deleteK8sService(clusterId, row.namespace, row.name, {
                      uid: row.uid,
                      resourceVersion: row.resourceVersion,
                    });
                    Message.success(t('common.deleteSuccess'));
                    await loadData();
                  } catch (requestError) {
                    if (!isRequestError(requestError)) Message.error(t('common.deleteFailed'));
                  } finally {
                    setDeleting(null);
                  }
                }}
              >
                <Button
                  type="text"
                  size="small"
                  status="danger"
                  icon={<IconDelete />}
                  disabled={!row.uid || !row.resourceVersion || deleting !== null}
                  loading={deleting === row.uid}
                >
                  {t('common.delete')}
                </Button>
              </Popconfirm>
            ) : null}
          </Space>
        ),
      },
    ],
    [canDelete, canUpdate, clusterId, deleting, loadData, t],
  );

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          title={t('operations.k8s.service.menu')}
          description={t('business.k8s.service.hero.title')}
          metrics={metrics}
        />
        <K8sContextBar
          clusterId={clusterId}
          namespace={namespace}
          autoSelectFirstCluster
          onClusterChange={(value) => {
            setClusterId(value);
            setData([]);
          }}
          onNamespaceChange={setNamespace}
        />
        <SearchToolbar
          keyword={name}
          keywordPlaceholder={t('business.k8s.service.field.name')}
          onKeywordChange={setName}
          hasActiveFilters={Boolean(name)}
          onClearAll={() => {
            setName('');
          }}
        />
        <ListHeaderActions
          utility={
            <Button
              type="text"
              icon={<IconRefresh />}
              loading={loading}
              disabled={!clusterId || Boolean(editor) || deleting !== null}
              onClick={() => void loadData()}
            >
              {t('common.refresh')}
            </Button>
          }
          primary={
            canCreate ? (
              <Button
                type="primary"
                icon={<IconPlus />}
                disabled={!clusterId || deleting !== null}
                onClick={() => {
                  if (!clusterId) return;
                  setDraft(createServiceDraft());
                  setValidation(null);
                  setEditor({ clusterId, row: null });
                }}
              >
                {t('business.k8s.service.add')}
              </Button>
            ) : null
          }
        />
        <Card className="page-panel system-list__table-card">
          {loading && data.length === 0 ? <PageLoading /> : null}
          {error && data.length === 0 ? (
            <PageError onRetry={loadData} />
          ) : null}
          {!loading && !error && !clusterId ? (
            <PageEmpty description={t('business.k8s.service.selectCluster')} />
          ) : null}
          {!loading && !error && clusterId && data.length === 0 ? (
            <PageEmpty description={t('business.k8s.service.empty')} />
          ) : null}
          {!loading && !(error && data.length === 0) && data.length > 0 ? (
            <AppTable
              className="system-list__table"
              rowKey={(row) => `${row.namespace}/${row.name}/${row.uid}`}
              data={data}
              columns={columns}
              pagination={false}
              scroll={{ x: 'max-content' }}
            />
          ) : null}
        </Card>
      </Space>

      <AppModal
        visible={Boolean(editor)}
        title={
          <>
            {t(editor?.row ? 'business.k8s.service.editSelector' : 'business.k8s.service.add')}
            <ServiceWriteFeedback ref={feedback} />
          </>
        }
        confirmLoading={submitting}
        okButtonProps={{ disabled: !editor || !(editor.row ? canUpdate : canCreate) }}
        cancelButtonProps={{ disabled: submitting }}
        closable={!submitting}
        escToExit={!submitting}
        onOk={() => void handleSave()}
        onCancel={() => {
          if (!submitting) setEditor(null);
        }}
      >
        <ServiceEditor
          draft={draft}
          editing={editor?.row ?? null}
          disabled={submitting}
          validation={validation}
          onChange={(next) => {
            setDraft(next);
            setValidation(null);
          }}
        />
      </AppModal>
    </PageContainer>
  );
}
