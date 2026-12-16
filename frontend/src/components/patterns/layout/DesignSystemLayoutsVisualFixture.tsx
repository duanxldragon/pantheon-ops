import { useMemo, useState } from 'react';
import PageContainer from './PageContainer';
import PageHeader from './PageHeader';
import MasterDetailLayout, { type MasterDetailRenderArgs } from './MasterDetailLayout';
import SplitWorkspace from './SplitWorkspace';
import FullscreenWorkbench from './FullscreenWorkbench';
import AppModal from '../modals/AppModal';
import AppDrawer from '../modals/AppDrawer';

const SERVICES = [
  { id: 'svc-1', name: 'payment-api', env: 'prod' },
  { id: 'svc-2', name: 'order-service', env: 'staging' },
  { id: 'svc-3', name: 'inventory-worker', env: 'prod' },
];

function renderServiceMaster({ select, selectedKey }: MasterDetailRenderArgs) {
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {SERVICES.map((service) => (
        <button
          key={service.id}
          type="button"
          className="ds-fullscreen-workbench__action"
          aria-pressed={selectedKey === service.id}
          onClick={() => select(service.id)}
        >
          {service.name} ({service.env})
        </button>
      ))}
    </div>
  );
}

/**
 * Dev-only responsive fixture for P2-08 visual evidence. Not exported from the
 * public component barrel and only mounted on /__visual/design-system-layouts
 * when running Vite in development mode.
 */
export default function DesignSystemLayoutsVisualFixture() {
  const workbenchMode = useMemo(
    () => new URLSearchParams(globalThis.location.search).get('workbench') === '1',
    [],
  );
  const modalMode = useMemo(
    () => new URLSearchParams(globalThis.location.search).get('modal') === '1',
    [],
  );
  const drawerMode = useMemo(
    () => new URLSearchParams(globalThis.location.search).get('drawer') === '1',
    [],
  );
  const [selected, setSelected] = useState<string>('svc-1');
  const [workbenchOpen, setWorkbenchOpen] = useState(workbenchMode);

  if (modalMode) {
    return (
      <PageContainer width="wide">
        <PageHeader
          title="Modal responsive fixture"
          description="Mobile modal converts to full-width page"
        />
        <AppModal visible title="Edit service" onCancel={() => undefined}>
          <p>Service configuration content</p>
        </AppModal>
      </PageContainer>
    );
  }

  if (drawerMode) {
    return (
      <PageContainer width="wide">
        <PageHeader
          title="Drawer responsive fixture"
          description="Mobile drawer becomes full width"
        />
        <AppDrawer visible size="lg" title="Service details" onCancel={() => undefined}>
          <p>Drawer detail content</p>
        </AppDrawer>
      </PageContainer>
    );
  }

  if (workbenchMode) {
    return (
      <div className="app-shell app-shell--vertical">
        <aside className="app-shell__sider" aria-label="Shell sidebar">
          Shell sidebar
        </aside>
        <div>
          <header className="app-shell__header" aria-label="Shell header">
            Shell header
          </header>
          <div className="app-shell__tabs" role="tablist" aria-label="Opened tabs">
            Shell tabs
          </div>
          <PageContainer width="workbench">
            <button
              type="button"
              className="ds-fullscreen-workbench__action"
              onClick={() => setWorkbenchOpen(true)}
            >
              Open workbench
            </button>
            <p>Original business context stays mounted underneath.</p>
          </PageContainer>
        </div>
        <FullscreenWorkbench
          open={workbenchOpen}
          onOpenChange={setWorkbenchOpen}
          title="Deploy template editor"
          exitLabel="Exit workbench"
          fullscreenLabel="Fullscreen"
          exitFullscreenLabel="Exit fullscreen"
          toolbar={
            <>
              <button type="button" className="ds-fullscreen-workbench__action">
                Validate
              </button>
              <button type="button" className="ds-fullscreen-workbench__action">
                Fit view
              </button>
            </>
          }
          footer={
            <button type="button" className="ds-fullscreen-workbench__action">
              Save draft
            </button>
          }
        >
          <div className="ds-fullscreen-workbench__body">
            <h3>Workflow steps</h3>
            <p>Canvas, validation and inspector stay mounted when exiting the workbench.</p>
            <button type="button" className="ds-fullscreen-workbench__action">
              Step 1 — Prepare package
            </button>
            <button type="button" className="ds-fullscreen-workbench__action">
              Step 2 — Restart service
            </button>
          </div>
        </FullscreenWorkbench>
      </div>
    );
  }

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Service catalog"
        description="Master-detail, detail sections and split workspace responsive fixture"
        eyebrow="Design System Layouts"
        status={<span className="ds-text-caption">3 services</span>}
        actions={
          <button type="button" className="ds-fullscreen-workbench__action">
            New service
          </button>
        }
      />
      <MasterDetailLayout
        masterTitle="Services"
        detailTitle="payment-api"
        selectedKey={selected}
        onSelectionChange={(key) => {
          if (key !== null) setSelected(String(key));
        }}
        master={renderServiceMaster}
        detail={
          <SplitWorkspace
            storageKey="ds-layout-fixture-split"
            labels={{ collapse: 'Collapse pane', expand: 'Expand pane', resize: 'Resize pane' }}
            start={{
              key: 'config',
              title: 'Configuration',
              defaultWidth: 240,
              minWidth: 180,
              maxWidth: 360,
              content: (
                <div>
                  <p>Replicas: 3</p>
                  <p>Image: registry/payment:1.4.2</p>
                  <p>Port: 8080</p>
                </div>
              ),
            }}
            main={
              <div>
                <h3>Manifest preview</h3>
                <p>apiVersion: apps/v1</p>
                <p>kind: Deployment</p>
                <p>name: payment-api</p>
                <p>namespace: prod</p>
              </div>
            }
            end={{
              key: 'inspector',
              title: 'Inspector',
              defaultWidth: 260,
              minWidth: 200,
              maxWidth: 360,
              content: (
                <div>
                  <p>Status: Running</p>
                  <p>Health: Healthy</p>
                  <p>Sync: Synced</p>
                </div>
              ),
            }}
          />
        }
      />
    </PageContainer>
  );
}
