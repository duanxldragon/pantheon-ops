import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const checker = path.join(repo, 'scripts', 'harness', 'check-module-governance.mjs');

function fixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pantheon-module-governance-'));
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  return root;
}

function run(root) {
  try {
    execFileSync(process.execPath, [checker, '--root', root, '--strict'], {
      cwd: repo,
      encoding: 'utf8',
      stdio: 'pipe',
    });
    return { passed: true, output: '' };
  } catch (error) {
    return { passed: false, output: `${error.stdout ?? ''}${error.stderr ?? ''}` };
  }
}

function baseOverlay(extra = {}) {
  return JSON.stringify(
    {
      schemaVersion: 1,
      businessPaths: ['backend/modules/business/modulegovernance'],
      components: [],
      businessMigrations: [],
      ...extra,
    },
    null,
    2,
  );
}

test('fails when a business module directory is not registered in the overlay', () => {
  const root = fixture({
    'business-overlay.json': baseOverlay(),
    'backend/modules/business/cmdb/host/host.go': 'package host\n',
  });
  const result = run(root);
  assert.equal(result.passed, false);
  assert.match(result.output, /backend\/modules\/business\/cmdb: business module directory is not registered/);
});

test('fails when a business migration lacks a down pair or overlay registration', () => {
  const root = fixture({
    'business-overlay.json': baseOverlay({
      businessMigrations: ['backend/modules/business/modulegovernance/migrations/000061_ops.up.sql'],
    }),
    'backend/modules/business/modulegovernance/migrations/000061_ops.up.sql': 'SELECT 1;\n',
    'backend/modules/business/modulegovernance/migrations/000062_extra.up.sql': 'SELECT 1;\n',
  });
  const result = run(root);
  assert.equal(result.passed, false);
  assert.match(result.output, /paired \.up\.sql and \.down\.sql/);
  assert.match(result.output, /000062_extra\.up\.sql: business migration is not registered/);
});

test('fails when overlay components drift from either registry', () => {
  const root = fixture({
    'business-overlay.json': baseOverlay({
      components: [{ key: 'business/cmdb/NewPage' }],
    }),
    'frontend/src/core/router/businessOverlayComponentRegistry.ts': "export const keys = ['business/cmdb/OldPage'];\n",
    'backend/modules/system/iam/menu/business_overlay_component_registry.go': 'package menu\nvar keys = map[string]struct{}{"business/cmdb/NewPage": {}}\n',
  });
  const result = run(root);
  assert.equal(result.passed, false);
  assert.match(result.output, /missing from frontend businessOverlayComponentRegistry\.ts/);
});

test('fails when catalog module directories are missing or Base-owned paths are claimed', () => {
  const root = fixture({
    'business-overlay.json': baseOverlay({
      businessPaths: ['backend/modules/business/modulegovernance', 'backend/modules/system/iam'],
    }),
    'backend/modules/business/modulegovernance/catalog.go':
      'package modulegovernance\nvar catalog = []ModuleDescriptor{{ID: "business.ghost"}}\n',
  });
  const result = run(root);
  assert.equal(result.passed, false);
  assert.match(result.output, /Ops must not claim Base-owned path/);
  assert.match(result.output, /module business\.ghost has no directory/);
});

test('fails when a background Start(ctx) has no Stop or Shutdown method', () => {
  const root = fixture({
    'business-overlay.json': baseOverlay(),
    'backend/modules/business/modulegovernance/leak.go':
      'package modulegovernance\nimport "context"\nfunc (x *T) Start(ctx context.Context) { go x.loop(ctx) }\n',
  });
  const result = run(root);
  assert.equal(result.passed, false);
  assert.match(result.output, /background Start\(ctx\) has no Stop\/Shutdown/);
});

test('fails when a visible catalog module is missing from the frontend route guard mapping', () => {
  const root = fixture({
    'business-overlay.json': baseOverlay({
      businessPaths: ['backend/modules/business/modulegovernance', 'backend/modules/business/ghost'],
    }),
    'backend/modules/business/modulegovernance/catalog.go':
      'package modulegovernance\nvar catalog = []ModuleDescriptor{\n\t{\n\t\tID: "business.ghost",\n\t\tVisible: true,\n\t},\n}\n',
    'backend/modules/business/modulegovernance/ghost/.keep': '',
    'frontend/src/modules/business/modulegovernance/routeGuardState.ts':
      "export const ROUTE_MODULE_PREFIXES = [['business/other', 'business.other']];\n",
    'backend/modules/business/opsinit/opsinit.go':
      'package opsinit\nfunc init() { _ = hideDisabledModuleMenus }\n',
  });
  const result = run(root);
  assert.equal(result.passed, false);
  assert.match(result.output, /routeGuardState\.ts: visible catalog module business\.ghost is missing/);
});

test('fails when opsinit does not hide disabled module menus at startup', () => {
  const root = fixture({
    'business-overlay.json': baseOverlay({
      businessPaths: ['backend/modules/business/modulegovernance', 'backend/modules/business/opsinit'],
    }),
    'backend/modules/business/opsinit/opsinit.go': 'package opsinit\nfunc init() {}\n',
  });
  const result = run(root);
  assert.equal(result.passed, false);
  assert.match(result.output, /opsinit\.go: disabled module menus are not hidden/);
});

test('passes a clean fixture with registered module, paired migrations and Stop method', () => {
  const root = fixture({
    'business-overlay.json': baseOverlay({
      components: [{ key: 'business/modulegovernance/Page' }],
      businessMigrations: [
        'backend/modules/business/modulegovernance/migrations/000061_ops.up.sql',
        'backend/modules/business/modulegovernance/migrations/000061_ops.down.sql',
      ],
    }),
    'backend/modules/business/modulegovernance/migrations/000061_ops.up.sql': 'SELECT 1;\n',
    'backend/modules/business/modulegovernance/migrations/000061_ops.down.sql': 'SELECT 1;\n',
    'backend/modules/business/modulegovernance/catalog.go':
      'package modulegovernance\nvar catalog = []ModuleDescriptor{{ID: "business.modulegovernance"}}\n',
    'backend/modules/business/modulegovernance/loop.go':
      'package modulegovernance\nimport "context"\nfunc (x *T) Start(ctx context.Context) {}\nfunc (x *T) Stop() {}\n',
    'frontend/src/core/router/businessOverlayComponentRegistry.ts': "export const keys = ['business/modulegovernance/Page'];\n",
    'backend/modules/system/iam/menu/business_overlay_component_registry.go':
      'package menu\nvar keys = map[string]struct{}{"business/modulegovernance/Page": {}}\n',
  });
  const result = run(root);
  assert.equal(result.passed, true, result.output);
});
