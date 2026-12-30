import path from 'node:path';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const currentFilePath = fileURLToPath(import.meta.url);
const frontendRoot = path.resolve(path.dirname(currentFilePath), '..');
const resourcesRoot = path.join(frontendRoot, 'src', 'i18n', 'resources');
const overrideResourcesRoot = path.join(resourcesRoot, 'overrides');
const generatedResourcesRoot = path.join(resourcesRoot, 'generated');
const outputPath = path.resolve(frontendRoot, '..', 'backend', 'modules', 'system', 'i18n', 'builtin_locale_resources.json');

const LOCALES = ['zh-CN', 'en-US', 'ja-JP', 'ko-KR', 'fr-FR'];

function loadResourceModule(modulePath, locale, cache = new Map()) {
  const resolvedPath = path.resolve(modulePath);
  if (cache.has(resolvedPath)) {
    return cache.get(resolvedPath);
  }

  const source = fs.readFileSync(resolvedPath, 'utf8');
  const importMatches = [...source.matchAll(/import\s+([A-Za-z0-9_$]+)\s+from\s+['"](.+?)['"];?/g)];
  const importedBindings = {};

  for (const [, localName, specifier] of importMatches) {
    const nextPath = path.resolve(path.dirname(resolvedPath), `${specifier}.ts`);
    const imported = loadResourceModule(nextPath, locale, cache);
    const sourceLocale = path.basename(nextPath, '.ts').split('.').at(-1);
    // Preserve the spread order, but omit inherited values from JSON. Explicit
    // declarations (even identical terms such as "API") still override them.
    importedBindings[localName] = LOCALES.includes(sourceLocale) && sourceLocale !== locale
      ? Object.fromEntries(Object.keys(imported).map((key) => [key, undefined]))
      : imported;
  }

  const sanitized = source
    .replace(/import\s+[A-Za-z0-9_$]+\s+from\s+['"].+?['"];?\s*/g, '')
    .replace(/export default\s+([A-Za-z0-9_$]+);?\s*$/m, 'module.exports = $1;');

  const context = {
    module: { exports: {} },
    exports: {},
    ...importedBindings,
  };

  vm.runInNewContext(sanitized, context, { filename: resolvedPath }); // NOSONAR — build-only script, controlled source
  cache.set(resolvedPath, context.module.exports);
  return context.module.exports;
}

function loadLocale(locale) {
  const base = loadResourceModule(path.join(resourcesRoot, `${locale}.ts`), locale);
  const overridePath = path.join(overrideResourcesRoot, `${locale}.ts`);
  const override = fs.existsSync(overridePath) ? loadResourceModule(overridePath, locale) : {};
  const generatedPath = path.join(generatedResourcesRoot, `${locale}.ts`);
  const generated = fs.existsSync(generatedPath) ? loadResourceModule(generatedPath, locale) : {};
  return {
    ...base,
    ...override,
    ...generated,
  };
}

const snapshot = Object.fromEntries(
  LOCALES.map((locale) => [locale, loadLocale(locale)]),
);

const serialized = `${JSON.stringify(snapshot, null, 2)}\n`;

if (process.argv.includes('--check')) {
  if (fs.readFileSync(outputPath, 'utf8').replace(/\r\n/g, '\n') !== serialized) {
    console.error('Stale i18n snapshot. Run npm --prefix frontend run export:i18n-builtin-snapshot before building the backend.');
    process.exitCode = 1;
  }
} else if (process.argv.includes('--stdout')) {
  process.stdout.write(serialized);
} else {
  const tempOutputPath = `${outputPath}.tmp`;
  fs.writeFileSync(tempOutputPath, serialized, 'utf8');
  fs.renameSync(tempOutputPath, outputPath);
  console.log(`Exported built-in i18n snapshot to ${outputPath}`);
}
