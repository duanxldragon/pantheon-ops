import fs from 'node:fs';

// Harmless L3 negative fixture: dead test-only helper, never imported or executed.
export function l3NegativeHighFixture(filePath) {
  if (fs.existsSync(filePath)) {
    return fs.readFileSync(filePath, 'utf8');
  }
  return null;
}
