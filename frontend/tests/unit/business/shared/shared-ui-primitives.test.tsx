import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ChartBox from '../../../../src/components/data-display/ChartBox';
import StatusBadge from '../../../../src/modules/business/shared/StatusBadge';
import MetricCardGrid from '../../../../src/modules/business/shared/MetricCardGrid';
import SecretTextArea from '../../../../src/modules/business/shared/SecretTextArea';
import { useVisibilityPolling } from '../../../../src/modules/business/shared/useVisibilityPolling';
import PodLogViewer from '../../../../src/modules/business/k8s/workload/PodLogViewer';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('business shared UI primitives', () => {
  it('renders StatusBadge with shared Status semantics and non-color dot', () => {
    const { container } = render(<StatusBadge tone="danger" label="Failed" />);
    expect(screen.getByText('Failed')).toBeTruthy();
    const status = container.querySelector('.ops-status-badge');
    expect(status).toBeTruthy();
    expect(status?.classList.contains('app-status')).toBe(true);
    expect(status?.getAttribute('data-status')).toBe('error');
    expect(container.querySelector('.app-status__dot')).toBeTruthy();
  });

  it('derives StatusBadge tone from common business status values', () => {
    const { container, rerender } = render(<StatusBadge status="healthy" label="Healthy" />);
    expect(container.querySelector('.ops-status-badge')?.getAttribute('data-status')).toBe(
      'success',
    );
    rerender(<StatusBadge status="outOfSync" label="Out of sync" />);
    expect(container.querySelector('.ops-status-badge')?.getAttribute('data-status')).toBe(
      'warning',
    );
    rerender(<StatusBadge status="failed" label="Failed" />);
    expect(container.querySelector('.ops-status-badge')?.getAttribute('data-status')).toBe('error');
  });

  it('renders MetricCardGrid items with responsive column modifier', () => {
    const { container } = render(
      <MetricCardGrid
        columns={3}
        items={[
          { key: 'total', label: 'Total', value: 42, hint: 'All clusters' },
          { key: 'ready', label: 'Ready', value: 40 },
          { key: 'drifted', label: 'Drifted', value: 2 },
        ]}
      />,
    );
    expect(container.querySelector('.ops-kpi-grid--3')).toBeTruthy();
    expect(screen.getByText('Total')).toBeTruthy();
    expect(screen.getByText('42')).toBeTruthy();
    expect(screen.getByText('All clusters')).toBeTruthy();
  });

  it('renders shared ChartBox empty, loading, and graph figure states', () => {
    const { rerender } = render(<ChartBox empty emptyDescription="No topology" />);
    expect(screen.getByText('No topology')).toBeTruthy();

    rerender(<ChartBox loading />);
    expect(document.querySelector('.page-loading')).toBeTruthy();

    rerender(
      <ChartBox
        option={{ series: [{ type: 'graph', data: [] }] }}
        ariaLabel="K8s Lineage"
        summary="3 nodes, 2 edges"
      />,
    );
    expect(screen.getByRole('figure', { name: 'K8s Lineage' })).toBeTruthy();
    expect(screen.getByText('3 nodes, 2 edges')).toBeTruthy();
  });

  it('applies fallback redaction class and blocks clipboard copy while SecretTextArea is masked', () => {
    vi.stubGlobal('CSS', { supports: () => false });
    const { container } = render(<SecretTextArea value="-----BEGIN PRIVATE KEY-----" readOnly />);
    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea).toBeTruthy();
    expect(container.querySelector('.secret-text-area__masked--fallback')).toBeTruthy();

    const copyWhileMasked = new Event('copy', { bubbles: true, cancelable: true });
    textarea.dispatchEvent(copyWhileMasked);
    expect(copyWhileMasked.defaultPrevented).toBe(true);

    const toggle = container.querySelector('.secret-text-area__toggle') as HTMLButtonElement;
    fireEvent.click(toggle);
    expect(container.querySelector('.secret-text-area__masked--fallback')).toBeNull();

    const copyWhileVisible = new Event('copy', { bubbles: true, cancelable: true });
    textarea.dispatchEvent(copyWhileVisible);
    expect(copyWhileVisible.defaultPrevented).toBe(false);
  });

  it('pauses useVisibilityPolling while document is hidden and resumes on visibilitychange', async () => {
    vi.useFakeTimers();
    let hidden = false;
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hidden,
    });
    const callback = vi.fn(() => Promise.resolve());

    renderHook(() =>
      useVisibilityPolling(callback, {
        enabled: true,
        intervalMs: 1000,
        maxTicks: 3,
      }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(callback).toHaveBeenCalledTimes(1);

    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(callback).toHaveBeenCalledTimes(1);

    hidden = false;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(callback).toHaveBeenCalledTimes(2);
  });

  it('preserves WebSocket error state on onerror->onclose and debounces container input in PodLogViewer', async () => {
    vi.useFakeTimers();
    const sockets: Array<{
      url: string;
      onopen: (() => void) | null;
      onmessage: ((event: { data: string }) => void) | null;
      onerror: (() => void) | null;
      onclose: (() => void) | null;
      close: () => void;
    }> = [];

    class FakeWebSocket {
      url: string;
      onopen: (() => void) | null = null;
      onmessage: ((event: { data: string }) => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: (() => void) | null = null;
      close = vi.fn();
      constructor(url: string) {
        this.url = url;
        sockets.push(this);
      }
    }
    vi.stubGlobal('WebSocket', FakeWebSocket);

    const { container } = render(<PodLogViewer clusterId={1} namespace="prod" podName="api-0" />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(sockets).toHaveLength(1);

    // Browser fires onerror followed immediately by onclose: viewer must stay in error state, not empty.
    act(() => {
      sockets[0].onerror?.();
      sockets[0].onclose?.();
    });
    expect(container.querySelector('.arco-tag-red')).toBeTruthy();

    // Rapid typing in container input must debounce instead of opening a socket per keystroke.
    const input = container.querySelector('input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'a' } });
    fireEvent.change(input, { target: { value: 'ap' } });
    fireEvent.change(input, { target: { value: 'app' } });
    expect(sockets).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(450);
    });
    expect(sockets).toHaveLength(2);
    expect(sockets[1].url).toContain('container=app');
  });
});
