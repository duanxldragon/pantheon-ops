import assert from 'node:assert/strict';
import test from 'node:test';
import { eligible } from '../../scripts/osv-otlptrace-exception.mjs';

test('OSV exception only covers the single affected-range mismatch before expiry', () => {
  const id = 'GHSA-fjhj-hvgg-j937';
  const pkg = { name: 'go.opentelemetry.io/otel/exporters/otlp/otlptrace', version: '1.48.0', ecosystem: 'Go' };
  const affected = { package: { ...pkg }, database_specific: { last_known_affected_version_range: '< 1.3.0' } };
  const entry = { package: pkg, groups: [{ ids: [id] }], vulnerabilities: [{ id, affected: [affected] }] };
  const result = { source: { type: 'lockfile', path: 'backend/go.mod' }, packages: [entry] };
  const report = { results: [result] };
  const expiry = Date.parse('2027-01-13T00:00:00Z');
  assert.equal(eligible(report, expiry - 1), true);
  assert.equal(eligible(report, expiry), false);
  for (const change of [
    r => r.results.push(result),
    r => r.results[0].source.path = 'other/backend/go.mod',
    r => r.results[0].packages.push(entry),
    r => r.results[0].packages[0].package.name += '/otlptracehttp',
    r => r.results[0].packages[0].package.version = '1.2.0',
    r => r.results[0].packages[0].groups[0].ids.push('other'),
    r => r.results[0].packages[0].groups[0].experimental_analysis = { called: true },
    r => r.results[0].packages[0].vulnerabilities[0].id = 'other',
    r => r.results[0].packages[0].vulnerabilities[0].affected[0].database_specific = {},
  ]) {
    const copy = structuredClone(report);
    change(copy);
    assert.equal(eligible(copy, expiry - 1), false);
  }
});
