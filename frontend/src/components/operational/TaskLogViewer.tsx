import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Input, Select, Switch, Tag } from '@arco-design/web-react';
import { IconCheck, IconCopy, IconDownload } from '@arco-design/web-react/icon';
import { useTranslation } from 'react-i18next';
import { copyTextToClipboard } from './codeHelpers';
import { filterTaskLogChunks, mergeTaskLogChunks } from './logBuffer';
import type { OperationalDataState, TaskLogChunk, TaskLogViewerLabels } from './types';
import './operational.css';

export interface TaskLogViewerProps {
  title: React.ReactNode;
  chunks: TaskLogChunk[];
  labels: TaskLogViewerLabels;
  state?: OperationalDataState;
  windowSize?: number;
  keyword?: string;
  onKeywordChange?: (keyword: string) => void;
  paused?: boolean;
  onPausedChange?: (paused: boolean) => void;
  wrap?: boolean;
  onWrapChange?: (wrap: boolean) => void;
  levels?: string[];
  onLevelsChange?: (levels: string[]) => void;
  sources?: string[];
  onSourcesChange?: (sources: string[]) => void;
  followTail?: boolean;
  downloadFileName?: string;
}

function formatLogLineForExport(chunk: TaskLogChunk) {
  const parts = [`#${chunk.sequence}`];
  if (chunk.timestamp) {
    parts.push(`[${chunk.timestamp}]`);
  }
  const tag = chunk.level ?? chunk.stream;
  if (tag) {
    parts.push(`[${tag}]`);
  }
  if (chunk.source) {
    parts.push(`[${chunk.source}]`);
  }
  parts.push(chunk.content);
  return parts.join(' ');
}

function collectUniqueFieldValues(
  chunks: readonly TaskLogChunk[],
  pick: (chunk: TaskLogChunk) => string | undefined,
): string[] {
  const set = new Set<string>();
  chunks.forEach((chunk) => {
    const val = pick(chunk);
    if (val) {
      set.add(val);
    }
  });
  return [...set].sort((left, right) => left.localeCompare(right));
}

function downloadLogText(content: string, fileName: string) {
  if (globalThis.document === undefined || typeof Blob === 'undefined') {
    return;
  }
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function useControllableState<T>(
  controlledValue: T | undefined,
  initialValue: T,
  onChange?: (next: T) => void,
): [T, (next: T) => void] {
  const [localValue, setLocalValue] = useState<T>(initialValue);
  const value = controlledValue ?? localValue;
  const setValue = useCallback(
    (next: T) => {
      if (controlledValue === undefined) {
        setLocalValue(next);
      }
      onChange?.(next);
    },
    [controlledValue, onChange],
  );
  return [value, setValue];
}

function useFrozenLogBuffer(
  mergedChunks: TaskLogChunk[],
  paused: boolean,
  followTail: boolean,
) {
  const [prevPaused, setPrevPaused] = useState(paused);
  const [frozenChunks, setFrozenChunks] = useState<TaskLogChunk[] | null>(() =>
    paused ? mergedChunks : null,
  );
  const [autoScrollEnabled, setAutoScrollEnabled] = useState(followTail);

  if (prevPaused !== paused) {
    setPrevPaused(paused);
    setFrozenChunks(paused ? mergedChunks : null);
    if (!paused) {
      setAutoScrollEnabled(followTail);
    }
  }

  const activeChunks = paused && frozenChunks ? frozenChunks : mergedChunks;
  const bufferedCount = useMemo(() => {
    if (!paused || !frozenChunks) {
      return 0;
    }
    const lastFrozenSeq = frozenChunks.at(-1)?.sequence ?? -1;
    return mergedChunks.filter((item) => item.sequence > lastFrozenSeq).length;
  }, [frozenChunks, mergedChunks, paused]);

  return { activeChunks, bufferedCount, autoScrollEnabled, setAutoScrollEnabled };
}

function useLogCopyAction() {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const copyChunks = useCallback(async (chunks: readonly TaskLogChunk[]) => {
    const ok = await copyTextToClipboard(chunks.map(formatLogLineForExport).join('\n'));
    if (!ok) {
      return;
    }
    setCopied(true);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => setCopied(false), 1800);
  }, []);

  return { copied, copyChunks };
}

interface TaskLogFilterSelectProps {
  values: string[];
  selected: string[];
  placeholder: string;
  onChange: (next: string[]) => void;
}

function TaskLogFilterSelect({
  values,
  selected,
  placeholder,
  onChange,
}: Readonly<TaskLogFilterSelectProps>) {
  if (values.length === 0) {
    return null;
  }
  return (
    <Select
      mode="multiple"
      allowClear
      maxTagCount={2}
      size="small"
      className="task-log-viewer__filter"
      placeholder={placeholder}
      aria-label={placeholder}
      value={selected}
      onChange={(next) => onChange(Array.isArray(next) ? next : [])}
      options={values.map((item) => ({ label: item, value: item }))}
    />
  );
}

interface TaskLogRowsPanelProps {
  chunks: TaskLogChunk[];
  wrap: boolean;
  paused: boolean;
  autoScrollEnabled: boolean;
  showingRowsLabel: string;
  onAutoScrollChange: (enabled: boolean) => void;
}

function TaskLogRowsPanel({
  chunks,
  wrap,
  paused,
  autoScrollEnabled,
  showingRowsLabel,
  onAutoScrollChange,
}: Readonly<TaskLogRowsPanelProps>) {
  const rowsContainerRef = useRef<HTMLDivElement | null>(null);
  const hasTimestamp = useMemo(
    () => chunks.some((chunk) => Boolean(chunk.timestamp)),
    [chunks],
  );

  useEffect(() => {
    if (paused || !autoScrollEnabled || !rowsContainerRef.current) {
      return;
    }
    rowsContainerRef.current.scrollTop = rowsContainerRef.current.scrollHeight;
  }, [autoScrollEnabled, chunks, paused]);

  const handleScroll = () => {
    const container = rowsContainerRef.current;
    if (!container || paused) {
      return;
    }
    const distanceToBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    onAutoScrollChange(distanceToBottom <= 24);
  };

  return (
    <div className="operational-primitive__body">
      <div
        ref={rowsContainerRef}
        onScroll={handleScroll}
        className={[
          'task-log-viewer__rows',
          wrap ? 'task-log-viewer__rows--wrap' : '',
          hasTimestamp ? 'task-log-viewer__rows--with-time' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {chunks.map((chunk) => (
          <div className="task-log-viewer__row" key={chunk.sequence}>
            <span className="task-log-viewer__meta">#{chunk.sequence}</span>
            {hasTimestamp ? (
              <span className="task-log-viewer__meta task-log-viewer__timestamp">
                {chunk.timestamp ?? '-'}
              </span>
            ) : null}
            <span className="task-log-viewer__meta">{chunk.level ?? chunk.stream ?? '-'}</span>
            <span className="task-log-viewer__content">{chunk.content}</span>
          </div>
        ))}
      </div>
      <div className="operational-primitive__state" aria-live="polite">
        {showingRowsLabel.replace('{count}', String(chunks.length))}
      </div>
    </div>
  );
}

export default function TaskLogViewer({
  title,
  chunks,
  labels,
  state = 'ready',
  windowSize,
  keyword,
  onKeywordChange,
  paused,
  onPausedChange,
  wrap,
  onWrapChange,
  levels,
  onLevelsChange,
  sources,
  onSourcesChange,
  followTail = true,
  downloadFileName = 'task-logs.log',
}: Readonly<TaskLogViewerProps>) {
  const { t } = useTranslation();
  const [effectiveKeyword, updateKeyword] = useControllableState(keyword, '', onKeywordChange);
  const [effectivePaused, setEffectivePaused] = useControllableState(paused, false, onPausedChange);
  const [effectiveWrap, toggleWrap] = useControllableState(wrap, false, onWrapChange);
  const [effectiveLevels, updateLevels] = useControllableState(levels, [], onLevelsChange);
  const [effectiveSources, updateSources] = useControllableState(sources, [], onSourcesChange);
  const { copied, copyChunks } = useLogCopyAction();

  const mergedChunks = useMemo(
    () => mergeTaskLogChunks([], chunks, windowSize),
    [chunks, windowSize],
  );
  const { activeChunks, bufferedCount, autoScrollEnabled, setAutoScrollEnabled } =
    useFrozenLogBuffer(mergedChunks, effectivePaused, followTail);

  const availableLevels = useMemo(
    () => collectUniqueFieldValues(activeChunks, (chunk) => chunk.level),
    [activeChunks],
  );
  const availableSources = useMemo(
    () => collectUniqueFieldValues(activeChunks, (chunk) => chunk.source),
    [activeChunks],
  );
  const visibleChunks = useMemo(
    () =>
      filterTaskLogChunks(activeChunks, {
        keyword: effectiveKeyword,
        levels: effectiveLevels,
        sources: effectiveSources,
      }),
    [activeChunks, effectiveKeyword, effectiveLevels, effectiveSources],
  );

  const copyLabel = copied
    ? (labels.copied ?? t('common.codeEditor.copied'))
    : (labels.copy ?? t('common.codeEditor.copy'));
  const downloadLabel = labels.download ?? t('common.download');
  const levelPlaceholder = labels.levelPlaceholder ?? t('common.taskLog.filterLevel');
  const sourcePlaceholder = labels.sourcePlaceholder ?? t('common.taskLog.filterSource');
  const bufferedLabel = (labels.bufferedCount ?? t('common.taskLog.bufferedCount')).replace(
    '{count}',
    String(bufferedCount),
  );

  return (
    <section className="operational-primitive task-log-viewer" aria-label={String(title)}>
      <div className="operational-primitive__header">
        <div className="operational-primitive__title">{title}</div>
        <div className="operational-primitive__controls">
          <Input.Search
            value={effectiveKeyword}
            placeholder={labels.searchPlaceholder}
            onChange={updateKeyword}
            allowClear
          />
          <TaskLogFilterSelect
            values={availableLevels}
            selected={effectiveLevels}
            placeholder={levelPlaceholder}
            onChange={updateLevels}
          />
          <TaskLogFilterSelect
            values={availableSources}
            selected={effectiveSources}
            placeholder={sourcePlaceholder}
            onChange={updateSources}
          />
          <Button
            type={effectivePaused ? 'primary' : 'secondary'}
            onClick={() => setEffectivePaused(!effectivePaused)}
          >
            {effectivePaused ? labels.resume : labels.pause}
          </Button>
          {effectivePaused && bufferedCount > 0 ? (
            <Tag color="orange" size="small">
              {bufferedLabel}
            </Tag>
          ) : null}
          <Button
            type="secondary"
            size="small"
            icon={copied ? <IconCheck /> : <IconCopy />}
            onClick={() => {
              copyChunks(visibleChunks).catch(() => undefined);
            }}
          >
            {copyLabel}
          </Button>
          <Button
            type="secondary"
            size="small"
            icon={<IconDownload />}
            onClick={() =>
              downloadLogText(visibleChunks.map(formatLogLineForExport).join('\n'), downloadFileName)
            }
          >
            {downloadLabel}
          </Button>
          <Switch checked={effectiveWrap} onChange={toggleWrap} aria-label={labels.wrap} />
        </div>
      </div>
      {state !== 'ready' ? (
        <div className="operational-primitive__state">{labels[state]}</div>
      ) : (
        <TaskLogRowsPanel
          chunks={visibleChunks}
          wrap={effectiveWrap}
          paused={effectivePaused}
          autoScrollEnabled={autoScrollEnabled}
          showingRowsLabel={labels.showingRows}
          onAutoScrollChange={setAutoScrollEnabled}
        />
      )}
    </section>
  );
}
