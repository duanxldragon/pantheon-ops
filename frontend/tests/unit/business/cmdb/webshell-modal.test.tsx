import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HostRow } from '../../../../src/modules/business/cmdb/host/api';
import CmdbWebshellModal from '../../../../src/modules/business/cmdb/host/CmdbWebshellModal';

const mocks = vi.hoisted(() => ({
  createWebshellSession: vi.fn(),
  terminals: [] as Array<{
    cols: number;
    rows: number;
    writes: Uint8Array[];
    disposed: boolean;
    dataHandler?: (data: string) => void;
    resizeHandler?: (size: { cols: number; rows: number }) => void;
  }>,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../../src/components', () => ({
  AppModal: ({
    visible,
    title,
    children,
    footer,
  }: {
    visible?: boolean;
    title?: ReactNode;
    children?: ReactNode;
    footer?: ReactNode;
  }) =>
    visible ? (
      <div role="dialog">
        <h2>{title}</h2>
        {children}
        {footer}
      </div>
    ) : null,
  Status: ({ status, label }: { status?: string; label?: ReactNode }) => (
    <span data-testid="status" data-status={status}>
      {label}
    </span>
  ),
}));

vi.mock('@arco-design/web-react', () => ({
  Alert: ({ content }: { content?: ReactNode }) => <div role="alert">{content}</div>,
  Button: ({
    children,
    onClick,
    disabled,
  }: {
    children?: ReactNode;
    onClick?: () => void;
    disabled?: boolean;
  }) => (
    <button type="button" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
  Space: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Typography: {
    Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  },
}));

vi.mock('../../../../src/api/request', () => ({
  isRequestError: (error: unknown) =>
    Boolean(error && typeof error === 'object' && 'messageKey' in error),
}));

vi.mock('../../../../src/modules/business/cmdb/host/api', async () => {
  const actual = await vi.importActual<typeof import('../../../../src/modules/business/cmdb/host/api')>(
    '../../../../src/modules/business/cmdb/host/api',
  );
  return {
    ...actual,
    createWebshellSession: (...args: unknown[]) => mocks.createWebshellSession(...args),
  };
});

vi.mock('@xterm/xterm', () => ({
  Terminal: class MockTerminal {
    cols = 120;
    rows = 36;
    writes: Uint8Array[] = [];
    disposed = false;
    dataHandler?: (data: string) => void;
    resizeHandler?: (size: { cols: number; rows: number }) => void;

    constructor() {
      mocks.terminals.push(this as never);
    }

    loadAddon() {}
    open() {}
    focus() {}
    dispose() {
      this.disposed = true;
    }
    write(data: Uint8Array) {
      this.writes.push(data);
    }
    onData(handler: (data: string) => void) {
      this.dataHandler = handler;
      return { dispose() {} };
    }
    onResize(handler: (size: { cols: number; rows: number }) => void) {
      this.resizeHandler = handler;
      return { dispose() {} };
    }
  },
}));

vi.mock('@xterm/addon-fit', () => ({
  FitAddon: class MockFitAddon {
    fit() {}
  },
}));

class MockWebSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: MockWebSocket[] = [];

  url: string;
  readyState = MockWebSocket.CONNECTING;
  binaryType = '';
  sent: string[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
    this.closed = true;
    this.onclose?.();
  }

  open() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  emit(data: unknown) {
    this.onmessage?.({ data });
  }
}

const host = { id: 5, hostname: 'host-a' } as HostRow;

function sentControls(socket: MockWebSocket): Array<Record<string, unknown>> {
  return socket.sent.map((entry) => JSON.parse(entry) as Record<string, unknown>);
}

describe('CmdbWebshellModal', () => {
  beforeEach(() => {
    mocks.createWebshellSession.mockReset();
    mocks.createWebshellSession.mockResolvedValue({
      sessionId: 's1',
      hostId: 5,
      hostName: 'host-a',
      state: 'pending',
      createdAt: '',
      expiresAt: '',
      websocketPath: '/api/v1/business/cmdb/hosts/5/webshell/sessions/s1/ws',
    });
    mocks.terminals.length = 0;
    MockWebSocket.instances.length = 0;
    vi.stubGlobal('WebSocket', MockWebSocket);
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('connects, exchanges input/output/resize controls, and cleans up on unmount', async () => {
    const { unmount } = render(
      <CmdbWebshellModal visible host={host} onClose={() => undefined} />,
    );
    await waitFor(() => expect(MockWebSocket.instances).toHaveLength(1));
    const socket = MockWebSocket.instances[0];
    expect(socket.url).toContain('/api/v1/business/cmdb/hosts/5/webshell/sessions/s1/ws');

    act(() => socket.open());
    act(() => socket.emit(JSON.stringify({ type: 'ready', sessionId: 's1', hostId: 5 })));
    await waitFor(() =>
      expect(screen.getByTestId('status').textContent).toContain(
        'business.cmdb.webshell.state.connected',
      ),
    );

    const terminal = mocks.terminals[0];
    act(() => terminal.dataHandler?.('echo hi\n'));
    expect(sentControls(socket)).toContainEqual({ type: 'input', data: 'echo hi\n' });

    act(() => terminal.resizeHandler?.({ cols: 100, rows: 40 }));
    expect(sentControls(socket)).toContainEqual({ type: 'resize', cols: 100, rows: 40 });

    act(() => socket.emit(new Uint8Array([104, 105]).buffer));
    expect(terminal.writes.at(-1)).toEqual(new Uint8Array([104, 105]));

    act(() => socket.emit(JSON.stringify({ type: 'exit', reason: 'idle_timeout' })));
    await waitFor(() =>
      expect(screen.getByTestId('status').textContent).toContain(
        'business.cmdb.webshell.state.disconnected',
      ),
    );
    expect(screen.getByText('business.cmdb.webshell.closedNotice')).toBeTruthy();

    unmount();
    expect(terminal.disposed).toBe(true);
    expect(socket.closed).toBe(true);
    expect(sentControls(socket)).toContainEqual({ type: 'close' });
  });

  it('shows connection errors and reconnects with a new session', async () => {
    const error = Object.assign(new Error('host key mismatch'), {
      messageKey: 'business.cmdb.remote.hostKeyMismatch',
    });
    mocks.createWebshellSession.mockRejectedValueOnce(error);
    render(<CmdbWebshellModal visible host={host} onClose={() => undefined} />);
    await waitFor(() =>
      expect(screen.getByText('business.cmdb.remote.hostKeyMismatch')).toBeTruthy(),
    );
    const reconnect = screen.getByText('business.cmdb.webshell.reconnect');
    fireEvent.click(reconnect);
    await waitFor(() => expect(mocks.createWebshellSession).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(MockWebSocket.instances).toHaveLength(1));
  });

  it('disposes the websocket when the modal becomes hidden', async () => {
    const { rerender } = render(
      <CmdbWebshellModal visible host={host} onClose={() => undefined} />,
    );
    await waitFor(() => expect(MockWebSocket.instances).toHaveLength(1));
    const socket = MockWebSocket.instances[0];
    rerender(<CmdbWebshellModal visible={false} host={host} onClose={() => undefined} />);
    expect(socket.closed).toBe(true);
  });
});
