import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OpsWorkbench from '../../../../src/modules/business/opsinit/OpsWorkbench';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  getFailedDeployTasks: vi.fn(),
  allowedPerms: new Set<string>(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => mocks.navigate,
}));

vi.mock('@duanxldragon/pantheon-base-ui', () => ({
  PageContainer: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  PageEmpty: ({ description }: { description?: ReactNode }) => <div data-testid="empty">{description}</div>,
  PageLoading: () => <div data-testid="loading" />,
  PageRequestError: ({ description, onRetry }: { description?: ReactNode; onRetry?: () => void }) => (
    <div data-testid="request-error">
      <span>{description}</span>
      <button type="button" onClick={onRetry}>
        retry
      </button>
    </div>
  ),
  Status: ({ label }: { label?: ReactNode }) => <span data-testid="status">{label}</span>,
  usePermission: () => ({ hasPerm: (key: string) => mocks.allowedPerms.has(key) }),
  formatDateTime: (value: string) => value,
}));

vi.mock('@arco-design/web-react/icon', () => ({
  IconArrowRight: () => null,
  IconBranch: () => null,
  IconExclamationCircle: () => null,
  IconRefresh: () => null,
  IconTool: () => null,
  IconDesktop: () => null,
}));

vi.mock('@arco-design/web-react', () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const Grid = {
    Row: Box,
    Col: Box,
  };
  return {
    Button: ({ children, onClick }: { children?: ReactNode; onClick?: () => void }) => (
      <button type="button" onClick={onClick}>
        {children}
      </button>
    ),
    Card: ({ children, title, extra }: { children?: ReactNode; title?: ReactNode; extra?: ReactNode }) => (
      <section>
        <div>{title}</div>
        <div>{extra}</div>
        {children}
      </section>
    ),
    Grid,
    Space: Box,
    Typography: {
      Text: Box,
      Title: Box,
    },
  };
});

vi.mock('../../../../src/modules/business/opsinit/api', () => ({
  getFailedDeployTasks: mocks.getFailedDeployTasks,
}));

describe('OpsWorkbench', () => {
  beforeEach(() => {
    mocks.navigate.mockReset();
    mocks.getFailedDeployTasks.mockReset();
    mocks.allowedPerms.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('does not load failed deployments without deploy task permission', async () => {
    render(<OpsWorkbench />);

    await waitFor(() => {
      expect(screen.getByTestId('empty')).toBeTruthy();
    });
    expect(mocks.getFailedDeployTasks).not.toHaveBeenCalled();
    expect(screen.getByText('business.opsinit.workbench.emptyEntries')).toBeTruthy();
  });

  it('renders authorized entries and opens a failed deployment task', async () => {
    mocks.allowedPerms.add('business:deploy:task:view');
    mocks.allowedPerms.add('business:deploy:task:detail');
    mocks.allowedPerms.add('business:k8s:workload:list');
    mocks.getFailedDeployTasks.mockResolvedValue({
      items: [
        {
          id: 42,
          name: 'task-alpha',
          status: 'failed',
          serviceName: 'service-a',
          businessScopeName: 'scope-a',
          createdAt: '2026-12-16 10:00:00',
        },
      ],
      total: 1,
    });

    render(<OpsWorkbench />);

    const taskButton = await waitFor(() => screen.getByRole('button', { name: /task-alpha/ }));
    expect(taskButton).toBeTruthy();
    expect(screen.getByText('business.opsinit.entry.deploy')).toBeTruthy();
    expect(screen.getByText('business.opsinit.entry.k8s')).toBeTruthy();
    expect(screen.queryByText('business.opsinit.entry.alerts')).toBeNull();
    expect(screen.getAllByTestId('status').some((node) => node.textContent === 'business.opsinit.workbench.failedBadge')).toBe(true);

    fireEvent.click(taskButton);
    expect(mocks.navigate).toHaveBeenCalledWith('/business/deploy/task/42');
  });

  it('renders failed tasks read-only without deploy task detail permission', async () => {
    mocks.allowedPerms.add('business:deploy:task:view');
    mocks.getFailedDeployTasks.mockResolvedValue({
      items: [{ id: 7, name: 'task-beta', status: 'failed' }],
      total: 1,
    });

    render(<OpsWorkbench />);

    await waitFor(() => {
      expect(screen.getByText(/#7 task-beta/)).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: /task-beta/ })).toBeNull();
    expect(screen.queryByText('business.opsinit.workbench.openTask')).toBeNull();
  });
});
