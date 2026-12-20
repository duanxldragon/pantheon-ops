import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HostRow } from '../../../../src/modules/business/cmdb/host/api';
import CmdbFileManagerModal from '../../../../src/modules/business/cmdb/host/CmdbFileManagerModal';

const mocks = vi.hoisted(() => ({
  listHostFiles: vi.fn(),
  createHostDirectory: vi.fn(),
  renameHostPath: vi.fn(),
  deleteHostPath: vi.fn(),
  downloadHostFile: vi.fn(),
  uploadHostFile: vi.fn(),
  allowedPerms: new Set<string>(),
  successMessage: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../../src/hooks/usePermission', () => ({
  usePermission: () => ({
    hasPerm: (key: string) => mocks.allowedPerms.has(key),
    isAdmin: false,
  }),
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
    listHostFiles: (...args: unknown[]) => mocks.listHostFiles(...args),
    createHostDirectory: (...args: unknown[]) => mocks.createHostDirectory(...args),
    renameHostPath: (...args: unknown[]) => mocks.renameHostPath(...args),
    deleteHostPath: (...args: unknown[]) => mocks.deleteHostPath(...args),
    downloadHostFile: (...args: unknown[]) => mocks.downloadHostFile(...args),
    uploadHostFile: (...args: unknown[]) => mocks.uploadHostFile(...args),
  };
});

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
  AppTable: ({
    columns,
    data,
  }: {
    columns?: Array<{ render?: (value: unknown, row: Record<string, unknown>, index: number) => ReactNode }>;
    data?: Array<Record<string, unknown>>;
  }) => (
    <table>
      <tbody>
        {(data || []).map((row, rowIndex) => (
          <tr key={String(row.path)}>
            {(columns || []).map((column, columnIndex) => (
              <td key={columnIndex}>
                {column.render
                  ? column.render(row[String((column as { dataIndex?: string }).dataIndex)], row, rowIndex)
                  : null}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  ),
}));

vi.mock('@arco-design/web-react', () => ({
  Alert: ({ content, onClose }: { content?: ReactNode; onClose?: () => void }) => (
    <div role="alert">
      {content}
      {onClose ? (
        <button type="button" onClick={onClose}>
          alert-close
        </button>
      ) : null}
    </div>
  ),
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
  Input: ({
    value,
    placeholder,
    onChange,
    onPressEnter,
  }: {
    value?: string;
    placeholder?: string;
    onChange?: (value: string) => void;
    onPressEnter?: () => void;
  }) => (
    <input
      value={value || ''}
      placeholder={placeholder}
      onChange={(event) => onChange?.(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          onPressEnter?.();
        }
      }}
    />
  ),
  Message: { success: (...args: unknown[]) => mocks.successMessage(...args) },
  Popconfirm: ({
    children,
    onOk,
  }: {
    children?: ReactNode;
    onOk?: () => void;
  }) => (
    <span>
      {children}
      <button type="button" data-testid="popconfirm-ok" onClick={onOk}>
        popconfirm-ok
      </button>
    </span>
  ),
  Progress: ({ percent }: { percent?: number }) => <div data-testid="progress">{percent}</div>,
  Space: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Typography: {
    Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  },
}));

const host = { id: 5, hostname: 'host-a' } as HostRow;

const entries = [
  {
    name: 'readme.txt',
    path: '/readme.txt',
    type: 'file',
    size: 5,
    modifiedAt: '2026-12-20T00:00:00Z',
    mode: '-rw-r--r--',
  },
  {
    name: 'sub',
    path: '/sub',
    type: 'directory',
    size: 0,
    modifiedAt: '2026-12-20T00:00:00Z',
    mode: 'drwxr-xr-x',
  },
];

function chooseFile(container: HTMLElement, file: File) {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  expect(input).toBeTruthy();
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}

describe('CmdbFileManagerModal', () => {
  beforeEach(() => {
    for (const fn of [
      mocks.listHostFiles,
      mocks.createHostDirectory,
      mocks.renameHostPath,
      mocks.deleteHostPath,
      mocks.downloadHostFile,
      mocks.uploadHostFile,
      mocks.successMessage,
    ]) {
      fn.mockReset();
    }
    mocks.allowedPerms.clear();
    mocks.listHostFiles.mockResolvedValue({ path: '/', entries, truncated: false });
    mocks.createHostDirectory.mockResolvedValue(undefined);
    mocks.renameHostPath.mockResolvedValue(undefined);
    mocks.deleteHostPath.mockResolvedValue(undefined);
    mocks.downloadHostFile.mockResolvedValue('streamed');
    mocks.uploadHostFile.mockResolvedValue({
      name: 'new.txt',
      path: '/new.txt',
      type: 'file',
      size: 4,
      modifiedAt: '2026-12-20T00:00:00Z',
      mode: '-rw-r--r--',
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('shows the browser download notice when downloadHostFile falls back to native download', async () => {
    mocks.allowedPerms.add('business:cmdb:host:file-read');
    mocks.downloadHostFile.mockResolvedValue('browser');
    render(<CmdbFileManagerModal visible host={host} onClose={() => undefined} />);
    await waitFor(() => expect(screen.getByText('readme.txt')).toBeTruthy());
    fireEvent.click(screen.getByText('business.cmdb.file.download'));
    await waitFor(() =>
      expect(screen.getByText('business.cmdb.file.downloadStarted')).toBeTruthy(),
    );
    expect(screen.queryByText('business.cmdb.file.downloadSuccess')).toBeNull();
  });

  it('loads directories, navigates, refreshes, and renders the empty state', async () => {
    mocks.allowedPerms.add('business:cmdb:host:file-read');
    mocks.listHostFiles
      .mockResolvedValueOnce({ path: '/', entries, truncated: false })
      .mockResolvedValueOnce({ path: '/sub', entries: [], truncated: false })
      .mockResolvedValueOnce({ path: '/sub', entries: [], truncated: false })
      .mockResolvedValueOnce({ path: '/', entries, truncated: false });
    render(<CmdbFileManagerModal visible host={host} onClose={() => undefined} />);

    await waitFor(() => expect(screen.getByText('sub')).toBeTruthy());
    expect(mocks.listHostFiles).toHaveBeenCalledWith(5, '/', expect.any(AbortSignal));

    fireEvent.click(screen.getByText('sub'));
    await waitFor(() =>
      expect(mocks.listHostFiles).toHaveBeenCalledWith(5, '/sub', expect.any(AbortSignal)),
    );
    await waitFor(() =>
      expect(screen.getByText('business.cmdb.file.emptyDirectory')).toBeTruthy(),
    );

    fireEvent.click(screen.getByText('business.cmdb.file.refresh'));
    await waitFor(() => expect(mocks.listHostFiles).toHaveBeenCalledTimes(3));

    fireEvent.click(screen.getByText('business.cmdb.file.parent'));
    await waitFor(() =>
      expect(mocks.listHostFiles).toHaveBeenLastCalledWith(5, '/', expect.any(AbortSignal)),
    );
  });

  it('hides write actions without file-write permission and denies without file-read', async () => {
    mocks.allowedPerms.add('business:cmdb:host:file-read');
    render(<CmdbFileManagerModal visible host={host} onClose={() => undefined} />);
    await waitFor(() => expect(screen.getByText('readme.txt')).toBeTruthy());
    expect(screen.getByText('business.cmdb.file.download')).toBeTruthy();
    expect(screen.queryByText('business.cmdb.file.upload')).toBeNull();
    expect(screen.queryByText('business.cmdb.file.mkdir')).toBeNull();
    expect(screen.queryByText('business.cmdb.file.rename')).toBeNull();
    expect(screen.queryByText('business.cmdb.file.delete')).toBeNull();
    cleanup();

    mocks.allowedPerms.clear();
    mocks.listHostFiles.mockClear();
    render(<CmdbFileManagerModal visible host={host} onClose={() => undefined} />);
    expect(screen.getByText('permission.denied')).toBeTruthy();
    expect(mocks.listHostFiles).not.toHaveBeenCalled();
    cleanup();
  });

  it('shows load errors with retry', async () => {
    mocks.allowedPerms.add('business:cmdb:host:file-read');
    const error = Object.assign(new Error('not found'), {
      messageKey: 'business.cmdb.file.notFound',
    });
    mocks.listHostFiles.mockRejectedValueOnce(error).mockResolvedValueOnce({
      path: '/',
      entries,
      truncated: false,
    });
    render(<CmdbFileManagerModal visible host={host} onClose={() => undefined} />);
    await waitFor(() => expect(screen.getByText('business.cmdb.file.notFound')).toBeTruthy());
    fireEvent.click(screen.getByText('business.cmdb.file.retry'));
    await waitFor(() => expect(screen.getByText('readme.txt')).toBeTruthy());
  });

  it('supports upload, overwrite confirmation, download, rename, mkdir and delete', async () => {
    mocks.allowedPerms.add('business:cmdb:host:file-read');
    mocks.allowedPerms.add('business:cmdb:host:file-write');
    const { container } = render(
      <CmdbFileManagerModal visible host={host} onClose={() => undefined} />,
    );
    await waitFor(() => expect(screen.getByText('readme.txt')).toBeTruthy());

    const newFile = new File(['data'], 'new.txt', { type: 'text/plain' });
    chooseFile(container, newFile);
    await waitFor(() =>
      expect(mocks.uploadHostFile).toHaveBeenCalledWith(
        5,
        '/new.txt',
        newFile,
        false,
        expect.objectContaining({ signal: expect.anything() }),
      ),
    );
    await waitFor(() =>
      expect(screen.getByText('business.cmdb.file.uploadSuccess')).toBeTruthy(),
    );

    const conflictFile = new File(['replace'], 'readme.txt', { type: 'text/plain' });
    chooseFile(container, conflictFile);
    await waitFor(() =>
      expect(screen.getByText('business.cmdb.file.overwriteTitle')).toBeTruthy(),
    );
    fireEvent.click(screen.getByText('business.cmdb.file.overwriteConfirmAction'));
    await waitFor(() =>
      expect(mocks.uploadHostFile).toHaveBeenCalledWith(
        5,
        '/readme.txt',
        conflictFile,
        true,
        expect.objectContaining({ signal: expect.anything() }),
      ),
    );

    fireEvent.click(screen.getByText('business.cmdb.file.download'));
    await waitFor(() =>
      expect(mocks.downloadHostFile).toHaveBeenCalledWith(
        5,
        '/readme.txt',
        expect.objectContaining({ signal: expect.anything() }),
      ),
    );
    await waitFor(() =>
      expect(screen.getByText('business.cmdb.file.downloadSuccess')).toBeTruthy(),
    );

    fireEvent.click(screen.getAllByText('business.cmdb.file.rename')[0]);
    await waitFor(() =>
      expect(screen.getByText('business.cmdb.file.renameTitle')).toBeTruthy(),
    );
    const renameInput = screen.getByPlaceholderText('business.cmdb.file.namePlaceholder');
    fireEvent.change(renameInput, { target: { value: 'renamed.txt' } });
    fireEvent.click(screen.getByText('business.cmdb.file.renameConfirm'));
    await waitFor(() =>
      expect(mocks.renameHostPath).toHaveBeenCalledWith(5, '/readme.txt', '/renamed.txt'),
    );

    fireEvent.click(screen.getByText('business.cmdb.file.mkdir'));
    await waitFor(() => expect(screen.getByText('business.cmdb.file.mkdirTitle')).toBeTruthy());
    const mkdirInput = screen.getByPlaceholderText('business.cmdb.file.namePlaceholder');
    fireEvent.change(mkdirInput, { target: { value: 'newdir' } });
    fireEvent.click(screen.getByText('business.cmdb.file.mkdirConfirm'));
    await waitFor(() => expect(mocks.createHostDirectory).toHaveBeenCalledWith(5, '/newdir'));

    fireEvent.click(screen.getAllByTestId('popconfirm-ok')[0]);
    await waitFor(() => expect(mocks.deleteHostPath).toHaveBeenCalledWith(5, '/readme.txt'));
  });

  it('shows upload progress and cancels the transfer with the abort signal', async () => {
    mocks.allowedPerms.add('business:cmdb:host:file-read');
    mocks.allowedPerms.add('business:cmdb:host:file-write');
    let capturedSignal: AbortSignal | undefined;
    mocks.uploadHostFile.mockImplementation(
      (
        _hostId: number,
        _path: string,
        _file: File,
        _overwrite: boolean,
        options: { signal?: AbortSignal; onProgress?: (progress: { loaded: number; total: number }) => void },
      ) =>
        new Promise((_resolve, reject) => {
          capturedSignal = options.signal;
          options.onProgress?.({ loaded: 50, total: 100 });
          options.signal?.addEventListener('abort', () =>
            reject(new Error('business.cmdb.remote.cancelled')),
          );
        }),
    );
    const { container } = render(
      <CmdbFileManagerModal visible host={host} onClose={() => undefined} />,
    );
    await waitFor(() => expect(screen.getByText('readme.txt')).toBeTruthy());
    const slowFile = new File(['slow'], 'slow.txt', { type: 'text/plain' });
    chooseFile(container, slowFile);
    await waitFor(() =>
      expect(screen.getByText('business.cmdb.file.uploadProgress')).toBeTruthy(),
    );
    expect(screen.getByTestId('progress').textContent).toBe('50');
    fireEvent.click(screen.getByText('business.cmdb.file.cancelTransfer'));
    await waitFor(() => expect(capturedSignal?.aborted).toBe(true));
    await waitFor(() =>
      expect(screen.getByText('business.cmdb.file.uploadCancelled')).toBeTruthy(),
    );
  });
});
