import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  deriveSlicePlan,
  parseEnvFileInMemory,
  redactSecrets,
  resolveNpmCommand,
} from '../../scripts/verify-slice.mjs';

test('deriveSlicePlan maps business/deploy edits to Go race, i18n audit, build, and real-backend smoke', () => {
  const root = process.cwd();
  const plan = deriveSlicePlan({
    root,
    repoKind: 'pantheon-ops',
    changedFiles: [
      'backend/modules/business/deploy/deploy_service.go',
      'frontend/src/modules/business/deploy/task/DeployTaskList.tsx',
    ],
  });

  assert.equal(plan.requiresIsolatedStack, true);
  assert.ok(plan.goPackages.includes('./modules/business/deploy/...'));
  assert.ok(plan.frontendScripts.includes('audit:i18n-locales'));
  assert.ok(plan.frontendScripts.includes('test:unit'));
  assert.ok(plan.frontendScripts.includes('build'));
  assert.ok(plan.smokeSuites.includes('test:smoke:business:deploy:api'));
  assert.ok(plan.smokeSuites.includes('test:smoke:business:deploy'));
  assert.ok(plan.staticRootScripts.includes('check:harness-permission-contract'));
});

test('deriveSlicePlan maps module governance edits to its Go race package and real-backend smoke', () => {
  const root = process.cwd();
  const plan = deriveSlicePlan({
    root,
    repoKind: 'pantheon-ops',
    changedFiles: [
      'backend/modules/business/modulegovernance/service.go',
      'frontend/src/modules/business/modulegovernance/ModuleGovernancePage.tsx',
    ],
    scope: 'modulegovernance',
  });

  assert.equal(plan.requiresIsolatedStack, true);
  assert.ok(plan.goPackages.includes('./modules/business/modulegovernance/...'));
  assert.ok(plan.smokeSuites.includes('test:smoke:business:module-governance'));
});

test('deriveSlicePlan maps applications rename without referencing deleted service package or smoke script', () => {
  const root = process.cwd();
  const plan = deriveSlicePlan({
    root,
    repoKind: 'pantheon-ops',
    changedFiles: [
      'backend/modules/business/service/capability.go',
      'backend/modules/business/applications/capability.go',
      'frontend/src/modules/business/applications/ServiceCatalog.tsx',
    ],
  });
  assert.ok(plan.goPackages.includes('./modules/business/applications/...'));
  assert.ok(!plan.goPackages.includes('./modules/business/service/...'));
  assert.ok(plan.smokeSuites.includes('test:smoke:business:applications'));
  assert.ok(!plan.smokeSuites.includes('test:smoke:business:service'));
});

test('deriveSlicePlan skips isolated runtime stack for pure documentation edits', () => {
  const root = process.cwd();
  const plan = deriveSlicePlan({
    root,
    repoKind: 'pantheon-ops',
    changedFiles: ['docs/README.md', '.harness/STATUS.md'],
  });

  assert.equal(plan.requiresIsolatedStack, false);
  assert.deepEqual(plan.goPackages, []);
  assert.deepEqual(plan.smokeSuites, []);
});

test('parseEnvFileInMemory extracts secrets for redaction without leaking plaintext', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-slice-env-'));
  const envFile = path.join(tmpDir, '.env.local');
  fs.writeFileSync(
    envFile,
    'PANTHEON_DEPLOY_CREDENTIAL_KEY="super_secret_aes_value_123"\nNORMAL_FLAG=true\n',
    'utf8',
  );
  try {
    const { envVars, secretValues } = parseEnvFileInMemory(envFile);
    assert.equal(envVars.NORMAL_FLAG, 'true');
    assert.equal(secretValues.length, 1);
    const scrubbed = redactSecrets('failed with key super_secret_aes_value_123 in log', secretValues);
    assert.doesNotMatch(scrubbed, /super_secret_aes_value_123/);
    assert.match(scrubbed, /\[REDACTED\]/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('resolveNpmCommand avoids .cmd shim when npm-cli.js sits next to node executable', () => {
  const npmCmd = resolveNpmCommand(['run', 'test:scripts']);
  if (fs.existsSync(path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'))) {
    assert.equal(npmCmd.command, process.execPath);
    assert.match(npmCmd.args[0], /npm-cli\.js$/);
  }
});
