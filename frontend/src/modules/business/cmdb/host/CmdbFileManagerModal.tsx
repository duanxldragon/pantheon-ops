import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Input,
  Message,
  Popconfirm,
  Progress,
  Space,
  Typography,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { AppModal, AppTable } from '../../../../components';
import { isRequestError } from '../../../../api/request';
import { formatDateTime } from '../../../../core/format/dateTime';
import { usePermission } from '../../../../hooks/usePermission';
import {
  FILE_TRANSFER_CANCELLED_KEY,
  createHostDirectory,
  deleteHostPath,
  downloadHostFile,
  listHostFiles,
  renameHostPath,
  uploadHostFile,
} from './api';
import type { HostFileEntry, HostRow } from './api';
import '../cmdb.css';

interface TransferState {
  name: string;
  loaded: number;
  total: number;
  controller: AbortController;
}

interface CmdbFileManagerModalProps {
  readonly visible: boolean;
  readonly host: HostRow;
  readonly onClose: () => void;
}

function errorKeyOf(error: unknown): string {
  if (isRequestError(error)) {
    return error.messageKey || error.message || 'request.failed';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'request.failed';
}

function joinVirtualPath(dir: string, name: string): string {
  const cleanName = name.trim();
  if (dir === '/' || dir === '') {
    return `/${cleanName}`;
  }
  return `${dir}/${cleanName}`;
}

function parentVirtualPath(current: string): string {
  if (!current || current === '/') {
    return '/';
  }
  const index = current.lastIndexOf('/');
  if (index <= 0) {
    return '/';
  }
  return current.slice(0, index);
}

function pathSegments(current: string): Array<{ name: string; path: string }> {
  if (!current || current === '/') {
    return [];
  }
  const segments = current.split('/').filter(Boolean);
  const result: Array<{ name: string; path: string }> = [];
  let accumulated = '';
  for (const segment of segments) {
    accumulated += `/${segment}`;
    result.push({ name: segment, path: accumulated });
  }
  return result;
}

function isValidEntryName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed || trimmed === '.' || trimmed === '..') {
    return false;
  }
  if (trimmed.includes('/') || trimmed.includes('\\')) {
    return false;
  }
  return !/^%[0-9a-fA-F]{2}/.test(trimmed) && !/%[0-9a-fA-F]{2}/.test(trimmed);
}

function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size < 0) {
    return '-';
  }
  if (size < 1024) {
    return `${size} B`;
  }
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = size / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`;
}

export default function CmdbFileManagerModal({
  visible,
  host,
  onClose,
}: Readonly<CmdbFileManagerModalProps>) {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const canRead = hasPerm('business:cmdb:host:file-read');
  const canWrite = hasPerm('business:cmdb:host:file-write');
  const [currentPath, setCurrentPath] = useState('/');
  const [entries, setEntries] = useState<HostFileEntry[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadErrorKey, setLoadErrorKey] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [opErrorKey, setOpErrorKey] = useState('');
  const [opNotice, setOpNotice] = useState('');
  const [uploadState, setUploadState] = useState<TransferState | null>(null);
  const [downloadState, setDownloadState] = useState<TransferState | null>(null);
  const [pendingOverwrite, setPendingOverwrite] = useState<{ file: File; path: string } | null>(null);
  const [mkdirVisible, setMkdirVisible] = useState(false);
  const [mkdirName, setMkdirName] = useState('');
  const [renameTarget, setRenameTarget] = useState<HostFileEntry | null>(null);
  const [renameName, setRenameName] = useState('');
  const [dialogErrorKey, setDialogErrorKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);

  const translateKey = useCallback(
    (key: string) => {
      if (!key) {
        return '';
      }
      return t(key, { defaultValue: t('request.failed') });
    },
    [t],
  );

  useEffect(() => {
    if (!visible) {
      return undefined;
    }
    let active = true;
    queueMicrotask(() => {
      if (!active) {
        return;
      }
      setCurrentPath('/');
      setEntries([]);
      setTruncated(false);
      setLoadErrorKey('');
      setOpErrorKey('');
      setOpNotice('');
      setUploadState(null);
      setDownloadState(null);
      setPendingOverwrite(null);
      setMkdirVisible(false);
      setRenameTarget(null);
      setDialogErrorKey('');
    });
    return () => {
      active = false;
      uploadAbortRef.current?.abort();
      downloadAbortRef.current?.abort();
      uploadAbortRef.current = null;
      downloadAbortRef.current = null;
    };
  }, [visible, host.id]);

  useEffect(() => {
    if (!visible || !host.id || !canRead) {
      return undefined;
    }
    let active = true;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!active) {
        return;
      }
      setLoading(true);
      setLoadErrorKey('');
      void listHostFiles(host.id, currentPath, controller.signal)
        .then((response) => {
          if (!active) {
            return;
          }
          setEntries(response.entries || []);
          setTruncated(Boolean(response.truncated));
        })
        .catch((error: unknown) => {
          if (!active || controller.signal.aborted) {
            return;
          }
          setEntries([]);
          setTruncated(false);
          setLoadErrorKey(errorKeyOf(error));
        })
        .finally(() => {
          if (active) {
            setLoading(false);
          }
        });
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [visible, host.id, currentPath, reloadToken, canRead]);

  const reload = useCallback(() => {
    setReloadToken((value) => value + 1);
  }, []);

  const navigateTo = useCallback((path: string) => {
    setOpErrorKey('');
    setOpNotice('');
    setCurrentPath(path || '/');
  }, []);

  const allVisibleEntries = useMemo(
    () => pathSegments(currentPath),
    [currentPath],
  );

  const handleUpload = useCallback(
    async (file: File, overwrite: boolean) => {
      const targetPath = joinVirtualPath(currentPath, file.name);
      const controller = new AbortController();
      uploadAbortRef.current = controller;
      setOpErrorKey('');
      setOpNotice('');
      setUploadState({ name: file.name, loaded: 0, total: file.size, controller });
      try {
        await uploadHostFile(host.id, targetPath, file, overwrite, {
          signal: controller.signal,
          onProgress: (progress) => {
            setUploadState((prev) => {
              if (!prev || prev.controller !== controller) {
                return prev;
              }
              return { ...prev, loaded: progress.loaded, total: progress.total || file.size };
            });
          },
        });
        setOpNotice(t('business.cmdb.file.uploadSuccess', { name: file.name }));
        setUploadState(null);
        reload();
      } catch (error) {
        const key = errorKeyOf(error);
        if (key === FILE_TRANSFER_CANCELLED_KEY) {
          setOpNotice(t('business.cmdb.file.uploadCancelled', { name: file.name }));
        } else {
          setOpErrorKey(key);
        }
      } finally {
        if (uploadAbortRef.current === controller) {
          uploadAbortRef.current = null;
        }
        setUploadState((prev) => (prev?.controller === controller ? null : prev));
      }
    },
    [currentPath, host.id, reload, t],
  );

  const handlePickFile = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) {
        return;
      }
      if (!isValidEntryName(file.name)) {
        setOpErrorKey('business.cmdb.file.invalidPath');
        return;
      }
      const existing = entries.find((entry) => entry.name === file.name);
      if (existing) {
        if (existing.type === 'directory') {
          setOpErrorKey('business.cmdb.file.isDirectory');
          return;
        }
        setPendingOverwrite({ file, path: joinVirtualPath(currentPath, file.name) });
        return;
      }
      void handleUpload(file, false);
    },
    [currentPath, entries, handleUpload],
  );

  const handleDownload = useCallback(
    async (entry: HostFileEntry) => {
      if (entry.type === 'directory') {
        navigateTo(entry.path);
        return;
      }
      const controller = new AbortController();
      downloadAbortRef.current = controller;
      setOpErrorKey('');
      setOpNotice('');
      setDownloadState({ name: entry.name, loaded: 0, total: entry.size, controller });
      try {
        const mode = await downloadHostFile(host.id, entry.path, {
          signal: controller.signal,
          onProgress: (progress) => {
            setDownloadState((prev) => {
              if (!prev || prev.controller !== controller) {
                return prev;
              }
              return { ...prev, loaded: progress.loaded, total: progress.total || entry.size };
            });
          },
        });
        setOpNotice(
          t(
            mode === 'streamed'
              ? 'business.cmdb.file.downloadSuccess'
              : 'business.cmdb.file.downloadStarted',
            { name: entry.name },
          ),
        );
      } catch (error) {
        const key = errorKeyOf(error);
        if (key === FILE_TRANSFER_CANCELLED_KEY) {
          setOpNotice(t('business.cmdb.file.downloadCancelled', { name: entry.name }));
        } else {
          setOpErrorKey(key);
        }
      } finally {
        if (downloadAbortRef.current === controller) {
          downloadAbortRef.current = null;
        }
        setDownloadState((prev) => (prev?.controller === controller ? null : prev));
      }
    },
    [host.id, navigateTo, t],
  );

  const handleDelete = useCallback(
    async (entry: HostFileEntry) => {
      setOpErrorKey('');
      setOpNotice('');
      try {
        await deleteHostPath(host.id, entry.path);
        Message.success(t('business.cmdb.file.deleteSuccess', { name: entry.name }));
        reload();
      } catch (error) {
        setOpErrorKey(errorKeyOf(error));
      }
    },
    [host.id, reload, t],
  );

  const openMkdirDialog = () => {
    setMkdirName('');
    setDialogErrorKey('');
    setMkdirVisible(true);
  };

  const submitMkdir = async () => {
    const trimmed = mkdirName.trim();
    if (!isValidEntryName(trimmed)) {
      setDialogErrorKey('business.cmdb.file.invalidPath');
      return;
    }
    setSubmitting(true);
    setDialogErrorKey('');
    try {
      await createHostDirectory(host.id, joinVirtualPath(currentPath, trimmed));
      setMkdirVisible(false);
      Message.success(t('business.cmdb.file.mkdirSuccess', { name: trimmed }));
      reload();
    } catch (error) {
      setDialogErrorKey(errorKeyOf(error));
    } finally {
      setSubmitting(false);
    }
  };

  const openRenameDialog = (entry: HostFileEntry) => {
    setRenameTarget(entry);
    setRenameName(entry.name);
    setDialogErrorKey('');
  };

  const submitRename = async () => {
    if (!renameTarget) {
      return;
    }
    const trimmed = renameName.trim();
    if (!isValidEntryName(trimmed)) {
      setDialogErrorKey('business.cmdb.file.invalidPath');
      return;
    }
    if (trimmed === renameTarget.name) {
      setRenameTarget(null);
      return;
    }
    setSubmitting(true);
    setDialogErrorKey('');
    try {
      await renameHostPath(host.id, renameTarget.path, joinVirtualPath(currentPath, trimmed));
      setRenameTarget(null);
      Message.success(t('business.cmdb.file.renameSuccess', { name: renameTarget.name }));
      reload();
    } catch (error) {
      setDialogErrorKey(errorKeyOf(error));
    } finally {
      setSubmitting(false);
    }
  };

  const columns = useMemo<Array<ColumnProps<HostFileEntry>>>(
    () => [
      {
        title: t('business.cmdb.file.columnName'),
        dataIndex: 'name',
        width: 280,
        render: (_: unknown, row) =>
          row.type === 'directory' ? (
            <Button type="text" size="mini" onClick={() => navigateTo(row.path)}>
              {row.name}
            </Button>
          ) : (
            <Typography.Text ellipsis={{ showTooltip: true }} className="cmdb-file-name">
              {row.name}
            </Typography.Text>
          ),
      },
      {
        title: t('business.cmdb.file.columnType'),
        dataIndex: 'type',
        width: 110,
        render: (_: unknown, row) =>
          t(`business.cmdb.file.type.${row.type}`, { defaultValue: row.type }),
      },
      {
        title: t('business.cmdb.file.columnSize'),
        dataIndex: 'size',
        width: 110,
        render: (_: unknown, row) => (row.type === 'directory' ? '-' : formatBytes(row.size)),
      },
      {
        title: t('business.cmdb.file.columnModified'),
        dataIndex: 'modifiedAt',
        width: 190,
        render: (_: unknown, row) => (row.modifiedAt ? formatDateTime(row.modifiedAt) : '-'),
      },
      {
        title: t('business.cmdb.file.columnActions'),
        dataIndex: 'actions',
        width: 210,
        render: (_: unknown, row) => (
          <Space size={4} wrap>
            {row.type === 'directory' ? (
              <Button size="mini" onClick={() => navigateTo(row.path)}>
                {t('business.cmdb.file.open')}
              </Button>
            ) : (
              <Button
                size="mini"
                disabled={Boolean(downloadState)}
                onClick={() => void handleDownload(row)}
              >
                {t('business.cmdb.file.download')}
              </Button>
            )}
            {canWrite ? (
              <>
                <Button size="mini" disabled={row.type === 'symlink'} onClick={() => openRenameDialog(row)}>
                  {t('business.cmdb.file.rename')}
                </Button>
                <Popconfirm
                  title={t('business.cmdb.file.deleteConfirm', { name: row.name })}
                  okText={t('common.confirm')}
                  cancelText={t('common.cancel')}
                  onOk={() => void handleDelete(row)}
                >
                  <Button size="mini" status="danger">
                    {t('business.cmdb.file.delete')}
                  </Button>
                </Popconfirm>
              </>
            ) : null}
          </Space>
        ),
      },
    ],
    [canWrite, downloadState, handleDelete, handleDownload, navigateTo, t],
  );

  const renderTransfer = (
    state: TransferState | null,
    kind: 'upload' | 'download',
    abortRef: { current: AbortController | null },
  ) => {
    if (!state) {
      return null;
    }
    const percent =
      state.total > 0 ? Math.min(100, Math.round((state.loaded / state.total) * 100)) : 0;
    return (
      <Alert
        type="info"
        content={
          <Space direction="vertical" size={6} className="ops-full-width">
            <Space wrap size={8} align="center">
              <span>
                {t(`business.cmdb.file.${kind}Progress`, {
                  name: state.name,
                  loaded: formatBytes(state.loaded),
                  total: formatBytes(state.total),
                })}
              </span>
              <Button
                size="mini"
                onClick={() => {
                  abortRef.current?.abort();
                }}
              >
                {t('business.cmdb.file.cancelTransfer')}
              </Button>
            </Space>
            <Progress percent={percent} size="small" />
          </Space>
        }
      />
    );
  };

  const hasAccess = canRead;
  const empty = !loading && !loadErrorKey && entries.length === 0;

  return (
    <AppModal
      visible={visible}
      onCancel={onClose}
      title={t('business.cmdb.host.fileManager')}
      size="xl"
      unmountOnExit
      footer={<Button onClick={onClose}>{t('common.close')}</Button>}
    >
      <Space direction="vertical" size={12} className="ops-full-width">
        <Space wrap size={8} align="center">
          <Typography.Text type="secondary">
            {`${t('business.cmdb.file.targetHost')}: ${host.hostname}`}
          </Typography.Text>
          <Button size="small" onClick={() => navigateTo(parentVirtualPath(currentPath))} disabled={currentPath === '/'}>
            {t('business.cmdb.file.parent')}
          </Button>
          <Button size="small" onClick={reload} loading={loading}>
            {t('business.cmdb.file.refresh')}
          </Button>
          {canWrite ? (
            <>
              <Button
                size="small"
                type="primary"
                disabled={!hasAccess || Boolean(uploadState)}
                onClick={() => fileInputRef.current?.click()}
              >
                {t('business.cmdb.file.upload')}
              </Button>
              <Button size="small" onClick={openMkdirDialog} disabled={!hasAccess}>
                {t('business.cmdb.file.mkdir')}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                className="cmdb-file-hidden-input"
                onChange={handlePickFile}
                aria-label={t('business.cmdb.file.selectFile')}
              />
            </>
          ) : null}
        </Space>

        <Space wrap size={6} align="center" className="cmdb-file-path" aria-label={t('business.cmdb.file.currentPath')}>
          <Button
            size="mini"
            type={currentPath === '/' ? 'primary' : 'text'}
            onClick={() => navigateTo('/')}
          >
            {t('business.cmdb.file.root')}
          </Button>
          {allVisibleEntries.map((segment) => (
            <span key={segment.path} className="cmdb-file-path__segment">
              <span aria-hidden="true">/</span>
              <Button
                size="mini"
                type={segment.path === currentPath ? 'primary' : 'text'}
                onClick={() => navigateTo(segment.path)}
              >
                {segment.name}
              </Button>
            </span>
          ))}
        </Space>

        {!hasAccess ? (
          <Alert type="error" content={translateKey('permission.denied')} />
        ) : null}
        {opErrorKey ? (
          <Alert type="error" content={translateKey(opErrorKey)} closable onClose={() => setOpErrorKey('')} />
        ) : null}
        {opNotice ? (
          <Alert type="success" content={opNotice} closable onClose={() => setOpNotice('')} />
        ) : null}
        {truncated ? (
          <Alert type="warning" content={t('business.cmdb.file.truncated')} />
        ) : null}
        {renderTransfer(uploadState, 'upload', uploadAbortRef)}
        {renderTransfer(downloadState, 'download', downloadAbortRef)}

        {hasAccess ? (
          <>
            {loadErrorKey ? (
              <Alert
                type="error"
                content={
                  <Space size={8} align="center">
                    <span>{translateKey(loadErrorKey)}</span>
                    <Button size="mini" onClick={reload}>
                      {t('business.cmdb.file.retry')}
                    </Button>
                  </Space>
                }
              />
            ) : null}
            {empty ? (
              <Alert type="info" content={t('business.cmdb.file.emptyDirectory')} />
            ) : (
              <AppTable
                rowKey="path"
                className="system-list__table"
                columns={columns}
                data={entries}
                loading={loading}
                pagination={false}
                scroll={{ x: 'max-content' }}
              />
            )}
          </>
        ) : null}
      </Space>

      <AppModal
        visible={Boolean(pendingOverwrite)}
        title={t('business.cmdb.file.overwriteTitle')}
        size="sm"
        unmountOnExit
        onCancel={() => setPendingOverwrite(null)}
        footer={
          <Space>
            <Button onClick={() => setPendingOverwrite(null)}>{t('common.cancel')}</Button>
            <Button
              type="primary"
              status="danger"
              onClick={() => {
                if (!pendingOverwrite) {
                  return;
                }
                const pending = pendingOverwrite;
                setPendingOverwrite(null);
                void handleUpload(pending.file, true);
              }}
            >
              {t('business.cmdb.file.overwriteConfirmAction')}
            </Button>
          </Space>
        }
      >
        <Alert
          type="warning"
          content={t('business.cmdb.file.overwriteConfirm', {
            name: pendingOverwrite?.file.name || '',
          })}
        />
      </AppModal>

      <AppModal
        visible={mkdirVisible}
        title={t('business.cmdb.file.mkdirTitle')}
        size="sm"
        unmountOnExit
        onCancel={() => setMkdirVisible(false)}
        footer={
          <Space>
            <Button onClick={() => setMkdirVisible(false)}>{t('common.cancel')}</Button>
            <Button type="primary" loading={submitting} onClick={() => void submitMkdir()}>
              {t('business.cmdb.file.mkdirConfirm')}
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size={10} className="ops-full-width">
          <Typography.Text type="secondary">
            {t('business.cmdb.file.mkdirLocation', { path: currentPath })}
          </Typography.Text>
          <Input
            value={mkdirName}
            placeholder={t('business.cmdb.file.namePlaceholder')}
            onChange={(value) => setMkdirName(value)}
            onPressEnter={() => void submitMkdir()}
          />
          {dialogErrorKey ? <Alert type="error" content={translateKey(dialogErrorKey)} /> : null}
        </Space>
      </AppModal>

      <AppModal
        visible={Boolean(renameTarget)}
        title={t('business.cmdb.file.renameTitle')}
        size="sm"
        unmountOnExit
        onCancel={() => setRenameTarget(null)}
        footer={
          <Space>
            <Button onClick={() => setRenameTarget(null)}>{t('common.cancel')}</Button>
            <Button type="primary" loading={submitting} onClick={() => void submitRename()}>
              {t('business.cmdb.file.renameConfirm')}
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size={10} className="ops-full-width">
          <Typography.Text type="secondary">
            {t('business.cmdb.file.renameHint', { name: renameTarget?.name || '' })}
          </Typography.Text>
          <Input
            value={renameName}
            placeholder={t('business.cmdb.file.namePlaceholder')}
            onChange={(value) => setRenameName(value)}
            onPressEnter={() => void submitRename()}
          />
          {dialogErrorKey ? <Alert type="error" content={translateKey(dialogErrorKey)} /> : null}
        </Space>
      </AppModal>
    </AppModal>
  );
}
