import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const advisory = 'GHSA-fjhj-hvgg-j937';
const moduleName = 'go.opentelemetry.io/otel/exporters/otlp/otlptrace';
const expiry = '2027-01-13';
const only = (items) => Array.isArray(items) && items.length === 1 ? items[0] : undefined;

// OSV omits the upper bound from SEMVER events for the parent module.
// Never apply this to otlptracehttp, another version, or a mixed report.
export function eligible(report, now = Date.now()) {
  const result = only(report.results);
  const entry = only(result?.packages);
  const group = only(entry?.groups);
  const vuln = only(entry?.vulnerabilities);
  const affected = only(vuln?.affected?.filter(a => a.package?.name === moduleName));
  return now < Date.parse(expiry) &&
    result?.source?.type === 'lockfile' &&
    resolve(result.source.path) === resolve('backend/go.mod') &&
    entry?.package?.ecosystem === 'Go' && entry.package.name === moduleName &&
    entry.package.version === '1.48.0' &&
    only(group?.ids) === advisory && !('experimental_analysis' in group) &&
    vuln?.id === advisory && affected?.package.ecosystem === 'Go' &&
    affected.database_specific?.last_known_affected_version_range === '< 1.3.0';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = JSON.parse(readFileSync('security-reports/osv-scanner.json', 'utf8'));
  if (!eligible(report)) process.exit(1);
  const reason = moduleName + ' 1.48.0 outside advisory range < 1.3.0';
  writeFileSync('backend/osv-scanner.toml', [
    '[[IgnoredVulns]]', 'id = "' + advisory + '"', 'ignoreUntil = ' + expiry,
    'reason = "' + reason + '"', '',
  ].join('\n'), { flag: 'wx' });
  console.log('::notice::' + advisory + ' until ' + expiry + ' UTC: ' + reason);
}
