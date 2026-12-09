import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  Alert,
  Button,
  Card,
  Message,
  Popconfirm,
  Progress,
  Select,
  Space,
  Tabs,
  Typography,
  Upload,
} from '@arco-design/web-react';
import { IconDelete, IconSend, IconUpload } from '@arco-design/web-react/icon';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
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
  buildStandardPagination,
} from '../../../components';
import { usePermission } from '../../../hooks/usePermission';
import { isForbiddenRequestError } from '../../../api/request';
import { formatDateTime } from '../../../core/format/dateTime';
import StatusBadge from '../shared/StatusBadge';
import { useFiledistListQuery } from './useFiledistListQuery';
import {
  deleteFile,
  getFileList,
  getStorageList,
  uploadFile,
  type FiledistStorageRow,
  type FileRecordRow,
} from './api';
import FiledistStoragePanel from './FiledistStoragePanel';
import '../../../assets/list-page.css';
import './filedist.css';

const formatSize = (size: number) => {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
};

function buildFileLibraryColumns({
  t,
  canCreate,
  canDelete,
  onQuickDistribute,
  onDeleteFile,
}: {
  t: TFunction;
  canCreate: boolean;
  canDelete: boolean;
  onQuickDistribute: (row: FileRecordRow) => void;
  onDeleteFile: (row: FileRecordRow) => Promise<void>;
}): ColumnProps<FileRecordRow>[] {
  return [
    {
      title: t('business.filedist.fileName'),
      dataIndex: 'name',
      width: 280,
      fixed: 'left',
      render: (_: unknown, row) => row.fileName || row.name || row.displayName || '-',
    },
    {
      title: t('business.filedist.size'),
      dataIndex: 'size',
      width: 120,
      render: (_: unknown, row) => formatSize(row.fileSize || row.size || 0),
    },
    {
      title: t('business.filedist.storageType'),
      dataIndex: 'storageType',
      width: 140,
      render: (_: unknown, row) =>
        t(`business.filedist.storage.${row.storageType || 'local'}`, {
          defaultValue: t('business.filedist.status.unknown'),
        }),
    },
    {
      title: t('business.filedist.status'),
      dataIndex: 'status',
      width: 110,
      render: (_: unknown, row) => (
        <StatusBadge
          status={row.status || 'active'}
          label={t(`business.filedist.status.${row.status || 'active'}`, {
            defaultValue: t('business.filedist.status.unknown'),
          })}
        />
      ),
    },
    {
      title: t('business.filedist.createdAt'),
      dataIndex: 'createdAt',
      width: 190,
      render: (_: unknown, row) => {
        const raw = row.createdAt || row.uploadedAt;
        return raw ? formatDateTime(raw) : '-';
      },
    },
    {
      title: t('common.action'),
      width: 220,
      fixed: 'right',
      render: (_: unknown, row) => (
        <Space className="system-list__actions">
          {canCreate ? (
            <Button
              type="text"
              size="small"
              icon={<IconSend />}
              onClick={() => onQuickDistribute(row)}
            >
              {t('business.filedist.quickDistribute')}
            </Button>
          ) : null}
          {canDelete ? (
            <Popconfirm
              title={t('business.filedist.deleteConfirm')}
              onOk={() => void onDeleteFile(row)}
            >
              <Button type="text" status="danger" size="small" icon={<IconDelete />}>
                {t('common.delete')}
              </Button>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];
}

function FilesTabBody({
  files,
  filesTotal,
  filesLoading,
  filesError,
  filesPage,
  filesPageSize,
  fileColumns,
  onRetry,
  onPageChange,
}: Readonly<{
  files: FileRecordRow[];
  filesTotal: number;
  filesLoading: boolean;
  filesError: unknown;
  filesPage: number;
  filesPageSize: number;
  fileColumns: ColumnProps<FileRecordRow>[];
  onRetry: () => void;
  onPageChange: (nextPage: number, nextPageSize?: number) => void;
}>) {
  const { t } = useTranslation();
  if (filesLoading && files.length === 0) {
    return <PageLoading />;
  }
  if (filesError && files.length === 0) {
    const errorDesc = isForbiddenRequestError(filesError)
      ? t('business.filedist.createForbidden')
      : undefined;
    return <PageError description={errorDesc} onRetry={onRetry} />;
  }
  if (!filesError && files.length === 0) {
    return <PageEmpty description={t('business.filedist.noFiles')} />;
  }
  return (
    <>
      {filesError ? (
        <Alert
          type="warning"
          content={
            isForbiddenRequestError(filesError)
              ? t('business.filedist.createForbidden')
              : t('business.filedist.refreshFailed')
          }
        />
      ) : null}
      <AppTable
        className="system-list__table"
        rowKey="id"
        data={files}
        columns={fileColumns}
        loading={filesLoading}
        scroll={{ x: 'max-content' }}
        pagination={buildStandardPagination(t, {
          current: filesPage,
          pageSize: filesPageSize,
          total: filesTotal,
          onChange: onPageChange,
          pageSizeChangeResetCurrent: true,
        })}
      />
    </>
  );
}

function FileUploadModal({
  visible,
  storages,
  storagesLoading,
  uploadStorageId,
  selectedFile,
  uploading,
  uploadProgress,
  onStorageChange,
  onFileChange,
  onCancel,
  onSubmit,
}: Readonly<{
  visible: boolean;
  storages: FiledistStorageRow[];
  storagesLoading: boolean;
  uploadStorageId: number | undefined;
  selectedFile: File | null;
  uploading: boolean;
  uploadProgress: number | null;
  onStorageChange: (storageId: number | undefined) => void;
  onFileChange: (file: File | null) => void;
  onCancel: () => void;
  onSubmit: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <AppModal
      size="md"
      title={t('business.filedist.upload')}
      visible={visible}
      onCancel={onCancel}
      onOk={onSubmit}
      okButtonProps={{ disabled: !selectedFile }}
      confirmLoading={uploading}
    >
      <Space direction="vertical" size={12} className="ops-full-width">
        {storages.length > 0 ? (
          <Select
            allowClear
            loading={storagesLoading}
            value={uploadStorageId}
            placeholder={t('business.filedist.storageConfig.selectHint')}
            onChange={(val) => onStorageChange(val)}
          >
            {storages.map((st) => (
              <Select.Option key={st.id} value={st.id}>
                {`${st.name} (${st.type.toUpperCase()})`}
              </Select.Option>
            ))}
          </Select>
        ) : null}
        <Upload
          showUploadList={false}
          autoUpload={false}
          onChange={(fileList) => {
            const latest = fileList[fileList.length - 1];
            onFileChange(latest?.originFile || null);
          }}
        >
          <Button icon={<IconUpload />}>{t('business.filedist.selectFile')}</Button>
        </Upload>
      </Space>
      {selectedFile ? (
        <div className="filedist-upload-preview">
          <Space direction="vertical" size={2}>
            <Typography.Text className="ops-text-strong">{selectedFile.name}</Typography.Text>
            <Typography.Text type="secondary" className="ops-text-caption">
              {formatSize(selectedFile.size)}
            </Typography.Text>
          </Space>
          <Button
            type="text"
            size="mini"
            status="danger"
            disabled={uploading}
            onClick={() => onFileChange(null)}
          >
            {t('common.clear')}
          </Button>
        </div>
      ) : null}
      {uploading && uploadProgress !== null ? (
        <Progress percent={uploadProgress} className="filedist-upload-progress" />
      ) : null}
    </AppModal>
  );
}

export default function FileLibraryPage() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<'files' | 'storages'>('files');
  const [keyword, setKeyword] = useState('');
  const [filesPage, setFilesPage] = useState(1);
  const [filesPageSize, setFilesPageSize] = useState(20);

  const [uploadVisible, setUploadVisible] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadStorageId, setUploadStorageId] = useState<number | undefined>();
  const [storages, setStorages] = useState<FiledistStorageRow[]>([]);
  const [storagesLoading, setStoragesLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const canCreate = hasPerm('business:filedist:create');
  const canUpdate = hasPerm('business:filedist:update');
  const canDelete = hasPerm('business:filedist:delete');

  const lookupFiles = useCallback(
    (signal: AbortSignal) =>
      getFileList({ keyword, page: filesPage, pageSize: filesPageSize }, signal),
    [keyword, filesPage, filesPageSize],
  );

  const {
    items: files,
    total: filesTotal,
    loading: filesLoading,
    error: filesError,
    refresh: loadFiles,
  } = useFiledistListQuery(lookupFiles);

  const loadStorages = useCallback(async (signal?: AbortSignal) => {
    setStoragesLoading(true);
    try {
      const res = await getStorageList(signal);
      if (!signal?.aborted) {
        setStorages(res.items || []);
      }
    } catch {
      // Optional storage backend lookup; default local storage remains usable.
    } finally {
      if (!signal?.aborted) {
        setStoragesLoading(false);
      }
    }
  }, []);

  // Load configured storages on mount and whenever Upload modal opens (fixes L-10).
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      void loadStorages(controller.signal);
    });
    return () => controller.abort();
  }, [loadStorages]);

  const openUploadModal = useCallback(() => {
    setUploadVisible(true);
    if (storages.length === 0) {
      void loadStorages();
    }
  }, [loadStorages, storages.length]);

  const submitUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setUploadProgress(0);
    try {
      await uploadFile(selectedFile, uploadStorageId, setUploadProgress);
      Message.success(t('business.filedist.uploadSuccess'));
      setUploadVisible(false);
      setSelectedFile(null);
      setUploadStorageId(undefined);
      await loadFiles();
    } catch {
      Message.error(t('business.filedist.uploadFailed'));
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const handleDeleteFile = useCallback(
    async (row: FileRecordRow) => {
      try {
        await deleteFile(row.id);
        Message.success(t('common.deleteSuccess'));
        await loadFiles();
      } catch {
        Message.error(t('common.failed'));
      }
    },
    [loadFiles, t],
  );

  const handleQuickDistribute = useCallback(
    (row: FileRecordRow) => {
      const displayName = row.fileName || row.name || row.displayName || `#${row.id}`;
      const params = new URLSearchParams({
        createForFileId: String(row.id),
        fileName: displayName,
      });
      navigate(`/business/filedist/tasks?${params.toString()}`);
    },
    [navigate],
  );

  const fileColumns = useMemo(
    () =>
      buildFileLibraryColumns({
        t,
        canCreate,
        canDelete,
        onQuickDistribute: handleQuickDistribute,
        onDeleteFile: handleDeleteFile,
      }),
    [canCreate, canDelete, handleDeleteFile, handleQuickDistribute, t],
  );

  const handleFilesPageChange = (nextPage: number, nextPageSize?: number) => {
    setFilesPage(nextPage || 1);
    if (nextPageSize && nextPageSize !== filesPageSize) {
      setFilesPageSize(nextPageSize);
      setFilesPage(1);
    }
  };

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          title={t('operations.filedist.files.menu')}
          description={t('business.filedist.filesPageDesc')}
          metrics={[
            {
              key: 'files',
              label: t('operations.filedist.files.menu'),
              value: filesTotal,
            },
            {
              key: 'storages',
              label: t('business.filedist.storageConfig.tabTitle'),
              value: storages.length,
            },
          ]}
          action={
            <Button icon={<IconSend />} onClick={() => navigate('/business/filedist/tasks')}>
              {t('operations.filedist.tasks.menu')}
            </Button>
          }
        />

        <Card className="page-panel system-list__table-card">
          <Tabs activeTab={activeTab} onChange={(k) => setActiveTab(k as 'files' | 'storages')}>
            <Tabs.TabPane
              key="files"
              title={t('business.filedist.filesTab', { count: filesTotal })}
            >
              <Space direction="vertical" size={16} className="ops-full-width">
                <SearchToolbar
                  keyword={keyword}
                  keywordPlaceholder={t('common.keyword')}
                  onKeywordChange={(value) => {
                    setKeyword(value);
                    setFilesPage(1);
                  }}
                  hasActiveFilters={Boolean(keyword)}
                  onClearAll={() => {
                    setKeyword('');
                    setFilesPage(1);
                  }}
                  extra={
                    canCreate ? (
                      <ListHeaderActions
                        primary={
                          <Button type="primary" icon={<IconUpload />} onClick={openUploadModal}>
                            {t('business.filedist.upload')}
                          </Button>
                        }
                      />
                    ) : undefined
                  }
                />

                <FilesTabBody
                  files={files}
                  filesTotal={filesTotal}
                  filesLoading={filesLoading}
                  filesError={filesError}
                  filesPage={filesPage}
                  filesPageSize={filesPageSize}
                  fileColumns={fileColumns}
                  onRetry={() => void loadFiles()}
                  onPageChange={handleFilesPageChange}
                />
              </Space>
            </Tabs.TabPane>

            <Tabs.TabPane
              key="storages"
              title={t('business.filedist.storageConfig.tabTitle')}
            >
              <FiledistStoragePanel
                canCreate={canCreate}
                canUpdate={canUpdate}
                canDelete={canDelete}
                onStoragesChange={setStorages}
              />
            </Tabs.TabPane>
          </Tabs>
        </Card>
      </Space>

      <FileUploadModal
        visible={uploadVisible}
        storages={storages}
        storagesLoading={storagesLoading}
        uploadStorageId={uploadStorageId}
        selectedFile={selectedFile}
        uploading={uploading}
        uploadProgress={uploadProgress}
        onStorageChange={setUploadStorageId}
        onFileChange={setSelectedFile}
        onCancel={() => {
          setUploadVisible(false);
          setSelectedFile(null);
          setUploadStorageId(undefined);
        }}
        onSubmit={() => void submitUpload()}
      />
    </PageContainer>
  );
}
