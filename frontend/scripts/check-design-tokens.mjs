#!/usr/bin/env node
/**
 * P1-07 Design Token governance gate.
 *
 * Token integrity checks (definition/reference/theme coverage/duplicate) always
 * fail. Usage checks (deprecated tokens, hardcoded design colors, non-standard
 * spacing, undefined CSS variable references) run in report mode by default and
 * are enforced against frontend/config/design-token-baseline.json when --strict
 * is passed (default for `npm run check:design-tokens` via package.json).
 *
 * Strict findings include file path, line, violation type and recommended fix so
 * new violations can be located quickly. The baseline has an explicit expiry
 * date; passing --write-baseline refreshes it after a reviewed cleanup batch.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');
const srcRoot = path.join(frontendRoot, 'src');
const tokensEntry = path.join(srcRoot, 'core', 'theme', 'tokens', 'index.ts');
const generatedCssPath = path.join(srcRoot, 'core', 'theme', 'tokens', 'tokens.generated.css');
const baselinePath = path.join(frontendRoot, 'config', 'design-token-baseline.json');
const strict = process.argv.includes('--strict');
const writeBaseline = process.argv.includes('--write-baseline');
const expiresAtArgIndex = process.argv.indexOf('--expires-at');
const expiresAtArg = expiresAtArgIndex >= 0 ? process.argv[expiresAtArgIndex + 1] : undefined;
const defaultExpiresAt = '2027-03-31';
const isStrictIsoDate = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/u.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`));
if (expiresAtArg !== undefined && !isStrictIsoDate(expiresAtArg)) {
  console.error(`Invalid --expires-at value: ${expiresAtArg}. Use YYYY-MM-DD.`);
  process.exit(1);
}
const relFile = (file) => path.relative(frontendRoot, file).replace(/\\/g, '/');
const lineNumberAt = (text, index) => text.slice(0, index).split('\n').length;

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
const addHardError = (type, content, fix, location = {}) => {
  hardErrors.push({
    type,
    content,
    fix,
    file: location.file ?? 'src/core/theme/tokens/tokenSource.ts',
    line: location.line ?? 1,
  });
};
const formatHardError = (error) =>
  `${error.file}:${error.line} [${error.type}] ${error.content} — Fix: ${error.fix}`;

// ---- Token Definition / Theme Coverage / Semantic Mapping ------------------
for (const mode of ['light', 'dark']) {
  for (const required of requiredSemanticPaths) {
    if (!hasPath(semanticTokens[mode], required)) {
      addHardError(
        'token-definition',
        `Semantic ${mode} is missing required token: ${required}`,
        `Define --ds-${required.replaceAll('.', '-')} in frontend/src/core/theme/tokens/semantic/${mode}.ts.`,
        { file: `src/core/theme/tokens/semantic/${mode}.ts`, line: 1 },
      );
    }
  }
}

const lightPaths = new Set(flattenPaths(semanticTokens.light).map(([key]) => key));
const darkPaths = new Set(flattenPaths(semanticTokens.dark).map(([key]) => key));
for (const key of lightPaths) {
  if (!darkPaths.has(key)) {
    addHardError(
      'theme-coverage',
      `Semantic dark is missing token defined in light: ${key}`,
      'Keep Light and Dark semantic key sets aligned in semantic/light.ts and semantic/dark.ts.',
      { file: 'src/core/theme/tokens/semantic/dark.ts', line: 1 },
    );
  }
}
for (const key of darkPaths) {
  if (!lightPaths.has(key)) {
    addHardError(
      'theme-coverage',
      `Semantic light is missing token defined in dark: ${key}`,
      'Keep Light and Dark semantic key sets aligned in semantic/light.ts and semantic/dark.ts.',
      { file: 'src/core/theme/tokens/semantic/light.ts', line: 1 },
    );
  }
}

for (const [brand, theme] of Object.entries(semanticTokens.brands)) {
  if ('status' in theme.light || 'status' in theme.dark) {
    addHardError(
      'semantic-mapping',
      `Brand ${brand} overrides status semantics (brand/status must stay separate)`,
      'Remove status overrides from semantic/brands.ts; status semantics are owned by light.ts/dark.ts.',
      { file: 'src/core/theme/tokens/semantic/brands.ts', line: 1 },
    );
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
function refErrorLocation(label) {
  if (label.startsWith('semantic.light')) return 'src/core/theme/tokens/semantic/light.ts';
  if (label.startsWith('semantic.dark')) return 'src/core/theme/tokens/semantic/dark.ts';
  if (label.startsWith('semantic.brand')) return 'src/core/theme/tokens/semantic/brands.ts';
  return 'src/core/theme/tokens/tokenSource.ts';
}
function validateRefs(label, map) {
  for (const [key, value] of flattenPaths(map)) {
    for (const match of value.matchAll(/var\((--[a-zA-Z0-9_-]+)/g)) {
      const ref = match[1];
      if (!definedVars.has(ref)) {
        addHardError(
          'token-reference',
          `${label}.${key} references undefined token ${ref}`,
          `Define ${ref} in src/core/theme/tokens or change the reference to an existing canonical token.`,
          { file: refErrorLocation(label), line: 1 },
        );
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

// Generated CSS must be present, include core canonical tokens and not contain
// duplicate declarations inside a single selector block.
if (!fs.existsSync(generatedCssPath)) {
  addHardError(
    'generated-css',
    'tokens.generated.css is missing',
    'Run npm run tokens:generate in frontend/.',
    { file: relFile(generatedCssPath), line: 1 },
  );
} else {
  const css = fs.readFileSync(generatedCssPath, 'utf8');
  const generatedRel = relFile(generatedCssPath);
  for (const marker of [
    '--ds-surface-canvas',
    '--ds-text-primary',
    '--ds-action-primary',
    '--ds-status-success',
    '--ds-table-row-height',
    '--ds-shell-sidebar-width',
  ]) {
    if (!css.includes(`${marker}:`)) {
      addHardError(
        'generated-css',
        `tokens.generated.css is missing ${marker}`,
        'Run npm run tokens:generate after updating the TypeScript token source.',
        { file: generatedRel, line: 1 },
      );
    }
  }
  for (const block of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = block[1].trim().replace(/\s+/g, ' ');
    const seen = new Set();
    for (const declaration of block[2].matchAll(/(--[a-z0-9-]+)\s*:/g)) {
      if (seen.has(declaration[1])) {
        addHardError(
          'duplicate-token',
          `Duplicate declaration ${declaration[1]} in selector "${selector}"`,
          'Remove the duplicate token definition from the TypeScript token source and regenerate.',
          { file: generatedRel, line: lineNumberAt(css, block.index) },
        );
      }
      seen.add(declaration[1]);
    }
  }
}

// ---- Usage scan ------------------------------------------------------------
const files = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(css|ts|tsx)$/.test(entry.name)) files.push(full);
  }
})(srcRoot);

const rel = (file) => relFile(file);
const isTokenSource = (file) => rel(file).includes('src/core/theme/tokens/');
const isDesignSystem = (file) => rel(file).includes('src/core/theme/');

const allCssDeclaredVars = new Set(definedVars);
const allCssFiles = files.filter((f) => f.endsWith('.css'));
for (const file of allCssFiles) {
  const text = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const match of text.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) allCssDeclaredVars.add(match[1]);
}

const undefinedVarRefs = new Map();
const undefinedVarRefsByFile = new Map();
const legacyRefs = new Map();
const legacyRefsByFile = new Map();
const cssHardcodedColors = new Map();
const moduleHardcodedColors = new Map();
const nonStandardSpacing = [];
const usageFindings = [];
const recordFinding = (finding) => usageFindings.push(finding);
const hardcodedColorPattern =
  /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*[0-9][^)]*\)/g;
const incrementByFile = (map, key, file) => {
  const fileMap = map.get(key) ?? new Map();
  fileMap.set(file, (fileMap.get(file) ?? 0) + 1);
  map.set(key, fileMap);
};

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
  // Preserve newlines when stripping comments so reported line numbers stay exact.
  const text = raw
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))
    .replace(/^\s*\/\/.*$/gm, '');
  if (!isTokenSource(file)) {
    for (const match of text.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)/g)) {
      const name = match[1];
      const line = lineNumberAt(text, match.index);
      if (!allCssDeclaredVars.has(name)) {
        undefinedVarRefs.set(name, (undefinedVarRefs.get(name) ?? 0) + 1);
        incrementByFile(undefinedVarRefsByFile, name, relative);
        recordFinding({
          kind: 'undefined-css-variable',
          key: name,
          file: relative,
          line,
          content: `var(${name}) is not declared in the token source or CSS`,
          fix: `Declare ${name} in src/core/theme/tokens (or use a canonical --ds-*/--p-* token) instead of relying on an undeclared variable.`,
        });
      }
      if (!name.startsWith('--ds-') && !name.startsWith('--p-') && !name.startsWith('--xy-')) {
        legacyRefs.set(name, (legacyRefs.get(name) ?? 0) + 1);
        incrementByFile(legacyRefsByFile, name, relative);
        recordFinding({
          kind: 'deprecated-token-reference',
          key: name,
          file: relative,
          line,
          content: `var(${name}) uses a deprecated/legacy token`,
          fix: `Replace ${name} with its canonical --ds-*/--p-* token (see docs/architecture/frontend-directory-governance/token-legacy-inventory.md).`,
        });
      }
    }
  }

  if (file.endsWith('.css') && !isDesignSystem(file)) {
    for (const match of text.matchAll(hardcodedColorPattern)) {
      cssHardcodedColors.set(relative, (cssHardcodedColors.get(relative) ?? 0) + 1);
      recordFinding({
        kind: 'hardcoded-color-css',
        key: relative,
        file: relative,
        line: lineNumberAt(text, match.index),
        content: `hardcoded color ${match[0]} in CSS`,
        fix: 'Replace the literal with a semantic/component token from src/core/theme/tokens (for example var(--ds-surface-*), var(--ds-status-*)).',
      });
    }
    const lines = text.split(/\r?\n/);
    lines.forEach((line, index) => {
      const m = line.match(/(?:padding|margin|gap)[a-z-]*\s*:\s*([^;]+);/);
      if (!m) return;
      const pxValues = [...m[1].matchAll(/(\d+(?:\.\d+)?)px/g)].map((x) => x[1]);
      const bad = pxValues.filter((v) => !standardSpacing.has(v) && !allowedFineSpacing.has(v));
      if (bad.length > 0) {
        const key = `${relative}: ${line.trim().slice(0, 120)}`;
        nonStandardSpacing.push(key);
        recordFinding({
          kind: 'non-standard-spacing',
          key,
          file: relative,
          line: index + 1,
          content: `non-standard spacing ${bad.join(', ')}px in "${line.trim()}"`,
          fix: 'Use the standard spacing scale (0/2/4/8/12/16/24/32/40/48/64 px) or an approved spacing token.',
        });
      }
    });
  }

  if (/\.(ts|tsx)$/.test(file) && relative.includes('src/modules/') && !isDesignSystem(file)) {
    for (const match of text.matchAll(hardcodedColorPattern)) {
      moduleHardcodedColors.set(relative, (moduleHardcodedColors.get(relative) ?? 0) + 1);
      recordFinding({
        kind: 'hardcoded-color-module',
        key: relative,
        file: relative,
        line: lineNumberAt(text, match.index),
        content: `hardcoded color ${match[0]} in module TS/TSX`,
        fix: 'Move the color to a semantic/component token or CSS class; module code must not hardcode design colors.',
      });
    }
  }
}

const mapToObject = (map) => Object.fromEntries([...map.entries()].sort(([a], [b]) => a.localeCompare(b)));

if (writeBaseline) {
  if (hardErrors.length > 0) {
    console.error('Cannot write baseline while token integrity errors exist:');
    for (const error of hardErrors) console.error(`  - ${formatHardError(error)}`);
    process.exit(1);
  }
  const tokenMapToObject = (maps, byFileMaps) =>
    Object.fromEntries(
      [...maps.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, total]) => [
          key,
          { total, files: mapToObject(byFileMaps.get(key) ?? new Map()) },
        ]),
    );
  const baseline = {
    schemaVersion: 2,
    updatedAt: new Date().toISOString().slice(0, 10),
    expiresAt: expiresAtArg ?? defaultExpiresAt,
    undefinedVarRefs: tokenMapToObject(undefinedVarRefs, undefinedVarRefsByFile),
    legacyRefs: tokenMapToObject(legacyRefs, legacyRefsByFile),
    cssHardcodedColors: mapToObject(cssHardcodedColors),
    moduleHardcodedColors: mapToObject(moduleHardcodedColors),
    nonStandardSpacing: [...nonStandardSpacing].sort(),
  };
  fs.writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`, 'utf8');
  console.log(`Design token legacy baseline written: ${path.relative(frontendRoot, baselinePath)}`);
  process.exit(0);
}

const baseline = fs.existsSync(baselinePath)
  ? JSON.parse(fs.readFileSync(baselinePath, 'utf8'))
  : null;
const strictFailures = [];
const formatFinding = (finding) =>
  `${finding.file}:${finding.line} [${finding.kind}] ${finding.content} — Fix: ${finding.fix}`;
if (strict) {
  if (!baseline) {
    strictFailures.push(
      'Strict mode requires frontend/config/design-token-baseline.json (run with --write-baseline after review).',
    );
  } else {
    if (!isStrictIsoDate(baseline.expiresAt)) {
      strictFailures.push(
        'frontend/config/design-token-baseline.json has no valid expiresAt date — add an ISO YYYY-MM-DD date and finish cleanup before it expires.',
      );
    } else if (Date.now() > Date.parse(`${baseline.expiresAt}T23:59:59.999Z`)) {
      strictFailures.push(
        `Design token legacy baseline expired at ${baseline.expiresAt} (end of day UTC) — migrate remaining legacy findings and refresh the baseline with review (--write-baseline --expires-at YYYY-MM-DD).`,
      );
    }
    if (baseline.schemaVersion !== 2) {
      strictFailures.push(
        `frontend/config/design-token-baseline.json schemaVersion is ${baseline.schemaVersion ?? 'missing'}; expected 2 (run --write-baseline after review).`,
      );
    }
    const compareCountMap = (actualMap, baselineObject = {}, kind) => {
      for (const [key, count] of actualMap.entries()) {
        const allowed = Number(baselineObject[key] ?? 0);
        if (count > allowed) {
          const violations = usageFindings.filter((finding) => finding.kind === kind && finding.key === key);
          const excess = violations.slice(allowed);
          if (excess.length > 0) {
            for (const finding of excess) strictFailures.push(formatFinding(finding));
          } else {
            strictFailures.push(
              `${key} [${kind}] has ${count} occurrence(s), exceeding baseline ${allowed} — Fix: replace with canonical tokens or update baseline only after review.`,
            );
          }
        }
      }
    };
    const compareTokenMap = (actualMap, actualByFile, baselineObject = {}, kind) => {
      for (const [key, count] of actualMap.entries()) {
        const entry = baselineObject[key];
        const isV2Entry = typeof entry === 'object' && entry !== null;
        const allowedTotal = Number(isV2Entry ? entry.total : (entry ?? 0));
        const allowedFiles = isV2Entry ? (entry.files ?? {}) : null;
        const fileCounts = actualByFile.get(key) ?? new Map();
        const excessFindings = [];
        if (allowedFiles) {
          for (const [file, fileCount] of fileCounts.entries()) {
            const allowedForFile = Number(allowedFiles[file] ?? 0);
            if (fileCount > allowedForFile) {
              const fileFindings = usageFindings.filter(
                (finding) => finding.kind === kind && finding.key === key && finding.file === file,
              );
              excessFindings.push(...fileFindings.slice(allowedForFile));
            }
          }
        }
        if (excessFindings.length > 0) {
          for (const finding of excessFindings) strictFailures.push(formatFinding(finding));
        } else if (count > allowedTotal) {
          strictFailures.push(
            `${key} [${kind}] has ${count} occurrence(s), exceeding baseline ${allowedTotal} — Fix: replace with canonical tokens or update baseline only after review.`,
          );
        }
      }
    };
    const baselineSpacingCounts = new Map();
    for (const item of baseline.nonStandardSpacing ?? []) {
      baselineSpacingCounts.set(item, (baselineSpacingCounts.get(item) ?? 0) + 1);
    }
    const actualSpacingCounts = new Map();
    for (const item of nonStandardSpacing) {
      actualSpacingCounts.set(item, (actualSpacingCounts.get(item) ?? 0) + 1);
    }
    for (const [key, count] of actualSpacingCounts.entries()) {
      const allowed = baselineSpacingCounts.get(key) ?? 0;
      if (count <= allowed) continue;
      const findings = usageFindings.filter(
        (entry) => entry.kind === 'non-standard-spacing' && entry.key === key,
      );
      const excess = findings.slice(allowed);
      if (excess.length > 0) {
        for (const finding of excess) strictFailures.push(formatFinding(finding));
      } else {
        strictFailures.push(
          `[non-standard-spacing] ${key} has ${count} occurrence(s), exceeding baseline ${allowed} — Fix: use approved spacing tokens.`,
        );
      }
    }
    compareTokenMap(
      undefinedVarRefs,
      undefinedVarRefsByFile,
      baseline.undefinedVarRefs,
      'undefined-css-variable',
    );
    compareTokenMap(legacyRefs, legacyRefsByFile, baseline.legacyRefs, 'deprecated-token-reference');
    compareCountMap(cssHardcodedColors, baseline.cssHardcodedColors, 'hardcoded-color-css');
    compareCountMap(moduleHardcodedColors, baseline.moduleHardcodedColors, 'hardcoded-color-module');
    if (strictFailures.length === 0) {
      console.log(
        `Design token legacy baseline respected (${Object.keys(baseline.legacyRefs ?? {}).length} legacy token names, ${baseline.nonStandardSpacing?.length ?? 0} spacing entries allowed; expires ${baseline.expiresAt}).`,
      );
    }
  }
}

const top = (map, n = 12) =>
  [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([k, v]) => `  - ${k}: ${v}`)
    .join('\n');

console.log(`Design Token report (P1-07, ${strict ? 'strict ratchet gate' : 'report'} mode)`);
console.log(`Defined canonical CSS vars: ${definedVars.size}`);
console.log(`\n[Token integrity] ${hardErrors.length} error(s)`);
for (const error of hardErrors) console.log(`  - ${formatHardError(error)}`);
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

if (hardErrors.length > 0 || strictFailures.length > 0) {
  console.error('\nFAILED');
  if (hardErrors.length > 0) {
    console.error(`Token integrity errors: ${hardErrors.length}`);
    for (const error of hardErrors) console.error(`  - ${formatHardError(error)}`);
  }
  if (strictFailures.length > 0) {
    console.error(`Strict ratchet findings (${strictFailures.length}):`);
    for (const item of strictFailures) console.error(`  - ${item}`);
  }
  process.exit(1);
}
console.log(
  strict
    ? '\nDesign Token strict ratchet gate passed (no new violations beyond recorded legacy inventory).'
    : '\nDesign Token report completed (report mode: usage findings are advisory).',
);
