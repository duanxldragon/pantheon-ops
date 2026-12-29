import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ChartBox from '../../../../src/components/data-display/ChartBox';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(() => {
  cleanup();
});

describe('ChartBox', () => {
  it('renders loading state when loading is true', () => {
    const { container } = render(<ChartBox loading option={{ series: [] }} />);
    expect(container.querySelector('.page-loading')).not.toBeNull();
    expect(screen.queryByRole('figure')).toBeNull();
  });

  it('renders empty state when empty is true or option is missing', () => {
    const { rerender, container } = render(<ChartBox empty option={{ series: [] }} />);
    expect(container.querySelector('.page-empty')).not.toBeNull();
    expect(screen.queryByRole('figure')).toBeNull();

    rerender(<ChartBox option={null} emptyDescription="No metrics" />);
    expect(screen.getByText('No metrics')).toBeTruthy();
  });

  it('renders error state with recovery action instead of an empty canvas', () => {
    const onRetry = vi.fn();
    render(<ChartBox option={{ series: [] }} error="Metrics query failed" onRetry={onRetry} />);
    expect(screen.getByText('Metrics query failed')).toBeTruthy();
    const retry = screen.getByRole('button', { name: /common.retry|重试/i });
    retry.click();
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('figure')).toBeNull();
  });

  it('omits the retry button for controlled error without onRetry and lets loading take precedence', () => {
    const { rerender, container } = render(<ChartBox option={{ series: [] }} error />);
    expect(container.querySelector('.page-error, .page-result')).not.toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    rerender(<ChartBox option={{ series: [] }} error loading />);
    expect(container.querySelector('.page-loading')).not.toBeNull();
    expect(screen.queryByText(/loadFailed|common.loadFailed/i)).toBeNull();
  });

  it('renders accessible chart figure with summary', () => {
    const { container } = render(
      <ChartBox
        option={{ series: [{ type: 'line', data: [1, 2, 3] }] }}
        height={320}
        ariaLabel="CPU usage trend"
        summary="Peak CPU was 82 percent"
      />,
    );

    const chart = screen.getByRole('figure', { name: 'CPU usage trend' });
    expect(chart).toBeTruthy();
    const canvas = container.querySelector('.chart-box__canvas') as HTMLElement;
    expect(canvas.style.height).toBe('320px');
    expect(screen.getByText('Peak CPU was 82 percent')).toBeTruthy();
  });
});
