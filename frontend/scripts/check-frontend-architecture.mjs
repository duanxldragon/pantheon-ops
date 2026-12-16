#!/usr/bin/env node
/**
 * Frontend architecture and Design System ownership gate.
 *
 * Enforces the converged layout from docs/architecture/frontend-directory-governance:
 * - design tokens and theme CSS live only under src/core/theme
 * - the legacy src/design-system directory is gone and has no active references
 * - Core does not depend on Business Modules
 * - Shared Components do not depend on Business Modules
 * - Global --ds-* semantic tokens are only declared in src/core/theme or compatibility aliases in src/index.css
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(frontendRoot, '..');
const srcRoot = path.join(frontendRoot, 'src');

const findings = [];
const addFinding = (file, line, rule, message) => {
  findings.push({
    file: path.relative(repoRoot, file).replaceAll(path.sep, '/'),
    line,
    rule,
    message,
  });
};

const requiredPaths = [
  'src/core/theme/index.ts',
  'src/core/theme/tokens/index.ts',
  'src/core/theme/tokens/tokens.generated.css',
  'src/core/theme/utilities.css',
  'src/core/theme/theme.ts',
  'src/core/theme/colorMode.ts',
];
for (const relative of requiredPaths) {
  if (!fs.existsSync(path.join(frontendRoot, relative))) {
    addFinding(path.join(frontendRoot, relative), 1, 'canonical-layout', `missing required file ${relative}`);
  }
}
if (fs.existsSync(path.join(srcRoot, 'design-system'))) {
  addFinding(path.join(srcRoot, 'design-system'), 1, 'legacy-directory-removed', 'src/design-system must not exist');
}

const walk = (dir, predicate) => {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
      results.push(...walk(absolute, predicate));
    } else if (predicate(absolute)) {
      results.push(absolute);
    }
  }
  return results;
};

const textExtensions = new Set(['.ts', '.tsx', '.js', '.mjs', '.css', '.json', '.yml', '.yaml']);
const scanRoots = [
  path.join(frontendRoot, 'src'),
  path.join(frontendRoot, 'scripts'),
  path.join(frontendRoot, 'tests'),
  path.join(frontendRoot, 'config'),
  path.join(repoRoot, 'package.json'),
  path.join(repoRoot, 'scripts'),
  path.join(repoRoot, 'tests'),
  path.join(repoRoot, '.github'),
];
for (const entry of fs.readdirSync(frontendRoot, { withFileTypes: true })) {
  if (!entry.isFile()) continue;
  if (/^(?:package\.json|vite\.config\..*|vitest\.config\..*|playwright.*\.config\..*|tsconfig.*\.json|eslint\.config\..*|\.prettierignore|\.eslintrc.*)$/u.test(entry.name)) {
    scanRoots.push(path.join(frontendRoot, entry.name));
  }
}
const selfPath = fileURLToPath(import.meta.url);
const activeFiles = [];
for (const target of scanRoots) {
  if (!fs.existsSync(target)) continue;
  if (fs.statSync(target).isFile()) {
    if (path.resolve(target) !== selfPath) activeFiles.push(target);
    continue;
  }
  activeFiles.push(
    ...walk(target, (file) => {
      if (path.resolve(file) === selfPath) return false;
      const ext = path.extname(file);
      return textExtensions.has(ext) || path.basename(file) === '.prettierignore';
    }),
  );
}

const legacyPathPattern =
  /(?:^|['"`\s/@.])src\/design-system(?:\/|['"`\s]|$)|(?:^|['"`\s/@.])design-system\//;
for (const file of activeFiles) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    const normalizedLine = line.replace(/\\/g, '/');
    if (legacyPathPattern.test(normalizedLine)) {
      addFinding(file, index + 1, 'legacy-design-system-path', 'active code/config still references src/design-system');
    }
  });
}

const resolveImportTarget = (file, specifier) => {
  if (specifier.startsWith('@/')) return path.join(srcRoot, specifier.slice(2));
  if (specifier.startsWith('.')) return path.resolve(path.dirname(file), specifier);
  return null;
};

const layerFiles = walk(srcRoot, (file) => /\.(ts|tsx)$/.test(file));
const importPattern = /(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
const isWithin = (root, target) => target === root || target.startsWith(`${root}${path.sep}`);
for (const file of layerFiles) {
  const source = fs.readFileSync(file, 'utf8');
  const relToSrc = path.relative(srcRoot, file).replaceAll('\\', '/');
  const inCore = relToSrc.startsWith('core/');
  const inComponents = relToSrc.startsWith('components/');
  if (!inCore && !inComponents) continue;
  // Ops overlay injects this one generated registry seam under core/router by contract.
  const isOverlayRegistrySeam = relToSrc === 'core/router/businessOverlayComponentRegistry.ts';
  for (const match of source.matchAll(importPattern)) {
    const specifier = match[1] ?? match[2] ?? '';
    if (!specifier) continue;
    const target = resolveImportTarget(file, specifier);
    if (!target) continue;
    const line = source.slice(0, match.index).split(/\r?\n/).length;
    if (inCore && !isOverlayRegistrySeam && isWithin(path.join(srcRoot, 'modules', 'business'), target)) {
      addFinding(file, line, 'core-layer-boundary', `Core must not import Business Modules (${specifier})`);
    }
    if (inComponents && isWithin(path.join(srcRoot, 'modules', 'business'), target)) {
      addFinding(file, line, 'components-layer-boundary', `Shared Components must not import Business Modules (${specifier})`);
    }
  }
}

const generatedCssFiles = walk(srcRoot, (file) => /tokens\.generated\.css$/i.test(path.basename(file)));
const canonicalGenerated = path.join(srcRoot, 'core', 'theme', 'tokens', 'tokens.generated.css');
for (const file of generatedCssFiles) {
  if (path.resolve(file) !== path.resolve(canonicalGenerated)) {
    addFinding(
      file,
      1,
      'duplicate-token-source',
      'tokens.generated.css must only exist at src/core/theme/tokens/tokens.generated.css',
    );
  }
}

const globalTokenDeclaration = /(--(?:ds|p)-[a-z0-9-]+)\s*:/;
for (const file of walk(srcRoot, (entry) => /\.(css|scss|ts|tsx)$/.test(entry))) {
  const relToSrc = path.relative(srcRoot, file).replaceAll('\\', '/');
  if (relToSrc.startsWith('core/theme/')) continue;
  const source = fs
    .readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))
    .replace(/^\s*\/\/.*$/gm, '');
  const lines = source.split(/\r?\n/);
  lines.forEach((line, index) => {
    if (globalTokenDeclaration.test(line)) {
      addFinding(
        file,
        index + 1,
        'global-token-declaration',
        'Only src/core/theme/** may declare canonical --ds-* / --p-* tokens; compatibility aliases in src/index.css are non-canonical legacy names',
      );
    }
  });
}

const indexCss = path.join(srcRoot, 'index.css');
if (fs.existsSync(indexCss)) {
  const css = fs.readFileSync(indexCss, 'utf8');
  const expectedImports = [
    "@import './core/theme/tokens/tokens.generated.css';",
    "@import './core/theme/utilities.css';",
  ];
  for (const statement of expectedImports) {
    if (!css.includes(statement)) {
      addFinding(indexCss, 1, 'theme-css-entry', `index.css must import ${statement}`);
    }
  }
  const importStatements = [...css.matchAll(/^\s*@import\s+[^;]+;/gm)].map((match) => match[0].trim());
  if (importStatements[0] !== expectedImports[0] || importStatements[1] !== expectedImports[1]) {
    addFinding(
      indexCss,
      1,
      'theme-css-entry-order',
      'index.css must import tokens.generated.css first, then utilities.css, before any other stylesheet',
    );
  }
}

if (findings.length > 0) {
  console.error(`Frontend architecture gate failed: ${findings.length} finding(s)`);
  for (const finding of findings) {
    console.error(`${finding.file}:${finding.line} [${finding.rule}] ${finding.message}`);
  }
  process.exit(1);
}
console.log(`Frontend architecture gate passed (${activeFiles.length} files checked, ${layerFiles.length} TS/TSX modules scanned).`);
