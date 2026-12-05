import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TaskLogViewer from '../../../../src/components/operational/TaskLogViewer';
import { formatExecutionDuration } from '../../../../src/components/operational/codeHelpers';
import type { TaskLogChunk, TaskLogViewerLabels } from '../../../../src/components/operational/types';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(() => {
  cleanup();
});

const labels: TaskLogViewerLabels = {
  loading: 'loading',
  empty: 'empty',
  error: 'error',
  forbidden: 'forbidden',
  stale: 'stale',
  partial: 'partial',
  ready: 'ready',
  searchPlaceholder: 'search',
  pause: 'Pause',
  resume: 'Resume',
  wrap: 'Wrap',
  showingRows: 'Showing {count}',
  bufferedCount: '+{count} buffered',
};

const initialChunks: TaskLogChunk[] = [
  { sequence: 1, timestamp: '10:00:01', level: 'info', source: 'agent', content: 'boot started' },
  { sequence: 2, timestamp: '10:00:02', level: 'error', source: 'worker', content: 'disk warning' },
];

describe('TaskLogViewer production features', () => {
  it('freezes displayed chunks when paused, tracks buffered count, and flushes on resume', () => {
    const { rerender } = render(
      <TaskLogViewer title="Deploy log" chunks={initialChunks} labels={labels} />,
    );

    expect(screen.getByText('boot started')).toBeTruthy();
    expect(screen.getByText('10:00:01')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));

    const nextChunks: TaskLogChunk[] = [
      ...initialChunks,
      { sequence: 3, timestamp: '10:00:03', level: 'info', source: 'agent', content: 'new live line' },
    ];
    rerender(<TaskLogViewer title="Deploy log" chunks={nextChunks} labels={labels} />);

    // Frozen while paused
    expect(screen.queryByText('new live line')).toBeNull();
    expect(screen.getByText('+1 buffered')).toBeTruthy();

    // Resume flushes buffered chunks
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(screen.getByText('new live line')).toBeTruthy();
  });

  it('filters by controlled levels and sources', () => {
    render(
      <TaskLogViewer
        title="Deploy log"
        chunks={initialChunks}
        labels={labels}
        levels={['error']}
        sources={['worker']}
      />,
    );

    expect(screen.getByText('disk warning')).toBeTruthy();
    expect(screen.queryByText('boot started')).toBeNull();
  });

  it('copies visible logs when copy button is clicked', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    render(<TaskLogViewer title="Deploy log" chunks={initialChunks} labels={labels} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'common.codeEditor.copy' }));
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain('#1 [10:00:01] [info] [agent] boot started');
  });
});

describe('formatExecutionDuration', () => {
  it('formats ms, seconds, and minutes cleanly', () => {
    expect(formatExecutionDuration(420)).toBe('420ms');
    expect(formatExecutionDuration(1500)).toBe('1.5s');
    expect(formatExecutionDuration(65000)).toBe('1m 5s');
  });
});
