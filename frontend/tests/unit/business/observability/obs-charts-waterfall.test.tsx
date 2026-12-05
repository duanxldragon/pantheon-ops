import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import TraceWaterfall from '../../../../src/modules/business/observability/TraceWaterfall';
import { extractWaterfallSpans } from '../../../../src/modules/business/observability/traceWaterfallUtils';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

describe('Observability TraceWaterfall Gantt', () => {
  beforeAll(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  it('extracts OTLP batches into sorted hierarchical spans and detects errors', () => {
    const detail = {
      batches: [
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'api-gateway' } }] },
          scopeSpans: [
            {
              spans: [
                {
                  spanId: 'root-1',
                  name: 'HTTP GET /checkout',
                  startTimeUnixNano: '1700000000000000000',
                  endTimeUnixNano: '1700000000200000000',
                  status: { code: 'OK' },
                  attributes: [{ key: 'http.status_code', value: { intValue: 200 } }],
                },
              ],
            },
          ],
        },
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'payment-svc' } }] },
          scopeSpans: [
            {
              spans: [
                {
                  spanId: 'child-1',
                  parentSpanId: 'root-1',
                  name: 'POST /charge',
                  startTimeUnixNano: '1700000000050000000',
                  endTimeUnixNano: '1700000000180000000',
                  status: { code: 'STATUS_CODE_ERROR' },
                  attributes: [{ key: 'error.type', value: { stringValue: 'timeout' } }],
                },
              ],
            },
          ],
        },
      ],
    };

    const spans = extractWaterfallSpans(detail);
    expect(spans).toHaveLength(2);
    expect(spans[0].spanId).toBe('root-1');
    expect(spans[0].depth).toBe(0);
    expect(spans[0].isError).toBe(false);
    expect(spans[1].spanId).toBe('child-1');
    expect(spans[1].depth).toBe(1);
    expect(spans[1].isError).toBe(true);

    render(<TraceWaterfall detail={detail} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    fireEvent.click(items[1]);
    expect(screen.getByText('error.type=timeout')).toBeTruthy();
  });
});
