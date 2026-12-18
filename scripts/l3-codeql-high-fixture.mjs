// L3 remediation fixture: the intentionally vulnerable helpers were removed
// after the delta gate blocked this draft PR. This harmless stub proves a
// follow-up commit on the same PR returns the gate to PASS.
export function l3HighFixtureRemediated() {
  return 'remediated';
}
