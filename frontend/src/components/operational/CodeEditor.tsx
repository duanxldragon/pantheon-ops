import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Tag } from '@arco-design/web-react';
import { IconCheck, IconCopy } from '@arco-design/web-react/icon';
import { useTranslation } from 'react-i18next';
import {
  copyTextToClipboard,
  validateCodeSyntax,
  type CodeEditorLanguage,
  type CodeValidationResult,
} from './codeHelpers';
import './operational.css';

export interface CodeEditorLabels {
  copy?: string;
  copied?: string;
  valid?: string;
  invalidSyntax?: string;
}

export interface CodeEditorProps {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  language?: CodeEditorLanguage;
  readOnly?: boolean;
  height?: number | string;
  minHeight?: number | string;
  maxHeight?: number | string;
  showCopy?: boolean;
  validate?: boolean;
  ariaLabel?: string;
  placeholder?: string;
  className?: string;
  labels?: CodeEditorLabels;
}

interface CodeMirrorRuntimeHandle {
  updateDoc: (nextValue: string) => void;
  updateTheme: (isDark: boolean) => void;
  updateReadOnly: (readOnly: boolean) => void;
  destroy: () => void;
}

function isJsdomEnvironment() {
  return typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
}

function readIsDarkMode() {
  return globalThis.document !== undefined && document.documentElement.dataset.colorMode === 'dark';
}

function toCssDimension(value?: number | string): string | undefined {
  return typeof value === 'number' ? `${value}px` : value;
}

async function loadCodeMirrorLanguage(language: CodeEditorLanguage) {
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

function formatValidationBadgeText(
  validation: CodeValidationResult,
  validLabel: string,
  invalidLabel: string,
): string {
  if (validation.valid) {
    return validLabel;
  }
  return validation.detail ? `${invalidLabel} (${validation.detail})` : invalidLabel;
}

function useDarkColorMode(): boolean {
  const [isDark, setIsDark] = useState(readIsDarkMode);
  useEffect(() => {
    if (globalThis.document === undefined || typeof MutationObserver === 'undefined') {
      return undefined;
    }
    const observer = new MutationObserver(() => setIsDark(readIsDarkMode()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-color-mode'],
    });
    return () => observer.disconnect();
  }, []);
  return isDark;
}

function useCopyFeedback() {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const triggerCopy = useCallback(async (text: string) => {
    const ok = await copyTextToClipboard(text);
    if (!ok) {
      return;
    }
    setCopied(true);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => setCopied(false), 1800);
  }, []);

  return { copied, triggerCopy };
}

async function createCodeMirrorInstance(options: {
  parent: HTMLDivElement;
  initialDoc: string;
  language: CodeEditorLanguage;
  readOnly: boolean;
  onDocChange: (nextDoc: string) => void;
}): Promise<CodeMirrorRuntimeHandle> {
  const [cmState, cmView, cmLanguage, langExt] = await Promise.all([
    import('@codemirror/state'),
    import('@codemirror/view'),
    import('@codemirror/language'),
    loadCodeMirrorLanguage(options.language),
  ]);

  const themeCompartment = new cmState.Compartment();
  const readOnlyCompartment = new cmState.Compartment();

  const buildTheme = (dark: boolean) =>
    cmView.EditorView.theme(
      {
        '&': {
          backgroundColor: 'var(--panel-muted)',
          color: 'var(--text-primary)',
          fontSize: '13px',
          height: '100%',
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
        '.cm-activeLineGutter, .cm-activeLine': {
          backgroundColor: 'color-mix(in srgb, var(--brand-primary) 6%, transparent)',
        },
        '&.cm-focused': {
          outline: 'none',
        },
      },
      { dark },
    );

  const state = cmState.EditorState.create({
    doc: options.initialDoc,
    extensions: [
      cmView.lineNumbers(),
      cmView.highlightActiveLineGutter(),
      cmView.highlightActiveLine(),
      cmView.EditorView.lineWrapping,
      cmLanguage.syntaxHighlighting(cmLanguage.defaultHighlightStyle, { fallback: true }),
      langExt,
      themeCompartment.of(buildTheme(readIsDarkMode())),
      readOnlyCompartment.of([
        cmState.EditorState.readOnly.of(options.readOnly),
        cmView.EditorView.editable.of(!options.readOnly),
      ]),
      cmView.EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          options.onDocChange(update.state.doc.toString());
        }
      }),
    ],
  });

  options.parent.innerHTML = '';
  const view = new cmView.EditorView({
    state,
    parent: options.parent,
  });

  return {
    updateDoc: (nextValue: string) => {
      const currentDoc = view.state.doc.toString();
      if (currentDoc !== nextValue) {
        view.dispatch({
          changes: { from: 0, to: currentDoc.length, insert: nextValue },
        });
      }
    },
    updateTheme: (dark: boolean) => {
      view.dispatch({
        effects: themeCompartment.reconfigure(buildTheme(dark)),
      });
    },
    updateReadOnly: (nextReadOnly: boolean) => {
      view.dispatch({
        effects: readOnlyCompartment.reconfigure([
          cmState.EditorState.readOnly.of(nextReadOnly),
          cmView.EditorView.editable.of(!nextReadOnly),
        ]),
      });
    },
    destroy: () => {
      view.destroy();
    },
  };
}

function useCodeMirrorEditor(options: {
  hostRef: React.RefObject<HTMLDivElement | null>;
  currentValue: string;
  language: CodeEditorLanguage;
  readOnly: boolean;
  isDark: boolean;
  onValueChange: (nextDoc: string) => void;
}): boolean {
  const { hostRef, currentValue, language, readOnly, isDark, onValueChange } = options;
  const [cmMounted, setCmMounted] = useState(false);
  const cmRef = useRef<CodeMirrorRuntimeHandle | null>(null);
  const valueRef = useRef(currentValue);
  const changeCallbackRef = useRef(onValueChange);

  useEffect(() => {
    valueRef.current = currentValue;
    cmRef.current?.updateDoc(currentValue);
  }, [currentValue]);

  useEffect(() => {
    changeCallbackRef.current = onValueChange;
  }, [onValueChange]);

  useEffect(() => {
    cmRef.current?.updateTheme(isDark);
  }, [isDark]);

  useEffect(() => {
    cmRef.current?.updateReadOnly(readOnly);
  }, [readOnly]);

  useEffect(() => {
    const parent = hostRef.current;
    if (isJsdomEnvironment() || !parent) {
      return undefined;
    }

    let cancelled = false;
    createCodeMirrorInstance({
      parent,
      initialDoc: valueRef.current,
      language,
      readOnly,
      onDocChange: (nextDoc) => {
        if (nextDoc !== valueRef.current) {
          valueRef.current = nextDoc;
          changeCallbackRef.current(nextDoc);
        }
      },
    })
      .then((instance) => {
        if (cancelled) {
          instance.destroy();
          return;
        }
        cmRef.current = instance;
        setCmMounted(true);
      })
      .catch(() => {
        setCmMounted(false);
      });

    return () => {
      cancelled = true;
      cmRef.current?.destroy();
      cmRef.current = null;
      setCmMounted(false);
    };
  }, [hostRef, language, readOnly]);

  return cmMounted;
}

const CodeEditor: React.FC<CodeEditorProps> = ({
  value,
  defaultValue = '',
  onChange,
  language = 'text',
  readOnly = false,
  height = 240,
  minHeight,
  maxHeight,
  showCopy = true,
  validate = true,
  ariaLabel,
  placeholder,
  className,
  labels,
}) => {
  const { t } = useTranslation();
  const [internalValue, setInternalValue] = useState(defaultValue);
  const isUncontrolled = value === undefined;
  const currentValue = value ?? internalValue;
  const isDark = useDarkColorMode();
  const { copied, triggerCopy } = useCopyFeedback();
  const hostRef = useRef<HTMLDivElement | null>(null);

  const emitChange = useCallback(
    (next: string) => {
      if (isUncontrolled) {
        setInternalValue(next);
      }
      onChange?.(next);
    },
    [isUncontrolled, onChange],
  );

  const cmMounted = useCodeMirrorEditor({
    hostRef,
    currentValue,
    language,
    readOnly,
    isDark,
    onValueChange: emitChange,
  });

  const validation = useMemo(() => {
    if (!validate || language === 'text') {
      return { valid: true };
    }
    return validateCodeSyntax(currentValue, language);
  }, [currentValue, language, validate]);

  const copyLabel = copied
    ? (labels?.copied ?? t('common.codeEditor.copied'))
    : (labels?.copy ?? t('common.codeEditor.copy'));
  const showValidationBadge = validate && language !== 'text' && currentValue.trim().length > 0;
  const validationText = formatValidationBadgeText(
    validation,
    labels?.valid ?? t('common.codeEditor.syntaxValid'),
    labels?.invalidSyntax ?? t('common.codeEditor.syntaxInvalid'),
  );
  const resolvedAriaLabel = ariaLabel ?? t('common.codeEditor.ariaLabel');

  return (
    <div
      className={['code-editor', className].filter(Boolean).join(' ')}
      data-language={language}
      data-color-mode={isDark ? 'dark' : 'light'}
    >
      <div className="code-editor__toolbar">
        <div className="code-editor__meta">
          <Tag size="small">{language.toUpperCase()}</Tag>
          {showValidationBadge ? (
            <Tag size="small" color={validation.valid ? 'green' : 'red'}>
              {validationText}
            </Tag>
          ) : null}
        </div>
        {showCopy ? (
          <Button
            type="text"
            size="mini"
            icon={copied ? <IconCheck /> : <IconCopy />}
            onClick={() => {
              triggerCopy(currentValue).catch(() => undefined);
            }}
          >
            {copyLabel}
          </Button>
        ) : null}
      </div>
      <div
        className="code-editor__surface"
        style={{
          height: toCssDimension(height),
          minHeight: toCssDimension(minHeight),
          maxHeight: toCssDimension(maxHeight),
        }}
      >
        <div
          ref={hostRef}
          className="code-editor__cm-host"
          style={{ display: cmMounted ? 'block' : 'none' }}
        />
        {!cmMounted ? (
          <textarea
            className="code-editor__fallback"
            value={currentValue}
            readOnly={readOnly}
            placeholder={placeholder}
            aria-label={resolvedAriaLabel}
            spellCheck={false}
            onChange={(event) => emitChange(event.target.value)}
          />
        ) : null}
      </div>
    </div>
  );
};

export default CodeEditor;
