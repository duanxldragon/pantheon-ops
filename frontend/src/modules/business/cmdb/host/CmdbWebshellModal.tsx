import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Space, Typography } from '@arco-design/web-react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { AppModal, Status, type StatusTone } from '../../../../components';
import { isRequestError } from '../../../../api/request';
import { buildWebshellWebSocketUrl, createWebshellSession } from './api';
import type { HostRow } from './api';
import '../cmdb.css';

type ConnectionState = 'connecting' | 'connected' | 'disconnected' | 'error';

interface ServerControl {
  type?: string;
  code?: string;
  reason?: string;
  sessionId?: string;
  hostId?: number;
}

interface CmdbWebshellModalProps {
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

function stateTone(state: ConnectionState): StatusTone {
  switch (state) {
    case 'connected':
      return 'success';
    case 'connecting':
      return 'pending';
    case 'error':
      return 'error';
    default:
      return 'neutral';
  }
}

export default function CmdbWebshellModal({
  visible,
  host,
  onClose,
}: Readonly<CmdbWebshellModalProps>) {
  const { t } = useTranslation();
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [errorKey, setErrorKey] = useState('');
  const [exitReason, setExitReason] = useState('');
  const [connectToken, setConnectToken] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const translateKey = useCallback(
    (key: string) => {
      if (!key) {
        return '';
      }
      return t(key, { defaultValue: t('request.failed') });
    },
    [t],
  );

  const exitReasonLabel = useCallback(
    (reason: string) => {
      if (!reason) {
        return t('business.cmdb.webshell.disconnected');
      }
      const key = `business.cmdb.webshell.reason.${reason}`;
      return t(key, { defaultValue: reason });
    },
    [t],
  );

  useEffect(() => {
    if (!visible || !host.id) {
      return undefined;
    }
    let disposed = false;
    let terminal: Terminal | null = null;
    let fitAddon: FitAddon | null = null;
    let socket: WebSocket | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let terminalContainer: HTMLDivElement | null = null;
    const abort = new AbortController();
    let frameId = 0;

    queueMicrotask(() => {
      if (disposed) {
        return;
      }
      setConnectionState('connecting');
      setErrorKey('');
      setExitReason('');
    });

    const sendControl = (payload: Record<string, unknown>) => {
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(payload));
      }
    };

    const setupConnection = async () => {
      try {
        const session = await createWebshellSession(host.id, abort.signal);
        if (disposed || abort.signal.aborted) {
          return;
        }
        const container = containerRef.current;
        if (!container) {
          throw new Error('business.cmdb.webshell.terminalUnavailable');
        }
        terminalContainer = container;
        terminal = new Terminal({
          cursorBlink: true,
          convertEol: true,
          fontSize: 13,
          scrollback: 1000,
          fontFamily: 'Menlo, Monaco, Consolas, "Liberation Mono", monospace',
        });
        fitAddon = new FitAddon();
        terminal.loadAddon(fitAddon);
        terminal.open(container);
        try {
          fitAddon.fit();
        } catch {
          // Container may be hidden during modal transition; first resize fixes it.
        }
        const term = terminal;
        const fit = fitAddon;

        socket = new WebSocket(buildWebshellWebSocketUrl(session.websocketPath));
        socket.binaryType = 'arraybuffer';
        const ws = socket;

        ws.onopen = () => {
          if (disposed) {
            ws.close();
            return;
          }
          try {
            fit.fit();
          } catch {
            // Ignore transient fit errors while the modal is animating.
          }
          sendControl({ type: 'resize', cols: term.cols, rows: term.rows });
        };
        ws.onmessage = (event: MessageEvent) => {
          if (disposed) {
            return;
          }
          if (typeof event.data === 'string') {
            let control: ServerControl;
            try {
              control = JSON.parse(event.data) as ServerControl;
            } catch {
              return;
            }
            if (!control.type) {
              return;
            }
            if (control.type === 'ready') {
              setConnectionState('connected');
              setErrorKey('');
              term.focus();
            } else if (control.type === 'error') {
              setErrorKey(control.code || 'request.failed');
              setConnectionState('error');
            } else if (control.type === 'exit') {
              setExitReason(control.reason || '');
              setConnectionState('disconnected');
            }
            return;
          }
          if (event.data instanceof ArrayBuffer) {
            term.write(new Uint8Array(event.data));
          } else if (event.data instanceof Blob) {
            void event.data.arrayBuffer().then((buffer) => {
              if (!disposed) {
                term.write(new Uint8Array(buffer));
              }
            });
          }
        };
        ws.onerror = () => {
          if (disposed) {
            return;
          }
          setErrorKey((prev) => prev || 'business.cmdb.remote.connectionFailed');
          setConnectionState((prev) => (prev === 'disconnected' ? prev : 'error'));
        };
        ws.onclose = () => {
          if (disposed) {
            return;
          }
          setConnectionState((prev) => (prev === 'error' ? 'error' : 'disconnected'));
        };

        term.onData((data) => sendControl({ type: 'input', data }));
        term.onResize(({ cols, rows }) => sendControl({ type: 'resize', cols, rows }));

        if (typeof ResizeObserver === 'function') {
          resizeObserver = new ResizeObserver(() => {
            if (disposed) {
              return;
            }
            try {
              fit.fit();
            } catch {
              // Ignore transient fit errors.
            }
          });
          resizeObserver.observe(container);
        }
      } catch (error) {
        if (disposed || abort.signal.aborted) {
          return;
        }
        setErrorKey(errorKeyOf(error));
        setConnectionState('error');
      }
    };

    frameId = globalThis.requestAnimationFrame(() => {
      frameId = 0;
      if (!disposed) {
        void setupConnection();
      }
    });

    return () => {
      disposed = true;
      if (frameId) {
        globalThis.cancelAnimationFrame(frameId);
      }
      abort.abort();
      resizeObserver?.disconnect();
      if (socket) {
        if (socket.readyState === WebSocket.OPEN) {
          try {
            socket.send(JSON.stringify({ type: 'close' }));
          } catch {
            // Best effort close control before tearing down the socket.
          }
        }
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        socket.close();
      }
      terminal?.dispose();
      if (terminalContainer) {
        terminalContainer.innerHTML = '';
      }
    };
  }, [visible, host.id, connectToken]);

  const handleReconnect = () => {
    setConnectToken((value) => value + 1);
  };

  return (
    <AppModal
      visible={visible}
      onCancel={onClose}
      title={t('business.cmdb.host.webshell')}
      size="lg"
      unmountOnExit
      footer={
        <Space>
          {connectionState === 'disconnected' || connectionState === 'error' ? (
            <Button type="primary" onClick={handleReconnect}>
              {t('business.cmdb.webshell.reconnect')}
            </Button>
          ) : null}
          <Button onClick={onClose}>{t('common.close')}</Button>
        </Space>
      }
    >
      <Space direction="vertical" size={12} className="ops-full-width">
        <Space wrap size={8} align="center">
          <Typography.Text type="secondary">
            {`${t('business.cmdb.webshell.targetHost')}: ${host.hostname}`}
          </Typography.Text>
          <Status
            status={stateTone(connectionState)}
            label={t(`business.cmdb.webshell.state.${connectionState}`)}
            size="small"
          />
        </Space>
        {connectionState === 'connecting' ? (
          <Alert type="info" content={t('business.cmdb.webshell.connectingHint')} />
        ) : null}
        {errorKey ? (
          <Alert type="error" content={translateKey(errorKey)} />
        ) : null}
        {connectionState === 'disconnected' ? (
          <Alert
            type="info"
            content={t('business.cmdb.webshell.closedNotice', {
              reason: exitReasonLabel(exitReason),
            })}
          />
        ) : null}
        <div
          ref={containerRef}
          className="cmdb-webshell-terminal"
          aria-label={t('business.cmdb.webshell.terminalLabel')}
        />
        <Typography.Text type="secondary" className="cmdb-webshell-hint">
          {t('business.cmdb.webshell.reconnectNotice')}
        </Typography.Text>
      </Space>
    </AppModal>
  );
}
