import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const workflowDir = path.resolve('.github/workflows');
const readWorkflow = (name) => fs.readFileSync(path.join(workflowDir, name), 'utf8');

function assertMergeGroupCompatibility(workflowName, source) {
  assert.match(
    source,
    /^  merge_group:\n    types: \[checks_requested\]$/mu,
    `${workflowName} must explicitly handle merge_group checks_requested`,
  );
}

test('required Base checks listen to merge_group checks_requested', () => {
  for (const workflowName of ['ci.yml', 'quality.yml', 'security.yml']) {
    assertMergeGroupCompatibility(workflowName, readWorkflow(workflowName));
  }
  const ci = readWorkflow('ci.yml');
  assert.match(ci, /^    name: Unit Tests$/mu);
  assert.match(ci, /^    name: CI Summary$/mu);
  const quality = readWorkflow('quality.yml');
  assert.match(quality, /^  quality-gates:\n    name: Quality Gates$/mu);
  const security = readWorkflow('security.yml');
  assert.match(security, /^  security-gates:\n    name: Security Gates$/mu);
});

test('Base required workflows never cancel merge_group checks', () => {
  for (const workflowName of ['ci.yml', 'quality.yml', 'security.yml']) {
    const source = readWorkflow(workflowName);
    assert.match(
      source,
      /^concurrency:\n(?:  # .*\n)?  group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.event_name \}\}-\$\{\{ github\.event\.pull_request\.number \|\| github\.sha \}\}\n  cancel-in-progress: \$\{\{ github\.event_name != 'merge_group' \}\}$/mu,
      `${workflowName} must isolate merge_group runs and disable cancellation for them`,
    );
  }
});

test('Base quality override cannot be triggered from merge_group payload', () => {
  const quality = readWorkflow('quality.yml');
  assert.match(
    quality,
    /SOLO_OVERRIDE: \$\{\{ github\.event_name == 'pull_request' && contains\(github\.event\.pull_request\.labels\.\*\.name, 'solo-override'\) \}\}/u,
    'solo-override must stay a pull_request-only maintainer label',
  );
});
