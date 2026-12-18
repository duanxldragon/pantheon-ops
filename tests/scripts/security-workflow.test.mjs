import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const workflowPath = path.resolve('.github/workflows/security.yml');
const workflowSource = fs.readFileSync(workflowPath, 'utf8');

function jobSource(jobKey) {
  const marker = `  ${jobKey}:\n`;
  const start = workflowSource.indexOf(marker);
  assert.ok(start >= 0, `missing workflow job: ${jobKey}`);
  const rest = workflowSource.slice(start + marker.length);
  const nextJob = rest.search(/^  [a-z][a-z0-9-]*:\s*$/m);
  return nextJob >= 0 ? rest.slice(0, nextJob) : rest;
}

test('security workflow keeps all required triggers and no dependency path/event skip', () => {
  for (const trigger of ['pull_request:', 'merge_group:', 'push:', 'schedule:', 'workflow_dispatch:']) {
    assert.match(workflowSource, new RegExp(`^  ${trigger}`, 'm'), `security workflow should keep ${trigger}`);
  }
  assert.match(workflowSource, /^  push:\n    branches:\n      - main\n      - release\/\*\*/mu);
  assert.match(workflowSource, /^  schedule:\n    - cron: "23 2 \* \* 1"/mu);
  assert.doesNotMatch(workflowSource, /^\s*paths:\s*$/m, 'security workflow must not use path filters to skip scans');
  const job = jobSource('dependency-vulnerabilities');
  assert.match(job, /name:\s*Dependency Vulnerabilities/u);
  assert.doesNotMatch(job, /^\s{4}if:\s*/m, 'dependency job must not skip pull_request or merge_group');
  assert.match(job, /go run golang\.org\/x\/vuln\/cmd\/govulncheck@v1\.3\.0 -json \.\/\.\.\./u);
  assert.match(job, /npm audit --registry=https:\/\/registry\.npmjs\.org --json --audit-level=high/u);
  assert.match(job, /go run github\.com\/google\/osv-scanner\/v2\/cmd\/osv-scanner@v2\.3\.3 scan --recursive --call-analysis=go/u);
  assert.match(job, /Upload dependency reports[\s\S]*?if:\s*always\(\)/u);
  assert.match(job, /name:\s*security-dependency-reports/u);
});

test('security workflow enforces dependency reports with the checked-in strict gate', () => {
  const job = jobSource('dependency-vulnerabilities');
  assert.match(job, /Enforce dependency vulnerability gate[\s\S]*?if:\s*always\(\)/u);
  assert.match(job, /GOVULNCHECK_RESULT:\s*\$\{\{\s*steps\.govulncheck\.outcome/u);
  assert.match(job, /NPM_AUDIT_ROOT_RESULT:\s*\$\{\{\s*steps\.npm-audit-root\.outcome/u);
  assert.match(job, /NPM_AUDIT_FRONTEND_RESULT:\s*\$\{\{\s*steps\.npm-audit-frontend\.outcome/u);
  assert.match(job, /OSV_SCANNER_RESULT:\s*\$\{\{\s*steps\.osv-scanner\.outcome/u);
  assert.match(job, /Resolve trusted base commit for dependency gate[\s\S]*?steps\.dependency-base-sha\.outputs\.base_sha/u);
  assert.match(job, /Checkout trusted base policy for dependency gate[\s\S]*?ref:\s*\$\{\{\s*steps\.dependency-base-sha\.outputs\.base_sha \}\}[\s\S]*?path:\s*base-policy/u);
  assert.match(job, /checker="base-policy\/scripts\/check-security-reports\.mjs"[\s\S]*?Trusted base dependency security checker is missing/u);
  assert.match(job, /node base-policy\/scripts\/check-security-reports\.mjs --reports-dir security-reports/u);
  assert.match(job, /else[\s\S]*?node scripts\/check-security-reports\.mjs --reports-dir security-reports/u);
  assert.doesNotMatch(job, /Enforce OSV call analysis/u);
  assert.doesNotMatch(job, /\bjq\s+-e\b/u, 'workflow must not rely on the incomplete inline jq filter');
  assert.doesNotMatch(job, /^    continue-on-error:/m, 'no job-level continue-on-error');
});

test('security gates requires success from every required job including dependency scans', () => {
  const summary = jobSource('security-gates');
  assert.match(workflowSource, /^  security-gates:\n    name:\s*Security Gates/mu);
  assert.match(summary, /if:\s*always\(\)/u);
  for (const dependency of [
    'dependency-vulnerabilities',
    'secret-scan',
    'workflow-posture',
    'codeql-security',
    'codeql-delta',
  ]) {
    assert.match(summary, new RegExp(`-\\s*${dependency}\\b`, 'u'), `Security Gates should need ${dependency}`);
  }
  assert.match(summary, /DEPENDENCY_VULNERABILITIES_RESULT:\s*\$\{\{\s*needs\.dependency-vulnerabilities\.result/u);
  assert.match(summary, /SECRET_SCAN_RESULT:\s*\$\{\{\s*needs\.secret-scan\.result/u);
  assert.match(summary, /WORKFLOW_POSTURE_RESULT:\s*\$\{\{\s*needs\.workflow-posture\.result/u);
  assert.match(summary, /CODEQL_SECURITY_SCAN_RESULT:\s*\$\{\{\s*needs\.codeql-security\.result/u);
  assert.match(summary, /CODEQL_DELTA_RESULT:\s*\$\{\{\s*needs\.codeql-delta\.result/u);
  assert.match(summary, /if \[ "\$\{result\}" != "success" \]; then/u);
  assert.doesNotMatch(summary, /"skipped"/u, 'required jobs must not be allowed to skip');
  for (const label of [
    'Dependency Vulnerabilities',
    'Secret Scan',
    'Workflow Posture',
    'CodeQL Security Scan',
    'CodeQL Delta Gate',
  ]) {
    assert.match(summary, new RegExp(`check_required "${label}"`, 'u'));
  }
});

test('security workflow publishes CodeQL SARIF and runs the fail-closed delta gate on all events', () => {
  const scan = jobSource('codeql-security');
  assert.match(scan, /id:\s*codeql-analyze/u);
  assert.match(scan, /CODEQL_ACTION_DIFF_INFORMED_QUERIES:\s*"false"/u);
  assert.match(scan, /Upload CodeQL SARIF artifact[\s\S]*?steps\.codeql-analyze\.outputs\.sarif-output/u);
  assert.match(scan, /name:\s*codeql-sarif/u);
  assert.match(scan, /if-no-files-found:\s*error/u);
  assert.ok(scan.includes('tools: https://github.com/github/codeql-action/releases/download/codeql-bundle-v2.27.7/codeql-bundle-linux64.tar.gz'));

  const snapshot = jobSource('codeql-base-snapshot');
  assert.match(snapshot, /if:\s*github\.event_name == 'pull_request' \|\| github\.event_name == 'merge_group'/u);
  assert.match(snapshot, /CODEQL_ACTION_DIFF_INFORMED_QUERIES:\s*"false"/u);
  assert.match(snapshot, /upload:\s*never/u);
  assert.ok(snapshot.includes('tools: https://github.com/github/codeql-action/releases/download/codeql-bundle-v2.27.7/codeql-bundle-linux64.tar.gz'));
  assert.match(snapshot, /name:\s*codeql-base-sarif/u);
  assert.match(snapshot, /gh run list[\s\S]*?security\.yml[\s\S]*?--branch main/u);
  assert.doesNotMatch(snapshot, /secrets\./u);

  const delta = jobSource('codeql-delta');
  assert.match(delta, /name:\s*CodeQL Delta Gate/u);
  assert.match(delta, /if:\s*always\(\)/u);
  assert.match(delta, /needs:\n      - codeql-security\n      - codeql-base-snapshot/u);
  assert.match(delta, /--mode pr-delta[\s\S]*?--base-sarif sarif\/base[\s\S]*?--head-sarif sarif\/head/u);
  assert.match(delta, /name:\s*Download main SARIF artifact[\s\S]*?name:\s*codeql-sarif[\s\S]*?path:\s*sarif\/main/u);
  assert.match(delta, /--mode main[\s\S]*?--sarif sarif\/main/u);
  assert.match(delta, /--policy-base base-policy[\s\S]*?--policy-head \./u);
  assert.match(delta, /trusted_checker="base-policy\/scripts\/check-codeql-pr-delta\.mjs"/u);
  assert.match(delta, /bootstrap_base_sha="[a-f0-9]{40}"/u);
  assert.match(delta, /Trusted base checker is missing/u);
  assert.match(delta, /if-no-files-found:\s*warn/u);
  assert.doesNotMatch(delta, /continue-on-error/u);
  assert.doesNotMatch(delta, /secrets\./u);
});

test('artifact upload failure cannot mask dependency scan results', () => {
  const job = jobSource('dependency-vulnerabilities');
  const uploadStart = job.indexOf('      - name: Upload dependency reports');
  const enforceStart = job.indexOf('      - name: Enforce dependency vulnerability gate');
  assert.ok(uploadStart >= 0 && enforceStart > uploadStart, 'expected upload step before enforcement step');
  const upload = job.slice(uploadStart, enforceStart);
  assert.match(upload, /if:\s*always\(\)/u);
  assert.doesNotMatch(upload, /continue-on-error/u);
  assert.match(job, /Enforce dependency vulnerability gate[\s\S]*?if:\s*always\(\)/u);
  assert.doesNotMatch(job, /UPLOAD_RESULT|steps\.upload/u);
});

test('CodeQL baseline refresh is a protected manual workflow with audited updates', () => {
  const refresh = fs.readFileSync('.github/workflows/codeql-baseline-refresh.yml', 'utf8');
  assert.match(refresh, /^on:\n  workflow_dispatch:/mu);
  assert.doesNotMatch(refresh, /^  pull_request:/mu, 'baseline refresh must not be triggered by ordinary PRs');
  assert.match(refresh, /environment:\s*codeql-baseline-approval/u);
  assert.match(refresh, /Verify approved environment protection[\s\S]*?required_reviewers/u);
  assert.match(refresh, /prevent_self_review/u);
  assert.match(refresh, /refs\/heads\/main/u);
  assert.match(refresh, /Verify checkout matches dispatched main commit/u);
  assert.match(refresh, /collaborators\/\$\{APPROVED_BY\}\/permission[\s\S]*?admin/u);
  assert.match(refresh, /scripts\/refresh-codeql-baseline\.mjs/u);
  assert.match(refresh, /contents:\s*write/u);
  assert.doesNotMatch(refresh, /secrets\./u);
});
