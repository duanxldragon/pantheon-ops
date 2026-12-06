import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import StatusBadge from '../../../../src/modules/business/shared/StatusBadge';
import MetricCardGrid from '../../../../src/modules/business/shared/MetricCardGrid';
import OpsChartBox from '../../../../src/modules/business/shared/OpsChartBox';

describe('business shared UI primitives', () => {
  it('renders StatusBadge with non-color dot and semantic label', () => {
    const { container } = render(<StatusBadge tone="danger" label="Failed" />);
    expect(screen.getByText('Failed')).toBeTruthy();
    expect(container.querySelector('.ops-status-badge')).toBeTruthy();
    expect(container.querySelector('.ops-status-badge__dot')).toBeTruthy();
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

  it('renders OpsChartBox empty, loading, and figure states', () => {
    const { rerender } = render(<OpsChartBox empty emptyDescription="No topology" />);
    expect(screen.getByText('No topology')).toBeTruthy();

    rerender(<OpsChartBox loading />);
    expect(document.querySelector('.page-loading')).toBeTruthy();

    rerender(
      <OpsChartBox
        option={{ series: [{ type: 'graph', data: [] }] }}
        ariaLabel="K8s Lineage"
        summary="3 nodes, 2 edges"
      />,
    );
    expect(screen.getByRole('figure', { name: 'K8s Lineage' })).toBeTruthy();
    expect(screen.getByText('3 nodes, 2 edges')).toBeTruthy();
  });
});
