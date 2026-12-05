import { describe, expect, it, beforeEach } from 'vitest';
import {
  buildOpenedPageTab,
  mergeOpenedTabsIntoState,
  orderOpenedTabs,
  selectAccessibleTabs,
} from '../../../../src/core/layout/layoutTabs';
import {
  DEFAULT_HOME_PATH,
  resolveDefaultAuthedPath,
  setShellHomePath,
} from '../../../../src/core/router/defaultPath';

describe('opened page tabs', () => {
  beforeEach(() => {
    localStorage.clear();
    setShellHomePath(DEFAULT_HOME_PATH);
  });

  it('drops tabs that are not plan-entitled or lack the page permission', () => {
    const tabs = [
      buildOpenedPageTab('/dashboard', 'Dashboard', { titleKey: 'dashboard.title' }),
      buildOpenedPageTab('/system/modules', 'Modules'),
      buildOpenedPageTab('/system/generator', 'Generator'),
      buildOpenedPageTab('/system/tenant', 'Tenants'),
    ];

    const accessible = selectAccessibleTabs(
      tabs,
      (path) => path !== '/system/generator' && path !== '/system/tenant',
    );

    expect(accessible.map((tab) => tab.path)).toEqual(['/dashboard', '/system/modules']);
  });

  it('keeps every tab when the session is plan-gated and permitted', () => {
    const tabs = [
      buildOpenedPageTab('/dashboard', 'Dashboard'),
      buildOpenedPageTab('/system/generator', 'Generator'),
    ];

    expect(selectAccessibleTabs(tabs, () => true)).toEqual(tabs);
  });

  it('supports a configurable homePath for pinned first tab and default landing path', () => {
    const home = '/business/workbench';
    const homeTab = buildOpenedPageTab(home, 'Workbench', {}, home);
    expect(homeTab.pinned).toBe(true);
    expect(homeTab.closable).toBe(false);

    const otherTab = buildOpenedPageTab('/dashboard', 'Dashboard', {}, home);
    expect(otherTab.pinned).toBe(false);
    expect(otherTab.closable).toBe(true);

    const ordered = orderOpenedTabs([otherTab, homeTab], home);
    expect(ordered[0]?.path).toBe(home);

    const merged = mergeOpenedTabsIntoState([], otherTab, 'Workbench', home);
    expect(merged[0]?.path).toBe(home);
    expect(merged[0]?.pinned).toBe(true);

    expect(resolveDefaultAuthedPath(true, '/system/user', home)).toBe(home);
  });
});
