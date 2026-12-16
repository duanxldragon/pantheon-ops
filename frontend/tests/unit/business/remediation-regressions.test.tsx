import { Children, type ReactElement, type ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeployModule } from '../../../src/modules/business/deploy';
import { K8sModule } from '../../../src/modules/business/k8s';
import { k8sDashboardWidgets } from '../../../src/modules/business/shared/dashboardWidgets';
import AlertCenter from '../../../src/modules/business/observability/AlertCenter';

const navMock = vi.hoisted(() => ({ navigate: vi.fn() }));
const apiMock = vi.hoisted(() => ({
  getAlertRuleList: vi.fn(),
  getAlertEventList: vi.fn(),
  getAlertEventDetail: vi.fn(),
  getNotificationChannelList: vi.fn(),
  getDatasourceList: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => navMock.navigate,
  };
});

vi.mock('@duanxldragon/pantheon-base-ui', () => ({
  defineModule: (config: unknown) => config,
  apiRequest: vi.fn(),
  usePermission: () => ({ hasPerm: () => true }),
}));

vi.mock('../../../src/modules/business/observability/api', () => ({
  getAlertRuleList: apiMock.getAlertRuleList,
  getAlertEventList: apiMock.getAlertEventList,
  getAlertEventDetail: apiMock.getAlertEventDetail,
  getNotificationChannelList: apiMock.getNotificationChannelList,
  getDatasourceList: apiMock.getDatasourceList,
  createAlertRule: vi.fn(),
  updateAlertRule: vi.fn(),
  deleteAlertRule: vi.fn(),
  toggleAlertRule: vi.fn(),
  createNotificationChannel: vi.fn(),
  updateNotificationChannel: vi.fn(),
  deleteNotificationChannel: vi.fn(),
  testNotificationChannel: vi.fn(),
  ackAlertEvent: vi.fn().mockResolvedValue({ status: 'acknowledged' }),
  silenceAlertEvent: vi.fn().mockResolvedValue({ status: 'silenced' }),
  resolveAlertEvent: vi.fn().mockResolvedValue({ status: 'resolved' }),
}));

vi.mock('../../../src/components/patterns/forms/PasswordInput', () => ({ default: () => null }));

vi.mock('@arco-design/web-react', () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const Tabs = Object.assign(
    ({ children, activeTab, onChange }: { children: ReactNode; activeTab?: string; onChange?: (key: string) => void }) => {
      const panes = Children.toArray(children) as ReactElement<{ title: string; children: ReactNode }>[];
      const current = activeTab ?? 'events';
      return (
        <div>
          <div data-testid="active-tab">{current}</div>
          {panes.map((pane) => {
            const key = String(pane.key).replace(/^\.\$/, '');
            return (
              <button key={key} role="tab" aria-selected={key === current} onClick={() => onChange?.(key)}>
                {pane.props.title}
              </button>
            );
          })}
          <div>{panes.find((pane) => String(pane.key).replace(/^\.\$/, '') === current)?.props.children}</div>
        </div>
      );
    },
    { TabPane: Box },
  );
  const Select = Object.assign(
    ({ children, value, onChange, placeholder }: { children?: ReactNode; value?: string; onChange?: (v: string) => void; placeholder?: string }) => (
      <select aria-label={placeholder} value={value ?? ''} onChange={(e) => onChange?.(e.target.value)}>
        <option value="" />
        {children}
      </select>
    ),
    { Option: ({ children, value }: { children?: ReactNode; value: string | number }) => <option value={value}>{children}</option> },
  );
  const Timeline = Object.assign(
    ({ children }: { children?: ReactNode }) => <div>{children}</div>,
    {
      Item: ({ children, label }: { children?: ReactNode; label?: ReactNode }) => (
        <div data-testid="timeline-item">
          <span>{label}</span>
          <span>{children}</span>
        </div>
      ),
    },
  );
  return {
    Alert: ({ content }: { content: ReactNode }) => <div>{content}</div>,
    Button: ({ children, onClick, disabled }: { children?: ReactNode; onClick?: () => void; disabled?: boolean }) => (
      <button disabled={disabled} onClick={onClick}>
        {children}
      </button>
    ),
    Card: Box,
    Descriptions: ({ data }: { data?: { label: ReactNode; value: ReactNode }[] }) => (
      <div>
        {data?.map((item, idx) => (
          <div key={idx}>
            {item.label}:{item.value}
          </div>
        ))}
      </div>
    ),
    Divider: () => <hr />,
    Form: Object.assign(({ children }: { children?: ReactNode }) => <div>{children}</div>, {
      Item: Box,
      useForm: () => [{ validate: vi.fn(), resetFields: vi.fn(), setFieldsValue: vi.fn() }],
      useWatch: () => 'webhook',
    }),
    Input: Object.assign(
      ({ value, onChange, placeholder }: { value?: string; onChange?: (v: string) => void; placeholder?: string }) => (
        <input aria-label={placeholder} value={value ?? ''} onChange={(e) => onChange?.(e.target.value)} />
      ),
      { TextArea: Box },
    ),
    InputNumber: () => null,
    Message: { success: vi.fn(), error: vi.fn() },
    Popconfirm: Box,
    Select,
    Space: Box,
    Switch: () => null,
    Tabs,
    Tag: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
    Timeline,
    Typography: { Text: Box, Title: Box },
  };
});

vi.mock('../../../src/components', () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    PageContainer: Box,
    PageHeader: ({ title, description, status, actions }: { title?: ReactNode; description?: ReactNode; status?: ReactNode; actions?: ReactNode }) => (
      <header className="page-header">
        <h1>{title}</h1>
        {description}
        {status}
        {actions}
      </header>
    ),
    Status: ({ label }: { label: ReactNode }) => <span className="app-status">{label}</span>,
    GovernanceSummaryBar: () => null,
    AppModal: () => null,
    AppDrawer: ({ visible, title, children }: { visible: boolean; title: ReactNode; children: ReactNode }) =>
      visible ? (
        <aside role="dialog" aria-label={String(title)}>
          <h2>{title}</h2>
          {children}
        </aside>
      ) : null,
    PageLoading: () => <p>loading</p>,
    PageEmpty: ({ description }: { description: string }) => <p>{description}</p>,
    PageError: () => <p>error</p>,
    SearchToolbar: ({ keyword, onKeywordChange, inlineFilters, extra }: { keyword?: string; onKeywordChange?: (v: string) => void; inlineFilters?: ReactNode; extra?: ReactNode }) => (
      <div>
        {onKeywordChange ? <input aria-label="event-search" value={keyword ?? ''} onChange={(e) => onKeywordChange(e.target.value)} /> : null}
        {inlineFilters}
        {extra}
      </div>
    ),
    AppTable: ({ columns, data }: { columns: { dataIndex?: string; render?: (v: unknown, row: Record<string, unknown>) => ReactNode }[]; data: Record<string, unknown>[] }) => (
      <div>
        {data.map((row) => (
          <div key={String(row.id)} data-testid={`event-row-${row.id}`}>
            {columns.map((col, idx) => (
              <span key={idx}>{col.render ? col.render(col.dataIndex ? row[col.dataIndex] : undefined, row) : String(col.dataIndex ? row[col.dataIndex] ?? '' : '')}</span>
            ))}
          </div>
        ))}
      </div>
    ),
    buildStandardPagination: () => ({}),
  };
});

describe('Batch 0 & Batch 1 remediation regressions', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    navMock.navigate.mockReset();
    apiMock.getAlertRuleList.mockResolvedValue({
      items: [
        {
          id: 10,
          name: 'High Error Rate',
          datasourceId: 1,
          enabled: true,
          query: 'rate(http_requests_total[5m]) > 0.05',
          interval: 60,
          forDuration: 300,
          severity: 'critical',
          labels: { service: 'payments-api' },
          firedCount: 2,
          createdAt: '2026-12-04T00:00:00Z',
        },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
    });
    apiMock.getAlertEventList.mockResolvedValue({
      items: [
        {
          id: 99,
          ruleId: 10,
          ruleName: 'High Error Rate',
          severity: 'critical',
          status: 'firing',
          value: 0.1234,
          query: 'rate(http_requests_total[5m]) > 0.05',
          labels: { service: 'payments-api', env: 'prod' },
          firedAt: '2026-12-04T08:00:00Z',
        },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
    });
    apiMock.getAlertEventDetail.mockResolvedValue({
      id: 99,
      ruleId: 10,
      ruleName: 'High Error Rate',
      severity: 'critical',
      status: 'firing',
      value: 0.1234,
      query: 'rate(http_requests_total[5m]) > 0.05',
      labels: { service: 'payments-api', env: 'prod' },
      firedAt: '2026-12-04T08:00:00Z',
    });
    apiMock.getNotificationChannelList.mockResolvedValue({ items: [], total: 0 });
    apiMock.getDatasourceList.mockResolvedValue({ items: [], total: 0 });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('registers k8sDashboardWidgets on K8sModule and rollback permission on DeployModule', () => {
    expect(K8sModule.dashboardWidgets).toEqual(k8sDashboardWidgets);
    expect(DeployModule.permissions).toContain('business:deploy:task:rollback');
  });

  it('defaults AlertCenter to events tab, opens event drawer with timeline, triage actions, and deep links', async () => {
    render(
      <MemoryRouter initialEntries={['/business/observability/alerts']}>
        <AlertCenter />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('active-tab').textContent).toBe('events');
    await screen.findByTestId('event-row-99');
    expect(screen.getByText('0.1234')).toBeTruthy();
    expect(screen.getByText('service=payments-api')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'common.detail' }));
    const drawer = await screen.findByRole('dialog');
    expect(drawer).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'business.observability.alertCenter.eventDetail.actionAck' }));
    await waitFor(() => {
      expect(screen.getAllByTestId('timeline-item').length).toBeGreaterThanOrEqual(2);
    });

    fireEvent.click(screen.getByRole('button', { name: 'business.observability.alertCenter.eventDetail.openMonitoring' }));
    expect(navMock.navigate).toHaveBeenCalledWith(expect.stringContaining('/business/observability/monitoring?tab=queries'));
    expect(navMock.navigate).toHaveBeenCalledWith(expect.stringContaining('service=payments-api'));

    fireEvent.click(screen.getByRole('button', { name: 'business.observability.alertCenter.eventDetail.openLogs' }));
    expect(navMock.navigate).toHaveBeenCalledWith(expect.stringContaining('/business/observability/logs?service=payments-api'));
  });
});
