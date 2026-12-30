import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { localPath, parseDocument, preview } from '../../scripts/environment-plan.mjs';

test('reject network paths before file access, including mixed separators', () => {
  for (const path of ['//server/share', '\\\\host\\share', '/\\host/share', '\\\\?\\UNC\\host']) {
    assert.throws(() => localPath(path), /localFileRequired/);
  }
});

test('reject duplicate keys including nested or escaped identities', () => {
  for (const text of [
    '{"tenantId":2,"tenantId":1}',
    '{"facts":{"a":{"authorized":false,"authoriz\\u0065d":true}}}',
    '[{"id":1,"id":2}]',
  ]) assert.throws(() => parseDocument(text), /duplicateKey/);
  const valid = '{"a":{"id":1},"b":{"id":2},"note":"{\\"id\\":1}"}';
  assert.deepEqual(parseDocument(valid), JSON.parse(valid));
});

const dir = '.harness/tasks/2026-12-30-ops-delivery-001/';
const read = name => JSON.parse(readFileSync(dir + name + '.json', 'utf8'));
const plan = read('plan');
const inventory = read('inventory');
const step = (result, id) => result.steps.find(item => item.id === id);
const existing = (...binding) => ({ state: 'present', binding, authorized: true });

test('offline plan is deterministic, ordered, non-mutating and never verified', () => {
  const result = preview(plan, inventory);
  assert.deepEqual(result, preview(read('plan'), read('inventory')));
  assert.equal(result.verified, false);
  assert.equal(result.blocked, false);
  assert.equal(result.steps.length, 9);
  assert.equal(result.steps.filter(item => item.status === 'reuse').length, 2);
  const seen = new Set();
  for (const item of result.steps) {
    assert.ok(item.dependencies.every(key => seen.has(key)));
    seen.add(item.id);
  }
  const live = read('inventory');
  for (const item of result.steps) live.facts[item.id] = existing(...item.binding);
  assert.ok(preview(plan, live).steps.every(item => item.status === 'reuse'));
});

test('tenant, project, environment, provider and resource identities must match', () => {
  for (const key of Object.keys(plan.target)) {
    const input = read('inventory');
    input.target[key]++;
    assert.throws(() => preview(plan, input), /target/);
  }
  const input = read('inventory');
  input.names.namespace = 'other';
  assert.throws(() => preview(plan, input), /inventory.names/);
});

test('unknown and unauthorized facts block dependents, independent checks remain visible', () => {
  const input = read('inventory');
  delete input.facts.harborProject;
  input.facts.namespace.authorized = false;
  const result = preview(plan, input);
  assert.equal(result.blocked, true);
  assert.equal(step(result, 'harborProject').status, 'unknown');
  assert.equal(step(result, 'namespace').status, 'unauthorized');
  assert.deepEqual(step(result, 'pullSecret').blockedBy, ['namespace', 'pullRobot']);
  assert.equal(step(result, 'attachSecret').status, 'blocked');
  assert.equal(step(result, 'nacosReader').status, 'create');
});

test('mismatched roles, wrong target and inconsistent child inventory cannot be reused', () => {
  const input = read('inventory');
  input.facts.pullRobot = existing('orders-prod', 'orders-pull', 'push');
  input.facts.serviceAccount = existing('another', 'orders');
  input.facts.nacosReader = existing('orders-prod', 'ORDERS', 'orders-runtime', 'read-only');
  const result = preview(plan, input);
  assert.equal(step(result, 'pullRobot').status, 'conflict');
  assert.equal(step(result, 'serviceAccount').status, 'conflict');
  assert.equal(step(result, 'nacosReader').status, 'inconsistent');
  assert.equal(result.blocked, true);
});

test('reject unsafe IDs, invalid namespaces, shared accounts and extra credential fields', () => {
  for (const mutate of [
    p => p.target.tenantId = Number.MAX_SAFE_INTEGER + 1,
    p => p.names.namespace = 'Bad Name',
    p => p.names.reader = p.names.publisher,
    p => p.secretValue = 'invalid',
    p => p.version = 2,
  ]) {
    const input = read('plan');
    mutate(input);
    assert.throws(() => preview(input, { ...input, facts: inventory.facts }));
  }
  assert.throws(() => preview(plan, { ...inventory, facts: { namespace: { state: 'absent', value: 'invalid' } } }));
});

test('CLI emits JSON and does not echo unknown input paths on errors', () => {
  const run = file => spawnSync(process.execPath, ['scripts/environment-plan.mjs', dir + 'plan.json', file],
    { encoding: 'utf8', windowsHide: true });
  const ok = run(dir + 'inventory.json');
  assert.equal(ok.status, 0);
  assert.deepEqual(JSON.parse(ok.stdout), preview(plan, inventory));
  const bad = run('invalid-private-path');
  assert.equal(bad.status, 1);
  assert.equal(bad.stdout, '');
  assert.equal(JSON.parse(bad.stderr).error, 'invalidInput');
  assert.doesNotMatch(bad.stderr, /invalid-private-path/);
});
