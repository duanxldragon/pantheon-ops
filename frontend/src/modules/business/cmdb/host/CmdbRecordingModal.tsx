import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Card,
  InputNumber,
  Message,
  Space,
  Switch,
  Tag,
  Typography,
} from '@arco-design/web-react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import {
  AppModal,
  AppTable,
  PageEmpty,
  PageError,
  PageLoading,
  Status,
  type StatusTone,
} from '../../../../components';
import { formatDateTime } from '../../../../core/format/dateTime';
import { usePermission } from '../../../../hooks/usePermission';
import {
  getHostRecordingReplay,
  getRecordingPolicy,
  listHostRecordings,
  updateRecordingPolicy,
} from './api';
import type { HostRecordingReplay, HostRecordingRow, HostRow } from './api';
import { requestErrorKey } from './requestErrorKey';
import '../cmdb.css';

interface CmdbRecordingModalProps {
  readonly visible: boolean;
  readonly host: HostRow;
  readonly onClose: () => void;
}

interface CastHeader {
  version?: number;
  width?: number;
  height?: number;
}

interface CastEvent {
  time: number;
  kind: string;
  data: string;
}

function statusTone(status: string): StatusTone {
  switch (status) {
    case 'completed':
      return 'success';
    case 'truncated':
      return 'warning';
    case 'recording':
      return 'pending';
    default:
      return 'neutral';
  }
}

function parseCast(content: string): { header: CastHeader; events: CastEvent[] } {
  const lines = content.split('\n').filter((line) => line.trim().length > 0);
  if (lines.length === 0) {
    return { header: {}, events: [] };
  }
  let header: CastHeader;
  try {
    header = JSON.parse(lines[0]) as CastHeader;
  } catch {
    header = {};
  }
  const events: CastEvent[] = [];
  for (let index = 1; index < lines.length; index += 1) {
    try {
      const raw = JSON.parse(lines[index]) as unknown[];
      if (Array.isArray(raw) && raw.length >= 3 && typeof raw[0] === 'number') {
        events.push({ time: raw[0], kind: String(raw[1]), data: String(raw[2]) });
      }
    } catch {
      // Skip malformed event lines; replay stays bounded and resilient.
    }
  }
  return { header, events };
}

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return '0 B';
  }
  if (value < 1024) {
    return `${value} B`;
  }
  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KiB`;
  }
  return `${(value / (1024 * 1024)).toFixed(1)} MiB`;
}

export default function CmdbRecordingModal({
  visible,
  host,
  onClose,
}: Readonly<CmdbRecordingModalProps>) {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const canConfigurePolicy = hasPerm('business:cmdb:host:recording-config');
  const [rows, setRows] = useState<HostRecordingRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [replay, setReplay] = useState<HostRecordingReplay | null>(null);
  const [replayLoading, setReplayLoading] = useState(false);
  const [replayError, setReplayError] = useState('');
  const [policyEnabled, setPolicyEnabled] = useState(false);
  const [policyRetentionDays, setPolicyRetentionDays] = useState(30);
  const [policySaving, setPolicySaving] = useState(false);
  const [policyError, setPolicyError] = useState('');
  const terminalRef = useRef<HTMLDivElement | null>(null);
  const terminalInstanceRef = useRef<Terminal | null>(null);

  const translateKey = useCallback(
    (key: string) => (key ? t(key, { defaultValue: t('request.failed') }) : ''),
    [t],
  );

  useEffect(() => {
    if (!visible) {
      return undefined;
    }
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) {
        return;
      }
      setPolicyError('');
    });
    void getRecordingPolicy(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) {
          return;
        }
        setPolicyEnabled(Boolean(result.enabled));
        setPolicyRetentionDays(Number(result.retentionDays) > 0 ? Number(result.retentionDays) : 30);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setPolicyError(requestErrorKey(error));
      });
    return () => controller.abort();
  }, [visible]);

  const savePolicy = useCallback(async () => {
    if (policySaving) {
      return;
    }
    setPolicySaving(true);
    setPolicyError('');
    try {
      const saved = await updateRecordingPolicy({
        enabled: policyEnabled,
        retentionDays: policyRetentionDays,
      });
      setPolicyEnabled(Boolean(saved.enabled));
      setPolicyRetentionDays(Number(saved.retentionDays) > 0 ? Number(saved.retentionDays) : 30);
      Message.success(t('common.updateSuccess'));
    } catch (error: unknown) {
      setPolicyError(requestErrorKey(error));
    } finally {
      setPolicySaving(false);
    }
  }, [policyEnabled, policyRetentionDays, policySaving, t]);

  useEffect(() => {
    if (!visible || !host.id) {
      return undefined;
    }
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) {
        return;
      }
      setLoading(true);
      setError(null);
    });
    void listHostRecordings(host.id, 50, controller.signal)
      .then((items) => {
        if (controller.signal.aborted) {
          return;
        }
        setRows(Array.isArray(items) ? items : []);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setRows([]);
        setError(loadError);
        setLoading(false);
      });
    return () => controller.abort();
  }, [visible, host.id, reloadToken]);

  useEffect(() => {
    if (!visible) {
      queueMicrotask(() => {
        setReplay(null);
        setReplayError('');
        setReplayLoading(false);
      });
    }
  }, [visible]);

  useEffect(() => {
    if (!replay) {
      return undefined;
    }
    const container = terminalRef.current;
    if (!container) {
      return undefined;
    }
    const terminal = new Terminal({
      disableStdin: true,
      convertEol: true,
      fontSize: 13,
      scrollback: 1000,
      fontFamily: 'Menlo, Monaco, Consolas, "Liberation Mono", monospace',
    });
    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    terminal.open(container);
    try {
      fitAddon.fit();
    } catch {
      // Container may still be hidden during modal transition.
    }
    terminalInstanceRef.current = terminal;
    const { events } = parseCast(replay.content);
    const timers: number[] = [];
    let elapsed = 0;
    for (const event of events) {
      const delta = Math.max(0, Math.min(event.time - elapsed, 2));
      elapsed = Math.max(elapsed, event.time);
      if (event.kind !== 'o' && event.kind !== 'i') {
        continue;
      }
      const handle = globalThis.setTimeout(() => {
        terminal.write(event.data);
      }, delta * 1000);
      timers.push(handle);
    }
    return () => {
      timers.forEach((handle) => globalThis.clearTimeout(handle));
      terminal.dispose();
      terminalInstanceRef.current = null;
      container.innerHTML = '';
    };
  }, [replay]);

  const openReplay = useCallback(
    async (row: HostRecordingRow) => {
      setReplayLoading(true);
      setReplayError('');
      setReplay(null);
      try {
        const data = await getHostRecordingReplay(host.id, row.id);
        setReplay(data);
      } catch (replayLoadError: unknown) {
        setReplayError(requestErrorKey(replayLoadError));
      } finally {
        setReplayLoading(false);
      }
    },
    [host.id],
  );

  const closeReplay = useCallback(() => {
    setReplay(null);
    setReplayError('');
  }, []);

  const columns: ColumnProps<HostRecordingRow>[] = [
    {
      title: t('business.cmdb.recording.column.session'),
      dataIndex: 'sessionId',
      width: 200,
      render: (value: string) => <Typography.Text code>{value}</Typography.Text>,
    },
    {
      title: t('business.cmdb.recording.column.actor'),
      dataIndex: 'actor',
      width: 100,
    },
    {
      title: t('business.cmdb.recording.column.status'),
      dataIndex: 'status',
      width: 120,
      render: (value: string) => (
        <Status
          status={statusTone(value)}
          label={t(`business.cmdb.recording.status.${value}`, { defaultValue: value })}
          size="small"
        />
      ),
    },
    {
      title: t('business.cmdb.recording.column.events'),
      dataIndex: 'eventCount',
      width: 100,
    },
    {
      title: t('business.cmdb.recording.column.bytes'),
      dataIndex: 'bytes',
      width: 100,
      render: (value: number) => formatBytes(value),
    },
    {
      title: t('business.cmdb.recording.column.startedAt'),
      dataIndex: 'startedAt',
      width: 190,
      render: (value: string) => (value ? formatDateTime(value) : '-'),
    },
    {
      title: t('business.cmdb.recording.column.expiresAt'),
      dataIndex: 'expiresAt',
      width: 190,
      render: (value?: string) => (value ? formatDateTime(value) : '-'),
    },
    {
      title: t('common.action'),
      key: 'action',
      width: 120,
      render: (_: unknown, row) => (
        <Button size="small" onClick={() => void openReplay(row)}>
          {t('business.cmdb.recording.action.replay')}
        </Button>
      ),
    },
  ];

  let content;
  if (loading && rows.length === 0) {
    content = <PageLoading />;
  } else if (!loading && error && rows.length === 0) {
    content = (
      <PageError
        description={translateKey(requestErrorKey(error))}
        onRetry={() => setReloadToken((value) => value + 1)}
      />
    );
  } else if (!loading && !error && rows.length === 0) {
    content = <PageEmpty description={t('business.cmdb.recording.empty')} />;
  } else {
    content = (
      <AppTable
        className="system-list__table"
        columns={columns}
        data={rows}
        loading={loading}
        rowKey="id"
        pagination={false}
        scroll={{ x: 'max-content' }}
      />
    );
  }

  return (
    <AppModal
      visible={visible}
      onCancel={onClose}
      title={t('business.cmdb.recording.title')}
      size="xl"
      unmountOnExit
      footer={<Button onClick={onClose}>{t('common.close')}</Button>}
    >
      <Space direction="vertical" size={12} className="ops-full-width">
        <Card className="page-panel">
          <Space direction="vertical" size={8} className="ops-full-width">
            <Space wrap size={12} align="center">
              <Typography.Text className="form-section__title">
                {t('business.cmdb.recording.enabledSetting')}
              </Typography.Text>
              <Switch
                checked={policyEnabled}
                disabled={!canConfigurePolicy}
                onChange={setPolicyEnabled}
                aria-label={t('business.cmdb.recording.enabledSetting')}
              />
              <Typography.Text type="secondary">
                {policyEnabled ? t('common.enabled') : t('common.disabled')}
              </Typography.Text>
            </Space>
            <Space wrap size={12} align="center">
              <Typography.Text className="form-section__title">
                {t('business.cmdb.recording.retentionSetting')}
              </Typography.Text>
              <InputNumber
                min={1}
                max={365}
                precision={0}
                disabled={!canConfigurePolicy}
                value={policyRetentionDays}
                onChange={(value) => setPolicyRetentionDays(Number(value) > 0 ? Number(value) : 30)}
                aria-label={t('business.cmdb.recording.retentionSetting')}
              />
              {canConfigurePolicy ? (
                <Button type="primary" loading={policySaving} onClick={() => void savePolicy()}>
                  {t('common.save')}
                </Button>
              ) : null}
            </Space>
            {policyError ? <Alert type="error" content={translateKey(policyError)} /> : null}
          </Space>
        </Card>
        {replayLoading ? <Alert type="info" content={t('common.loading')} /> : null}
        {replayError ? (
          <Alert type="error" content={translateKey(replayError)} />
        ) : null}
        {replay ? (
          <Card className="page-panel">
            <Space direction="vertical" size={8} className="ops-full-width">
              <Space wrap size={8} align="center">
                <Typography.Text className="form-section__title">
                  {t('business.cmdb.recording.replayTitle')}
                </Typography.Text>
                <Tag color="arcoblue">{replay.sessionId}</Tag>
                <Typography.Text type="secondary">
                  {`${t('business.cmdb.recording.column.startedAt')}: ${formatDateTime(
                    replay.startedAt,
                  )}`}
                </Typography.Text>
                <Button size="small" onClick={closeReplay}>
                  {t('common.close')}
                </Button>
              </Space>
              <div
                ref={terminalRef}
                className="cmdb-webshell-terminal"
                aria-label={t('business.cmdb.recording.replayTitle')}
              />
            </Space>
          </Card>
        ) : null}
        {content}
      </Space>
    </AppModal>
  );
}
