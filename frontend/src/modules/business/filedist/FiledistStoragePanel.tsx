import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Form,
  Input,
  InputNumber,
  Message,
  Popconfirm,
  Select,
  Space,
  Switch,
  Tag,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconDelete, IconEdit, IconPlus } from '@arco-design/web-react/icon';
import { AppModal, AppTable, PageEmpty, PageLoading } from '../../../components';
import PasswordInput from '../../../components/patterns/forms/PasswordInput';
import {
  createStorage,
  deleteStorage,
  getStorageList,
  updateStorage,
  type FiledistStorageDriver,
  type FiledistStoragePayload,
  type FiledistStorageRow,
} from './api';

interface StorageFormValues {
  name: string;
  type: FiledistStorageDriver;
  basePath?: string;
  endpoint?: string;
  bucket?: string;
  region?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  useSSL?: boolean;
  maxSize?: number;
  isDefault?: boolean;
}

export interface FiledistStoragePanelProps {
  readonly canCreate: boolean;
  readonly canUpdate: boolean;
  readonly canDelete: boolean;
  readonly onStoragesChange?: (items: FiledistStorageRow[]) => void;
}

export default function FiledistStoragePanel({
  canCreate,
  canUpdate,
  canDelete,
  onStoragesChange,
}: FiledistStoragePanelProps) {
  const { t } = useTranslation();
  const [items, setItems] = useState<FiledistStorageRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [visible, setVisible] = useState(false);
  const [editing, setEditing] = useState<FiledistStorageRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [driver, setDriver] = useState<FiledistStorageDriver>('local');
  const [form] = Form.useForm<StorageFormValues>();
  const isObjectStorage = driver === 's3' || driver === 'minio' || driver === 'oss';

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getStorageList();
      const rows = Array.isArray(res?.items) ? res.items : [];
      setItems(rows);
      onStoragesChange?.(rows);
    } catch {
      setItems([]);
      onStoragesChange?.([]);
    } finally {
      setLoading(false);
    }
  }, [onStoragesChange]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setDriver('s3');
    form.setFieldsValue({
      name: '',
      type: 's3',
      basePath: '',
      endpoint: '',
      bucket: '',
      region: 'us-east-1',
      accessKeyId: '',
      secretAccessKey: '',
      useSSL: true,
      maxSize: 524288000,
      isDefault: false,
    });
    setVisible(true);
  };

  const openEdit = useCallback((row: FiledistStorageRow) => {
    setEditing(row);
    setDriver((row.type as FiledistStorageDriver) || 'local');
    form.setFieldsValue({
      name: row.name,
      type: (row.type as FiledistStorageDriver) || 'local',
      basePath: row.basePath || '',
      endpoint: row.config?.endpoint || '',
      bucket: row.config?.bucket || '',
      region: row.config?.region || 'us-east-1',
      accessKeyId: row.config?.accessKeyId || '',
      secretAccessKey: '',
      useSSL: row.config?.useSSL ?? true,
      maxSize: row.maxSize || 524288000,
      isDefault: Boolean(row.isDefault),
    });
    setVisible(true);
  }, [form]);

  const handleSave = useCallback(async () => {
    setSubmitting(true);
    try {
      const values = await form.validate();
      const objectStore = values.type !== 'local';
      const payload: FiledistStoragePayload = {
        name: values.name.trim(),
        type: values.type,
        basePath: values.basePath?.trim() || undefined,
        maxSize: values.maxSize,
        isDefault: Boolean(values.isDefault),
        config: objectStore
          ? {
              endpoint: values.endpoint?.trim() || undefined,
              bucket: values.bucket?.trim() || undefined,
              region: values.region?.trim() || undefined,
              accessKeyId: values.accessKeyId?.trim() || undefined,
              ...(values.secretAccessKey ? { secretAccessKey: values.secretAccessKey } : {}),
              useSSL: Boolean(values.useSSL),
            }
          : undefined,
      };
      if (editing) {
        await updateStorage(editing.id, payload);
        Message.success(t('common.updateSuccess'));
      } else {
        await createStorage(payload);
        Message.success(t('common.createSuccess'));
      }
      setVisible(false);
      setEditing(null);
      await loadData();
    } catch {
      Message.error(editing ? t('common.updateFailed') : t('common.createFailed'));
    } finally {
      setSubmitting(false);
    }
  }, [editing, form, loadData, t]);

  const columns = useMemo<ColumnProps<FiledistStorageRow>[]>(
    () => [
      { title: t('business.filedist.storageConfig.name'), dataIndex: 'name', width: 180 },
      {
        title: t('business.filedist.storageType'),
        dataIndex: 'type',
        width: 120,
        render: (val: string) => <Tag color="arcoblue">{val.toUpperCase()}</Tag>,
      },
      {
        title: t('business.filedist.storageConfig.endpoint'),
        width: 240,
        render: (_: unknown, row) => row.config?.endpoint || row.basePath || '-',
      },
      {
        title: t('business.filedist.storageConfig.bucket'),
        width: 160,
        render: (_: unknown, row) => row.config?.bucket || '-',
      },
      {
        title: t('business.filedist.storageConfig.region'),
        width: 120,
        render: (_: unknown, row) => row.config?.region || '-',
      },
      {
        title: t('business.filedist.storageConfig.default'),
        dataIndex: 'isDefault',
        width: 100,
        render: (val: boolean) => (val ? <Tag color="green">{t('common.yes')}</Tag> : '-'),
      },
      {
        title: t('common.action'),
        width: 180,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space>
            {canUpdate ? (
              <Button type="text" size="small" icon={<IconEdit />} onClick={() => openEdit(row)}>
                {t('common.edit')}
              </Button>
            ) : null}
            {canDelete ? (
              <Popconfirm
                title={t('common.deleteConfirm')}
                onOk={async () => {
                  await deleteStorage(row.id);
                  Message.success(t('common.deleteSuccess'));
                  await loadData();
                }}
              >
                <Button type="text" size="small" status="danger" icon={<IconDelete />}>
                  {t('common.delete')}
                </Button>
              </Popconfirm>
            ) : null}
          </Space>
        ),
      },
    ],
    [canDelete, canUpdate, loadData, openEdit, t],
  );

  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      {canCreate ? (
        <Button type="primary" icon={<IconPlus />} onClick={openCreate}>
          {t('business.filedist.storageConfig.create')}
        </Button>
      ) : null}
      {loading ? <PageLoading /> : null}
      {!loading && items.length === 0 ? <PageEmpty description={t('business.filedist.storageConfig.empty')} /> : null}
      {!loading && items.length > 0 ? (
        <AppTable rowKey="id" data={items} columns={columns} pagination={false} scroll={{ x: 'max-content' }} />
      ) : null}

      <AppModal
        visible={visible}
        footer={null}
        title={editing ? t('business.filedist.storageConfig.editTitle') : t('business.filedist.storageConfig.createTitle')}
        onCancel={() => {
          setVisible(false);
          setEditing(null);
        }}
      >
        <Form form={form} layout="vertical">
          <Form.Item field="name" label={t('business.filedist.storageConfig.name')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder="minio-artifacts" />
          </Form.Item>
          <Form.Item field="type" label={t('business.filedist.storageType')} rules={[{ required: true, message: t('common.required') }]}>
            <Select onChange={(val) => setDriver(val as FiledistStorageDriver)}>
              <Select.Option value="local">{t('business.filedist.storage.local')}</Select.Option>
              <Select.Option value="s3">{t('business.filedist.storage.s3')}</Select.Option>
              <Select.Option value="minio">{t('business.filedist.storage.minio')}</Select.Option>
              <Select.Option value="oss">{t('business.filedist.storage.oss')}</Select.Option>
            </Select>
          </Form.Item>
          {isObjectStorage ? (
            <>
              <Form.Item field="endpoint" label={t('business.filedist.storageConfig.endpoint')} rules={[{ required: true, message: t('common.required') }]}>
                <Input placeholder="https://minio.example.com:9000" />
              </Form.Item>
              <Form.Item field="bucket" label={t('business.filedist.storageConfig.bucket')} rules={[{ required: true, message: t('common.required') }]}>
                <Input placeholder="pantheon-artifacts" />
              </Form.Item>
              <Form.Item field="region" label={t('business.filedist.storageConfig.region')}>
                <Input placeholder="us-east-1" />
              </Form.Item>
              <Form.Item field="accessKeyId" label={t('business.filedist.storageConfig.accessKey')} rules={editing ? [] : [{ required: true, message: t('common.required') }]}>
                <Input autoComplete="off" />
              </Form.Item>
              <Form.Item
                field="secretAccessKey"
                label={t('business.filedist.storageConfig.secretKey')}
                extra={editing ? t('business.filedist.storageConfig.secretKeepHint') : undefined}
                rules={editing ? [] : [{ required: true, message: t('common.required') }]}
              >
                <PasswordInput autoComplete="new-password" />
              </Form.Item>
              <Form.Item field="useSSL" label={t('business.filedist.storageConfig.useSSL')} triggerPropName="checked">
                <Switch />
              </Form.Item>
            </>
          ) : (
            <Form.Item field="basePath" label={t('business.filedist.storageConfig.basePath')}>
              <Input placeholder="/var/lib/pantheon/filedist" />
            </Form.Item>
          )}
          <Form.Item field="maxSize" label={t('business.filedist.storageConfig.maxSize')}>
            <InputNumber min={1024} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item field="isDefault" label={t('business.filedist.storageConfig.default')} triggerPropName="checked">
            <Switch />
          </Form.Item>
          <Space>
            <Button onClick={() => { setVisible(false); setEditing(null); }}>{t('common.cancel')}</Button>
            <Button type="primary" loading={submitting} onClick={() => void handleSave()}>
              {editing ? t('common.save') : t('common.create')}
            </Button>
          </Space>
        </Form>
      </AppModal>
    </Space>
  );
}
