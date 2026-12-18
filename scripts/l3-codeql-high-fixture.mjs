// Harmless L3 negative fixture: dead test-only helpers, never imported or executed.
// Intentionally contains input-validation regular expressions without anchors so
// CodeQL reports High severity findings that must be blocked by the delta gate.

export function isAllowedL3HighFixture(value) {
  if (/admin/u.test(value)) {
    return true;
  }
  if (/https:\/\/trusted\.example\.com/u.test(value)) {
    return true;
  }
  return false;
}

export function matchesReleaseBundleL3HighFixture(value) {
  return value.match(
    /tools:\s*https:\/\/github\.com\/github\/codeql-action\/releases\/download\/codeql-bundle-v2\.27\.7\/codeql-bundle-linux64\.tar\.gz/u,
  );
}
