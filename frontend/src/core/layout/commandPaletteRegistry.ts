import type React from 'react';
import type { TFunction } from 'i18next';

export interface CommandPaletteItem {
  key: string;
  title: string;
  subtitle: string;
  section: string;
  searchText: string;
  icon?: React.ReactNode;
  run: () => void;
}

export interface CommandPaletteContext {
  query: string;
  navigate: (path: string) => void;
  t: TFunction;
}

export type CommandPaletteProvider = (ctx: CommandPaletteContext) => CommandPaletteItem[];

const providers = new Map<string, CommandPaletteProvider>();
const listeners = new Set<() => void>();
let snapshotVersion = 0;
let cachedProviders: CommandPaletteProvider[] = [];

function emitChange() {
  snapshotVersion += 1;
  cachedProviders = [...providers.values()];
  listeners.forEach((listener) => listener());
}

/**
 * Register an external command palette provider (e.g. from business modules).
 * Returns a disposer function to unregister the provider.
 */
export function registerCommandPaletteProvider(
  id: string,
  provider: CommandPaletteProvider,
): () => void {
  const trimmedId = id.trim();
  if (!trimmedId) {
    throw new Error('Command palette provider id is required.');
  }
  providers.set(trimmedId, provider);
  emitChange();
  return () => {
    if (providers.get(trimmedId) === provider) {
      providers.delete(trimmedId);
      emitChange();
    }
  };
}

export function getRegisteredCommandPaletteProviders(): CommandPaletteProvider[] {
  return cachedProviders;
}

export function subscribeCommandPaletteProviders(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getCommandPaletteRegistryVersion(): number {
  return snapshotVersion;
}

export function clearCommandPaletteProviders(): void {
  if (providers.size === 0) {
    return;
  }
  providers.clear();
  emitChange();
}
