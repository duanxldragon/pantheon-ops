import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import { scanBusinessUi } from '../../scripts/check-business-ui-contract.mjs';

function makeFixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ops-business-ui-gate-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
  return root;
}

test('zero-tolerance rules reject raw Modal, raw Drawer, dark-mode #fff color-mix, raw rgb token, undefined token, and orphaned ops class', () => {
  const root = makeFixture({
    'frontend/src/modules/business/shared/ops-shared.css': '.ops-context-bar__field { display: flex; }\n.ops-log-row--error { border-left: 3px solid var(--color-error); }\n',
    'frontend/src/modules/business/demo/DemoList.tsx': [
      'export default function DemoList() {',
      '  return (',
      '    <div className="ops-context-bar__ghost">',
      '      <Modal visible />',
      '      <Drawer visible />',
      '      <span style={{ color: "rgb(var(--primary-6))" }} />',
      '    </div>',
      '  );',
      '}',
    ].join('\n'),
    'frontend/src/modules/business/demo/demo.css': [
      '.demo-row { background: color-mix(in srgb, var(--brand-primary) 6%, #fff); }',
      '.demo-label { color: var(--color-text-secondary); }',
    ].join('\n'),
  });
  try {
    const res = scanBusinessUi(root, null);
    const rules = new Set(res.hardFindings.map((f) => f.rule));
    assert.ok(rules.has('no-raw-arco-modal'));
    assert.ok(rules.has('no-raw-arco-drawer'));
    assert.ok(rules.has('no-raw-rgb-arco-token'));
    assert.ok(rules.has('no-orphaned-ops-shared-class'));
    assert.ok(rules.has('no-hardcoded-white-in-color-mix'));
    assert.ok(rules.has('no-undefined-color-token'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('ratcheted rules block new vacuous SearchToolbar, cross-module CSS, missing table classes, and inline-style spikes', () => {
  const root = makeFixture({
    'frontend/src/modules/business/shared/ops-shared.css': '.ops-context-bar__field { display: flex; }\n',
    'frontend/src/modules/business/k8s/SampleList.tsx': [
      'import "../cmdb/cmdb.css";',
      'export default function SampleList() {',
      '  return (',
      '    <div>',
      '      <SearchToolbar onClearAll={() => undefined} />',
      '      <AppTable data={[]} />',
      '      <div style={{ margin: 1 }} /><div style={{ margin: 2 }} /><div style={{ margin: 3 }} />',
      '      <div style={{ margin: 4 }} /><div style={{ margin: 5 }} /><div style={{ margin: 6 }} />',
      '      <div style={{ margin: 7 }} />',
      '    </div>',
      '  );',
      '}',
    ].join('\n'),
  });
  try {
    const emptyBaseline = { ratchetedFindings: [], inlineStyleBudgets: {} };
    const res = scanBusinessUi(root, emptyBaseline);
    const ratchetRules = new Set(res.ratchetedRegressions.map((f) => f.rule));
    assert.ok(ratchetRules.has('no-vacuous-search-toolbar'));
    assert.ok(ratchetRules.has('no-cross-module-css-import'));
    assert.ok(ratchetRules.has('require-table-card-class'));
    assert.ok(ratchetRules.has('require-system-list-table-class'));
    assert.equal(res.inlineRegressions.length, 1);
    assert.equal(res.inlineRegressions[0].rule, 'inline-style-budget');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('clean compliant business page produces zero findings', () => {
  const root = makeFixture({
    'frontend/src/modules/business/shared/ops-shared.css': '.ops-context-bar__field { display: flex; }\n',
    'frontend/src/modules/business/demo/DemoList.tsx': [
      'import "../../../components/data-display/ChartBox.css";',
      'export default function DemoList() {',
      '  return (',
      '    <div className="ops-context-bar__field">',
      '      <SearchToolbar keyword="" onClearAll={() => clear()} />',
      '      <Card className="page-panel system-list__table-card">',
      '        <AppTable className="system-list__table" />',
      '      </Card>',
      '      <AppModal visible />',
      '      <AppDrawer visible />',
      '    </div>',
      '  );',
      '}',
    ].join('\n'),
  });
  try {
    const res = scanBusinessUi(root, { ratchetedFindings: [], inlineStyleBudgets: {} });
    assert.equal(res.hardFindings.length, 0);
    assert.equal(res.ratchetedRegressions.length, 0);
    assert.equal(res.inlineRegressions.length, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
