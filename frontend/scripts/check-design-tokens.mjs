#!/usr/bin/env node
/**
 * P1-07 Design Token usage report.
 *
 * Default mode is REPORT-ONLY (findings do not fail the process) so historical
 * exceptions can be migrated incrementally. Token integrity errors always fail.
 * Pass --strict to turn usage findings into a non-zero exit code in CI.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');
const srcRoot = path.join(frontendRoot, 'src');
const tokensEntry = path.join(srcRoot, 'design-system', 'tokens', 'index.ts');
const generatedCssPath = path.join(srcRoot, 'design-system', 'tokens', 'tokens.generated.css');
const strict = process.argv.includes('--strict');

const tokens = await import(pathToFileURL(tokensEntry).href);
const { primitiveTokens, semanticTokens, componentTokens, requiredSemanticPaths } = tokens;

function kebab(value) {
  return String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[\s_]+/g, '-')
    .toLowerCase();
}

function flattenPaths(obj, prefix = [], out = []) {
  for (const [key, value] of Object.entries(obj)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      flattenPaths(value, [...prefix, kebab(key)], out);
    } else {
      out.push([[...prefix, kebab(key)].join('.'), String(value)]);
    }
  }
  return out;
}

function hasPath(obj, dotted) {
  return (
    dotted.split('.').reduce((acc, part) => {
      if (acc === undefined || acc === null) return undefined;
      const key = Object.keys(acc).find((k) => kebab(k) === part);
      return key === undefined ? undefined : acc[key];
    }, obj) !== undefined
  );
}

const hardErrors = [];

// ---- Token integrity checks ------------------------------------------------
for (const mode of ['light', 'dark']) {
  for (const required of requiredSemanticPaths) {
    if (!hasPath(semanticTokens[mode], required)) {
      hardErrors.push(`Semantic ${mode} is missing required token: ${required}`);
    }
  }
}
for (const [brand, theme] of Object.entries(semanticTokens.brands)) {
  if ('status' in theme.light || 'status' in theme.dark) {
    hardErrors.push(`Brand ${brand} overrides status semantics (brand/status must stay separate)`);
  }
}

const definedVars = new Set();
for (const [group, scale] of Object.entries(primitiveTokens.color)) {
  if (scale && typeof scale === 'object') {
    for (const step of Object.keys(scale))
      definedVars.add(`--p-color-${kebab(group)}-${kebab(step)}`);
  } else {
    definedVars.add(`--p-color-${kebab(group)}`);
  }
}
for (const group of ['spacing', 'radius', 'elevation']) {
  for (const key of Object.keys(primitiveTokens[group]))
    definedVars.add(`--p-${group}-${kebab(key)}`);
}
for (const [kind, scale] of Object.entries({
  'font-family': primitiveTokens.typography.fontFamily,
  'font-size': primitiveTokens.typography.fontSize,
  'line-height': primitiveTokens.typography.lineHeight,
  'font-weight': primitiveTokens.typography.fontWeight,
})) {
  for (const key of Object.keys(scale)) definedVars.add(`--p-${kind}-${kebab(key)}`);
}
for (const [kind, scale] of Object.entries({
  'motion-duration': primitiveTokens.motion.duration,
  'motion-ease': primitiveTokens.motion.ease,
  'z': primitiveTokens.zIndex,
})) {
  for (const key of Object.keys(scale)) definedVars.add(`--p-${kind}-${kebab(key)}`);
}
for (const mode of ['light', 'dark']) {
  for (const [key] of flattenPaths(semanticTokens[mode]))
    definedVars.add(`--ds-${key.replace(/\./g, '-')}`);
}
for (const brand of Object.values(semanticTokens.brands)) {
  for (const mode of ['light', 'dark']) {
    for (const [key] of flattenPaths(brand[mode]))
      definedVars.add(`--ds-${key.replace(/\./g, '-')}`);
  }
}
for (const [category, value] of Object.entries(componentTokens)) {
  if (category === 'dialog') {
    for (const k of Object.keys(value.width)) definedVars.add(`--ds-dialog-width-${kebab(k)}`);
    for (const k of Object.keys(value.drawerWidth))
      definedVars.add(`--ds-drawer-width-${kebab(k)}`);
  } else if (value && typeof value === 'object' && 'default' in value) {
    for (const k of Object.keys(value.default)) definedVars.add(`--ds-${category}-${kebab(k)}`);
    for (const k of Object.keys(value.compact ?? {}))
      definedVars.add(`--ds-${category}-${kebab(k)}`);
  } else {
    for (const k of Object.keys(value)) definedVars.add(`--ds-${category}-${kebab(k)}`);
  }
}
// Tokens may reference other canonical vars declared above; validate references.
function validateRefs(label, map) {
  for (const [key, value] of flattenPaths(map)) {
    for (const match of value.matchAll(/var\((--[a-zA-Z0-9_-]+)/g)) {
      const ref = match[1];
      if (!definedVars.has(ref)) {
        hardErrors.push(`${label}.${key} references undefined token ${ref}`);
      }
    }
  }
}
validateRefs('semantic.light', semanticTokens.light);
validateRefs('semantic.dark', semanticTokens.dark);
for (const [brand, theme] of Object.entries(semanticTokens.brands)) {
  validateRefs(`semantic.brand.${brand}.light`, theme.light);
  validateRefs(`semantic.brand.${brand}.dark`, theme.dark);
}
validateRefs('component', componentTokens);

// Generated CSS must be present and include core canonical tokens.
if (!fs.existsSync(generatedCssPath)) {
  hardErrors.push('tokens.generated.css is missing. Run npm run tokens:generate.');
} else {
  const css = fs.readFileSync(generatedCssPath, 'utf8');
  for (const marker of [
    '--ds-surface-canvas',
    '--ds-text-primary',
    '--ds-action-primary',
    '--ds-status-success',
    '--ds-table-row-height',
    '--ds-shell-sidebar-width',
  ]) {
    if (!css.includes(`${marker}:`)) hardErrors.push(`tokens.generated.css is missing ${marker}`);
  }
}

// ---- Usage scan (report mode) ----------------------------------------------
const files = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(css|ts|tsx)$/.test(entry.name)) files.push(full);
  }
})(srcRoot);

const rel = (file) => path.relative(frontendRoot, file).replace(/\\/g, '/');
const isTokenSource = (file) => rel(file).includes('src/design-system/tokens/');
const isDesignSystem = (file) => rel(file).includes('src/design-system/');

const allCssDeclaredVars = new Set(definedVars);
const allCssFiles = files.filter((f) => f.endsWith('.css'));
for (const file of allCssFiles) {
  const text = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const match of text.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) allCssDeclaredVars.add(match[1]);
}

const undefinedVarRefs = new Map();
const legacyRefs = new Map();
const cssHardcodedColors = new Map();
const moduleHardcodedColors = new Map();
const nonStandardSpacing = [];
const standardSpacing = new Set(['0', '2', '4', '8', '12', '16', '24', '32', '40', '48', '64']);
// Fine-tuned legacy values are permitted for now but tracked.
const allowedFineSpacing = new Set([
  '2',
  '3',
  '6',
  '9',
  '10',
  '11',
  '13',
  '14',
  '18',
  '20',
  '22',
  '26',
  '28',
  '34',
  '36',
  '56',
  '84',
  '88',
]);

for (const file of files) {
  const relative = rel(file);
  const raw = fs.readFileSync(file, 'utf8');
  const text = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  if (!isTokenSource(file)) {
    for (const match of text.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)/g)) {
      const name = match[1];
      if (!allCssDeclaredVars.has(name)) {
        undefinedVarRefs.set(name, (undefinedVarRefs.get(name) ?? 0) + 1);
      }
      if (!name.startsWith('--ds-') && !name.startsWith('--p-') && !name.startsWith('--xy-')) {
        legacyRefs.set(name, (legacyRefs.get(name) ?? 0) + 1);
      }
    }
  }

  if (file.endsWith('.css') && !isDesignSystem(file)) {
    const colorHits = [...text.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].length;
    if (colorHits > 0) cssHardcodedColors.set(relative, colorHits);
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/(?:padding|margin|gap)[a-z-]*\s*:\s*([^;]+);/);
      if (!m) continue;
      const pxValues = [...m[1].matchAll(/(\d+(?:\.\d+)?)px/g)].map((x) => x[1]);
      const bad = pxValues.filter((v) => !standardSpacing.has(v) && !allowedFineSpacing.has(v));
      if (bad.length > 0) nonStandardSpacing.push(`${relative}: ${line.trim().slice(0, 120)}`);
    }
  }

  if (/\.(ts|tsx)$/.test(file) && relative.includes('src/modules/') && !isDesignSystem(file)) {
    const colorHits = [...text.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].length;
    if (colorHits > 0) moduleHardcodedColors.set(relative, colorHits);
  }
}

const warnings = [];
if (strict && undefinedVarRefs.size > 0)
  warnings.push(`${undefinedVarRefs.size} undefined CSS variable references`);
if (strict && cssHardcodedColors.size > 0)
  warnings.push(`${cssHardcodedColors.size} CSS files contain hardcoded colors`);
if (strict && moduleHardcodedColors.size > 0)
  warnings.push(`${moduleHardcodedColors.size} module TS/TSX files contain hardcoded colors`);
if (strict && nonStandardSpacing.length > 0)
  warnings.push(`${nonStandardSpacing.length} non-standard spacing literals`);
if (strict && legacyRefs.size > 0)
  warnings.push(`${legacyRefs.size} legacy tokens are still referenced`);

const top = (map, n = 12) =>
  [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([k, v]) => `  - ${k}: ${v}`)
    .join('\n');

console.log('Design Token report (P1-07, report mode unless --strict)');
console.log(`Defined canonical CSS vars: ${definedVars.size}`);
console.log(`\n[Token integrity] ${hardErrors.length} error(s)`);
for (const error of hardErrors) console.log(`  - ${error}`);
console.log(`\n[Undefined CSS var references] ${undefinedVarRefs.size} unique`);
if (undefinedVarRefs.size) console.log(top(undefinedVarRefs));
console.log(
  `\n[Legacy token references outside token source] ${legacyRefs.size} unique (${[...legacyRefs.values()].reduce((a, b) => a + b, 0)} uses)`,
);
if (legacyRefs.size) console.log(top(legacyRefs, 15));
console.log(`\n[Hardcoded colors in CSS] ${cssHardcodedColors.size} file(s)`);
if (cssHardcodedColors.size) console.log(top(cssHardcodedColors, 15));
console.log(`\n[Hardcoded colors in modules TS/TSX] ${moduleHardcodedColors.size} file(s)`);
if (moduleHardcodedColors.size) console.log(top(moduleHardcodedColors, 15));
console.log(`\n[Non-standard spacing literals] ${nonStandardSpacing.length}`);
for (const item of nonStandardSpacing.slice(0, 10)) console.log(`  - ${item}`);

if (hardErrors.length > 0 || warnings.length > 0) {
  console.error('\nFAILED');
  if (hardErrors.length > 0) console.error(`Token integrity errors: ${hardErrors.length}`);
  if (warnings.length > 0)
    console.error(`Strict usage warnings:\n${warnings.map((w) => `  - ${w}`).join('\n')}`);
  process.exit(1);
}
console.log('\nDesign Token report completed (report mode: usage findings are advisory).');
