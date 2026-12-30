import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import type { CommandPaletteContext } from '@duanxldragon/pantheon-base-ui';
import { buildOpsCommandPaletteItems } from '@/modules/business/shared/opsCommandPalette';
import zhFallback from '@/i18n/resources/business/zh-CN';
import enFallback from '@/i18n/resources/business/en-US';
import jaFallback from '@/i18n/resources/business/ja-JP';
import koFallback from '@/i18n/resources/business/ko-KR';
import frFallback from '@/i18n/resources/business/fr-FR';

const LOCALES = ['zh-CN', 'en-US', 'ja-JP', 'ko-KR', 'fr-FR'] as const;

const EXPECTED_KEYS = [
  'business.cicd.argocd.detail.openK8sWorkload',
  'business.commandPalette.entity.cluster',
  'business.commandPalette.subtitle.workloads',
  'business.k8s.install.field.version',
  'business.k8s.oidc.permission.update',
  'business.k8s.oidc.permission.view',
  'business.k8s.rbac.createGrantTitle',
  'business.k8s.rbac.permission.approve',
  'business.k8s.rbac.permission.create',
  'business.k8s.rbac.permission.reconcile',
  'business.k8s.rbac.permission.revoke',
  'business.k8s.rbac.permission.update',
  'business.k8s.rbac.permission.view',
  'business.k8s.rbac.revokeConfirm',
  'business.k8s.rbac.tab.grants',
  'business.observability.alertCenter.eventDetail.openK8s',
  'business.ops.commandPalette.kindCluster',
  'operations.k8s.cluster.menu',
] as const;

const FALLBACKS: Record<(typeof LOCALES)[number], Record<string, string>> = {
  'zh-CN': zhFallback,
  'en-US': enFallback,
  'ja-JP': jaFallback,
  'ko-KR': koFallback,
  'fr-FR': frFallback,
};

const here = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(here, '..', '..', '..', '..');
const repoRoot = path.resolve(frontendRoot, '..');
const LOCALE_DIRS = ['k8s/locales', 'observability/locales', 'shared/locales', 'v12locales'];
const K8S_SHORT = /\bK8s\b/;

function readSourceLocale(locale: (typeof LOCALES)[number]): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const rel of LOCALE_DIRS) {
    const file = path.join(frontendRoot, 'src', 'modules', 'business', rel, `${locale}.json`);
    Object.assign(merged, JSON.parse(fs.readFileSync(file, 'utf8')));
  }
  return merged;
}

describe('KUB-01-01 official Kubernetes display name', () => {
  const snapshot = JSON.parse(
    fs.readFileSync(
      path.join(repoRoot, 'backend', 'modules', 'system', 'i18n', 'builtin_locale_resources.json'),
      'utf8',
    ),
  ) as Record<string, Record<string, string>>;

  it('keeps all 18 translation keys and uses Kubernetes in source, fallback and snapshot across 5 locales', () => {
    for (const locale of LOCALES) {
      const source = readSourceLocale(locale);
      for (const key of EXPECTED_KEYS) {
        expect(source[key], `${locale} source ${key}`).toBeTruthy();
        expect(source[key]).not.toMatch(K8S_SHORT);
        expect(FALLBACKS[locale][key], `${locale} fallback ${key}`).toBe(source[key]);
        expect(snapshot[locale]?.[key], `${locale} snapshot ${key}`).toBe(source[key]);
      }
    }
  });

  it('preserves translation keys containing K8s and menu/route/permission identifiers verbatim', () => {
    expect(EXPECTED_KEYS).toContain('business.observability.alertCenter.eventDetail.openK8s');
    expect(EXPECTED_KEYS).toContain('business.cicd.argocd.detail.openK8sWorkload');
    expect(zhFallback['business.observability.alertCenter.eventDetail.openK8s']).toContain('Kubernetes');
    expect(zhFallback['business.k8s.rbac.permission.view']).toContain('Kubernetes');
  });

  it('keeps command palette Kubernetes title and k8s keyword search with unchanged route target', () => {
    const navigate = vi.fn();
    const t = (key: string) => (zhFallback as Record<string, string>)[key] ?? key;
    const items = buildOpsCommandPaletteItems({ query: '', navigate, t } as unknown as CommandPaletteContext);
    const clusterNav = items.find((item) => item.key === 'ops.nav.clusters');
    expect(clusterNav).toBeTruthy();
    expect(clusterNav!.title).toBe('Kubernetes 集群');
    expect(clusterNav!.searchText).toContain('k8s');
    expect(clusterNav!.title).not.toMatch(K8S_SHORT);
    clusterNav!.run();
    expect(navigate).toHaveBeenCalledWith('/business/k8s/cluster');
  });
});
