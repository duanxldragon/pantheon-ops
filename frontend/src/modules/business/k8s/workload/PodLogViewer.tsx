import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Input, Select, Space, Switch, Tag } from '@arco-design/web-react';
import { IconRefresh } from '@arco-design/web-react/icon';
import TaskLogViewer from '../../../../components/operational/TaskLogViewer';
import type { OperationalDataState, TaskLogChunk, TaskLogViewerLabels } from '../../../../components/operational/types';

const MAX_LOG_LINES = 2000;

function detectLogLevel(line: string): string | undefined {
  const upper = line.slice(0, 120).toUpperCase();
  if (upper.includes('FATAL') || upper.includes('PANIC') || upper.includes('ERROR') || upper.includes('ERR ')) {
    return 'error';
  }
  if (upper.includes('WARN')) {
    return 'warn';
  }
  if (upper.includes('DEBUG') || upper.includes('TRACE')) {
    return 'debug';
  }
  if (upper.includes('INFO')) {
    return 'info';
  }
  return undefined;
}

function buildLogWebSocketUrl(
  clusterId: number,
  namespace: string,
  podName: string,
  options: { container?: string; previous?: boolean; tailLines?: number },
): string {
  const safeClusterId = Number.isSafeInteger(clusterId) && clusterId > 0 ? String(clusterId) : '0';
  const proto = globalThis.location?.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = globalThis.location?.host ?? 'localhost';
  const url = new URL(
    `/api/v1/business/k8s/clusters/${encodeURIComponent(safeClusterId)}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(podName)}/logs`,
    `${proto}//${host}`,
  );
  if (options.container) url.searchParams.set('container', options.container);
  if (options.previous) url.searchParams.set('previous', 'true');
  if (options.tailLines) url.searchParams.set('tailLines', String(options.tailLines));
  return url.toString();
}

export interface PodLogViewerProps {
  readonly clusterId: number;
  readonly namespace: string;
  readonly podName: string;
  readonly container?: string;
  readonly containers?: string[];
}

type LogStatus = 'connecting' | 'connected' | 'closed' | 'error';

export default function PodLogViewer({
  clusterId,
  namespace,
  podName,
  container: initialContainer,
  containers = [],
}: PodLogViewerProps) {
  const { t } = useTranslation();
  const [selectedContainer, setSelectedContainer] = useState(initialContainer ?? containers[0] ?? '');
  const [previous, setPrevious] = useState(false);
  const [tailLines, setTailLines] = useState<number>(200);
  const [chunks, setChunks] = useState<TaskLogChunk[]>([]);
  const [status, setStatus] = useState<LogStatus>('connecting');
  const [reconnectKey, setReconnectKey] = useState(0);
  const seqRef = useRef(0);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) setSelectedContainer(initialContainer ?? containers[0] ?? '');
    });
    return () => {
      active = false;
    };
  }, [initialContainer, containers]);

  useEffect(() => {
    let disposed = false;
    seqRef.current = 0;
    queueMicrotask(() => {
      if (disposed) return;
      setChunks([]);
      setStatus('connecting');
    });

    const url = buildLogWebSocketUrl(clusterId, namespace, podName, {
      container: selectedContainer.trim() || undefined,
      previous,
      tailLines,
    });
    const ws = new WebSocket(url);

    ws.onopen = () => {
      if (!disposed) setStatus('connected');
    };
    ws.onmessage = (event) => {
      if (disposed) return;
      const raw = typeof event.data === 'string' ? event.data : '';
      const lines = raw.split('\n').filter((line) => line.length > 0);
      if (lines.length === 0) return;
      const timestamp = new Date().toISOString().slice(11, 23);
      setChunks((prev) => {
        const appended: TaskLogChunk[] = lines.map((content) => {
          seqRef.current += 1;
          return {
            sequence: seqRef.current,
            timestamp,
            source: selectedContainer.trim() || podName,
            level: detectLogLevel(content),
            content,
          };
        });
        const merged = [...prev, ...appended];
        return merged.length > MAX_LOG_LINES ? merged.slice(merged.length - MAX_LOG_LINES) : merged;
      });
    };
    ws.onclose = () => {
      if (!disposed) setStatus('closed');
    };
    ws.onerror = () => {
      if (!disposed) setStatus('error');
    };

    return () => {
      disposed = true;
      ws.close();
    };
  }, [clusterId, namespace, podName, previous, reconnectKey, selectedContainer, tailLines]);

  const handleReconnect = () => {
    setReconnectKey((key) => key + 1);
  };

  const statusMeta: Record<LogStatus, { color: string; text: string }> = {
    connecting: { color: 'orange', text: t('business.k8s.workload.log.connecting') },
    connected: { color: 'green', text: t('business.k8s.workload.log.connected') },
    closed: { color: 'gray', text: t('business.k8s.workload.log.closed') },
    error: { color: 'red', text: t('business.k8s.workload.log.error') },
  };

  const viewerState: OperationalDataState = useMemo(() => {
    if (status === 'connecting' && chunks.length === 0) return 'loading';
    if (status === 'error' && chunks.length === 0) return 'error';
    if (chunks.length === 0) return 'empty';
    return 'ready';
  }, [chunks.length, status]);

  const labels: TaskLogViewerLabels = useMemo(
    () => ({
      loading: t('business.k8s.workload.log.loading'),
      empty: t('business.k8s.workload.log.empty'),
      error: t('business.k8s.workload.log.error'),
      forbidden: t('common.noPermission'),
      stale: t('business.k8s.workload.log.closed'),
      partial: t('business.k8s.workload.log.connected'),
      ready: t('business.k8s.workload.log.connected'),
      searchPlaceholder: t('business.k8s.workload.log.searchPlaceholder'),
      pause: t('business.k8s.workload.log.pause'),
      resume: t('business.k8s.workload.log.resume'),
      wrap: t('business.k8s.workload.log.wrap'),
      showingRows: t('business.k8s.workload.log.showingRows'),
      levelPlaceholder: t('business.k8s.workload.log.levelFilter'),
      sourcePlaceholder: t('business.k8s.workload.log.container'),
      copy: t('common.copy'),
      copied: t('common.copied'),
      download: t('business.k8s.workload.log.download'),
      followTail: t('business.k8s.workload.log.followTail'),
      bufferedCount: t('business.k8s.workload.log.bufferedCount'),
    }),
    [t],
  );

  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <Space wrap size={12}>
        <Tag color={statusMeta[status].color}>{statusMeta[status].text}</Tag>
        {containers.length > 0 ? (
          <Select
            size="small"
            value={selectedContainer || undefined}
            placeholder={t('business.k8s.workload.log.container')}
            onChange={(value) => setSelectedContainer(String(value ?? ''))}
            style={{ width: 180 }}
          >
            {containers.map((item) => (
              <Select.Option key={item} value={item}>
                {item}
              </Select.Option>
            ))}
          </Select>
        ) : (
          <Input
            size="small"
            allowClear
            value={selectedContainer}
            placeholder={t('business.k8s.workload.log.containerPlaceholder')}
            onChange={(value) => setSelectedContainer(value)}
            style={{ width: 180 }}
          />
        )}
        <Select
          size="small"
          value={tailLines}
          onChange={(value) => setTailLines(Number(value) || 200)}
          style={{ width: 120 }}
        >
          {[100, 200, 500, 1000].map((num) => (
            <Select.Option key={num} value={num}>
              {t('business.k8s.workload.log.tailLines', { count: num })}
            </Select.Option>
          ))}
        </Select>
        <Space size={6}>
          <span>{t('business.k8s.workload.log.previous')}</span>
          <Switch size="small" checked={previous} onChange={setPrevious} />
        </Space>
        <Button type="outline" size="small" icon={<IconRefresh />} onClick={handleReconnect}>
          {t('business.k8s.workload.log.reconnect')}
        </Button>
        <Button type="text" size="small" onClick={() => setChunks([])}>
          {t('business.k8s.workload.log.clear')}
        </Button>
      </Space>

      <TaskLogViewer
        title={`${namespace}/${podName}${selectedContainer ? ` (${selectedContainer})` : ''}`}
        chunks={chunks}
        labels={labels}
        state={viewerState}
        followTail
        downloadFileName={`${namespace}-${podName}${previous ? '-previous' : ''}.log`}
      />
    </Space>
  );
}
