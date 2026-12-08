import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { previewWithLocalBase } from '../../../scripts/business-overlay/rebuild-from-base.mjs';

test('previewWithLocalBase refuses targets outside ephemeral .tmp/ directories', () => {
  const prevCi = process.env.CI;
  const prevGha = process.env.GITHUB_ACTIONS;
  delete process.env.CI;
  delete process.env.GITHUB_ACTIONS;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-local-base-stub-'));
  fs.mkdirSync(path.join(tmpDir, 'backend'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'frontend'), { recursive: true });
  fs.writeFileSync(path.join(tmpDir, 'backend', 'go.mod'), 'module pantheon-base\n', 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'frontend', 'package.json'), '{"name":"base-fe"}\n', 'utf8');

  try {
    assert.throws(
      () =>
        previewWithLocalBase({
          opsRoot: process.cwd(),
          localBaseRoot: tmpDir,
          targetRoot: 'unsafe-non-tmp-target',
        }),
      /ephemeral \.tmp\/ directory/,
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevCi === undefined) delete process.env.CI;
    else process.env.CI = prevCi;
    if (prevGha === undefined) delete process.env.GITHUB_ACTIONS;
    else process.env.GITHUB_ACTIONS = prevGha;
  }
});

test('previewWithLocalBase refuses execution inside CI environments', () => {
  const prevCi = process.env.CI;
  process.env.CI = 'true';
  try {
    assert.throws(
      () =>
        previewWithLocalBase({
          opsRoot: process.cwd(),
          localBaseRoot: '../pantheon-base',
          targetRoot: path.join('.tmp', 'ci-forbidden'),
        }),
      /strictly forbidden in CI/,
    );
  } finally {
    if (prevCi === undefined) delete process.env.CI;
    else process.env.CI = prevCi;
  }
});
