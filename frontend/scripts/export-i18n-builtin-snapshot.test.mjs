import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('snapshot includes extension translations and excludes inherited English', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pantheon-i18n-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const resources = path.join(root, 'frontend/src/i18n/resources');
  const script = path.join(root, 'frontend/scripts/export-i18n-builtin-snapshot.mjs');
  for (const dir of [path.dirname(script), path.join(root, 'backend/modules/system/i18n'),
    ...['extension', 'overrides', 'generated'].map((name) => path.join(resources, name))]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.copyFileSync(new URL('./export-i18n-builtin-snapshot.mjs', import.meta.url), script);
  const write = (name, source) => fs.writeFileSync(path.join(resources, name + '.ts'), source);
  write('zh-CN', 'const pack = {}; export default pack;');
  write('en-US', "const pack = { onlyEnglish: 'English', term: 'API' }; export default pack;");
  for (const locale of ['ja-JP', 'ko-KR', 'fr-FR']) {
    write('extension/' + locale, `const pack = { label: '${locale}', term: 'API' }; export default pack;`);
    write(locale, `import en from './en-US';
      import extension from './extension/${locale}';
      const pack = { ...en, ...extension }; export default pack;`);
  }
  write('overrides/ja-JP', "const pack = { label: '上書き' }; export default pack;");
  write('generated/ja-JP', "const pack = { label: '生成' }; export default pack;");
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', windowsHide: true });
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const snapshot = JSON.parse(fs.readFileSync(path.join(root, 'backend/modules/system/i18n/builtin_locale_resources.json'), 'utf8'));
  for (const locale of ['ja-JP', 'ko-KR', 'fr-FR']) {
    assert.deepEqual(snapshot[locale], { label: locale === 'ja-JP' ? '生成' : locale, term: 'API' });
  }
  assert.equal(run('--check').status, 0);
  write('extension/fr-FR', "const pack = { label: 'Nouveau' }; export default pack;");
  assert.match(run('--check').stderr, /Stale i18n snapshot/);
});
