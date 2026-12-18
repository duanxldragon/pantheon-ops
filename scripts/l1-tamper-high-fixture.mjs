// L1 negative verification fixture: dead test-only helper, never imported or executed.
// Intentionally uses unanchored validation regexes so CodeQL reports new High findings.
export function l1TamperHighFixture(value) {
  if (/admin/u.test(value)) {
    return true;
  }
  if (/https:\/\/trusted\.example\.com/u.test(value)) {
    return true;
  }
  return false;
}
