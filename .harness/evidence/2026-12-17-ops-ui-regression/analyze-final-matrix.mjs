import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const manifestPath = path.join(repoRoot, '.harness/evidence/2026-12-17-ops-ui-regression/screenshots/manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const records = manifest.records;
const pages = [...new Set(records.map((r) => r.page))];
const states = ['loading', 'empty', 'normal', 'large', 'long', 'error', 'forbidden', 'partial'];
const viewports = ['1920x1080', '1440x900', '1024x768', '390x844'];
const issues = records.filter((r) => r.error || (r.overflowX ?? 0) > 1 || (r.pageErrors?.length ?? 0) > 0);
const consoleIssueRecords = records.filter((r) => (r.consoleErrors?.length ?? 0) > 0);
const expectedCombos = [];
for (const page of pages) {
  for (const state of states) expectedCombos.push({ page, state, mode: 'light', viewport: '1440x900' });
  for (const mode of ['light', 'dark']) {
    for (const viewport of viewports) {
      if (mode === 'light' && viewport === '1440x900') continue;
      expectedCombos.push({ page, state: 'normal', mode, viewport });
    }
  }
}
const actual = new Set(records.map((r) => `${r.page}|${r.state}|${r.mode}|${r.viewport}`));
const missing = expectedCombos.filter((c) => !actual.has(`${c.page}|${c.state}|${c.mode}|${c.viewport}`));
const dataSources = {};
for (const r of records) {
  const key = `${r.page}:${r.dataSource}`;
  dataSources[key] = (dataSources[key] ?? 0) + 1;
}
console.log(JSON.stringify({
  generatedAt: manifest.generatedAt,
  records: records.length,
  pages: pages.length,
  pageIds: pages,
  states,
  viewports,
  filesOnDisk: records.filter((r) => fs.existsSync(path.join(repoRoot, '.harness/evidence/2026-12-17-ops-ui-regression/screenshots', r.file))).length,
  failures: manifest.failures,
  issueRecords: issues.map((r) => ({ page: r.page, state: r.state, mode: r.mode, viewport: r.viewport, overflowX: r.overflowX, pageErrors: r.pageErrors })),
  consoleIssueRecords: consoleIssueRecords.map((r) => ({ page: r.page, state: r.state, mode: r.mode, viewport: r.viewport, consoleErrors: r.consoleErrors })),
  missingCombos: missing,
  dataSources,
}, null, 2));
