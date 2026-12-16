import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const repoRoot = path.resolve(import.meta.dirname, '..', '..');
const script = path.join(repoRoot, 'scripts', 'check-shared-design-contract.mjs');

function write(root, relative, content) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, 'utf8');
}

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ops-shared-design-'));
  write(root, 'VERSION', '0.26.0\n');
  write(root, 'foundation-release.lock.json', JSON.stringify({
    releaseVersion: 'pantheon-base-v0.26.0',
    releaseLine: 'release/0.26',
    baseCommit: '0845e088589d51a555055302480b9f8f1e220be8',
    sharedPaths: {
      frontend: [
        'frontend/src/core',
        'frontend/config/design-token-baseline.json',
        'frontend/scripts/check-design-tokens.mjs',
        'frontend/scripts/check-frontend-architecture.mjs',
      ],
    },
  }, null, 2));
  for (const relative of [
    'frontend/src/core/theme/index.ts',
    'frontend/src/core/theme/theme.ts',
    'frontend/src/core/theme/colorMode.ts',
    'frontend/src/core/theme/utilities.css',
    'frontend/src/core/theme/tokens/index.ts',
    'frontend/src/core/theme/tokens/tokenSource.ts',
    'frontend/src/core/theme/tokens/tokens.generated.css',
    'frontend/config/design-token-baseline.json',
    'frontend/scripts/check-design-tokens.mjs',
    'frontend/scripts/check-frontend-architecture.mjs',
    'frontend/scripts/check-contrast.mjs',
    'frontend/scripts/generate-design-tokens.mjs',
  ]) {
    write(root, relative, '// fixture\n');
  }
  write(root, 'frontend/src/index.css', "@import './core/theme/tokens/tokens.generated.css';\n@import './core/theme/utilities.css';\n");
  write(root, 'frontend/package.json', JSON.stringify({
    scripts: {
      prebuild: 'npm run tokens:check && npm run check:design-tokens && npm run check:frontend-architecture',
      'tokens:check': 'node ./scripts/generate-design-tokens.mjs --check',
      'check:design-tokens': 'node ./scripts/check-design-tokens.mjs --strict',
      'check:frontend-architecture': 'node ./scripts/check-frontend-architecture.mjs',
    },
  }, null, 2));
  write(root, 'business-overlay.json', JSON.stringify({
    schemaVersion: 1,
    businessPaths: ['frontend/src/modules/business'],
    repositoryOverlayPaths: ['.harness'],
  }, null, 2));
  write(root, 'frontend/src/modules/business/demo/Demo.css', '.demo { color: var(--ds-text-primary); }\n');
  return root;
}

function run(root) {
  return spawnSync(process.execPath, [script, '--root', root], {
    cwd: repoRoot,
    encoding: 'utf8',
    windowsHide: true,
  });
}

test('shared design contract gate accepts a valid Ops tree', () => {
  const root = fixture();
  try {
    const result = run(root);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.match(result.stdout, /Ops shared design contract check passed/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('shared design contract gate rejects legacy directories, global tokens and lock/version mismatch', () => {
  const root = fixture();
  try {
    write(root, 'VERSION', '0.25.0\n');
    write(root, ['frontend', ['src', ['design', 'system'].join('-')].join('/'), 'index.ts'].join('/'), 'export {};\n');
    write(root, 'frontend/src/modules/business/demo/Demo.css', '.demo { --ds-fake: #fff; color: var(--text-primary); }\n');
    const result = run(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /\[version-lock-mismatch\]/);
    assert.match(result.stderr, /\[legacy-directory-removed\]/);
    assert.match(result.stderr, /\[global-token-declaration\]/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('shared design contract gate rejects business theme bypass and inline canonical token injection', () => {
  const root = fixture();
  try {
    write(root, 'frontend/src/modules/business/demo/Demo.tsx', [
      'const theme = document.documentElement.dataset.pantheonTheme;',
      "document.documentElement.dataset['colorMode'] = 'dark';",
      "const style = { '--ds-fake': '#fff' };",
      "document.documentElement.style.setProperty('--p-space-1', '4px');",
      'export { theme, style };',
      '',
    ].join('\n'));
    const result = run(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /\[business-theme-bypass\]/);
    assert.match(result.stderr, /\[global-token-declaration\].*--ds-fake/u);
    assert.match(result.stderr, /\[global-token-declaration\].*--p-space-1/u);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('shared design contract gate rejects overlay design claims, broken import order and missing prebuild gate', () => {
  const root = fixture();
  try {
    write(root, 'frontend/src/index.css', "@import './core/theme/utilities.css';\n@import './core/theme/tokens/tokens.generated.css';\n");
    write(root, 'business-overlay.json', JSON.stringify({
      schemaVersion: 1,
      businessPaths: ['frontend/src/modules/business'],
      repositoryOverlayPaths: ['frontend/src/core/theme'],
    }, null, 2));
    write(root, 'frontend/package.json', JSON.stringify({
      scripts: {
        prebuild: 'npm run tokens:check',
        'tokens:check': 'node ./scripts/generate-design-tokens.mjs --check',
        'check:design-tokens': 'node ./scripts/check-design-tokens.mjs --strict',
        'check:frontend-architecture': 'node ./scripts/check-frontend-architecture.mjs',
      },
    }, null, 2));
    const result = run(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /\[theme-import-order\]/);
    assert.match(result.stderr, /\[prebuild-design-gate\]/);
    assert.match(result.stderr, /\[overlay-claims-base-design\]/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
