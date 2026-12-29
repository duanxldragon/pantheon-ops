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

test('required Ops checks listen to merge_group checks_requested', () => {
  const quality = readWorkflow('quality.yml');
  assertMergeGroupCompatibility('quality.yml', quality);
  for (const checkName of ['Docs Governance', 'Frontend Contract', 'Backend Tests', 'Quality Gates']) {
    assert.match(
      quality,
      new RegExp(`^    name: ${checkName}$`, 'mu'),
      `quality.yml must keep required check ${checkName}`,
    );
  }
  const security = readWorkflow('security.yml');
  assertMergeGroupCompatibility('security.yml', security);
  assert.match(security, /^  security-gates:\n    name: Security Gates$/mu);
});

test('Ops required workflows never cancel merge_group checks', () => {
  const quality = readWorkflow('quality.yml');
  assert.match(
    quality,
    /^concurrency:\n(?:  # .*\n)?  group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.event_name \}\}-\$\{\{ github\.event\.pull_request\.number \|\| github\.sha \}\}\n  cancel-in-progress: \$\{\{ github\.event_name != 'merge_group' \}\}$/mu,
    'quality.yml must isolate merge_group runs and disable cancellation for them',
  );
  const security = readWorkflow('security.yml');
  assert.doesNotMatch(
    security,
    /^concurrency:/mu,
    'security.yml without concurrency cannot cancel merge_group checks',
  );
});
