import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Input, Select, Space, Switch, Tag } from '@arco-design/web-react';
import { IconRefresh } from '@arco-design/web-react/icon';
import TaskLogViewer from '../../../../components/operational/TaskLogViewer';
import type {
  OperationalDataState,
  TaskLogChunk,
  TaskLogViewerLabels,
} from '../../../../components/operational/types';
import '../../shared/ops-shared.css';

const MAX_LOG_LINES = 2000;
const CONTAINER_INPUT_DEBOUNCE_MS = 400;
const LOG_FLUSH_INTERVAL_MS = 100;
const EMPTY_CONTAINERS: string[] = [];

function detectLogLevel(line: string): string | undefined {
  const upper = line.slice(0, 120).toUpperCase();
  if (
    upper.includes('FATAL') ||
    upper.includes('PANIC') ||
    upper.includes('ERROR') ||
    upper.includes('ERR ')
  ) {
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
  containers = EMPTY_CONTAINERS,
}: PodLogViewerProps) {
  const { t } = useTranslation();
  const defaultContainer = initialContainer ?? containers[0] ?? '';
  const [containerDraft, setContainerDraft] = useState(defaultContainer);
  const [selectedContainer, setSelectedContainer] = useState(defaultContainer);
  const [previous, setPrevious] = useState(false);
  const [tailLines, setTailLines] = useState<number>(200);
  const [chunks, setChunks] = useState<TaskLogChunk[]>([]);
  const [status, setStatus] = useState<LogStatus>('connecting');
  const [reconnectKey, setReconnectKey] = useState(0);
  const seqRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const commitContainer = useCallback((nextValue: string) => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setContainerDraft(nextValue);
    setSelectedContainer(nextValue);
  }, []);

  const handleContainerDraftChange = useCallback((nextValue: string) => {
    setContainerDraft(nextValue);
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      setSelectedContainer(nextValue);
    }, CONTAINER_INPUT_DEBOUNCE_MS);
  }, []);

  useEffect(
    () => () => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) {
        const nextDefault = initialContainer ?? containers[0] ?? '';
        setContainerDraft(nextDefault);
        setSelectedContainer(nextDefault);
      }
    });
    return () => {
      active = false;
    };
  }, [initialContainer, containers]);

  useEffect(() => {
    let disposed = false;
    let hadError = false;
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    let pendingBuffer: TaskLogChunk[] = [];
    seqRef.current = 0;

    const flushPending = () => {
      flushTimer = null;
      if (disposed || pendingBuffer.length === 0) {
        pendingBuffer = [];
        return;
      }
      const batch = pendingBuffer;
      pendingBuffer = [];
      setChunks((prev) => {
        const merged = prev.length === 0 ? batch : [...prev, ...batch];
        return merged.length > MAX_LOG_LINES ? merged.slice(merged.length - MAX_LOG_LINES) : merged;
      });
    };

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
      if (!disposed) {
        hadError = false;
        setStatus('connected');
      }
    };
    ws.onmessage = (event) => {
      if (disposed) return;
      const raw = typeof event.data === 'string' ? event.data : '';
      const lines = raw.split('\n').filter((line) => line.length > 0);
      if (lines.length === 0) return;
      const timestamp = new Date().toISOString().slice(11, 23);
      const sourceName = selectedContainer.trim() || podName;
      for (const content of lines) {
        seqRef.current += 1;
        pendingBuffer.push({
          sequence: seqRef.current,
          timestamp,
          source: sourceName,
          level: detectLogLevel(content),
          content,
        });
      }
      flushTimer ??= setTimeout(flushPending, LOG_FLUSH_INTERVAL_MS);
    };
    ws.onerror = () => {
      hadError = true;
      if (flushTimer !== null) {
        clearTimeout(flushTimer);
      }
      flushPending();
      if (!disposed) setStatus('error');
    };
    ws.onclose = () => {
      if (flushTimer !== null) {
        clearTimeout(flushTimer);
      }
      flushPending();
      // Preserve error state when browser fires onclose immediately after onerror.
      if (!disposed && !hadError) {
        setStatus('closed');
      }
    };

    return () => {
      disposed = true;
      if (flushTimer !== null) {
        clearTimeout(flushTimer);
      }
      pendingBuffer = [];
      ws.close();
    };
  }, [clusterId, namespace, podName, previous, reconnectKey, selectedContainer, tailLines]);

  const handleReconnect = () => {
    commitContainer(containerDraft);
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

  const containerSuffix = selectedContainer ? ` (${selectedContainer})` : '';

  return (
    <Space direction="vertical" size={12} className="ops-full-width">
      <Space wrap size={12}>
        <Tag color={statusMeta[status].color}>{statusMeta[status].text}</Tag>
        {containers.length > 0 ? (
          <Select
            size="small"
            aria-label={t('business.k8s.workload.log.container')}
            value={selectedContainer || undefined}
            placeholder={t('business.k8s.workload.log.container')}
            onChange={(value) => commitContainer(String(value ?? ''))}
            className="ops-select-md"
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
            aria-label={t('business.k8s.workload.log.container')}
            value={containerDraft}
            placeholder={t('business.k8s.workload.log.containerPlaceholder')}
            onChange={handleContainerDraftChange}
            onPressEnter={() => commitContainer(containerDraft)}
            onBlur={() => commitContainer(containerDraft)}
            className="ops-select-md"
          />
        )}
        <Select
          size="small"
          aria-label={t('business.k8s.workload.log.showingRows')}
          value={tailLines}
          onChange={(value) => setTailLines(Number(value) || 200)}
          className="ops-select-sm"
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
        title={`${namespace}/${podName}${containerSuffix}`}
        chunks={chunks}
        labels={labels}
        state={viewerState}
        followTail
        downloadFileName={`${namespace}-${podName}${previous ? '-previous' : ''}.log`}
      />
    </Space>
  );
}
