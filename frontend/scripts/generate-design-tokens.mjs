#!/usr/bin/env node
/**
 * Generates src/design-system/tokens/tokens.generated.css from the TypeScript
 * token source (Primitive -> Semantic -> Component). The TS modules are the
 * single source of truth for design tokens; run with --check in CI/validation.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');
const tokensEntry = path.join(frontendRoot, 'src', 'design-system', 'tokens', 'index.ts');
const outputPath = path.join(
  frontendRoot,
  'src',
  'design-system',
  'tokens',
  'tokens.generated.css',
);
const checkOnly = process.argv.includes('--check');

const tokens = await import(pathToFileURL(tokensEntry).href);
const { primitiveTokens, semanticTokens, componentTokens } = tokens;

function kebab(value) {
  return String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[\s_]+/g, '-')
    .toLowerCase();
}

function declarations(entries) {
  return entries.map(([name, value]) => `  ${name}: ${value};`).join('\n');
}

function flatten(obj, prefix = [], out = []) {
  for (const [key, value] of Object.entries(obj)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      flatten(value, [...prefix, kebab(key)], out);
    } else {
      out.push([[...prefix, kebab(key)].join('-'), String(value)]);
    }
  }
  return out;
}

const blocks = [];

// ---- Primitive layer -------------------------------------------------------
const primitiveLines = [];
for (const [group, scale] of Object.entries(primitiveTokens.color)) {
  if (scale && typeof scale === 'object') {
    for (const [step, value] of Object.entries(scale)) {
      primitiveLines.push([`--p-color-${kebab(group)}-${kebab(step)}`, value]);
    }
  } else {
    primitiveLines.push([`--p-color-${kebab(group)}`, scale]);
  }
}
for (const [key, value] of Object.entries(primitiveTokens.spacing)) {
  primitiveLines.push([`--p-space-${kebab(key)}`, value]);
}
for (const [key, value] of Object.entries(primitiveTokens.radius)) {
  primitiveLines.push([`--p-radius-${kebab(key)}`, value]);
}
for (const [key, value] of Object.entries(primitiveTokens.typography.fontFamily)) {
  primitiveLines.push([`--p-font-family-${kebab(key)}`, value]);
}
for (const [key, value] of Object.entries(primitiveTokens.typography.fontSize)) {
  primitiveLines.push([`--p-font-size-${kebab(key)}`, value]);
}
for (const [key, value] of Object.entries(primitiveTokens.typography.lineHeight)) {
  primitiveLines.push([`--p-line-height-${kebab(key)}`, value]);
}
for (const [key, value] of Object.entries(primitiveTokens.typography.fontWeight)) {
  primitiveLines.push([`--p-font-weight-${kebab(key)}`, value]);
}
for (const [key, value] of Object.entries(primitiveTokens.elevation)) {
  primitiveLines.push([`--p-elevation-${kebab(key)}`, value]);
}
for (const [key, value] of Object.entries(primitiveTokens.motion.duration)) {
  primitiveLines.push([`--p-motion-duration-${kebab(key)}`, value]);
}
for (const [key, value] of Object.entries(primitiveTokens.motion.ease)) {
  primitiveLines.push([`--p-motion-ease-${kebab(key)}`, value]);
}
for (const [key, value] of Object.entries(primitiveTokens.zIndex)) {
  primitiveLines.push([`--p-z-${kebab(key)}`, value]);
}
// ---- Semantic layer --------------------------------------------------------
function semanticDeclarations(semantic) {
  return flatten(semantic).map(([key, value]) => [`--ds-${key}`, value]);
}

const lightEntries = semanticDeclarations(semanticTokens.light);
blocks.push(
  `/* Semantic tokens: Light mode (default indigo brand). */\n:root,\n:root[data-pantheon-theme='indigo'] {\n${declarations(lightEntries)}\n}`,
);

for (const brand of ['emerald', 'violet', 'slate']) {
  const overrides = semanticDeclarations(semanticTokens.brands[brand].light);
  blocks.push(
    `/* Brand theme (Light): ${brand}. Status semantics are not overridden. */\n:root[data-pantheon-theme='${brand}'] {\n${declarations(overrides)}\n}`,
  );
}

const darkEntries = semanticDeclarations(semanticTokens.dark);
blocks.push(
  `/* Semantic tokens: Dark mode. */\n:root[data-color-mode='dark'] {\n${declarations(darkEntries)}\n}`,
);

for (const brand of ['indigo', 'emerald', 'violet', 'slate']) {
  const overrides = semanticDeclarations(semanticTokens.brands[brand].dark);
  const selector =
    brand === 'indigo'
      ? `:root[data-color-mode='dark'][data-pantheon-theme='indigo'],\n:root[data-color-mode='dark']:not([data-pantheon-theme])`
      : `:root[data-color-mode='dark'][data-pantheon-theme='${brand}']`;
  blocks.push(
    `/* Brand theme (Dark): ${brand}. Status semantics are not overridden. */\n${selector} {\n${declarations(overrides)}\n}`,
  );
}

// ---- Component layer -------------------------------------------------------
const componentEntries = [];
for (const [category, value] of Object.entries(componentTokens)) {
  if (category === 'dialog') {
    for (const [size, width] of Object.entries(value.width)) {
      componentEntries.push([`--ds-dialog-width-${kebab(size)}`, width]);
    }
    for (const [size, width] of Object.entries(value.drawerWidth)) {
      componentEntries.push([`--ds-drawer-width-${kebab(size)}`, width]);
    }
    continue;
  }
  if (value && typeof value === 'object' && 'default' in value) {
    for (const [key, tokenValue] of Object.entries(value.default)) {
      componentEntries.push([`--ds-${kebab(category)}-${kebab(key)}`, tokenValue]);
    }
    continue;
  }
  for (const [key, tokenValue] of Object.entries(value)) {
    componentEntries.push([`--ds-${kebab(category)}-${kebab(key)}`, tokenValue]);
  }
}
blocks.unshift(
  `/* Primitive and component tokens: raw scales, shell, table, form, dialog/drawer, graph, log. */\n:root {\n${declarations([...primitiveLines, ...componentEntries])}\n}`,
);

const compactEntries = [];
for (const [category, value] of Object.entries(componentTokens)) {
  if (category === 'dialog') continue;
  if (value && typeof value === 'object' && 'compact' in value) {
    for (const [key, tokenValue] of Object.entries(value.compact)) {
      compactEntries.push([`--ds-${kebab(category)}-${kebab(key)}`, tokenValue]);
    }
  }
}
blocks.push(
  `/* Density: compact overrides for component tokens. */\n:root[data-pantheon-density='compact'] {\n${declarations(compactEntries)}\n}`,
);

const header = [
  '/* eslint-disable */',
  '/*',
  ' * GENERATED FILE — DO NOT EDIT BY HAND.',
  ' * Source: frontend/src/design-system/tokens/ (TypeScript modules)',
  ' * Regenerate: npm run tokens:generate (from frontend/)',
  ' */',
].join('\n');

const output = [header, ...blocks, ''].join('\n\n');

if (checkOnly) {
  const existing = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf8') : '';
  if (existing !== output) {
    console.error('tokens.generated.css is out of date. Run: npm run tokens:generate');
    process.exit(1);
  }
  console.log('Design tokens CSS is in sync with the TypeScript token source.');
  process.exit(0);
}

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, output, 'utf8');
console.log(`Generated ${path.relative(frontendRoot, outputPath)} (${output.length} bytes).`);
