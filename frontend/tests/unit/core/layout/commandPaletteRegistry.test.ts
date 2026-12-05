import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearCommandPaletteProviders,
  getCommandPaletteRegistryVersion,
  getRegisteredCommandPaletteProviders,
  registerCommandPaletteProvider,
  subscribeCommandPaletteProviders,
} from '../../../../src/core/layout/commandPaletteRegistry';

afterEach(() => {
  clearCommandPaletteProviders();
});

describe('commandPaletteRegistry', () => {
  it('registers, notifies subscribers, and unregisters providers cleanly', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeCommandPaletteProviders(listener);
    const initialVersion = getCommandPaletteRegistryVersion();

    const dispose = registerCommandPaletteProvider('ops-alerts', ({ navigate }) => [
      {
        key: 'ops-alert-1',
        title: 'Open Alerts',
        subtitle: '/business/alerts',
        section: 'Operations',
        searchText: 'alerts',
        run: () => navigate('/business/alerts'),
      },
    ]);

    expect(getRegisteredCommandPaletteProviders()).toHaveLength(1);
    expect(getCommandPaletteRegistryVersion()).toBeGreaterThan(initialVersion);
    expect(listener).toHaveBeenCalledTimes(1);

    dispose();
    expect(getRegisteredCommandPaletteProviders()).toHaveLength(0);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });
});
