import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

class InputError extends Error {}

function requireInput(valid, field) {
  if (!valid) throw new InputError(field);
}

function shape(value, keys, field) {
  requireInput(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)), field);
}

const ids = ['tenantId', 'businessScopeId', 'environmentId', 'harborId', 'nacosId', 'clusterId'];
const names = ['project', 'pullRobot', 'namespace', 'serviceAccount', 'secret', 'nacosSpace', 'group', 'reader', 'publisher'];
const dnsLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;
const alias = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/u;

function validateTarget(target, field) {
  shape(target, ids, field);
  for (const key of ids) {
    requireInput(Number.isSafeInteger(target[key]) && target[key] > 0, field + '.' + key);
  }
}

function actions(n) {
  return [
    ['harborProject', [n.project], []],
    ['pullRobot', [n.project, n.pullRobot, 'pull-only'], ['harborProject']],
    ['namespace', [n.namespace], []],
    ['serviceAccount', [n.namespace, n.serviceAccount], ['namespace']],
    ['pullSecret', [n.namespace, n.secret, n.project, n.pullRobot], ['namespace', 'pullRobot']],
    ['attachSecret', [n.namespace, n.serviceAccount, n.secret], ['serviceAccount', 'pullSecret']],
    ['nacosSpace', [n.nacosSpace], []],
    ['nacosReader', [n.nacosSpace, n.group, n.reader, 'read-only'], ['nacosSpace']],
    ['nacosPublisher', [n.nacosSpace, n.group, n.publisher, 'publish'], ['nacosSpace']],
  ];
}

function compareFact(fact, expected, key) {
  if (fact === undefined) return 'unknown';
  const present = fact?.state === 'present';
  shape(fact, present ? ['state', 'binding', 'authorized'] : ['state'], key);
  if (!present) {
    requireInput(['absent', 'unknown'].includes(fact.state), key);
    return fact.state === 'absent' ? 'create' : 'unknown';
  }
  requireInput(typeof fact.authorized === 'boolean' && Array.isArray(fact.binding) &&
    fact.binding.length === expected.length && fact.binding.every(item => typeof item === 'string'), key);
  if (!fact.authorized) return 'unauthorized';
  return expected.every((item, i) => fact.binding[i] === item) ? 'reuse' : 'conflict';
}

export function preview(plan, inventory) {
  shape(plan, ['version', 'target', 'names'], 'plan');
  shape(inventory, ['version', 'target', 'names', 'facts'], 'inventory');
  requireInput(plan.version === 1 && inventory.version === 1, 'version');
  validateTarget(plan.target, 'plan.target');
  validateTarget(inventory.target, 'inventory.target');
  for (const key of ids) requireInput(plan.target[key] === inventory.target[key], 'target.' + key);
  shape(plan.names, names, 'names');
  shape(inventory.names, names, 'inventory.names');
  for (const key of names) {
    requireInput(plan.names[key] === inventory.names[key], 'inventory.names.' + key);
    const rule = ['project', 'namespace', 'serviceAccount', 'secret'].includes(key) ? dnsLabel : alias;
    requireInput(typeof plan.names[key] === 'string' && rule.test(plan.names[key]), 'names.' + key);
  }
  requireInput(plan.names.reader !== plan.names.publisher, 'names.publisher');
  const specs = actions(plan.names);
  const facts = inventory.facts;
  requireInput(facts && typeof facts === 'object' && !Array.isArray(facts) &&
    Object.keys(facts).every(key => specs.some(([id]) => id === key)), 'facts');
  const steps = [];
  const statuses = new Map();
  for (const [id, binding, dependencies] of specs) {
    const decision = compareFact(facts[id], binding, id);
    const blockedBy = dependencies.filter(key => !['create', 'reuse'].includes(statuses.get(key)));
    const inconsistent = decision === 'reuse' && dependencies.some(key => statuses.get(key) === 'create');
    const status = blockedBy.length ? 'blocked' : inconsistent ? 'inconsistent' : decision;
    statuses.set(id, status);
    steps.push({ id, binding, dependencies, decision, status, blockedBy });
  }
  return {
    version: 1, target: plan.target, offline: true, verified: false,
    blocked: steps.some(step => !['create', 'reuse'].includes(step.status)),
    steps,
    pendingChecks: ['authorization', 'dnsAndTrust', 'imagePull', 'configurationRead', 'crossScopeDenial'],
  };
}

export function parseDocument(text) {
  const value = JSON.parse(text);
  // Syntax is already validated. Inspect key tokens before accepting last-write-wins data.
  const objects = [];
  for (const [token] of text.matchAll(/[{}]|"(?:[^"\\]|\\.)*"\s*:?/gu)) {
    if (token === '{') objects.push(new Set());
    else if (token === '}') objects.pop();
    else if (token.endsWith(':')) {
      const key = JSON.parse(token.slice(0, -1));
      const fields = objects.at(-1);
      requireInput(!fields.has(key), 'duplicateKey');
      fields.add(key);
    }
  }
  return value;
}

export function localPath(file) {
  const remote = /^[\\/]{2}/u;
  requireInput(!remote.test(file) && !remote.test(resolve(file)), 'localFileRequired');
  return resolve(file);
}

function load(file) {
  return parseDocument(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file)));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    requireInput(process.argv.length === 4, 'usage');
    const [plan, inventory] = process.argv.slice(2).map(localPath);
    const result = preview(load(plan), load(inventory));
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.blocked ? 2 : 0;
  } catch (error) {
    // Never forward filesystem paths, JSON snippets or untrusted property names.
    const field = error instanceof InputError ? error.message : 'fileOrJson';
    console.error(JSON.stringify({ error: 'invalidInput', field }));
    process.exitCode = 1;
  }
}
