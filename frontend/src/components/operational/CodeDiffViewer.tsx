import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Radio, Space, Switch, Tag } from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import PageError from '../feedback/PageError';
import PageLoading from '../feedback/PageLoading';
import {
  computeLineDiff,
  DEFAULT_SENSITIVE_KEY_PATTERN,
  maskSensitiveText,
  type CodeEditorLanguage,
  type DiffRow,
} from './codeHelpers';
import './operational.css';

export type CodeDiffMode = 'unified' | 'split';

export interface CodeDiffViewerLabels {
  unified?: string;
  split?: string;
  onlyChanges?: string;
  masked?: string;
  noChanges?: string;
  original?: string;
  modified?: string;
}

export interface CodeDiffViewerProps {
  original: string;
  modified: string;
  language?: CodeEditorLanguage;
  mode?: CodeDiffMode;
  onModeChange?: (mode: CodeDiffMode) => void;
  onlyChanges?: boolean;
  onOnlyChangesChange?: (onlyChanges: boolean) => void;
  maskSensitive?: boolean;
  sensitiveKeyPattern?: RegExp;
  title?: React.ReactNode;
  height?: number | string;
  className?: string;
  labels?: CodeDiffViewerLabels;
  /** P5-07: explicit loading/error states for large or remote diffs. */
  loading?: boolean;
  error?: boolean | React.ReactNode;
  onRetry?: () => void;
}

function isJsdomEnvironment() {
  return typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
}

function readIsDarkMode() {
  return globalThis.document !== undefined && document.documentElement.dataset.colorMode === 'dark';
}

async function loadCodeMirrorLanguageExtension(language: CodeEditorLanguage) {
  if (language === 'json') {
    const mod = await import('@codemirror/lang-json');
    return mod.json();
  }
  if (language === 'yaml') {
    const mod = await import('@codemirror/lang-yaml');
    return mod.yaml();
  }
  return [];
}

function getDiffLinePrefix(kind: DiffRow['kind']): string {
  if (kind === 'added') {
    return '+';
  }
  if (kind === 'removed') {
    return '-';
  }
  return ' ';
}

function DiffFallbackView({
  rows,
  mode,
  noChangesLabel,
  unifiedLabel,
  splitLabel,
  originalLabel,
  modifiedLabel,
}: Readonly<{
  rows: DiffRow[];
  mode: CodeDiffMode;
  noChangesLabel: string;
  unifiedLabel: string;
  splitLabel: string;
  originalLabel: string;
  modifiedLabel: string;
}>) {
  if (rows.length === 0) {
    return <div className="operational-primitive__state">{noChangesLabel}</div>;
  }

  if (mode === 'split') {
    return (
      <section className="code-diff-viewer__split" aria-label={splitLabel}>
        <div className="code-diff-viewer__split-header">
          <span>{originalLabel}</span>
          <span>{modifiedLabel}</span>
        </div>
        {rows.map((row, idx) => (
          <div
            key={`${row.kind}-${row.originalLine ?? 'x'}-${row.modifiedLine ?? 'y'}-${idx}`}
            className={`code-diff-viewer__split-row code-diff-viewer__row--${row.kind}`}
          >
            <div className="code-diff-viewer__split-cell">
              <span className="code-diff-viewer__lineno">
                {row.kind !== 'added' ? (row.originalLine ?? '') : ''}
              </span>
              <span className="code-diff-viewer__text">{row.kind !== 'added' ? row.text : ''}</span>
            </div>
            <div className="code-diff-viewer__split-cell">
              <span className="code-diff-viewer__lineno">
                {row.kind !== 'removed' ? (row.modifiedLine ?? '') : ''}
              </span>
              <span className="code-diff-viewer__text">
                {row.kind !== 'removed' ? row.text : ''}
              </span>
            </div>
          </div>
        ))}
      </section>
    );
  }

  return (
    <section className="code-diff-viewer__unified" aria-label={unifiedLabel}>
      {rows.map((row, idx) => (
        <div
          key={`${row.kind}-${row.originalLine ?? 'x'}-${row.modifiedLine ?? 'y'}-${idx}`}
          className={`code-diff-viewer__row code-diff-viewer__row--${row.kind}`}
        >
          <span className="code-diff-viewer__lineno">{row.originalLine ?? ''}</span>
          <span className="code-diff-viewer__lineno">{row.modifiedLine ?? ''}</span>
          <span className="code-diff-viewer__prefix">{getDiffLinePrefix(row.kind)}</span>
          <span className="code-diff-viewer__text">{row.text}</span>
        </div>
      ))}
    </section>
  );
}

const CodeDiffViewer: React.FC<CodeDiffViewerProps> = ({
  original,
  modified,
  language = 'text',
  mode,
  onModeChange,
  onlyChanges,
  onOnlyChangesChange,
  maskSensitive = true,
  sensitiveKeyPattern = DEFAULT_SENSITIVE_KEY_PATTERN,
  title,
  height = 320,
  className,
  labels,
  loading = false,
  error = false,
  onRetry,
}) => {
  const { t } = useTranslation();
  const [localMode, setLocalMode] = useState<CodeDiffMode>('unified');
  const [localOnlyChanges, setLocalOnlyChanges] = useState(false);
  const [isDark, setIsDark] = useState(readIsDarkMode);
  const [cmMounted, setCmMounted] = useState(false);
  const cmHostRef = useRef<HTMLDivElement | null>(null);

  const activeMode = mode ?? localMode;
  const activeOnlyChanges = onlyChanges ?? localOnlyChanges;

  useEffect(() => {
    if (globalThis.document === undefined || typeof MutationObserver === 'undefined') {
      return undefined;
    }
    const observer = new MutationObserver(() => {
      setIsDark(readIsDarkMode());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-color-mode'],
    });
    return () => observer.disconnect();
  }, []);

  const maskedToken = labels?.masked ?? '***';
  const safeOriginal = useMemo(
    () =>
      maskSensitive ? maskSensitiveText(original, sensitiveKeyPattern, maskedToken) : original,
    [maskSensitive, maskedToken, original, sensitiveKeyPattern],
  );
  const safeModified = useMemo(
    () =>
      maskSensitive ? maskSensitiveText(modified, sensitiveKeyPattern, maskedToken) : modified,
    [maskSensitive, maskedToken, modified, sensitiveKeyPattern],
  );

  const allRows = useMemo(
    () => computeLineDiff(safeOriginal, safeModified),
    [safeModified, safeOriginal],
  );
  const visibleRows = useMemo(
    () => (activeOnlyChanges ? allRows.filter((row) => row.kind !== 'unchanged') : allRows),
    [activeOnlyChanges, allRows],
  );

  const addedCount = useMemo(() => allRows.filter((row) => row.kind === 'added').length, [allRows]);
  const removedCount = useMemo(
    () => allRows.filter((row) => row.kind === 'removed').length,
    [allRows],
  );

  useEffect(() => {
    if (isJsdomEnvironment() || activeOnlyChanges || !cmHostRef.current) {
      return undefined;
    }

    let cancelled = false;
    let destroyView: (() => void) | null = null;

    const mountMergeView = async () => {
      try {
        const [cmState, cmView, cmLanguage, cmMerge, langExt] = await Promise.all([
          import('@codemirror/state'),
          import('@codemirror/view'),
          import('@codemirror/language'),
          import('@codemirror/merge'),
          loadCodeMirrorLanguageExtension(language),
        ]);

        if (cancelled || !cmHostRef.current) {
          return;
        }

        const baseTheme = cmView.EditorView.theme(
          {
            '&': {
              backgroundColor: 'var(--panel-muted)',
              color: 'var(--text-primary)',
              fontSize: '12px',
            },
            '.cm-scroller': {
              fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Consolas, monospace",
              lineHeight: '1.6',
              overflow: 'auto',
            },
            '.cm-gutters': {
              backgroundColor: 'var(--panel-bg-solid)',
              color: 'var(--text-tertiary)',
              borderRight: '1px solid var(--panel-border)',
            },
          },
          { dark: isDark },
        );

        const sharedExtensions = [
          cmView.lineNumbers(),
          cmView.EditorView.lineWrapping,
          cmState.EditorState.readOnly.of(true),
          cmView.EditorView.editable.of(false),
          cmLanguage.syntaxHighlighting(cmLanguage.defaultHighlightStyle, { fallback: true }),
          langExt,
          baseTheme,
        ];

        cmHostRef.current.innerHTML = '';

        if (activeMode === 'split') {
          const mergeView = new cmMerge.MergeView({
            a: { doc: safeOriginal, extensions: sharedExtensions },
            b: { doc: safeModified, extensions: sharedExtensions },
            parent: cmHostRef.current,
          });
          destroyView = () => mergeView.destroy();
        } else {
          const unifiedView = new cmView.EditorView({
            state: cmState.EditorState.create({
              doc: safeModified,
              extensions: [
                ...sharedExtensions,
                cmMerge.unifiedMergeView({
                  original: safeOriginal,
                  mergeControls: false,
                }),
              ],
            }),
            parent: cmHostRef.current,
          });
          destroyView = () => unifiedView.destroy();
        }

        setCmMounted(true);
      } catch {
        setCmMounted(false);
      }
    };

    mountMergeView().catch(() => undefined);

    return () => {
      cancelled = true;
      destroyView?.();
      setCmMounted(false);
    };
  }, [activeMode, activeOnlyChanges, isDark, language, safeModified, safeOriginal]);

  const handleModeChange = (nextMode: CodeDiffMode) => {
    if (mode === undefined) {
      setLocalMode(nextMode);
    }
    onModeChange?.(nextMode);
  };

  const handleOnlyChangesToggle = (checked: boolean) => {
    if (onlyChanges === undefined) {
      setLocalOnlyChanges(checked);
    }
    onOnlyChangesChange?.(checked);
  };

  const resolvedHeight = typeof height === 'number' ? `${height}px` : height;
  const unifiedLabel = labels?.unified ?? t('common.codeDiff.unified');
  const splitLabel = labels?.split ?? t('common.codeDiff.split');
  const onlyChangesLabel = labels?.onlyChanges ?? t('common.codeDiff.onlyChanges');
  const noChangesLabel = labels?.noChanges ?? t('common.codeDiff.noChanges');
  const originalLabel = labels?.original ?? t('common.codeDiff.original');
  const modifiedLabel = labels?.modified ?? t('common.codeDiff.modified');

  const showCmHost = cmMounted && !activeOnlyChanges;

  const busy = loading || Boolean(error);

  return (
    <section
      className={['operational-primitive code-diff-viewer', className].filter(Boolean).join(' ')}
      data-diff-mode={activeMode}
    >
      <div className="operational-primitive__header">
        <div className="operational-primitive__title">{title ?? t('common.codeDiff.title')}</div>
        {!busy ? (
          <div className="operational-primitive__controls">
            <Space size={6}>
              <Tag size="small" color="green">
                +{addedCount}
              </Tag>
              <Tag size="small" color="red">
                -{removedCount}
              </Tag>
            </Space>
            <Radio.Group
              type="button"
              size="mini"
              value={activeMode}
              onChange={(nextMode) => handleModeChange(nextMode as CodeDiffMode)}
            >
              <Radio value="unified">{unifiedLabel}</Radio>
              <Radio value="split">{splitLabel}</Radio>
            </Radio.Group>
            <label className="code-diff-viewer__toggle">
              <Switch
                size="small"
                checked={activeOnlyChanges}
                onChange={handleOnlyChangesToggle}
                aria-label={onlyChangesLabel}
              />
              <span>{onlyChangesLabel}</span>
            </label>
          </div>
        ) : null}
      </div>

      <div className="code-diff-viewer__body" style={{ maxHeight: resolvedHeight }}>
        {loading ? <PageLoading /> : null}
        {!loading && error ? (
          <PageError
            description={typeof error === 'boolean' ? undefined : error}
            onRetry={onRetry}
          />
        ) : null}
        {/* Keep the CodeMirror host mounted across loading/error transitions so
            the view is never orphaned and can remount cleanly (P5-07). */}
        <div className="code-diff-viewer__content" style={{ display: busy ? 'none' : 'block' }}>
          <div
            ref={cmHostRef}
            className="code-diff-viewer__cm-host"
            style={{ display: showCmHost ? 'block' : 'none' }}
          />
          {!showCmHost ? (
            <DiffFallbackView
              rows={visibleRows}
              mode={activeMode}
              noChangesLabel={noChangesLabel}
              unifiedLabel={unifiedLabel}
              splitLabel={splitLabel}
              originalLabel={originalLabel}
              modifiedLabel={modifiedLabel}
            />
          ) : null}
        </div>
      </div>
    </section>
  );
};

export default CodeDiffViewer;
