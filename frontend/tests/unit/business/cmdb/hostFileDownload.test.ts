import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FILE_TRANSFER_CANCELLED_KEY,
  downloadHostFile,
} from '../../../../src/modules/business/cmdb/host/api';

interface FakeWritable {
  write: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  abort: ReturnType<typeof vi.fn>;
}

function createFakeResponse(options: {
  ok?: boolean;
  contentType?: string;
  contentLength?: string;
  chunks?: Uint8Array[];
  json?: unknown;
}) {
  const chunks = options.chunks ?? [];
  let index = 0;
  const reader = {
    read: vi.fn(async () => {
      if (index >= chunks.length) {
        return { done: true, value: undefined };
      }
      const value = chunks[index];
      index += 1;
      return { done: false, value };
    }),
    cancel: vi.fn(async () => {}),
  };
  const headerValues: Record<string, string> = {};
  if (options.contentType) {
    headerValues['content-type'] = options.contentType;
  }
  if (options.contentLength) {
    headerValues['content-length'] = options.contentLength;
  }
  return {
    ok: options.ok ?? true,
    headers: {
      get: (name: string) => headerValues[name.toLowerCase()] ?? null,
    },
    body: {
      getReader: () => reader,
    },
    json: vi.fn(async () => options.json ?? {}),
  } as unknown as Response;
}

function createFakeHandle(writable: FakeWritable) {
  return {
    createWritable: vi.fn(async () => writable),
  } as unknown as FileSystemFileHandle;
}

function createWritable(): FakeWritable {
  return {
    write: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    abort: vi.fn(async () => {}),
  };
}

describe('downloadHostFile', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('streams response chunks directly to the selected file without a Blob URL', async () => {
    const writable = createWritable();
    const handle = createFakeHandle(writable);
    const picker = vi.fn(async () => handle);
    vi.stubGlobal('showSaveFilePicker', picker);
    vi.stubGlobal('ReadableStream', class ReadableStreamStub {});
    const fetchMock = vi.fn(async () =>
      createFakeResponse({
        contentType: 'application/octet-stream',
        contentLength: '5',
        chunks: [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5])],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const createObjectUrl = vi.spyOn(URL, 'createObjectURL');
    const progress: Array<{ loaded: number; total: number }> = [];

    const mode = await downloadHostFile(9, '/var/log/app.log', {
      onProgress: (item) => progress.push(item),
    });

    expect(mode).toBe('streamed');
    expect(picker).toHaveBeenCalledWith({ suggestedName: 'app.log' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(writable.write).toHaveBeenCalledTimes(2);
    expect(writable.close).toHaveBeenCalledTimes(1);
    expect(writable.abort).not.toHaveBeenCalled();
    expect(createObjectUrl).not.toHaveBeenCalled();
    expect(progress).toEqual([
      { loaded: 3, total: 5 },
      { loaded: 5, total: 5 },
    ]);
  });

  it('rejects with the backend message key before creating a file on error responses', async () => {
    const writable = createWritable();
    const handle = createFakeHandle(writable);
    vi.stubGlobal('showSaveFilePicker', vi.fn(async () => handle));
    vi.stubGlobal('ReadableStream', class ReadableStreamStub {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        createFakeResponse({
          ok: false,
          contentType: 'application/json',
          json: { message: 'business.cmdb.file.notFound' },
        }),
      ),
    );

    await expect(downloadHostFile(9, '/missing.bin')).rejects.toThrow(
      'business.cmdb.file.notFound',
    );
    expect(handle.createWritable).not.toHaveBeenCalled();
  });

  it('aborts the writable stream and maps cancellation when aborted mid-download', async () => {
    const writable = createWritable();
    const handle = createFakeHandle(writable);
    vi.stubGlobal('showSaveFilePicker', vi.fn(async () => handle));
    vi.stubGlobal('ReadableStream', class ReadableStreamStub {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        createFakeResponse({
          contentType: 'application/octet-stream',
          contentLength: '6',
          chunks: [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5, 6])],
        }),
      ),
    );
    const controller = new AbortController();

    await expect(
      downloadHostFile(9, '/large.bin', {
        signal: controller.signal,
        onProgress: () => controller.abort(),
      }),
    ).rejects.toThrow(FILE_TRANSFER_CANCELLED_KEY);
    expect(writable.abort).toHaveBeenCalledTimes(1);
    expect(writable.close).not.toHaveBeenCalled();
  });

  it('maps picker cancellation to the stable cancelled key without falling back', async () => {
    const abortError = new Error('cancelled');
    abortError.name = 'AbortError';
    vi.stubGlobal(
      'showSaveFilePicker',
      vi.fn(async () => {
        throw abortError;
      }),
    );
    vi.stubGlobal('ReadableStream', class ReadableStreamStub {});

    await expect(downloadHostFile(9, '/var/log/app.log')).rejects.toThrow(
      FILE_TRANSFER_CANCELLED_KEY,
    );
  });

  it('keeps header-aware download for a pinned super-admin tenant viewpoint', async () => {
    vi.stubGlobal('showSaveFilePicker', undefined);
    vi.stubGlobal('ReadableStream', undefined);
    sessionStorage.setItem('pantheon_tenant_viewpoint', '7');
    class FakeXHR {
      status = 200;
      responseType = '';
      withCredentials = false;
      response: unknown = new Blob(['ok']);
      headers: Record<string, string> = {};
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      onprogress: ((event: ProgressEvent) => void) | null = null;
      open = vi.fn();
      setRequestHeader = vi.fn((key: string, value: string) => {
        this.headers[key] = value;
      });
      getResponseHeader = vi.fn((name: string) =>
        name.toLowerCase() === 'content-type' ? 'application/octet-stream' : null,
      );
      abort = vi.fn();
      send = vi.fn(() => {
        this.onload?.();
      });
    }
    const instances: FakeXHR[] = [];
    vi.stubGlobal('XMLHttpRequest', class extends FakeXHR {
      constructor() {
        super();
        instances.push(this);
      }
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    try {
      const mode = await downloadHostFile(9, '/var/log/app.log');

      expect(mode).toBe('streamed');
      expect(instances).toHaveLength(1);
      expect(instances[0].headers['X-Tenant-Id']).toBe('7');
      expect(instances[0].headers['Accept-Language']).toBeTruthy();
      expect(clickSpy).toHaveBeenCalledTimes(1);
    } finally {
      sessionStorage.removeItem('pantheon_tenant_viewpoint');
    }
  });

  it('falls back to a native browser download when file streaming is unavailable', async () => {
    vi.stubGlobal('showSaveFilePicker', undefined);
    vi.stubGlobal('ReadableStream', undefined);
    const createObjectUrl = vi.spyOn(URL, 'createObjectURL');
    let capturedHref = '';
    let capturedDownload = '';
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function capture(this: HTMLAnchorElement) {
        capturedHref = this.href;
        capturedDownload = this.download;
      });

    const mode = await downloadHostFile(9, '/var/log/app.log');

    expect(mode).toBe('browser');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(capturedDownload).toBe('app.log');
    expect(capturedHref).toContain('/api/v1/business/cmdb/hosts/9/files/download?path=%2Fvar%2Flog%2Fapp.log');
    expect(createObjectUrl).not.toHaveBeenCalled();
  });
});
