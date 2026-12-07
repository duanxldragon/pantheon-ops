import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestError } from '../../../../src/api/request';
import { DeployTaskPreviewPanel } from '../../../../src/modules/business/deploy/task/DeployTaskPreview';
import {
  clearPendingMonitoringIntent,
  clearPendingStartIntent,
  deriveVerifiedEnvironment,
  findMatchingDraftAfterUnknownSave,
  isPayloadEqualForStart,
  readPendingMonitoringIntent,
  writePendingMonitoringIntent,
  writePendingStartIntent,
} from '../../../../src/modules/business/deploy/task/deployWorkbenchState';
import {
  getDeployTaskDetail,
  previewDeployTask,
  startDeployTask,
  type DeployTaskPayload,
  type DeployTaskRow,
} from '../../../../src/modules/business/deploy/api';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../../src/components', () => ({
  AppModal: ({ children }: { children: ReactNode }) => <div role="dialog">{children}</div>,
  ChangeDiff: ({ state }: { state: string }) => <div data-testid="preview-state">{state}</div>,
}));
vi.mock('../../../../src/modules/business/deploy/api', () => ({
  previewDeployTask: vi.fn(),
  startDeployTask: vi.fn(),
  getDeployTaskDetail: vi.fn(),
}));

afterEach(() => {
  cleanup();
  clearPendingStartIntent(7);
  clearPendingStartIntent(9);
  clearPendingMonitoringIntent(77);
  vi.resetAllMocks();
});

const validPreview = () => ({
  intentId: 'deploy:7',
  intentVersion: 'signed-ticket-v1',
  currentVersion: 'rev-1',
  targetVersion: 'v2',
  targetCount: 1,
  businessScopeName: 'orders-scope',
  changes: [],
  riskKeys: [],
  rollbackAvailable: false,
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
});

describe('deploy workbench pure state derivation', () => {
  it('derives environment only from verifiable associations and flags ambiguous or missing states', () => {
    expect(
      deriveVerifiedEnvironment({
        envOptions: [{ label: 'Production', value: 'prod', code: 'prod', name: 'Production' }],
      }),
    ).toMatchObject({ status: 'unique', value: 'prod', source: 'bizscope-env' });

    const ambiguous = deriveVerifiedEnvironment({
      envOptions: [
        { label: 'Dev', value: 'dev', code: 'dev', name: 'Dev' },
        { label: 'Prod', value: 'prod', code: 'prod', name: 'Prod' },
      ],
    });
    expect(ambiguous.status).toBe('ambiguous');
    expect(ambiguous.value).toBeUndefined();
    expect(ambiguous.options).toHaveLength(2);

    expect(
      deriveVerifiedEnvironment({
        envOptions: [
          { label: 'Dev', value: 'dev', code: 'dev', name: 'Dev' },
          { label: 'Prod', value: 'prod', code: 'prod', name: 'Prod' },
        ],
        hostInstances: [{ environment: 'prod', status: 'active' } as never],
      }),
    ).toMatchObject({ status: 'unique', value: 'prod', source: 'service-instance' });

    expect(deriveVerifiedEnvironment({ scopeEnvironment: 'staging' })).toMatchObject({
      status: 'unique',
      value: 'staging',
      source: 'bizscope-default',
    });

    const missing = deriveVerifiedEnvironment({});
    expect(missing.status).toBe('missing');
    expect(missing.value).toBeUndefined();
    expect(missing.options).toEqual([]);
  });

  it('recovers a draft after unknown save only when uniquely identifiable', () => {
    const submitted: DeployTaskPayload = {
      name: 'web-01 deploy',
      action: 'install',
      targetType: 'host',
      businessScopeId: 3,
      targetIds: [11, 12],
      executorType: 'ssh',
      templateId: 5,
    };
    const draft = {
      id: 401,
      status: 'draft',
      name: 'web-01 deploy',
      action: 'install',
      targetType: 'host',
      businessScopeId: 3,
      targetIds: [12, 11],
      executorType: 'ssh',
      templateId: 5,
    } as DeployTaskRow;

    expect(findMatchingDraftAfterUnknownSave([draft], submitted)?.id).toBe(401);
    expect(findMatchingDraftAfterUnknownSave([draft, { ...draft, id: 402 }], submitted)).toBeNull();
    expect(findMatchingDraftAfterUnknownSave([{ ...draft, status: 'running' }], submitted)).toBeNull();
    expect(
      findMatchingDraftAfterUnknownSave(
        [{ ...draft, createdAt: '2026-12-06T00:00:00Z' }],
        submitted,
        Date.parse('2026-12-07T00:00:00Z'),
      ),
    ).toBeNull();
    expect(
      findMatchingDraftAfterUnknownSave(
        [{ ...draft, remark: 'different' }],
        { ...submitted, remark: 'expected' },
      ),
    ).toBeNull();
  });
});

describe('deploy preview recovery, idempotency, and permission gating', () => {
  it('blocks confirmation completely when start permission is absent', async () => {
    vi.mocked(previewDeployTask).mockResolvedValue(validPreview());
    render(
      <DeployTaskPreviewPanel
        taskId={7}
        payload={{}}
        canStart={false}
        onClose={vi.fn()}
        onStarted={vi.fn()}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('preview-state').textContent).toBe('ready'));
    expect(screen.getByText('business.deploy.preview.noStartPermission')).toBeTruthy();
    const confirmButton = screen.getByRole('button', { name: 'business.deploy.preview.confirm' }) as HTMLButtonElement;
    expect(confirmButton.disabled).toBe(true);
    fireEvent.click(confirmButton);
    expect(startDeployTask).not.toHaveBeenCalled();
  });

  it('reads back task status after unknown start timeout and transitions when already accepted', async () => {
    vi.mocked(previewDeployTask).mockResolvedValue(validPreview());
    vi.mocked(startDeployTask).mockRejectedValueOnce(new RequestError({ kind: 'timeout' }));
    vi.mocked(getDeployTaskDetail).mockResolvedValueOnce({ id: 7, status: 'running' } as DeployTaskRow);
    const onStarted = vi.fn();

    render(
      <DeployTaskPreviewPanel
        taskId={7}
        payload={{}}
        onClose={vi.fn()}
        onStarted={onStarted}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('preview-state').textContent).toBe('ready'));
    fireEvent.click(screen.getByRole('button', { name: 'business.deploy.preview.confirm' }));

    await waitFor(() => expect(onStarted).toHaveBeenCalledWith(expect.objectContaining({ id: 7, status: 'running' })));
    expect(startDeployTask).toHaveBeenCalledTimes(1);
    expect(getDeployTaskDetail).toHaveBeenCalledWith(7);
  });

  it('preserves original idempotency key on unknown start when still draft and replays safely', async () => {
    vi.mocked(previewDeployTask).mockResolvedValue(validPreview());
    vi.mocked(startDeployTask)
      .mockRejectedValueOnce(new RequestError({ kind: 'network' }))
      .mockResolvedValueOnce({ id: 7, status: 'pending' } as DeployTaskRow);
    vi.mocked(getDeployTaskDetail).mockResolvedValueOnce({ id: 7, status: 'draft' } as DeployTaskRow);
    const onStarted = vi.fn();

    render(
      <DeployTaskPreviewPanel
        taskId={7}
        payload={{ credentialRefId: 2, hostFingerprint: 'SHA256:abc' }}
        onClose={vi.fn()}
        onStarted={onStarted}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('preview-state').textContent).toBe('ready'));
    fireEvent.click(screen.getByRole('button', { name: 'business.deploy.preview.confirm' }));

    await screen.findByText('business.deploy.preview.startUnknownTitle');
    expect(screen.getByText('business.deploy.preview.startUnknownStillDraft')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'business.deploy.preview.replayOriginalRequest' }));
    await waitFor(() => expect(onStarted).toHaveBeenCalledOnce());

    const firstKey = vi.mocked(startDeployTask).mock.calls[0][2];
    const secondKey = vi.mocked(startDeployTask).mock.calls[1][2];
    expect(firstKey).toBeTruthy();
    expect(secondKey).toBe(firstKey);
  });

  it('recovers an accepted start across page refresh from persisted pending start intent', async () => {
    writePendingStartIntent({
      taskId: 9,
      requestKey: 'persisted-key-9',
      intentVersion: 'ticket-9',
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      payload: {},
      savedAt: new Date().toISOString(),
    });
    vi.mocked(getDeployTaskDetail).mockResolvedValueOnce({ id: 9, status: 'running' } as DeployTaskRow);
    const onStarted = vi.fn();

    render(
      <DeployTaskPreviewPanel
        taskId={9}
        payload={{}}
        onClose={vi.fn()}
        onStarted={onStarted}
      />,
    );

    await waitFor(() => expect(onStarted).toHaveBeenCalledWith(expect.objectContaining({ id: 9, status: 'running' })));
    expect(startDeployTask).not.toHaveBeenCalled();
    expect(previewDeployTask).not.toHaveBeenCalled();
  });

  it('supports in-place preview retry after a preview load error', async () => {
    vi.mocked(previewDeployTask)
      .mockRejectedValueOnce(new Error('temporary preview failure'))
      .mockResolvedValueOnce(validPreview());

    render(
      <DeployTaskPreviewPanel
        taskId={7}
        payload={{}}
        onClose={vi.fn()}
        onStarted={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('preview-state').textContent).toBe('error'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'common.retry' }));
    });
    await waitFor(() => expect(screen.getByTestId('preview-state').textContent).toBe('ready'));
    expect(previewDeployTask).toHaveBeenCalledTimes(2);
  });

  it('discards stale persisted start intent after draft stateVersion changes and loads a fresh preview', async () => {
    writePendingStartIntent({
      taskId: 9,
      taskStateVersion: 'sv-old',
      requestKey: 'persisted-key-old',
      intentVersion: 'ticket-old',
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      payload: {},
      savedAt: new Date().toISOString(),
    });
    vi.mocked(previewDeployTask).mockResolvedValueOnce(validPreview());

    render(
      <DeployTaskPreviewPanel
        taskId={9}
        taskStateVersion="sv-updated"
        payload={{}}
        onClose={vi.fn()}
        onStarted={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('preview-state').textContent).toBe('ready'));
    expect(previewDeployTask).toHaveBeenCalledTimes(1);
    expect(getDeployTaskDetail).not.toHaveBeenCalled();
  });

  it('fails closed on replay when persisted pending start intent has an invalid expiresAt', async () => {
    writePendingStartIntent({
      taskId: 9,
      requestKey: 'persisted-key-bad-exp',
      intentVersion: 'ticket-bad-exp',
      expiresAt: '',
      payload: {},
      savedAt: new Date().toISOString(),
    });
    vi.mocked(getDeployTaskDetail).mockResolvedValueOnce({ id: 9, status: 'draft' } as DeployTaskRow);

    render(
      <DeployTaskPreviewPanel
        taskId={9}
        payload={{}}
        onClose={vi.fn()}
        onStarted={vi.fn()}
      />,
    );

    await screen.findByText('business.deploy.preview.startUnknownTitle');
    expect(screen.queryByRole('button', { name: 'business.deploy.preview.replayOriginalRequest' })).toBeNull();
  });

  it('passes autoPinHostKey without requiring a manual hostFingerprint during preview and start', async () => {
    vi.mocked(previewDeployTask).mockResolvedValueOnce(validPreview());
    vi.mocked(startDeployTask).mockResolvedValueOnce({ id: 7, status: 'pending' } as DeployTaskRow);
    const onStarted = vi.fn();

    render(
      <DeployTaskPreviewPanel
        taskId={7}
        payload={{ credentialRefId: 12, autoPinHostKey: true }}
        onClose={vi.fn()}
        onStarted={onStarted}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('preview-state').textContent).toBe('ready'));
    expect(previewDeployTask).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ credentialRefId: 12, autoPinHostKey: true }),
      expect.any(AbortSignal),
    );

    fireEvent.click(screen.getByRole('button', { name: 'business.deploy.preview.confirm' }));
    await waitFor(() => expect(onStarted).toHaveBeenCalledOnce());
    expect(startDeployTask).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ credentialRefId: 12, autoPinHostKey: true }),
      expect.any(String),
    );
  });

  it('persists, reads, and clears pending monitoring intent and compares autoPinHostKey in start payloads', () => {
    writePendingMonitoringIntent({
      taskId: 77,
      hostId: 5,
      hostIp: '10.0.0.8',
      hostname: 'node-08',
      businessScopeId: 2,
      port: 9100,
      metricsPath: '/metrics',
    });
    expect(readPendingMonitoringIntent(77)).toEqual({
      taskId: 77,
      hostId: 5,
      hostIp: '10.0.0.8',
      hostname: 'node-08',
      businessScopeId: 2,
      port: 9100,
      metricsPath: '/metrics',
    });
    clearPendingMonitoringIntent(77);
    expect(readPendingMonitoringIntent(77)).toBeNull();

    expect(
      isPayloadEqualForStart({ credentialRefId: 1, autoPinHostKey: true }, { credentialRefId: 1, autoPinHostKey: true }),
    ).toBe(true);
    expect(
      isPayloadEqualForStart({ credentialRefId: 1, autoPinHostKey: true }, { credentialRefId: 1, autoPinHostKey: false }),
    ).toBe(false);
  });
});
