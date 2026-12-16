import React, { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './layout.css';

export interface FullscreenWorkbenchProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** Independent workbench toolbar actions/workflow controls. */
  toolbar?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  onExit?: () => void;
  closeOnEscape?: boolean;
  /** Localized labels supplied by the caller (no hard-coded UI copy). */
  exitLabel: string;
  fullscreenLabel: string;
  exitFullscreenLabel: string;
  /** Persist fullscreen/normal workbench mode under this localStorage key. */
  storageKey?: string;
  initialFullscreen?: boolean;
  className?: string;
}

type CloseReason = 'button' | 'escape' | 'popstate';

function readStoredFullscreen(storageKey?: string): boolean | null {
  if (!storageKey || globalThis.localStorage === undefined) return null;
  try {
    const raw = globalThis.localStorage.getItem(`${storageKey}:fullscreen`);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage failures
  }
  return null;
}

/**
 * FullscreenWorkbench (P2-07).
 *
 * Renders as a fixed overlay via portal while the host page remains mounted
 * underneath, so business selection and edit context survive enter/exit. Hides
 * the normal shell visually through body[data-pantheon-workbench-open], provides
 * its own toolbar, fullscreen/normal mode toggle, Escape exit, browser back
 * handling, focus restore and persisted layout mode.
 */
const FullscreenWorkbench: React.FC<FullscreenWorkbenchProps> = ({
  open,
  onOpenChange,
  title,
  toolbar,
  footer,
  children,
  onExit,
  closeOnEscape = true,
  exitLabel,
  fullscreenLabel,
  exitFullscreenLabel,
  storageKey,
  initialFullscreen,
  className,
}) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const previousOverflowRef = useRef<string>('');
  const previousRootInertRef = useRef(false);
  const historyPushedRef = useRef(false);
  const closeOnEscapeRef = useRef(closeOnEscape);
  const wasOpenRef = useRef(false);
  const [fullscreen, setFullscreen] = useState<boolean>(() => {
    const stored = readStoredFullscreen(storageKey);
    return stored ?? initialFullscreen ?? true;
  });

  const close = useCallback(
    (reason: CloseReason) => {
      if (!open) return;
      if (reason !== 'popstate' && historyPushedRef.current) {
        historyPushedRef.current = false;
        try {
          globalThis.history.back();
        } catch {
          // Ignore history failures in embedded contexts.
        }
      }
      if (
        typeof document !== 'undefined' &&
        document.fullscreenElement &&
        typeof document.exitFullscreen === 'function'
      ) {
        void document.exitFullscreen().catch(() => undefined);
      }
      onOpenChange(false);
      onExit?.();
    },
    [open, onExit, onOpenChange],
  );

  const closeRef = useRef(close);

  useEffect(() => {
    closeRef.current = close;
  }, [close]);

  useEffect(() => {
    closeOnEscapeRef.current = closeOnEscape;
  }, [closeOnEscape]);

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      return;
    }
    if (!wasOpenRef.current) return;
    wasOpenRef.current = false;
    // Parent closed the workbench programmatically (not through close()):
    // remove the history marker we pushed when opening.
    if (historyPushedRef.current) {
      historyPushedRef.current = false;
      try {
        globalThis.history.back();
      } catch {
        // Ignore history failures in embedded contexts.
      }
    }
  }, [open]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined;
    const handleFullscreenChange = () => {
      setFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, [open]);

  useEffect(() => {
    if (!storageKey || globalThis.localStorage === undefined) return;
    try {
      globalThis.localStorage.setItem(`${storageKey}:fullscreen`, String(fullscreen));
    } catch {
      // ignore storage failures
    }
  }, [fullscreen, storageKey]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    previousOverflowRef.current = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.dataset.pantheonWorkbenchOpen = 'true';

    const rootElement = document.getElementById('root');
    previousRootInertRef.current = rootElement?.hasAttribute('inert') ?? false;
    rootElement?.setAttribute('inert', '');
    rootElement?.setAttribute('aria-hidden', 'true');

    if (typeof globalThis.history?.pushState === 'function') {
      try {
        const previous = globalThis.history.state as Record<string, unknown> | null;
        const nextState = previous
          ? { ...previous, __pantheonWorkbench: true }
          : { __pantheonWorkbench: true };
        globalThis.history.pushState(nextState, '');
        historyPushedRef.current = true;
      } catch {
        historyPushedRef.current = false;
      }
    }

    const focusTarget = () => {
      dialogRef.current?.focus({ preventScroll: true });
    };
    if (typeof globalThis.requestAnimationFrame === 'function') {
      globalThis.requestAnimationFrame(focusTarget);
    } else {
      focusTarget();
    }

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape' && closeOnEscapeRef.current) {
        // Do not close the whole workbench when a nested modal/drawer first
        // handles Escape.
        if (document.querySelector('.arco-modal-wrapper, .arco-drawer-wrapper')) return;
        event.stopPropagation();
        closeRef.current('escape');
      }
    };
    const handlePopState = () => {
      if (!historyPushedRef.current) return;
      historyPushedRef.current = false;
      closeRef.current('popstate');
    };

    globalThis.addEventListener('keydown', handleKeyDown);
    globalThis.addEventListener('popstate', handlePopState);

    return () => {
      globalThis.removeEventListener('keydown', handleKeyDown);
      globalThis.removeEventListener('popstate', handlePopState);
      document.body.style.overflow = previousOverflowRef.current;
      delete document.body.dataset.pantheonWorkbenchOpen;
      if (rootElement) {
        rootElement.removeAttribute('aria-hidden');
        if (!previousRootInertRef.current) rootElement.removeAttribute('inert');
        else rootElement.setAttribute('inert', '');
      }
      const previousFocus = previousFocusRef.current;
      if (previousFocus && typeof previousFocus.focus === 'function') {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [open]);

  const toggleFullscreen = () => {
    const next = !fullscreen;
    setFullscreen(next);
    if (typeof document === 'undefined') return;
    // Fullscreen API can be blocked by browser policy; CSS mode still applies
    // and promise rejections are handled by .catch().
    if (
      next &&
      !document.fullscreenElement &&
      typeof document.documentElement.requestFullscreen === 'function'
    ) {
      void document.documentElement.requestFullscreen().catch(() => undefined);
    } else if (
      !next &&
      document.fullscreenElement &&
      typeof document.exitFullscreen === 'function'
    ) {
      void document.exitFullscreen().catch(() => undefined);
    }
  };

  const handleDialogKeyDown = useCallback((event: globalThis.KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter(
      (element) =>
        !element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true',
    );
    const first = focusable.at(0);
    const last = focusable.at(-1);
    if (!first || !last) {
      event.preventDefault();
      dialog.focus();
      return;
    }
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    dialog.addEventListener('keydown', handleDialogKeyDown);
    return () => dialog.removeEventListener('keydown', handleDialogKeyDown);
  }, [open, handleDialogKeyDown]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      open
      className={[
        'ds-fullscreen-workbench',
        fullscreen ? 'ds-fullscreen-workbench--fullscreen' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <header className="ds-fullscreen-workbench__header">
        <div className="ds-fullscreen-workbench__heading">
          <h2 id={titleId} className="ds-fullscreen-workbench__title">
            {title}
          </h2>
        </div>
        {toolbar ? <div className="ds-fullscreen-workbench__toolbar">{toolbar}</div> : null}
        <div className="ds-fullscreen-workbench__actions">
          <button
            type="button"
            className="ds-fullscreen-workbench__action"
            aria-pressed={fullscreen}
            onClick={toggleFullscreen}
          >
            {fullscreen ? exitFullscreenLabel : fullscreenLabel}
          </button>
          <button
            type="button"
            className="ds-fullscreen-workbench__action"
            onClick={() => closeRef.current('button')}
          >
            {exitLabel}
          </button>
        </div>
      </header>
      <div className="ds-fullscreen-workbench__body">{children}</div>
      {footer ? <footer className="ds-fullscreen-workbench__footer">{footer}</footer> : null}
    </dialog>,
    document.body,
  );
};

export default FullscreenWorkbench;
